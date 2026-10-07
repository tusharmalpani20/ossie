import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import {
  createId, buildCaptureDraft, prepareDocumentCaptureInsertion, prepareDemoCaptureInsertion, prepareCaptureBatchInverse,
  validateCaptureBatchSource, decodeDraft, type CaptureBatchProposal, type CaptureDraftInput, type DraftKind,
} from '@ossie/shared';
import { api, ApiError } from './api';
import { DraftCaptureBatchController, type CaptureBatchStatus } from './draft-capture-batch-controller';

function fixture(kind: DraftKind) {
  const action = (instruction: string): CaptureDraftInput => ({ assetId: createId(), width: 800, height: 600,
    instruction, altText: 'Settings screenshot', sourceUrl: 'https://example.test/settings', click: { x: .3, y: .4 } });
  const base = buildCaptureDraft(kind, 'Original', '', [action('Before'), action('After')]);
  const common = { actorId: createId(), contentId: createId(), captureSessionId: createId(), operationId: crypto.randomUUID(), generation: 1, revision: 2 };
  const actions = [action('New first'), action('New last')];
  let inserted, batch;
  if (base.canonical.kind === 'document') {
    const section = base.canonical.sections[0]!, placement = { sectionId: section.id,
      previousBlockId: section.blocks[0]!.id, nextBlockId: section.blocks[1]!.id };
    inserted = prepareDocumentCaptureInsertion(base.state, actions, placement);
    if (inserted.canonical.kind !== 'document') throw Error('Expected Document');
    batch = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds, insertedGuideIds: [],
      units: inserted.canonical.sections[0]!.blocks.slice(1, 3),
      anchors: inserted.insertedIds.map(id => ({ id, sequence: '1', screenshotSequence: '1' })) });
  } else {
    const chapter = base.canonical.chapters[0]!, placement = { chapterId: chapter.id,
      previousScreenId: chapter.screens[0]!.id, nextScreenId: chapter.screens[1]!.id };
    inserted = prepareDemoCaptureInsertion(base.state, actions, placement);
    if (inserted.canonical.kind !== 'demo') throw Error('Expected Demo');
    batch = validateCaptureBatchSource({ ...common, kind, placement, insertedIds: inserted.insertedIds,
      insertedGuideIds: inserted.insertedGuideIds, units: inserted.canonical.chapters[0]!.screens.slice(1, 3),
      anchors: inserted.insertedIds.map(id => ({ id, sequence: '1' })) });
  }
  const doc = new Y.Doc(); Y.applyUpdate(doc, inserted.state);
  const content = { id: batch.contentId, projectId: createId(), kind, generation: 1, revision: 2 };
  const removed = prepareCaptureBatchInverse(inserted.state, batch, 'remove');
  function response(uuid: string, proposal: CaptureBatchProposal, state = removed.state, revision = 3): CaptureBatchStatus {
    return { content: { ...content, revision }, draft: decodeDraft(state), stateBase64: Buffer.from(state).toString('base64'),
      operation: { operationId: uuid, ...proposal, revision } };
  }
  return { base, inserted, batch, doc, content, removed, response, current: () => ({ content, draft: inserted.canonical }) };
}
async function until(condition: () => boolean) {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(condition()).toBe(true);
}
function controller(f: ReturnType<typeof fixture>, request: typeof api, options: {
  flush?: () => Promise<void>; authority?: () => Promise<void>; denied?: () => void; older?: () => void; roomCurrent?: () => boolean;
} = {}) {
  return new DraftCaptureBatchController(f.content.id, 1, f.doc, {} as HocuspocusProvider, () => { },
    options.authority ?? (async () => { }), () => true, options.flush ?? (async () => { }), request,
    options.denied, options.roomCurrent, options.older);
}

