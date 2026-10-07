import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, decodeDraft, createId, prepareDocumentCaptureInsertion,
  prepareDemoCaptureInsertion, prepareCaptureBatchInverse, validateCaptureBatchSource, type CaptureBatchSource } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
import { DraftCaptureBatchIntake, type CaptureBatchSourceStatus } from './draft-capture-batch-intake';
import { api, ApiError } from './api';
function fixture(kind: 'document' | 'demo') {
  const base = buildBlankDraft(kind, 'Original', ''), draft = decodeDraft(base.state);
  const actions = ['First', 'Second'].map(instruction => ({ instruction, assetId: createId(), width: 80, height: 60,
    altText: 'Synthetic screenshot', sourceUrl: 'https://example.test/settings', click: { x: .2, y: .4 } }));
  const common = { actorId: createId(), contentId: createId(), captureSessionId: createId(), operationId: crypto.randomUUID(), generation: 1, revision: 2 };
  let source: CaptureBatchSource, state: Uint8Array;
  if (draft.kind === 'document') {
    const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    const inserted = prepareDocumentCaptureInsertion(base.state, actions, placement); state = inserted.state;
    if (inserted.canonical.kind !== 'document') throw Error();
    source = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds, insertedGuideIds: [],
      units: inserted.canonical.sections[0]!.blocks, anchors: inserted.insertedIds.map(id => ({ id, sequence: '1', screenshotSequence: '1' })) });
  } else {
    const placement = { chapterId: draft.chapters[0]!.id, previousScreenId: null, nextScreenId: null };
    const inserted = prepareDemoCaptureInsertion(base.state, actions, placement); state = inserted.state;
    if (inserted.canonical.kind !== 'demo') throw Error();
    source = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds, insertedGuideIds: inserted.insertedGuideIds,
      units: inserted.canonical.chapters[0]!.screens, anchors: inserted.insertedIds.map(id => ({ id, sequence: '1' })) });
  }
  const doc = new Y.Doc(); Y.applyUpdate(doc, base.state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  const notice = { type: 'capture-batch-committed' as const, contentId: source.contentId, generation: 1, operationId: source.operationId, revision: 2 };
  return { source, state, doc, actor, history, notice, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}
function setup(kind: 'document' | 'demo') {
  const f = fixture(kind), projectId = createId();
  const scope = { actorId: f.source.actorId, contentId: f.source.contentId, projectId, kind, generation: 1, baselineRevision: 1 };
  const response = (): CaptureBatchSourceStatus => ({ batchSource: structuredClone(f.source),
    content: { id: scope.contentId, projectId, kind, generation: 1, revision: 2 },
    draft: decodeDraft(f.state), stateBase64: Buffer.from(f.state).toString('base64') });
  return { ...f, scope, response };
}
function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
async function until(condition: () => boolean) {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 1)); expect(condition()).toBe(true);
}
function source(f: ReturnType<typeof setup>) { const entry = f.history.undo.find(entry => entry.type === 'captureBatch');
  if (!entry || entry.type !== 'captureBatch') throw Error('Missing batch entry'); return entry.batch.source; }
