import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, decodeDraft, createId, prepareDocumentCaptureInsertion,
  prepareDemoCaptureInsertion, prepareCaptureBatchInverse, validateCaptureBatchSource, type CaptureBatchSource, type CaptureBatchOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';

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
function run(history: DraftSessionHistory, direction: 'undo' | 'redo', apply: NonNullable<Parameters<DraftSessionHistory['run']>[28]>) {
  const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected move'); }];
  args[28] = apply; return history.run(...args);
}
for (const kind of ['document', 'demo'] as const) test(`${kind}: asynchronous batch confirmation preserves one chronological action and native edits around it`, async () => {
  const f = fixture(kind);
  try {
    f.actor.edit({ type: 'draft', field: 'title' }, 'Before capture');
    Y.applyUpdate(f.doc, f.state, {});
    expect(f.history.reserveCaptureBatch(f.notice)).toBe(true);
    f.actor.edit({ type: 'draft', field: 'summary' }, 'After capture'); f.actor.stopCapturing();
    expect(f.history.undo.map(entry => entry.type)).toEqual(['native', 'captureBatch', 'native']);
    expect(f.history.reserveCaptureBatch(f.notice)).toBe(false);
    f.history.confirmCaptureBatch(f.source); f.source.units[0]!.title = 'Caller mutation';
    let latest = f.notice.operationId, revision = 3, calls = 0;
    const apply: NonNullable<Parameters<DraftSessionHistory['run']>[28]> = async (source, direction, expected) => {
      expect(expected).toBe(latest); expect(source.units[0]!.title).toBe('First'); calls++;
      const action = direction === 'undo' ? 'remove' : 'restore';
      const prepared = prepareCaptureBatchInverse(Y.encodeStateAsUpdate(f.doc), source, action);
      Y.applyUpdate(f.doc, prepared.state, {});
      const operation: CaptureBatchOperation = { operationId: crypto.randomUUID(), generation: 1, action, sourceOperationId: source.operationId,
        expectedOperationId: expected, revision: revision++ }; latest = operation.operationId; return operation;
    };
    await run(f.history, 'undo', apply); expect(calls).toBe(0); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe('');
    await run(f.history, 'undo', apply); expect(calls).toBe(1); expect(f.history.undo.map(entry => entry.type)).toEqual(['native']);
    await run(f.history, 'redo', apply); expect(calls).toBe(2);
    await run(f.history, 'redo', apply); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe('After capture');
    expect(f.history.undo.map(entry => entry.type)).toEqual(['native', 'captureBatch', 'native']);
  } finally { f.close(); }
});

test('unconfirmed batch stays explicitly unavailable; malformed confirmation cannot replace it', async () => {
  const f = fixture('document');
  try {
    f.history.reserveCaptureBatch(f.notice);
    await expect(run(f.history, 'undo', async () => { throw Error('Must not dispatch'); })).rejects.toThrow('receipt');
    expect(f.history.undo).toHaveLength(1); expect(f.history.unavailable).toContain('remains in history');
    expect(() => f.history.confirmCaptureBatch({ ...f.source, contentId: createId() })).toThrow();
    f.history.skip('undo'); expect(f.history.undo).toHaveLength(0);
    expect(f.history.reserveCaptureBatch(f.notice)).toBe(false);
  } finally { f.close(); }
});

for (const direction of ['undo', 'redo'] as const) test(`a new capture during pending ${direction} keeps its own position and clears older Redo`, async () => {
  const f = fixture('document');
  try {
    f.history.reserveCaptureBatch(f.notice); f.history.confirmCaptureBatch(f.source);
    let revision = 3;
    const receipt = (source: CaptureBatchSource, action: 'remove' | 'restore', latest: string) => ({ operationId: crypto.randomUUID(),
      generation: 1, action, sourceOperationId: source.operationId, expectedOperationId: latest, revision: revision++ });
    if (direction === 'redo') await run(f.history, 'undo', async (source, _direction, latest) => receipt(source, 'remove', latest));
    let release!: () => void, entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; });
    const pending = run(f.history, direction, async (source, _direction, latest) => {
      entered(); await new Promise<void>(resolve => { release = resolve; });
      return receipt(source, direction === 'undo' ? 'remove' : 'restore', latest);
    });
    await ready;
    const later = { ...f.notice, operationId: crypto.randomUUID(), revision: 9 };
    expect(f.history.reserveCaptureBatch(later)).toBe(true);
    release(); await pending;
    expect(f.history.redo).toHaveLength(0);
    const expected = direction === 'undo' ? [later.operationId] : [f.notice.operationId, later.operationId];
    expect(f.history.undo.map(entry => entry.type === 'captureBatch' ? entry.batch.notice.operationId : 'native')).toEqual(expected);
  } finally { f.close(); }
});