for (const kind of ['document', 'demo'] as const) {
  test(`${kind}: whole batch Undo and Redo retain native units and finish with one command each`, async () => {
    const f = fixture(kind), key = kind === 'document' ? 'blocks' : 'screens';
    const native = f.doc.getMap('draft').get(key) as Y.Map<Y.Map<unknown>>;
    const units = f.batch.insertedIds.map(id => native.get(id)!);
    const titles = units.map(unit => unit.get('title'));
    const bodies = units.map(unit => unit.get('body'));
    let posts = 0, latest = f.batch.operationId;
    const request = (async (path: string, proposal?: CaptureBatchProposal) => {
      if (!proposal) return { content: { ...f.content, revision: posts + 2 }, draft: decodeDraft(Y.encodeStateAsUpdate(f.doc)) };
      posts++; expect(proposal.expectedOperationId).toBe(latest);
      expect(proposal.sourceOperationId).toBe(f.batch.operationId);
      const saved = prepareCaptureBatchInverse(Y.encodeStateAsUpdate(f.doc), f.batch, proposal.action);
      latest = path.split('/').at(-1)!; return f.response(latest, proposal, saved.state, posts + 2);
    }) as typeof api;
    const c = controller(f, request);
    try {
      const undone = await c.inverse(f.batch, 'undo', latest);
      expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.base.canonical);
      const redone = await c.inverse(f.batch, 'redo', undone.operationId);
      expect(redone.action).toBe('restore'); expect(posts).toBe(2);
      expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.inserted.canonical);
      for (let i = 0; i < units.length; i++) {
        expect(native.get(f.batch.insertedIds[i]!)).toBe(units[i]);
        expect(units[i]!.get('title')).toBe(titles[i]); expect(units[i]!.get('body')).toBe(bodies[i]);
      }
    } finally { c.destroy(); f.doc.destroy(); }
  });

  test(`${kind}: frozen source survives caller mutation and uncertain recovery never repeats POST`, async () => {
    const f = fixture(kind); let release = () => { }, uuid = '', posts = 0, reads = 0;
    let submitted!: CaptureBatchProposal;
    const paths: string[] = [];
    const request = (async (path: string, proposal?: CaptureBatchProposal) => {
      paths.push(path);
      if (path.endsWith(f.content.id)) return f.current();
      if (proposal) { posts++; uuid = path.split('/').at(-1)!; submitted = structuredClone(proposal); throw new ApiError('Lost response'); }
      reads++; if (reads === 1) throw new ApiError('Still offline', 503);
      return f.response(uuid, submitted);
    }) as typeof api;
    const c = controller(f, request, { flush: () => new Promise<void>(resolve => { release = resolve; }) });
    try {
      const source = structuredClone(f.batch), originalOperation = source.operationId;
      const pending = c.inverse(source, 'undo', originalOperation);
      source.operationId = crypto.randomUUID(); source.units[0]!.title = 'Caller changed title'; source.insertedIds.reverse();
      release(); await until(() => c.view.unknown);
      await expect(c.inverse(f.batch, 'undo', originalOperation)).rejects.toThrow('Resolve');
      c.dismissError(); expect(c.view.unknown).toBe(true);
      await c.check(); expect(c.view.unknown).toBe(true); expect(posts).toBe(1);
      await c.check(); const operation = await pending;
      expect(operation.sourceOperationId).toBe(originalOperation); expect(submitted.expectedOperationId).toBe(originalOperation);
      expect(posts).toBe(1); expect(reads).toBe(2);
      expect(paths.slice(-2)).toEqual(Array(2).fill(`/api/contents/${f.content.id}/capture-batch-operations/${uuid}?generation=1`));
      expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.base.canonical);
    } finally { c.destroy(); f.doc.destroy(); }
  });

  test(`${kind}: malformed immutable receipt or exact-revision retained state cannot merge`, async () => {
    for (const failure of ['extra', 'missing', 'generation', 'action', 'source', 'latest', 'uuid', 'revision', 'behind', 'scope', 'projection', 'visible', 'payload', 'base64Bound', 'encoded', 'unsafeRevision'] as const) {
      const f = fixture(kind), before = Y.encodeStateAsUpdate(f.doc);
      const request = (async (path: string, proposal?: CaptureBatchProposal) => {
        if (!proposal) return f.current();
        const result = f.response(path.split('/').at(-1)!, proposal);
        if (failure === 'extra') Object.assign(result.operation!, { unexpected: true });
        if (failure === 'missing') delete (result.operation as Partial<typeof result.operation>)!.action;
        if (failure === 'generation') result.operation!.generation = 2;
        if (failure === 'action') result.operation!.action = 'restore';
        if (failure === 'source') result.operation!.sourceOperationId = crypto.randomUUID();
        if (failure === 'latest') result.operation!.expectedOperationId = crypto.randomUUID();
        if (failure === 'uuid') result.operation!.operationId = crypto.randomUUID();
        if (failure === 'revision') result.operation!.revision = 2;
        if (failure === 'behind') result.content.revision = 2;
        if (failure === 'scope') result.content.projectId = createId();
        if (failure === 'projection') result.draft.title = 'Forged projection';
        if (failure === 'visible') { result.stateBase64 = Buffer.from(f.inserted.state).toString('base64'); result.draft = f.inserted.canonical; }
        if (failure === 'base64Bound') result.stateBase64 = 'A'.repeat(4 * Math.ceil(2 * 1024 * 1024 / 3) + 1);
        if (failure === 'encoded') result.stateBase64 = Buffer.from([1, 2, 3]).toString('base64');
        if (failure === 'unsafeRevision') { result.operation!.revision = 1e9 + 1; result.content.revision = 1e9 + 1; }
        if (failure === 'payload') {
          const copy = new Y.Doc();
          try {
            Y.applyUpdate(copy, f.removed.state);
            const native = copy.getMap('draft').get(kind === 'document' ? 'blocks' : 'screens') as Y.Map<Y.Map<unknown>>;
            (native.get(f.batch.insertedIds[0]!)!.get('title') as Y.Text).insert(0, 'Forged retained title');
            const state = Y.encodeStateAsUpdate(copy); result.stateBase64 = Buffer.from(state).toString('base64'); result.draft = decodeDraft(state);
          } finally { copy.destroy(); }
        }
        return result;
      }) as typeof api;
      const c = controller(f, request), pending = c.inverse(f.batch, 'undo', f.batch.operationId).catch(reason => reason);
      try { await until(() => c.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); }
      finally { c.destroy(); expect(await pending).toBeInstanceOf(Error); f.doc.destroy(); }
    }
  });
}

