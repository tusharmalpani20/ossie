import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoGuide, removeDemoGuide, createDemoChapter, deleteDemoChapter, deleteDemoScreen, editDraftGuideAppearance } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';
import { supportedCollaborationChange, collaborationChanges } from './collaboration-differences';
import { changedManagedDemoGuides } from './collaboration-demo-guide-causality';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
import { changedDemoGuideDestinations } from './collaboration-demo-destination-causality';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Captured', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const first = collaborationScratch(Y.encodeStateAsUpdate(doc));
    if (first.draft.kind !== 'demo') throw Error();
    const chapter = first.draft.chapters[0]!, screen = chapter.screens[0]!, id = createId(), gap = { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null };
    createDemoGuide(doc, id, { title: 'New', accessibleText: 'Target', point: { x: .2, y: .3 }, destination: { type: 'finish' } }, gap, {});
    const root = doc.getMap('draft');
    (root.get('chapters') as Y.Map<Y.Map<unknown>>).get(chapter.id)!.set('deleted', false);
    return { doc, id, gap, chapter, screen, map: (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!, saved: () => collaborationScratch(Y.encodeStateAsUpdate(doc)) };
}
test('native appearance is supported and truthfully counted without changing older default summaries or destination history', () => {
    const f = fixture();
    try {
        const before = f.saved();
        expect(collaborationChanges(before.draft, before.draft)).not.toHaveProperty('guideAppearances');
        editDraftGuideAppearance(f.doc, f.id, { placement: 'top', pointerVisible: false }, {});
        const after = f.saved();
        expect(() => assertRawDraftRecords(before, after)).not.toThrow();
        expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
        expect(collaborationChanges(before.draft, after.draft)).toMatchObject({ guideAppearances: 1, guidePositions: 0, guideLabels: 0, bodies: 0 });
        expect(changedDemoGuideDestinations(before, after)).toEqual([]);
    } finally { f.doc.destroy(); }
});
test.each(['placement', 'pointer'])('equal-canonical %s set/delete ownership fences full Guide, Screen and Chapter', kind => {
    const f = fixture();
    try {
        const before = f.saved();
        f.doc.transact(() => { const key = kind === 'placement' ? 'bubblePlacement' : 'pointerVisible'; f.map.set(key, kind === 'placement' ? 'left' : false); f.map.delete(key); });
        const after = f.saved();
        expect(after.draft).toEqual(before.draft);
        expect(() => assertRawDraftRecords(before, after)).not.toThrow();
        expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
        expect(changedDemoScreens(before, after)).toEqual([f.screen.id]);
        expect(changedManagedDemoChapters(before, after)).toEqual([f.chapter.id]);
        expect(changedDemoGuideDestinations(before, after)).toEqual([]);
        expect(collaborationChanges(before.draft, after.draft)).not.toHaveProperty('guideAppearances');
    } finally { f.doc.destroy(); }
});
test.each(['guide', 'screen', 'chapter'])('hidden %s rejects an appearance ownership rewrite even with identical canonical payload', kind => {
    const f = fixture();
    try {
        if (kind === 'guide') removeDemoGuide(f.doc, f.id, f.gap, {});
        else if (kind === 'screen') deleteDemoScreen(f.doc, f.screen.id, { chapterId: f.chapter.id, previousScreenId: null, nextScreenId: null }, {});
        else { const other = createId(); createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {}); deleteDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {}); }
        const before = f.saved();
        f.doc.transact(() => { f.map.set('pointerVisible', false); f.map.delete('pointerVisible'); });
        const after = f.saved();
        expect(after.draft).toEqual(before.draft);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    } finally { f.doc.destroy(); }
});
