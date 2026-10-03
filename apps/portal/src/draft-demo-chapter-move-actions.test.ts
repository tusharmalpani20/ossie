import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildBlankDraft, createId, type DemoChapter, type DemoScreen } from '@ossie/shared';
import { api } from './api';
import { DraftSessionHistory } from './draft-session-history';
import { DraftDemoChapterMoveController } from './draft-demo-chapter-move-controller';
import { DraftDemoScreenMoveController } from './draft-demo-screen-move-controller';
import { createDraftDemoChapterMoveActions } from './draft-demo-chapter-move-actions';
import { createDraftDemoScreenMoveActions } from './draft-demo-screen-move-actions';
test('Real Chapter and Screen ordering facades serialize pending and unknown work both ways', async () => {
    for (const status of ['pending', 'unknown'] as const) {
        const doc = new Y.Doc();
        Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
        const undo = new ActorDraftUndo(doc), history = new DraftSessionHistory(undo, () => { });
        let requests = 0;
        const request = (async () => { requests++; throw Error('Unexpected network'); }) as typeof api;
        const common = [createId(), 1, doc, {} as never, () => { }, async () => { }, () => true, async () => { }, request] as const;
        const demoChapterMoves = new DraftDemoChapterMoveController(...common), demoScreenMoves = new DraftDemoScreenMoveController(...common);
        const room = { denied: false, stale: false, undo, history, demoChapterMoves, demoScreenMoves };
        const chapterActions = createDraftDemoChapterMoveActions(() => room), screenActions = createDraftDemoScreenMoveActions(() => room);
        const chapter: DemoChapter = { id: createId(), title: 'Chapter', screens: [] }, gap = { previousChapterId: null, nextChapterId: null };
        const screen: DemoScreen = { id: createId(), title: 'Screen', assetId: createId(), altText: 'Image', width: 800, height: 600, fit: 'contain', overlays: [] }, screenGap = { chapterId: chapter.id, previousScreenId: null, nextScreenId: null };
        try {
            demoChapterMoves.view[status] = true;
            await expect(screenActions.reviewDemoScreenMove(screen.id, screenGap)).rejects.toThrow('Resolve');
            await expect(screenActions.moveDemoScreen(screen, screenGap, screenGap, 1)).rejects.toThrow('Resolve');
            demoChapterMoves.view[status] = false;
            demoScreenMoves.view[status] = true;
            await expect(chapterActions.reviewDemoChapterMove(chapter.id, gap)).rejects.toThrow('Resolve');
            await expect(chapterActions.moveDemoChapter(chapter, gap, gap, 1)).rejects.toThrow('Resolve');
            expect(requests).toBe(0);
        }
        finally {
            demoChapterMoves.destroy();
            demoScreenMoves.destroy();
            history.destroy();
            undo.destroy();
            doc.destroy();
        }
    }
});