test('missing receipt ends recovery explicitly; earlier-generation receipt never merges while authority waits', async () => {
  for (const missing of [true, false]) {
    const f = fixture('demo'), before = Y.encodeStateAsUpdate(f.doc);
    let uuid = '', proposal!: CaptureBatchProposal, marked = false, refreshing = false, release = () => { }, posts = 0;
    const request = (async (path: string, body?: CaptureBatchProposal) => {
      if (path.endsWith(f.content.id)) return f.current();
      if (body) { posts++; uuid = path.split('/').at(-1)!; proposal = body; throw new ApiError('Lost response'); }
      const value = f.response(uuid, proposal); if (missing) value.operation = null; else value.content.generation = 2;
      return value;
    }) as typeof api;
    const c = controller(f, request, { older: () => { marked = true; }, authority: () => {
      refreshing = true; return new Promise<void>(resolve => { release = resolve; });
    } });
    const pending = c.inverse(f.batch, 'undo', f.batch.operationId).catch(reason => reason);
    try {
      await until(() => c.view.unknown); const checking = c.check();
      if (!missing) { await until(() => refreshing); expect(marked).toBe(true); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); release(); }
      await checking;
      expect(await pending).toBeInstanceOf(Error); expect(c.view.unknown).toBe(false); expect(c.view.conflict).toBe(missing);
      expect(posts).toBe(1); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { release(); c.destroy(); f.doc.destroy(); }
  }
});

