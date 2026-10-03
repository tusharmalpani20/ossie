import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId } from '@ossie/shared';
import { DraftSessionHistory } from './draft-session-history';
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state); const actor = new ActorDraftUndo(doc), history = new DraftSessionHistory(actor, () => { }); return { doc, actor, history }; }
function receipt(revision = 2) { return { operationId: crypto.randomUUID(), action: 'move' as const, chapterId: createId(), from: { previousChapterId: createId(), nextChapterId: null }, to: { previousChapterId: null, nextChapterId: createId() }, chapterDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision }; }
test('Chapter move keeps immutable source orientation, deduplicates and bounds own chronology', async () => {
    const { doc, actor, history } = fixture();
    try {
        const r = receipt(), copy = structuredClone(r);
        history.confirmDemoChapterMove(r);
        history.confirmDemoChapterMove(r);
        r.from.previousChapterId = createId();
        expect(history.undo).toHaveLength(1);
        const e = history.undo[0];
        if (e?.type !== 'demoChapterMove')
            throw Error('Expected Chapter move');
        expect(e.move.from).toEqual(copy.from);
        expect(e.move.sourceOperationId).toBe(copy.operationId);
        for (let i = 3; i < 106; i++)
            history.confirmDemoChapterMove(receipt(i));
        expect(history.undo).toHaveLength(100);
        const args: Parameters<DraftSessionHistory['run']> = ['undo', async () => { throw Error('Unexpected'); }];
        args[18] = async () => { throw Error('Foreign move conflict'); };
        await expect(history.run(...args)).rejects.toThrow('Foreign move conflict');
        expect(history.unavailable).toContain('Foreign move conflict');
        history.skip('undo');
        expect(history.undo).toHaveLength(99);
    }
    finally {
        history.destroy();
        actor.destroy();
        doc.destroy();
    }
});
import { createDemoChapter, createDemoScreen, removeDemoChapter, restoreDemoChapter, removeDemoScreen, restoreDemoScreen, moveDemoScreen, moveDemoChapter, decodeDraft, type DemoDraft } from '@ossie/shared';
test('Real Chapter creation, Screen creation, native labels and both move families Undo-all/Redo-all retain native containers', async () => {
    const { doc, actor, history: h } = fixture(), draft = () => decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft;
    const base = draft().chapters[0]!.id, chapterId = createId(), screenId = createId();
    const chapterGap = { previousChapterId: base, nextChapterId: null }, chapterTo = { previousChapterId: null, nextChapterId: base }, screenGap = { chapterId, previousScreenId: null, nextScreenId: null }, screenTo = { chapterId: base, previousScreenId: null, nextScreenId: null };
    let revision = 1;
    const chapterSource = crypto.randomUUID(), screenSource = crypto.randomUUID(), screenMoveSource = crypto.randomUUID(), chapterMoveSource = crypto.randomUUID();
    let latestChapter = chapterSource, latestScreen = screenSource, latestScreenMove = screenMoveSource, latestChapterMove = chapterMoveSource;
    try {
        createDemoChapter(doc, chapterId, { title: 'Chapter' }, chapterGap, {});
        h.confirmDemoChapter({ operationId: chapterSource, action: 'create', chapterId, placement: chapterGap, chapterDigest: 'a'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        createDemoScreen(doc, screenId, { assetId: createId(), title: 'Screen', altText: 'Image' }, 800, 600, screenGap, {});
        h.confirmDemoScreen({ operationId: screenSource, action: 'create', screenId, placement: screenGap, screenDigest: 'b'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        actor.edit({ type: 'screen', id: screenId, field: 'title' }, 'Own Screen');
        actor.stopCapturing();
        moveDemoScreen(doc, { screenId, from: screenGap, to: screenTo }, {});
        h.confirmDemoScreenMove({ operationId: screenMoveSource, action: 'move', screenId, from: screenGap, to: screenTo, screenDigest: 'c'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        actor.edit({ type: 'chapter', id: chapterId, field: 'title' }, 'Own Chapter');
        actor.stopCapturing();
        moveDemoChapter(doc, { chapterId, from: chapterGap, to: chapterTo }, {});
        h.confirmDemoChapterMove({ operationId: chapterMoveSource, action: 'move', chapterId, from: chapterGap, to: chapterTo, chapterDigest: 'd'.repeat(64), sourceOperationId: null, generation: 1, revision: ++revision });
        const root = doc.getMap('draft'), chapter = (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(chapterId)!, screen = (root.get('screens') as Y.Map<Y.Map<unknown>>).get(screenId)!;
        const containers = () => [chapter, chapter.get('title'), chapter.get('screenOrder'), screen, screen.get('title'), screen.get('altText'), screen.get('overlayOrder')], identities = containers();
        doc.transact(() => { (root.get('summary') as Y.Text).insert(0, 'Peer summary'); }, {});
        const run = (direction: 'undo' | 'redo') => {
            const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error('Unexpected Document move'); }];
            args[15] = async (e, d, latest) => { expect(latest).toBe(latestScreen); expect(e.sourceOperationId).toBe(screenSource); if (d === 'undo')
                removeDemoScreen(doc, screenId, e.placement, {});
            else
                restoreDemoScreen(doc, screenId, e.placement, {}); latestScreen = crypto.randomUUID(); return { ...e, operationId: latestScreen, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[16] = async (e, d, latest) => { expect(latest).toBe(latestChapter); expect(e.sourceOperationId).toBe(chapterSource); if (d === 'undo')
                removeDemoChapter(doc, chapterId, e.placement, {});
            else
                restoreDemoChapter(doc, chapterId, e.placement, {}); latestChapter = crypto.randomUUID(); return { ...e, operationId: latestChapter, action: d === 'undo' ? 'remove' : 'restore', revision: ++revision }; };
            args[17] = async (e, d, latest) => { expect(latest).toBe(latestScreenMove); expect(e.sourceOperationId).toBe(screenMoveSource); moveDemoScreen(doc, { screenId, from: d === 'undo' ? e.to : e.from, to: d === 'undo' ? e.from : e.to }, {}); latestScreenMove = crypto.randomUUID(); return { ...e, operationId: latestScreenMove, action: d, revision: ++revision }; };
            args[18] = async (e, d, latest) => { expect(latest).toBe(latestChapterMove); expect(e.sourceOperationId).toBe(chapterMoveSource); expect(e.from).toEqual(chapterGap); expect(e.to).toEqual(chapterTo); expect(e.action).toBe('move'); moveDemoChapter(doc, { chapterId, from: d === 'undo' ? e.to : e.from, to: d === 'undo' ? e.from : e.to }, {}); latestChapterMove = crypto.randomUUID(); return { ...e, operationId: latestChapterMove, action: d, revision: ++revision }; };
            return h.run(...args);
        };
        expect(h.undo).toHaveLength(6);
        for (let i = 0; i < 6; i++)
            await run('undo');
        expect(h.undo).toHaveLength(0);
        expect(draft().chapters).toHaveLength(1);
        for (let i = 0; i < 6; i++)
            await run('redo');
        expect(h.redo).toHaveLength(0);
        expect(draft().chapters.map(c => c.id)).toEqual([chapterId, base]);
        expect(draft().chapters[1]!.screens[0]!.title).toBe('Own Screen');
        expect(draft().chapters[0]!.title).toBe('Own Chapter');
        expect(containers()).toEqual(identities);
        expect(draft().summary).toBe('Peer summary');
        expect(h.unavailable).toBe('');
    }
    finally {
        h.destroy();
        actor.destroy();
        doc.destroy();
    }
});
test('Repeated original own Chapter moves advance only latest move UUID while retaining each source orientation', async () => {
    const { doc, actor, history: h } = fixture();
    const id = createId(), a = receipt(2), b = receipt(3);
    a.chapterId = id;
    b.chapterId = id;
    h.confirmDemoChapterMove(a);
    h.confirmDemoChapterMove(b);
    let latest = b.operationId, revision = 3;
    const sources: string[] = [], run = (direction: 'undo' | 'redo') => { const args: Parameters<DraftSessionHistory['run']> = [direction, async () => { throw Error(); }]; args[18] = async (e, d, current) => { expect(current).toBe(latest); const original = e.sourceOperationId === a.operationId ? a : b; expect(e.action).toBe('move'); expect(e.from).toEqual(original.from); expect(e.to).toEqual(original.to); sources.push(e.sourceOperationId); latest = crypto.randomUUID(); return { ...e, action: d, operationId: latest, revision: ++revision }; }; return h.run(...args); };
    try {
        await run('undo');
        await run('undo');
        await run('redo');
        await run('redo');
        expect(sources).toEqual([b.operationId, a.operationId, a.operationId, b.operationId]);
        expect(h.undo).toHaveLength(2);
    }
    finally {
        h.destroy();
        actor.destroy();
        doc.destroy();
    }
});
