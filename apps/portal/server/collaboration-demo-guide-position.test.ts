import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoChapter, deleteDemoChapter } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { supportedCollaborationChange, collaborationChanges } from './collaboration-differences';
import { assertRawDraftRecords } from './collaboration-records';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
function fixture() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    const root = doc.getMap('draft'), [chapterId, chapter] = [...(root.get('chapters') as Y.Map<Y.Map<unknown>>)][0]!, [screenId] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, [guideId, guide] = [...(root.get('overlays') as Y.Map<Y.Map<unknown>>)][0]!;
    chapter.set('deleted', false);
    return { doc, root, chapterId, chapter, screenId, guideId, guide, point: guide.get('point') as Y.Map<number> };
}
test('active Guide position is a supported native edit with readable counted audit, while other fields stay frozen', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.point.set('x', .25);
        f.point.set('y', 1);
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(() => assertRawDraftRecords(before, after)).not.toThrow();
        expect(supportedCollaborationChange(before.draft, after.draft)).toBe(true);
        expect(collaborationChanges(before.draft, after.draft)).toMatchObject({ guidePositions: 1 });
        f.guide.set('enabled', false);
        expect(() => collaborationScratch(Y.encodeStateAsUpdate(f.doc))).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('equal-coordinate scalar ownership is a Screen and populated Chapter causal effect', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.doc.transact(() => { f.point.set('x', .25); f.point.set('x', .5); });
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(changedDemoScreens(before, after)).toContain(f.screenId);
        expect(changedManagedDemoChapters(before, after)).toContain(f.chapterId);
    }
    finally {
        f.doc.destroy();
    }
});
test('hidden unit equal-coordinate rewrite cannot bypass raw ownership freezes', () => {
    const f = fixture();
    try {
        const other = createId();
        createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: f.chapterId, nextChapterId: null }, {});
        deleteDemoChapter(f.doc, f.chapterId, { previousChapterId: null, nextChapterId: other }, {});
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.point.set('x', .5);
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    }
    finally {
        f.doc.destroy();
    }
});
test('position allowance never permits point container replacement or Guide destination changes', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.guide.set('point', new Y.Map<number>([['x', .5], ['y', .5]]));
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
        (f.guide.get('destination') as Y.Map<string>).set('type', 'next');
        const changed = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(supportedCollaborationChange(before.draft, changed.draft)).toBe(false);
    } finally { f.doc.destroy(); }
});
