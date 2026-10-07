import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, setDemoScreenCrop, restoreDemoScreenCrop, type DemoDraft, type DocumentCrop, type DemoScreenCropOperation } from '@ossie/shared';
import { runDraftSemanticHistory } from './draft-semantic-history-dispatch';
import { DraftSessionHistory } from './draft-session-history';
import { requireScreenshot } from './test-demo-screenshot';

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Captured', altText: 'Workspace', sourceUrl: null, click: { x: .25, y: .75 } }]).state);
  const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
  const screen = () => requireScreenshot((decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft).chapters[0]!.screens[0]!);
  let revision = 1;
  function save(crop: DocumentCrop | null) {
    const result = setDemoScreenCrop(doc, screen().id, screen(), crop, {});
    const operation: DemoScreenCropOperation = { operationId: crypto.randomUUID(), action: 'save', screenId: result.before.id, beforeDigest: 'a'.repeat(64), afterDigest: 'b'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision, history: result };
    history.confirmDemoScreenCrop(operation);
    return operation;
  }
  return { doc, actor, history, screen, save, nextRevision: () => ++revision, close() { history.destroy(); actor.destroy(); doc.destroy(); } };
}

test('Crop and Clear retain immutable source snapshots, latest Screen UUID and native chronology through Undo-all/Redo-all', async () => {
  const f = fixture(), original = structuredClone(f.screen());
  const map = (f.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(original.id)!;
  const containers = [map, map.get('title'), map.get('altText'), map.get('overlayOrder')];
  try {
    const a = f.save({x: .1, y: .2, width: .5, height: .6}), frozenA = structuredClone(a.history!);
    f.actor.edit({type: 'draft', field: 'summary'}, 'Own summary');
    const b = f.save(null), frozenB = structuredClone(b.history!);
    a.history!.after.crop!.x = .2;
    f.history.confirmDemoScreenCrop(b);
    expect(f.history.undo).toHaveLength(3);
    let latest = b.operationId, calls = 0;
    const run = (direction: 'undo' | 'redo') => {
      const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
      args[29] = async (entry, d, expected) => {
        calls++;
        expect(expected).toBe(latest);
        const frozen = entry.sourceOperationId === a.operationId ? frozenA : frozenB;
        expect({before: entry.before, after: entry.after}).toEqual(frozen);
        restoreDemoScreenCrop(f.doc, entry.screenId, d === 'undo' ? entry.after : entry.before, d === 'undo' ? entry.before : entry.after, {});
        latest = crypto.randomUUID();
        return { operationId: latest, action: d, screenId: entry.screenId, beforeDigest: 'c'.repeat(64), afterDigest: 'd'.repeat(64), sourceOperationId: entry.sourceOperationId, generation: 1, revision: f.nextRevision(), history: null };
      };
      return f.history.run(...args);
    };
    await run('undo'); expect(f.screen()).toEqual(frozenB.before);
    await run('undo'); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe(''); expect(calls).toBe(1);
    await run('undo'); expect(f.screen()).toEqual(original);
    await run('redo'); expect(f.screen()).toEqual(frozenA.after);
    await run('redo'); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe('Own summary'); expect(calls).toBe(3);
    await run('redo'); expect(f.screen()).toEqual(frozenB.after);
    expect(Object.hasOwn(f.screen(), 'crop')).toBe(false);
    expect([map, map.get('title'), map.get('altText'), map.get('overlayOrder')]).toEqual(containers);
    expect(f.history.undo).toHaveLength(3);
  } finally { f.close(); }
});

test('refused Crop inverse keeps its chronology and guard until explicit Skip', async () => {
  const f = fixture();
  try {
    f.save({x: .1, y: .1, width: .8, height: .8});
    const frozenEntry = structuredClone(f.history.undo[0]), before = Y.encodeStateAsUpdate(f.doc);
    const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected Document move'); }];
    args[29] = async () => { throw Error('A peer changed this Screen.'); };
    await expect(f.history.run(...args)).rejects.toThrow('peer changed');
    expect(f.history.undo).toEqual([frozenEntry]); expect(f.history.redo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before); expect(f.history.busy).toBe(false);
    expect(f.history.unavailable).toContain('peer changed');
    f.history.skip('undo'); expect(f.history.undo).toHaveLength(0);
  } finally { f.close(); }
});

test('only original Crop Save receipts enter bounded history, and replayed or older sources remain ignored after pruning', async () => {
  const f = fixture();
  try {
    const oldest = f.save({x: 0, y: 0, width: .5, height: 1});
    for (let i = 0; i < 100; i++) f.save(i % 2 ? {x: 0, y: 0, width: .5, height: 1} : null);
    expect(f.history.undo).toHaveLength(100);
    expect(f.history.undo.some(e => e.type === 'demoScreenCrop' && e.crop.sourceOperationId === oldest.operationId)).toBe(false);
    f.history.confirmDemoScreenCrop(oldest); expect(f.history.undo).toHaveLength(100);
    expect(() => f.history.confirmDemoScreenCrop({...oldest, operationId: crypto.randomUUID(), revision: f.nextRevision(), action: 'undo', sourceOperationId: oldest.operationId, history: null})).toThrow('original');
  } finally { f.close(); }
});

test('native history cannot reverse a Crop field outside semantic recovery', async () => {
  const f = fixture();
  try {
    // A retained native entry from a bypassing/older client must not own Crop.
    setDemoScreenCrop(f.doc, f.screen().id, f.screen(), {x: .1, y: .1, width: .8, height: .8}, f.actor.origin);
    f.actor.stopCapturing();
    expect(f.history.undo.at(-1)?.type).toBe('native');
    const before = Y.encodeStateAsUpdate(f.doc);
    await f.history.run('undo', async () => { throw Error('Unexpected Document move'); });
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    expect(f.history.undo).toHaveLength(1); expect(f.history.redo).toHaveLength(0);
    expect(f.history.unavailable).toContain('cannot be applied');
    f.history.skip('undo'); expect(f.history.undo).toHaveLength(0);
  } finally { f.close(); }
});


test('production semantic dispatch routes Crop Undo/Redo through the Crop family with the current own UUID', async () => {
  const f = fixture();
  try {
    const source = f.save({x: .1, y: .2, width: .5, height: .6}), frozen = structuredClone(source.history!);
    let latest = source.operationId, calls = 0;
    type Room = Parameters<typeof runDraftSemanticHistory>[0];
    const unexpected = async (): Promise<never> => { throw Error('Wrong semantic family dispatched'); };
    // Property access is deferred by production dispatch; touching any other
    // family during the actual Crop replay is a failure, rather than a noop.
    const room = new Proxy({} as Room, {
      get(_target, key) {
        if (key === 'history') return f.history;
        if (key !== 'demoScreenCrops') throw Error(`Wrong semantic family: ${String(key)}`);
        const controller: Room['demoScreenCrops'] = {inverse: async (entry, direction, expected) => {
          calls++;
          expect(expected).toBe(latest); expect(entry.sourceOperationId).toBe(source.operationId);
          expect({before: entry.before, after: entry.after}).toEqual(frozen);
          restoreDemoScreenCrop(f.doc, entry.screenId, direction === 'undo' ? entry.after : entry.before, direction === 'undo' ? entry.before : entry.after, {});
          latest = crypto.randomUUID();
          return {operationId: latest, action: direction, screenId: entry.screenId, beforeDigest: 'c'.repeat(64), afterDigest: 'd'.repeat(64), sourceOperationId: entry.sourceOperationId, generation: 1, revision: f.nextRevision(), history: null};
        }};
        return controller;
      },
    });
    await runDraftSemanticHistory(room, 'undo', unexpected, unexpected);
    expect(f.screen()).toEqual(frozen.before); expect(f.history.redo).toHaveLength(1);
    await runDraftSemanticHistory(room, 'redo', unexpected, unexpected);
    expect(f.screen()).toEqual(frozen.after); expect(f.history.undo).toHaveLength(1);
    expect(calls).toBe(2);
  } finally { f.close(); }
});
