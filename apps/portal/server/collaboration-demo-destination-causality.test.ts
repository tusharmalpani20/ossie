import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, editDraftGuideDestination, createDemoChapter, deleteDemoChapter, deleteDemoGuide, restoreDemoGuide } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';
import { changedDemoGuideDestinations } from './collaboration-demo-destination-causality';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state); const root = doc.getMap('draft'), [chapterId, chapter] = [...(root.get('chapters') as Y.Map<Y.Map<unknown>>)][0]!, [screenId] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, [guideId, guide] = [...(root.get('overlays') as Y.Map<Y.Map<unknown>>)][0]!; chapter.set('deleted', false); return { doc, chapterId, screenId, guideId, guide, destination: guide.get('destination') as Y.Map<unknown> }; }
test('canonical-equal destination key ownership is causal for Screen/Chapter and denied as raw/native write', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.doc.transact(() => { f.destination.set('type', 'next'); f.destination.set('type', 'finish'); });
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(after.draft).toEqual(before.draft);
        expect(changedDemoGuideDestinations(before, after)).toEqual([f.guideId]);
        expect(changedDemoScreens(before, after)).toContain(f.screenId);
        expect(changedManagedDemoChapters(before, after)).toContain(f.chapterId);
        expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
    }
    finally {
        f.doc.destroy();
    }
});
test('semantic destination effects exclude peer point/label ownership, and hidden target editing refuses', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        (f.guide.get('point') as Y.Map<number>).set('x', .4);
        (f.guide.get('title') as Y.Text).insert(0, 'Peer ');
        const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(changedDemoGuideDestinations(before, after)).toEqual([]);
        expect(() => assertRawDraftRecords(before, after)).not.toThrow();
        const other = createId();
        createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: f.chapterId, nextChapterId: null }, {});
        deleteDemoChapter(f.doc, f.chapterId, { previousChapterId: null, nextChapterId: other }, {});
        expect(() => editDraftGuideDestination(f.doc, f.guideId, { type: 'next' }, {})).toThrow();
    }
    finally {
        f.doc.destroy();
    }
});
test('Guide lifecycle fences destination sources but metadata-only adoption does not', () => {
    const f = fixture();
    try {
        const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        f.guide.set('screenId', f.screenId);
        f.guide.set('deleted', false);
        const adopted = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(changedDemoGuideDestinations(before, adopted)).toEqual([]);
        const gap = { screenId: f.screenId, previousGuideId: null, nextGuideId: null };
        deleteDemoGuide(f.doc, f.guideId, gap, {});
        const hidden = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
        expect(changedDemoGuideDestinations(adopted, hidden)).toEqual([f.guideId]);
        restoreDemoGuide(f.doc, f.guideId, gap, {});
        expect(changedDemoGuideDestinations(hidden, collaborationScratch(Y.encodeStateAsUpdate(f.doc)))).toEqual([f.guideId]);
    }
    finally {
        f.doc.destroy();
    }
});