test('capture receipt metadata remains bounded and late confirmation cannot resurrect evicted entries', () => {
  const f = fixture('demo');
  try {
    for (let index = 0; index < 110; index++)
      f.history.reserveCaptureBatch({ ...f.notice, operationId: crypto.randomUUID(), revision: index + 2 });
    expect(f.history.undo).toHaveLength(100);
    expect(f.history.reserveCaptureBatch(f.notice)).toBe(false);
    f.history.confirmCaptureBatch(f.source);
    expect(f.history.undo).toHaveLength(100);
    const newest = f.history.undo.at(-1)!;
    expect(newest.type === 'captureBatch' && newest.batch.source === null).toBe(true);
  } finally { f.close(); }
});

test('mismatched inverse receipt retains the original batch and latest guard until explicit Skip', async () => {
  const f = fixture('document');
  try {
    f.history.reserveCaptureBatch(f.notice); f.history.confirmCaptureBatch(f.source);
    await expect(run(f.history, 'undo', async source => ({ operationId: crypto.randomUUID(), generation: 1, action: 'remove',
      sourceOperationId: source.operationId, expectedOperationId: crypto.randomUUID(), revision: 3 }))).rejects.toThrow('receipt');
    expect(f.history.undo).toHaveLength(1); expect(f.history.redo).toHaveLength(0);
    const entry = f.history.undo[0]!;
    expect(entry.type === 'captureBatch' && entry.batch.latestOperationId).toBe(f.notice.operationId);
    f.history.skip('undo'); expect(f.history.undo).toHaveLength(0);
  } finally { f.close(); }
});

test('pending Redo plus a full new capture history keeps the 100-action limit', async () => {
  const f = fixture('document');
  try {
    f.history.reserveCaptureBatch(f.notice); f.history.confirmCaptureBatch(f.source);
    await run(f.history, 'undo', async source => ({ operationId: crypto.randomUUID(), generation: 1, action: 'remove',
      sourceOperationId: source.operationId, expectedOperationId: source.operationId, revision: 3 }));
    let release!: () => void, entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; });
    const pending = run(f.history, 'redo', async (source, _direction, latest) => {
      entered(); await new Promise<void>(resolve => { release = resolve; });
      return { operationId: crypto.randomUUID(), generation: 1, action: 'restore', sourceOperationId: source.operationId,
        expectedOperationId: latest, revision: 4 };
    });
    await ready;
    for (let index = 0; index < 100; index++) f.history.reserveCaptureBatch({ ...f.notice, operationId: crypto.randomUUID(), revision: index + 5 });
    release(); await pending;
    expect(f.history.undo).toHaveLength(100); expect(f.history.redo).toHaveLength(0);
  } finally { f.close(); }
});

test('failure of an earlier pending Undo cannot offer Skip for a newer capture entry', async () => {
  const f = fixture('document');
  try {
    f.history.reserveCaptureBatch(f.notice); f.history.confirmCaptureBatch(f.source);
    let release!: () => void, entered!: () => void;
    const ready = new Promise<void>(resolve => { entered = resolve; });
    const pending = run(f.history, 'undo', async () => {
      entered(); await new Promise<void>(resolve => { release = resolve; }); throw Error('Earlier batch has a peer conflict');
    });
    const rejected = pending.catch(reason => reason); await ready;
    const later = { ...f.notice, operationId: crypto.randomUUID(), revision: 9 };
    f.history.reserveCaptureBatch(later); release(); expect((await rejected).message).toContain('peer conflict');
    expect(f.history.unavailable).toBe(''); f.history.skip('undo');
    expect(f.history.undo).toHaveLength(2);
  } finally { f.close(); }
});