for (const kind of ['document', 'demo'] as const) {
  test(`${kind}: reserves before GET and local actions, confirms copied source without merging snapshots`, async () => {
    const f = setup(kind), read = deferred<CaptureBatchSourceStatus>(), paths: string[] = [];
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
      (async (path: string, body?: unknown) => { expect(body).toBeUndefined(); expect(f.history.undo.at(-1)?.type).toBe('captureBatch'); paths.push(path); return read.promise; }) as typeof api);
    try {
      f.actor.edit({ type: 'draft', field: 'title' }, 'Before');
      intake.notify(f.notice); expect(intake.view.pending).toBe(true); expect(source(f)).toBeNull();
      f.actor.edit({ type: 'draft', field: 'summary' }, 'After'); f.actor.stopCapturing();
      expect(f.history.undo.map(entry => entry.type)).toEqual(['native', 'captureBatch', 'native']);
      intake.notify(f.notice); expect(paths).toEqual([`/api/contents/${f.scope.contentId}/capture-batches/${f.notice.operationId}?generation=1`]);
      const result = f.response(); read.resolve(result); await until(() => !intake.view.pending);
      expect(source(f)).toEqual(f.source); result.batchSource!.units[0]!.title = 'Caller changed';
      expect(source(f)?.units[0]!.title).toBe('First'); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe('After');
      expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).not.toEqual(result.draft);
      intake.notify(f.notice); expect(paths).toHaveLength(1);
    } finally { intake.destroy(); f.close(); }
  });
  test(`${kind}: stale baseline, malformed and foreign room notifications cannot reserve or read`, () => {
    const f = setup(kind); let reads = 0;
    const intake = new DraftCaptureBatchIntake({ ...f.scope, baselineRevision: 2 }, f.history, () => {}, () => true,
      (async () => { reads++; return f.response(); }) as typeof api);
    try {
      for (const notice of [null, {}, { ...f.notice, extra: 1 }, { ...f.notice, contentId: createId() },
        { ...f.notice, generation: 2 }, f.notice]) intake.notify(notice);
      expect(reads).toBe(0); expect(f.history.undo).toHaveLength(0);
    } finally { intake.destroy(); f.close(); }
  });
  test(`${kind}: transient read failure keeps exact source unconfirmed; Check repeats GET only`, async () => {
    const f = setup(kind); let reads = 0; const paths: string[] = [];
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
      (async (path: string, body?: unknown) => { expect(body).toBeUndefined(); paths.push(path); if (++reads === 1) throw new ApiError('Disconnected'); return f.response(); }) as typeof api);
    try {
      intake.notify(f.notice); await until(() => intake.view.unknown); expect(source(f)).toBeNull();
      intake.notify(f.notice); expect(reads).toBe(1); await intake.check();
      expect(reads).toBe(2); expect(paths[0]).toBe(paths[1]); expect(source(f)).toEqual(f.source);
      expect(intake.view).toEqual({ pending: false, unknown: false, conflict: false, error: '' });
    } finally { intake.destroy(); f.close(); }
  });
  test(`${kind}: invalid actor, receipt revision, Project, projection and initial lifecycle never fill history`, async () => {
    for (const mutate of [
      (value: CaptureBatchSourceStatus) => { value.batchSource!.actorId = createId(); },
      (value: CaptureBatchSourceStatus) => { value.batchSource!.revision++; },
      (value: CaptureBatchSourceStatus) => { value.content.projectId = createId(); },
      (value: CaptureBatchSourceStatus) => { value.draft.title = 'False projection'; },
      (value: CaptureBatchSourceStatus, f: ReturnType<typeof setup>) => { const removed = prepareCaptureBatchInverse(f.state, f.source, 'remove');
        value.stateBase64 = Buffer.from(removed.state).toString('base64'); value.draft = removed.canonical; },
    ]) {
      const f = setup(kind), value = f.response(); mutate(value, f);
      const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true, (async () => value) as typeof api);
      try { intake.notify(f.notice); await until(() => intake.view.unknown); expect(source(f)).toBeNull(); }
      finally { intake.destroy(); f.close(); }
    }
  });
  test(`${kind}: later saved state verifies projection without claiming the original batch gap still exists`, async () => {
    const f = setup(kind), removed = prepareCaptureBatchInverse(f.state, f.source, 'remove'), value = f.response();
    value.content.revision = 3; value.draft = removed.canonical; value.stateBase64 = Buffer.from(removed.state).toString('base64');
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true, (async () => value) as typeof api);
    try { intake.notify(f.notice); await until(() => !intake.view.pending); expect(source(f)).toEqual(f.source); }
    finally { intake.destroy(); f.close(); }
  });
}

