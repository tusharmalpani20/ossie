import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, buildBlankDraft, createId, decodeDraft, demoScreenPlacement, createDemoChapter, createDemoScreen, removeDemoScreen, restoreDemoScreen, deleteDemoScreen, restoreDeletedDemoScreen, removeDemoChapter, restoreDemoChapter, moveDemoScreen, moveDemoChapter, type DemoDraft } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
for (const field of ['guide', 'title'] as const)
    test(`Captured ${field} native edit precedes adoption: Delete/Undo/native Undo/Redo/Delete preserves containers and managed flag`, async () => {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', 'Peer summary', [0, 1].map(i => ({ assetId: createId(), width: 800, height: 600, instruction: `Original ${i}`, altText: 'Image', sourceUrl: null, click: { x: .25, y: .75 } }))).state);
        const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft, screen = draft().chapters[0]!.screens[0]!, gap = demoScreenPlacement(draft(), screen.id), root = doc.getMap('draft'), map = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screen.id)!, guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(screen.overlays[0]!.id)!;
        const containers = () => [map, map.get('title'), map.get('altText'), map.get('overlayOrder'), guide, guide.get('title'), guide.get('accessibleText'), guide.get('point'), guide.get('destination')], before = containers(), actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }), original = crypto.randomUUID();
        let latest = original, revision = 2;
        const label = () => field === 'guide' ? (guide.get('accessibleText') as Y.Text).toString() : (map.get('title') as Y.Text).toString(), old = label();
        try {
            expect(map.has('deleted')).toBe(false);
            actor.edit(field === 'guide' ? { type: 'guide', id: screen.overlays[0]!.id, field: 'accessibleText' } : { type: 'screen', id: screen.id, field: 'title' }, 'Own edit');
            actor.stopCapturing();
            deleteDemoScreen(doc, screen.id, gap, {});
            history.confirmDemoScreen({ operationId: original, action: 'delete', screenId: screen.id, placement: gap, screenDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision });
            expect(history.undo).toHaveLength(2);
            const run = (direction: 'undo' | 'redo') => { const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }]; args[15] = async (e, d, guard) => { expect(guard).toBe(latest); expect(e.action).toBe('delete'); expect(e.sourceOperationId).toBe(original); if (d === 'undo')
                restoreDeletedDemoScreen(doc, e.screenId, e.placement, {});
            else
                deleteDemoScreen(doc, e.screenId, e.placement, {}); latest = crypto.randomUUID(); return { ...e, operationId: latest, action: d === 'undo' ? 'restore' : 'remove', revision: ++revision }; }; return history.run(...args); };
            await run('undo');
            expect(map.get('deleted')).toBe(false);
            expect(label()).toBe('Own edit');
            await run('undo');
            expect(label()).toBe(old);
            expect(map.get('deleted')).toBe(false);
            expect(history.unavailable).toBe('');
            await run('redo');
            expect(label()).toBe('Own edit');
            await run('redo');
            expect(map.get('deleted')).toBe(true);
            expect(history.undo).toHaveLength(2);
            expect(containers()).toEqual(before);
            expect(draft().summary).toBe('Peer summary');
        }
        finally {
            history.destroy();
            actor.destroy();
            doc.destroy();
        }
    });
