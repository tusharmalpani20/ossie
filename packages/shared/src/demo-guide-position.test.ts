import { requireGuide } from './test-demo-guide';
import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { ActorDraftUndo, buildCaptureDraft, buildBlankDraft, createId, decodeDraft, editDraftGuidePoint, getDraftGuidePoint, createDemoChapter, deleteDemoChapter, deleteDemoScreen } from './index';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 800, height: 600, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== 'demo')
        throw Error();
    return { doc, chapterId: draft.chapters[0]!.id, screenId: draft.chapters[0]!.screens[0]!.id, guideId: requireGuide(draft.chapters[0]!.screens[0]!.overlays[0]!).id };
}
test('Guide point edits retain native identity, precise normalized values and unrelated payload', () => {
    const f = fixture();
    try {
        const point = getDraftGuidePoint(f.doc, f.guideId), before = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        expect(editDraftGuidePoint(f.doc, f.guideId, { x: 0, y: 1 }, {})).toBe(true);
        expect(getDraftGuidePoint(f.doc, f.guideId)).toBe(point);
        const after = decodeDraft(Y.encodeStateAsUpdate(f.doc));
        if (after.kind !== 'demo' || before.kind !== 'demo')
            throw Error();
        expect(requireGuide(after.chapters[0]!.screens[0]!.overlays[0]!).point).toEqual({ x: 0, y: 1 });
        requireGuide(after.chapters[0]!.screens[0]!.overlays[0]!).point = requireGuide(before.chapters[0]!.screens[0]!.overlays[0]!).point;
        expect(after).toEqual(before);
        const yId = point._map.get('y')!.id;
        editDraftGuidePoint(f.doc, f.guideId, { x: .123456789, y: 1 }, {});
        expect(point.get('x')).toBe(.123456789);
        expect(point._map.get('y')!.id).toEqual(yId);
        const bytes = Y.encodeStateAsUpdate(f.doc);
        expect(editDraftGuidePoint(f.doc, f.guideId, { x: .123456789, y: 1 }, {})).toBe(false);
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    }
    finally {
        f.doc.destroy();
    }
});
test('strict point editing rejects malformed coordinates or hidden/foreign targets before mutation', () => {
    const f = fixture();
    try {
        const before = Y.encodeStateAsUpdate(f.doc);
        for (const bad of [{ x: -.01, y: .5 }, { x: 1.01, y: .5 }, { x: NaN, y: .5 }, { x: .5, y: Infinity }, { x: '0.5', y: .5 }, { x: .5 }, { x: .5, y: .5, width: .2 }, [.5, .5], null])
            expect(() => editDraftGuidePoint(f.doc, f.guideId, bad as never, {})).toThrow();
        expect(() => editDraftGuidePoint(f.doc, createId(), { x: .2, y: .3 }, {})).toThrow();
        expect(() => editDraftGuidePoint(f.doc, f.guideId, { x: .2, y: .3 }, null as never)).toThrow();
        expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
        deleteDemoScreen(f.doc, f.screenId, { chapterId: f.chapterId, previousScreenId: null, nextScreenId: null }, {});
        expect(() => getDraftGuidePoint(f.doc, f.guideId)).toThrow();
    }
    finally {
        f.doc.destroy();
    }
    const hidden = fixture();
    try {
        const remaining = createId();
        createDemoChapter(hidden.doc, remaining, { title: 'Remaining' }, { previousChapterId: hidden.chapterId, nextChapterId: null }, {});
        deleteDemoChapter(hidden.doc, hidden.chapterId, { previousChapterId: null, nextChapterId: remaining }, {});
        expect(() => editDraftGuidePoint(hidden.doc, hidden.guideId, { x: .1, y: .1 }, {})).toThrow();
    }
    finally {
        hidden.doc.destroy();
    }
    const document = new Y.Doc();
    Y.applyUpdate(document, buildBlankDraft('document', 'Document', '').state);
    try {
        expect(() => getDraftGuidePoint(document, createId())).toThrow();
    }
    finally {
        document.destroy();
    }
});
test('actor point Undo and Redo preserve a peer coordinate without recreating the point map', () => {
    const f = fixture(), b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(f.doc));
    const undo = new ActorDraftUndo(f.doc);
    try {
        const point = getDraftGuidePoint(f.doc, f.guideId);
        undo.stopCapturing();
        editDraftGuidePoint(f.doc, f.guideId, { x: .25, y: .75 }, undo.origin);
        undo.stopCapturing();
        expect(undo.manager.undoStack).toHaveLength(1);
        Y.applyUpdate(b, Y.encodeStateAsUpdate(f.doc));
        editDraftGuidePoint(b, f.guideId, { x: .9, y: .75 }, {});
        Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(b), {});
        undo.undo();
        expect(point.toJSON()).toEqual({ x: .9, y: .5 });
        undo.redo();
        expect(point.toJSON()).toEqual({ x: .9, y: .75 });
        expect(getDraftGuidePoint(f.doc, f.guideId)).toBe(point);
    }
    finally {
        undo.destroy();
        f.doc.destroy();
        b.destroy();
    }
});
