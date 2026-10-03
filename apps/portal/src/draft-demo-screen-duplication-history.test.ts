import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, duplicateDemoScreen, deleteDemoScreen, restoreDeletedDemoScreen, editDraftLabel, type DemoDraft, type DemoScreenOperation } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
import type { DemoScreenHistory } from './draft-demo-screen-controller';
function fixture() {
    const doc = new Y.Doc({ gc: false });
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Source Guide', altText: 'Original screenshot', sourceUrl: null, click: { x: .2, y: .7 } }]).state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const source = draft().chapters[0]!.screens[0]!, id = createId(), guideIds = source.overlays.map(() => createId());
    const placement = { chapterId: draft().chapters[0]!.id, previousScreenId: source.id, nextScreenId: null };
    const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => {});
    const copied = duplicateDemoScreen(doc, id, source.id, guideIds, placement, {});
    const operation = {
        operationId: crypto.randomUUID(), action: 'duplicate', screenId: id, placement,
        screenDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision: 2,
        duplicateSource: { screenId: source.id, screenDigest: 'b'.repeat(64), guideIds },
    } as DemoScreenOperation;
    const destroy = () => { history.destroy(); actor.destroy(); doc.destroy(); };
    return { doc, draft, source, copied, id, actor, history, operation, destroy };
}
type Replay = (entry: DemoScreenHistory, direction: 'undo' | 'redo', latest: string) => Promise<DemoScreenOperation>;
function run(history: DraftSessionHistory, direction: 'undo' | 'redo', replay: Replay) {
    const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
    args[15] = replay;
    return history.run(...args);
}
test('duplicate original enters history once with immutable cloned source metadata and placement', () => {
    const f = fixture();
    try {
        const expected = structuredClone(f.operation);
        f.history.confirmDemoScreen(f.operation); f.history.confirmDemoScreen(f.operation);
        expect(f.history.undo).toHaveLength(1); expect(f.history.undo[0]!.type).toBe('demoScreen');
        f.operation.placement.chapterId = createId(); f.operation.duplicateSource!.guideIds[0] = createId(); f.operation.duplicateSource!.screenDigest = 'c'.repeat(64);
        const entry = f.history.undo[0]!;
        if (entry.type !== 'demoScreen') throw Error('Missing Screen history');
        expect(entry.screen).toEqual({ ...expected, sourceOperationId: expected.operationId });
        expect(() => f.history.confirmDemoScreen({ ...expected, operationId: crypto.randomUUID(), sourceOperationId: expected.operationId, revision: 3 })).toThrow();
        expect(f.history.undo).toHaveLength(1);
    } finally { f.destroy(); }
});
test('duplicate inverse chronology restores the same retained copy after source edits and preserves independent native/peer edits', async () => {
    const f = fixture();
    try {
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own summary before duplicate'); f.actor.stopCapturing();
        f.history.confirmDemoScreen(f.operation);
        f.actor.edit({ type: 'screen', id: f.id, field: 'title' }, 'Own copied title'); f.actor.stopCapturing();
        editDraftLabel(f.doc, { type: 'screen', id: f.source.id, field: 'title' }, 'Peer source changed', {});
        editDraftLabel(f.doc, { type: 'draft', field: 'title' }, 'Peer Demo title', {});
        const root = f.doc.getMap('draft'), map = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.id)!, guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(f.copied.screen.overlays[0]!.id)!;
        const parts = [map, guide].flatMap(record => [...record].filter(([, value]) => value instanceof Y.AbstractType).map(([field, value]) => ({ record, field, value })));
        const sourceMetadata = structuredClone(f.operation.duplicateSource), calls: string[] = [];
        let latest = f.operation.operationId, revision = 3;
        const replay: Replay = async (entry, direction, guard) => {
            expect(entry.action).toBe('duplicate'); expect(entry.sourceOperationId).toBe(f.operation.operationId); expect(entry.duplicateSource).toEqual(sourceMetadata); expect(guard).toBe(latest);
            expect(entry.screenDigest).toBe(f.operation.screenDigest);
            calls.push(direction);
            if (direction === 'undo') deleteDemoScreen(f.doc, entry.screenId, entry.placement, {});
            else restoreDeletedDemoScreen(f.doc, entry.screenId, entry.placement, {});
            latest = crypto.randomUUID();
            return { operationId: latest, action: direction === 'undo' ? 'remove' : 'restore', screenId: entry.screenId, placement: entry.placement, screenDigest: entry.screenDigest, sourceOperationId: entry.sourceOperationId, generation: entry.generation, revision: ++revision };
        };
        expect(f.history.undo.map(entry => entry.type)).toEqual(['native', 'demoScreen', 'native']);
        await run(f.history, 'undo', replay); expect(calls).toEqual([]);
        await run(f.history, 'undo', replay); expect(calls).toEqual(['undo']); expect(map.get('deleted')).toBe(true); expect(f.draft().summary).toBe('Own summary before duplicate');
        await run(f.history, 'redo', replay); await run(f.history, 'redo', replay);
        expect(calls).toEqual(['undo', 'redo']);
        expect(f.draft().chapters[0]!.screens[1]!).toEqual({ ...f.copied.screen, title: 'Own copied title' });
        expect(f.draft().chapters[0]!.screens[0]!.title).toBe('Peer source changed'); expect(f.draft().title).toBe('Peer Demo title');
        expect(f.draft().summary).toBe('Own summary before duplicate');
        for (const part of parts) expect(part.record.get(part.field)).toBe(part.value);
        const entry = f.history.undo.find(entry => entry.type === 'demoScreen');
        if (!entry || entry.type !== 'demoScreen') throw Error('Missing duplicate');
        expect(entry.screen.action).toBe('duplicate'); expect(entry.screen.operationId).toBe(latest); expect(entry.screen.duplicateSource).toEqual(sourceMetadata);
    } finally { f.destroy(); }
});
test('conflicted duplicate remains in history until explicit Skip, which releases older native Undo', async () => {
    const f = fixture();
    try {
        f.actor.edit({ type: 'draft', field: 'summary' }, 'Own introduction'); f.actor.stopCapturing();
        f.history.confirmDemoScreen(f.operation);
        const before = Y.encodeStateAsUpdate(f.doc); let attempts = 0;
        const conflict: Replay = async (entry, direction, latest) => {
            attempts++; expect(entry.action).toBe('duplicate'); expect(direction).toBe('undo'); expect(latest).toBe(f.operation.operationId);
            throw Error('A collaborator changed the retained copied Screen.');
        };
        await expect(run(f.history, 'undo', conflict)).rejects.toThrow('collaborator'); await expect(run(f.history, 'undo', conflict)).rejects.toThrow('collaborator');
        expect(attempts).toBe(2); expect(f.history.undo).toHaveLength(2); expect(f.history.redo).toHaveLength(0);
        expect(f.history.unavailable).toContain('remains'); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        f.history.skip('undo'); expect(f.history.undo).toHaveLength(1);
        await run(f.history, 'undo', conflict); expect(attempts).toBe(2); expect(f.draft().summary).toBe(''); expect(f.draft().chapters[0]!.screens).toHaveLength(2);
    } finally { f.destroy(); }
});
