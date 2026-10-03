import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, createDocumentSection, createDocumentStep, decodeDraft, type DocumentDraft } from '@ossie/shared';
import { changedManagedSections } from './collaboration-section-causality';
test('full Section causality includes surviving empty native containers but ignores harmless temporary characters', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
        const first = (decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft).sections[0]!.id, id = createId();
        createDocumentSection(doc, id, 'Notes', { previousSectionId: first, nextSectionId: null }, {});
        const sections = doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>, section = sections.get(id)!, before = { state: Y.encodeStateAsUpdate(doc) };
        const title = section.get('title') as Y.Text;
        doc.transact(() => { title.insert(title.length, 'temporary'); title.delete(5, 9); });
        expect(changedManagedSections(before, { state: Y.encodeStateAsUpdate(doc) })).toEqual([]);
        section.set('blockOrder', new Y.Array<string>());
        expect(changedManagedSections(before, { state: Y.encodeStateAsUpdate(doc) })).toEqual([id]);
        const stepId = createId();
        createDocumentStep(doc, stepId, 'Step', { sectionId: id, previousBlockId: null, nextBlockId: null }, {});
        const same = { state: Y.encodeStateAsUpdate(doc) }, step = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(stepId)!;
        step.set('altText', new Y.Text());
        expect(changedManagedSections(same, { state: Y.encodeStateAsUpdate(doc) })).toEqual([id]);
    }
    finally {
        doc.destroy();
    }
});