test('late success/error after disposal or room loss never fills history or invokes access callbacks', async () => {
  for (const lost of [false, true]) for (const fails of [false, true]) {
    const f = setup('document'), read = deferred<CaptureBatchSourceStatus>(); let current = true, denied = 0, authority = 0;
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => current,
      (async () => read.promise) as typeof api, () => { denied++; }, async () => { authority++; });
    intake.notify(f.notice); if (lost) current = false; else intake.destroy();
    if (fails) read.reject(new ApiError('No access', 401)); else read.resolve(f.response());
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(source(f)).toBeNull(); expect(denied).toBe(0); expect(authority).toBe(0); expect(intake.view.pending).toBe(false); f.close();
  }
});
test('loss of private read authority clears retry data; generation replacement refreshes instead of confirming', async () => {
  for (const status of [401, 403, 404, 410, 0]) {
    const f = setup('document'); let reads = 0, denied = 0, authority = 0;
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
      (async () => { reads++; if (status) throw new ApiError('Unavailable', status);
        const value = f.response(); value.content.generation = 2; return value; }) as typeof api,
      () => { denied++; }, async () => { authority++; });
    intake.notify(f.notice); await until(() => !intake.view.pending); await intake.check(); intake.notify(f.notice);
    expect(reads).toBe(1); expect(source(f)).toBeNull(); expect(denied).toBe(status === 401 ? 1 : 0);
    expect(authority).toBe(status === 401 ? 0 : 1); intake.destroy(); f.close();
  }
});
test('multiple notices reserve immediately and read serially while failed reads wait for explicit Check', async () => {
  const f = setup('document'), first = deferred<CaptureBatchSourceStatus>(); let reads = 0; const paths: string[] = [];
  const secondNotice = { ...f.notice, operationId: crypto.randomUUID(), revision: 3 };
  const secondValue = f.response(); secondValue.batchSource!.operationId = secondNotice.operationId;
  secondValue.batchSource!.revision = 3; secondValue.content.revision = 3;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async (path: string) => { paths.push(path); if (++reads === 1) return first.promise; return secondValue; }) as typeof api);
  try {
    intake.notify(f.notice); intake.notify(secondNotice); intake.notify(secondNotice);
    expect(f.history.undo.map(entry => entry.type)).toEqual(['captureBatch', 'captureBatch']); expect(reads).toBe(1);
    first.reject(new ApiError('Offline')); await until(() => reads === 2 && !intake.view.pending);
    expect(intake.view.unknown).toBe(true); expect(source(f)).toBeNull();
    const later = f.history.undo[1]; expect(later?.type === 'captureBatch' && later.batch.source?.operationId).toBe(secondNotice.operationId);
    expect(paths[1]).toContain(secondNotice.operationId);
  } finally { intake.destroy(); f.close(); }
});
test('reentrant destruction from reservation or publication prevents the GET', () => {
  for (const atReserve of [true, false]) {
    const f = setup('document'); let reads = 0; let intake!: DraftCaptureBatchIntake;
    const history = { reserveCaptureBatch: (notice: Parameters<DraftSessionHistory['reserveCaptureBatch']>[0]) => {
      const result = f.history.reserveCaptureBatch(notice); if (atReserve) intake.destroy(); return result;
    }, confirmCaptureBatch: f.history.confirmCaptureBatch.bind(f.history) };
    intake = new DraftCaptureBatchIntake(f.scope, history, () => { if (!atReserve) intake.destroy(); }, () => true,
      (async () => { reads++; return f.response(); }) as typeof api);
    intake.notify(f.notice); expect(reads).toBe(0); expect(source(f)).toBeNull(); f.close();
  }
});
test('bounded chronology evicts pending reads and does not fill a late discarded entry', async () => {
  const f = setup('document'), first = deferred<CaptureBatchSourceStatus>(); let reads = 0;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async () => { if (++reads === 1) return first.promise; throw new ApiError('Offline'); }) as typeof api);
  try {
    intake.notify(f.notice);
    for (let index = 0; index < 101; index++) intake.notify({ ...f.notice, operationId: crypto.randomUUID(), revision: index + 3 });
    expect(f.history.undo).toHaveLength(100); expect(reads).toBe(1);
    first.resolve(f.response()); await until(() => !intake.view.pending);
    expect(reads).toBe(101); expect(f.history.undo.every(entry => entry.type === 'captureBatch' && entry.batch.source === null)).toBe(true);
    intake.notify(f.notice); expect(reads).toBe(101);
  } finally { intake.destroy(); f.close(); }
});
test('eviction through intervening native chronology suppresses obsolete queued private GETs', async () => {
  const f = setup('document'), first = deferred<CaptureBatchSourceStatus>(); let reads = 0;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async () => { reads++; return first.promise; }) as typeof api, undefined, undefined,
    id => [...f.history.undo, ...f.history.redo].some(entry => entry.type === 'captureBatch' && entry.batch.notice.operationId === id && !entry.batch.source));
  try {
    intake.notify(f.notice); intake.notify({ ...f.notice, operationId: crypto.randomUUID(), revision: 3 });
    for (let index = 0; index < 100; index++) { f.actor.edit({ type: 'draft', field: 'summary' }, String(index)); f.actor.stopCapturing(); }
    expect(f.history.undo.every(entry => entry.type === 'native')).toBe(true);
    first.resolve(f.response()); await until(() => !intake.view.pending); expect(reads).toBe(1);
  } finally { intake.destroy(); f.close(); }
});
test('overlapping Check calls never duplicate an in-flight exact GET', async () => {
  const f = setup('document'), retry = deferred<CaptureBatchSourceStatus>(); let reads = 0;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async () => { if (++reads === 1) throw new ApiError('Unavailable'); return retry.promise; }) as typeof api);
  try {
    intake.notify(f.notice); await until(() => intake.view.unknown);
    const checking = intake.check(); await intake.check(); intake.notify(f.notice); expect(reads).toBe(2);
    retry.resolve(f.response()); await checking; expect(reads).toBe(2); expect(source(f)).toEqual(f.source);
  } finally { intake.destroy(); f.close(); }
});
test('retirement publishes cleared view once, including when the subscriber reenters destroy', async () => {
  const f = setup('document'), refresh = deferred<void>(); const snapshots: unknown[] = []; let intake!: DraftCaptureBatchIntake;
  intake = new DraftCaptureBatchIntake(f.scope, f.history, () => { snapshots.push({ ...intake.view });
    if (!intake.view.pending) intake.destroy(); }, () => true,
    (async () => { throw new ApiError('Lost access', 403); }) as typeof api, undefined, () => refresh.promise);
  try {
    intake.notify(f.notice); await until(() => !intake.view.pending);
    expect(snapshots.at(-1)).toEqual({ pending: false, unknown: false, conflict: false, error: '' });
    const count = snapshots.length; intake.destroy(); expect(snapshots).toHaveLength(count); refresh.resolve();
  } finally { refresh.resolve(); intake.destroy(); f.close(); }
});
test('confirmed missing receipt is a conflict; mixed transient failures remain unknown', async () => {
  const f = setup('document'); let reads = 0;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async () => { if (++reads === 1) return { ...f.response(), batchSource: null }; throw new ApiError('Offline'); }) as typeof api);
  try {
    intake.notify(f.notice); await until(() => !intake.view.pending);
    expect(intake.view.conflict).toBe(true); expect(intake.view.unknown).toBe(false);
    intake.notify({ ...f.notice, operationId: crypto.randomUUID(), revision: 3 }); await until(() => reads === 2 && !intake.view.pending);
    expect(intake.view.conflict).toBe(true); expect(intake.view.unknown).toBe(true);
  } finally { intake.destroy(); f.close(); }
});
test('a failed private read ceases to block when native chronology evicts its placeholder, without another read', async () => {
  const f = setup('document'); let reads = 0;
  const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
    (async () => { reads++; throw new ApiError('Offline'); }) as typeof api, undefined, undefined,
    id => [...f.history.undo, ...f.history.redo].some(entry => entry.type === 'captureBatch' && entry.batch.notice.operationId === id && !entry.batch.source));
  try {
    intake.notify(f.notice); await until(() => intake.view.unknown);
    for (let index = 0; index < 100; index++) { f.actor.edit({ type: 'draft', field: 'summary' }, String(index)); f.actor.stopCapturing(); }
    expect(intake.view).toEqual({ pending: false, unknown: false, conflict: false, error: '' }); expect(reads).toBe(1);
  } finally { intake.destroy(); f.close(); }
});
test('retired private reads tolerate rejected authority refresh without escaping the background drain', async () => {
  for (const status of [403, 404, 410, 0]) {
    const f = setup('document'); let authority = 0;
    const intake = new DraftCaptureBatchIntake(f.scope, f.history, () => {}, () => true,
      (async () => { if (status) throw new ApiError('Unavailable', status);
        const value = f.response(); value.content.generation = 2; return value; }) as typeof api,
      undefined, async () => { authority++; throw new ApiError('Refresh offline'); });
    try {
      intake.notify(f.notice); await until(() => authority === 1); await new Promise(resolve => setTimeout(resolve, 5));
      expect(intake.view).toEqual({ pending: false, unknown: false, conflict: false, error: '' }); expect(source(f)).toBeNull();
      await intake.check(); expect(authority).toBe(1);
    } finally { intake.destroy(); f.close(); }
  }
});