test('definitive errors clear attempts and session denial does not wait for authority', async () => {
  for (const status of [401, 403, 404, 409, 410]) {
    const f = fixture('document'); let denied = 0, refreshed = 0, posts = 0;
    const request = (async (path: string, proposal?: CaptureBatchProposal) => {
      if (!proposal) return f.current(); posts++; throw new ApiError('Unavailable', status);
    }) as typeof api;
    const c = controller(f, request, { denied: () => { denied++; }, authority: async () => { refreshed++; } });
    try {
      await expect(c.inverse(f.batch, 'undo', f.batch.operationId)).rejects.toThrow('Unavailable');
      await c.check(); expect(posts).toBe(1); expect(c.view.unknown).toBe(false); expect(c.view.pending).toBe(false);
      expect(c.view.conflict).toBe(status === 409);
      if (status === 401) { expect(denied).toBe(1); expect(refreshed).toBe(0); }
      else expect(refreshed).toBe(1);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test('disposal while flush, POST, or GET waits clears proposals and late replies never merge', async () => {
  for (const stage of ['flush', 'post', 'get'] as const) {
    const f = fixture('document'), before = Y.encodeStateAsUpdate(f.doc);
    let release = () => { }, waiting = false, uuid = '', submitted!: CaptureBatchProposal, calls = 0;
    const request = (async (path: string, proposal?: CaptureBatchProposal) => {
      calls++;
      if (path.endsWith(f.content.id)) return f.current();
      if (proposal) { uuid = path.split('/').at(-1)!; submitted = proposal; if (stage === 'get') throw new ApiError('Lost response'); }
      waiting = true; return new Promise<CaptureBatchStatus>(resolve => { release = () => resolve(f.response(uuid, submitted)); });
    }) as typeof api;
    const c = controller(f, request, { flush: stage === 'flush' ? () => { waiting = true; return new Promise<void>(resolve => { release = resolve; }); } : undefined });
    const pending = c.inverse(f.batch, 'undo', f.batch.operationId).catch(reason => reason);
    let checking = Promise.resolve();
    try {
      if (stage === 'get') { await until(() => c.view.unknown); checking = c.check(); }
      await until(() => waiting); c.destroy(); release(); await checking;
      expect(await pending).toBeInstanceOf(Error); await c.check();
      expect(c.view).toEqual({ pending: false, unknown: false, conflict: false, error: '' });
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); if (stage === 'flush') expect(calls).toBe(0);
    } finally { release(); c.destroy(); f.doc.destroy(); }
  }
});

test('fresh authority refuses wrong Content, Project, kind, generation and stale source before POST', async () => {
  for (const failure of ['content', 'project', 'kind', 'draftKind', 'generation', 'revision', 'sourceGeneration', 'sourceContent'] as const) {
    const f = fixture('document'); let posts = 0, reads = 0, refreshing = 0, stale = false;
    const source = structuredClone(f.batch);
    if (failure === 'sourceGeneration') source.generation = 2;
    if (failure === 'sourceContent') source.contentId = createId();
    const request = (async (_path: string, proposal?: unknown) => {
      if (proposal) { posts++; throw Error('No POST expected'); }
      reads++; const value = structuredClone(f.current());
      if (failure === 'content') value.content.id = createId();
      if (failure === 'project') value.content.projectId = 'Z' + createId().slice(1);
      if (failure === 'kind') value.content.kind = 'demo';
      if (failure === 'draftKind') value.draft.kind = 'demo';
      if (failure === 'generation') value.content.generation = 2;
      if (failure === 'revision') value.content.revision = 1;
      return value;
    }) as typeof api;
    const c = controller(f, request, { authority: async () => { refreshing++; }, older: () => { stale = true; } });
    try {
      await expect(c.inverse(source, 'undo', source.operationId)).rejects.toThrow();
      expect(posts).toBe(0); expect(c.view.pending).toBe(false); expect(c.view.unknown).toBe(false);
      if (failure.startsWith('source')) expect(reads).toBe(0); else expect(refreshing).toBe(1);
      expect(stale).toBe(failure === 'generation');
    } finally { c.destroy(); f.doc.destroy(); }
  }
});

test('later same-generation state preserves peer work; room loss confirms receipt without merging', async () => {
  for (const roomCurrent of [true, false]) {
    const f = fixture('demo'), before = Y.encodeStateAsUpdate(f.doc);
    const saved = new Y.Doc(); Y.applyUpdate(saved, f.removed.state);
    (saved.getMap('draft').get('summary') as Y.Text).insert(0, 'Peer summary after Undo');
    const state = Y.encodeStateAsUpdate(saved); saved.destroy();
    const request = (async (path: string, proposal?: CaptureBatchProposal) => {
      if (!proposal) return f.current();
      const value = f.response(path.split('/').at(-1)!, proposal, state, 3); value.content.revision = 4;
      return value;
    }) as typeof api;
    const c = controller(f, request, { roomCurrent: () => roomCurrent });
    try {
      expect((await c.inverse(f.batch, 'undo', f.batch.operationId)).revision).toBe(3);
      if (roomCurrent) expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe('Peer summary after Undo');
      else expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { c.destroy(); f.doc.destroy(); }
  }
});
