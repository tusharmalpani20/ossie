import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createDemoChapter, createId, decodeDraft } from '@ossie/shared';
import { changedManagedDemoChapters } from './collaboration-demo-chapter-causality';
test('managed Chapter target order Item ownership detects movement without sibling effects', () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('demo', 'Demo', '').state);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== 'demo')
        throw Error();
    const first = draft.chapters[0]!.id, id = createId();
    createDemoChapter(doc, id, { title: 'Later' }, { previousChapterId: first, nextChapterId: null }, {});
    const prior = { state: Y.encodeStateAsUpdate(doc) };
    createDemoChapter(doc, createId(), { title: 'Sibling' }, { previousChapterId: id, nextChapterId: null }, {});
    expect(changedManagedDemoChapters(prior, { state: Y.encodeStateAsUpdate(doc) })).not.toContain(id);
    const before = { state: Y.encodeStateAsUpdate(doc) }, order = doc.getMap('draft').get('chapterOrder') as Y.Array<string>;
    order.delete(1, 1);
    order.insert(0, [id]);
    expect(changedManagedDemoChapters(before, { state: Y.encodeStateAsUpdate(doc) })).toContain(id);
    doc.destroy();
});
