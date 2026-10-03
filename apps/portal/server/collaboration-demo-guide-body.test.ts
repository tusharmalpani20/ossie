import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, createDemoChapter, deleteDemoChapter } from '@ossie/shared';
import { collaborationScratch } from './collaboration-store';
import { assertRawDraftRecords } from './collaboration-records';
import { changedDemoScreens } from './collaboration-demo-screen-causality';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
import { changedDemoGuideDestinations } from './collaboration-demo-destination-causality';
function fixture() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft('demo', 'Demo', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Guide', altText: 'Image', sourceUrl: null, click: { x: .5, y: .5 } }]).state); const root = doc.getMap('draft'), [chapterId, chapter] = [...(root.get('chapters') as Y.Map<Y.Map<unknown>>)][0]!, [screenId] = [...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!, [guideId, guide] = [...(root.get('overlays') as Y.Map<Y.Map<unknown>>)][0]!; chapter.set('deleted', false); return { doc, chapterId, screenId, guideId, guide, body: guide.get('body') as Y.Text }; }
test('canonical-equal body character ownership fences full Screen/Chapter but not destination history', () => { const f = fixture(); try {
    f.body.insert(0, 'Original');
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    f.doc.transact(() => { f.body.delete(0, f.body.length); f.body.insert(0, 'Original'); });
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(after.draft).toEqual(before.draft);
    expect(changedDemoScreens(before, after)).toEqual([f.screenId]);
    expect(changedManagedDemoChapters(before, after)).toEqual([f.chapterId]);
    expect(changedDemoGuideDestinations(before, after)).toEqual([]);
    expect(() => assertRawDraftRecords(before, after)).not.toThrow();
}
finally {
    f.doc.destroy();
} });
test('temporary body insertion deletion with unchanged original characters is harmless', () => { const f = fixture(); try {
    f.body.insert(0, 'Original');
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    f.doc.transact(() => { f.body.insert(2, 'x'); f.body.delete(2, 1); });
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(changedDemoScreens(before, after)).toEqual([]);
    expect(changedManagedDemoChapters(before, after)).toEqual([]);
}
finally {
    f.doc.destroy();
} });
test.each(['legacy', 'replacement', 'hidden'])('raw body %s adoption or ownership replacement rejects', kind => { const f = fixture(); try {
    if (kind === 'legacy')
        f.guide.set('body', '');
    if (kind === 'hidden') {
        f.body.insert(0, 'Original');
        const other = createId();
        createDemoChapter(f.doc, other, { title: 'Remaining' }, { previousChapterId: f.chapterId, nextChapterId: null }, {});
        deleteDemoChapter(f.doc, f.chapterId, { previousChapterId: null, nextChapterId: other }, {});
    }
    const before = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    if (kind === 'hidden')
        f.doc.transact(() => { f.body.delete(0, f.body.length); f.body.insert(0, 'Original'); });
    else
        f.guide.set('body', new Y.Text());
    const after = collaborationScratch(Y.encodeStateAsUpdate(f.doc));
    expect(() => assertRawDraftRecords(before, after)).toThrow('unsupported structure');
}
finally {
    f.doc.destroy();
} });