test('Library create/native/Screen move/Chapter move/delete mixed Undo-all Redo-all keeps original orientation and separate latest UUIDs', async () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft, base = draft().chapters[0]!.id, chapterId = createId(), screenId = createId(), actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { });
    const chapterGap = { previousChapterId: base, nextChapterId: null }, chapterTo = { previousChapterId: null, nextChapterId: base }, screenGap = { chapterId, previousScreenId: null, nextScreenId: null }, screenTo = { chapterId: base, previousScreenId: null, nextScreenId: null };
    const chapterSource = crypto.randomUUID(), screenSource = crypto.randomUUID(), screenMoveSource = crypto.randomUUID(), chapterMoveSource = crypto.randomUUID(), deleteSource = crypto.randomUUID();
    let latestChapter = chapterSource, latestLifecycle = deleteSource, latestScreenMove = screenMoveSource, latestChapterMove = chapterMoveSource, revision = 1;
    try {
        createDemoChapter(doc, chapterId, { title: 'Chapter' }, chapterGap, {});
        history.confirmDemoChapter({ operationId: chapterSource, action: 'create', chapterId, placement: chapterGap, chapterDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 800, 600, screenGap, {});
        history.confirmDemoScreen({ operationId: screenSource, action: 'create', screenId, placement: screenGap, screenDigest: 'b'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        actor.edit({ type: 'screen', id: screenId, field: 'title' }, 'Own Screen');
        actor.stopCapturing();
        moveDemoScreen(doc, { screenId, from: screenGap, to: screenTo }, {});
        history.confirmDemoScreenMove({ operationId: screenMoveSource, action: 'move', screenId, from: screenGap, to: screenTo, screenDigest: 'c'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        moveDemoChapter(doc, { chapterId, from: chapterGap, to: chapterTo }, {});
        history.confirmDemoChapterMove({ operationId: chapterMoveSource, action: 'move', chapterId, from: chapterGap, to: chapterTo, chapterDigest: 'd'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        deleteDemoScreen(doc, screenId, screenTo, {});
        history.confirmDemoScreen({ operationId: deleteSource, action: 'delete', screenId, placement: screenTo, screenDigest: 'e'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        history.confirmDemoScreen({ operationId: deleteSource, action: 'delete', screenId, placement: screenTo, screenDigest: 'e'.repeat(64), sourceOperationId: null, generation: 1, revision });
        const root = doc.getMap('draft'), chapter = (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(chapterId)!, screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
        const containers = () => [chapter, chapter.get('title'), chapter.get('screenOrder'), screen, screen.get('title'), screen.get('altText'), screen.get('overlayOrder')], before = containers();
        doc.transact(() => (root.get('summary') as Y.Text).insert(0, 'Peer summary'), {});
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error(); }];
            args[15] = async (e, d, latest) => { expect(latest).toBe(latestLifecycle); expect(e.sourceOperationId).toBe(e.action === 'delete' ? deleteSource : screenSource); const action = (d === 'undo') !== (e.action === 'delete') ? 'remove' : 'restore'; if (e.action === 'delete') {
                if (action === 'restore')
                    restoreDeletedDemoScreen(doc, screenId, e.placement, {});
                else
                    deleteDemoScreen(doc, screenId, e.placement, {});
            }
            else {
                if (action === 'restore')
                    restoreDemoScreen(doc, screenId, e.placement, {});
                else
                    removeDemoScreen(doc, screenId, e.placement, {});
            } latestLifecycle = crypto.randomUUID(); return { ...e, operationId: latestLifecycle, action, revision: ++revision }; };
            args[16] = async (e, d, latest) => { expect(latest).toBe(latestChapter); if (d === 'undo')
                removeDemoChapter(doc, chapterId, e.placement, {});
            else
                restoreDemoChapter(doc, chapterId, e.placement, {}); latestChapter = crypto.randomUUID(); return { ...e, operationId: latestChapter, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[17] = async (e, d, latest) => { expect(latest).toBe(latestScreenMove); expect(e.sourceOperationId).toBe(screenMoveSource); moveDemoScreen(doc, { screenId, from: d === 'undo' ? e.to : e.from, to: d === 'undo' ? e.from : e.to }, {}); latestScreenMove = crypto.randomUUID(); return { ...e, operationId: latestScreenMove, action: d, revision: ++revision }; };
            args[18] = async (e, d, latest) => { expect(latest).toBe(latestChapterMove); expect(e.sourceOperationId).toBe(chapterMoveSource); moveDemoChapter(doc, { chapterId, from: d === 'undo' ? e.to : e.from, to: d === 'undo' ? e.from : e.to }, {}); latestChapterMove = crypto.randomUUID(); return { ...e, operationId: latestChapterMove, action: d, revision: ++revision }; };
            return history.run(...args);
        };
        expect(history.undo).toHaveLength(6);
        for (let i = 0; i < 6; i++)
            await run('undo');
        expect(history.undo).toHaveLength(0);
        expect(draft().chapters).toHaveLength(1);
        for (let i = 0; i < 6; i++)
            await run('redo');
        expect(history.redo).toHaveLength(0);
        expect(screen.get('deleted')).toBe(true);
        expect((screen.get('title') as Y.Text).toString()).toBe('Own Screen');
        expect(containers()).toEqual(before);
        expect(draft().summary).toBe('Peer summary');
        expect(history.unavailable).toBe('');
    }
    finally {
        history.destroy();
        actor.destroy();
        doc.destroy();
    }
});
