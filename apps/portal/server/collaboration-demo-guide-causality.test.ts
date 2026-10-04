import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoGuide, removeDemoGuide, createDemoChapter, deleteDemoChapter, restoreDeletedDemoChapter, editDraftLabel, editDraftGuidePoint, moveDemoScreen } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';
import { changedManagedDemoGuides } from './collaboration-demo-guide-causality';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { supportedCollaborationChange } from './collaboration-differences';
test.each(['add', 'change', 'clear', 'replace'])('raw Screen crop %s cannot bypass presentation review', action => {
    const f = fixture();
    try {
        const screen = (f.root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
        const crop = { x: .1, y: .1, width: .8, height: .8 };
        if (action !== 'add') screen.set('crop', crop);
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        if (action === 'clear') screen.delete('crop');
        else screen.set('crop', { ...crop, ...(action === 'change' ? { x: .2 } : {}) });
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(supportedCollaborationChange(before.draft, after.draft)).toBe(action === 'replace');
        expect(changedDemoScreens(before, after)).toEqual([f.screen.id]);
        expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
        if (before.draft.kind !== 'demo' || after.draft.kind !== 'demo') throw Error('Expected Demo');
        expect(after.draft.chapters[0]!.screens[0]!.overlays).toEqual(before.draft.chapters[0]!.screens[0]!.overlays);
    } finally { f.doc.destroy(); }
});
test('removed crop ownership fences Screen and Guide history and rejects raw canonical-equal writes', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        const screen = (f.root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
        f.doc.transact(() => {
            screen.set('crop', { x: .1, y: .1, width: .8, height: .8 });
            screen.delete('crop');
        });
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(changedDemoScreens(before, after)).toEqual([f.screen.id]);
        expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    } finally { f.doc.destroy(); }
});
test.each(['assetId', 'width', 'height', 'fit'])('equal-value Screen %s ownership fences retained Screen history', key => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        const screen = (f.root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
        screen.set(key, screen.get(key));
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(changedDemoScreens(before, after)).toEqual([f.screen.id]);
        expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
    } finally { f.doc.destroy(); }
});
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Existing', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state); const before = collaborationScratch(Y.encodeStateAsUpdate(doc)); if (before.draft.kind !== 'demo')
    throw Error(); const chapter = before.draft.chapters[0]!, screen = chapter.screens[0]!, id = createId(), gap = { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null }; createDemoGuide(doc, id, { title: 'New', accessibleText: 'Target', point: { x: .2, y: .3 }, destination: { type: 'finish' } }, gap, {}); const root = doc.getMap('draft'), guide = (root.get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!; return { doc, root, guide, id, gap, chapter, screen }; }
test.each(['owner', 'deleted', 'hiddenbody', 'point', 'body', 'parentasset'])('equal-value %s ownership remains causal and private writes reject where required', kind => { const f = fixture(); try {
    if (kind === 'hiddenbody')
        removeDemoGuide(f.doc, f.id, f.gap, {});
    if (kind === 'body' || kind === 'hiddenbody')
        (f.guide.get('body') as Y.Text).insert(0, 'Original');
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    f.doc.transact(() => { if (kind === 'owner')
        f.guide.set('screenId', f.screen.id);
    else if (kind === 'deleted')
        f.guide.set('deleted', false);
    else if (kind === 'parentasset') {
        const screen = (f.root.get('screens') as Y.Map<Y.Map<unknown>>).get(f.screen.id)!;
        screen.set('assetId', screen.get('assetId'));
    }
    else if (kind === 'point') {
        const point = f.guide.get('point') as Y.Map<number>;
        point.set('x', .4);
        point.set('x', .2);
    }
    else {
        const body = f.guide.get('body') as Y.Text;
        body.delete(0, body.length);
        body.insert(0, 'Original');
    } });
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(after.draft).toEqual(before.draft);
    expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
    if (['owner', 'deleted', 'hiddenbody'].includes(kind))
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    else if (kind !== 'parentasset')
        expect(() => assertRawDraftRecords(before, after)).not.toThrow();
}
finally {
    f.doc.destroy();
} });
test('parent hide/restore is causal for an independently hidden Guide', () => { const f = fixture(); try {
    removeDemoGuide(f.doc, f.id, f.gap, {});
    const other = createId();
    createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {});
    let before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    deleteDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {});
    let after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
    before = after;
    restoreDeletedDemoChapter(f.doc, f.chapter.id, { previousChapterId: null, nextChapterId: other }, {});
    after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(changedManagedDemoGuides(before, after)).toEqual([f.id]);
}
finally {
    f.doc.destroy();
} });
test('peer parent prose, sibling Guide changes and parent moves are not target Guide effects', () => { const f = fixture(); try {
    const other = createId();
    createDemoChapter(f.doc, other, { title: 'Other' }, { previousChapterId: f.chapter.id, nextChapterId: null }, {});
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    editDraftLabel(f.doc, { type: 'screen', id: f.screen.id, field: 'title' }, 'Peer Screen title', {});
    editDraftLabel(f.doc, { type: 'guide', id: f.screen.overlays[0]!.id, field: 'body' }, 'Peer sibling body', {});
    editDraftGuidePoint(f.doc, f.screen.overlays[0]!.id, { x: .8, y: .9 }, {});
    moveDemoScreen(f.doc, { screenId: f.screen.id, from: { chapterId: f.chapter.id, previousScreenId: null, nextScreenId: null }, to: { chapterId: other, previousScreenId: null, nextScreenId: null } }, {});
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(changedManagedDemoGuides(before, after)).toEqual([]);
    expect(changedDemoScreens(before, after)).toContain(f.screen.id);
}
finally {
    f.doc.destroy();
} });
