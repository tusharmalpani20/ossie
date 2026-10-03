import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createId, decodeDraft } from './index';
test('managed screenshot-less Steps remain valid active and hidden retained records', () => {
    const input = { assetId: createId(), width: 9, height: 7, instruction: 'Named Step', altText: 'Screenshot', sourceUrl: null, click: { x: .1, y: .2 } };
    const initial = buildCaptureDraft('document', 'Guide', '', [input]), doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, initial.state);
        const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, block = [...blocks.values()][0]!;
        block.set('assetId', null);
        block.set('deleted', false);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
        const section = [...(root.get('sections') as Y.Map<Y.Map<unknown>>).values()][0]!;
        (section.get('blockOrder') as Y.Array<string>).delete(0, 1);
        block.set('deleted', true);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
    }
    finally {
        doc.destroy();
    }
});
import { buildBlankDraft, createDocumentStep, removeDocumentStep, restoreDocumentStep, documentStepRecords, canonicalInitialDocumentStep, canonicalDocumentStepProposal, DocumentMoveConflict } from './index';
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state); const section = [...(doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).keys()][0]!; return { doc, placement: { sectionId: section, previousBlockId: null, nextBlockId: null } }; }
test('first Step lifecycle retains every nested identity and exact static payload', () => {
    const { doc, placement } = blank(), id = createId(), origin = {};
    try {
        const created = createDocumentStep(doc, id, ' Named Step ', placement, origin), block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, parts = ['title', 'altText', 'body', 'annotations'].map(k => block.get(k));
        expect(created.step.title).toBe('Named Step');
        expect(JSON.stringify(created.step)).toBe(canonicalInitialDocumentStep(id, 'Named Step'));
        removeDocumentStep(doc, id, placement, origin);
        expect(documentStepRecords(doc)[0]).toMatchObject({ managed: true, deleted: true, step: created.step });
        expect((decodeDraft(Y.encodeStateAsUpdate(doc)) as import('./draft-types').DocumentDraft).sections[0]!.blocks).toEqual([]);
        restoreDocumentStep(doc, id, placement, origin);
        expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(block);
        expect(['title', 'altText', 'body', 'annotations'].map(k => block.get(k))).toEqual(parts);
        expect(documentStepRecords(doc)[0]!.step).toEqual(created.step);
    }
    finally {
        doc.destroy();
    }
});
test('stale gaps and malformed titles/proposals refuse before mutation', () => {
    const { doc, placement } = blank();
    try {
        for (const title of ['', '  ', 'x'.repeat(1001), '\0', '\ud800']) {
            const before = Y.encodeStateAsUpdate(doc);
            expect(() => createDocumentStep(doc, createId(), title, placement, {})).toThrow();
            expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        }
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => createDocumentStep(doc, createId(), 'Valid', { ...placement, previousBlockId: createId() }, {})).toThrow(DocumentMoveConflict);
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        const body = { contentId: createId(), generation: 1, action: 'create' as const, stepId: null, title: ' Title ', placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDocumentStepProposal(body)).title).toBe('Title');
        for (const bad of [{ ...body, stepId: createId() }, { ...body, sourceOperationId: crypto.randomUUID() }, { ...body, expectedRevision: 0 }, { ...body, extra: true }])
            expect(() => canonicalDocumentStepProposal(bad)).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hidden Step validates full retained payload and screenshot-less presentation', () => {
    const { doc, placement } = blank(), id = createId();
    try {
        createDocumentStep(doc, id, 'Named', placement, {});
        removeDocumentStep(doc, id, placement, {});
        const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        for (const [field, value] of [['assetId', 'invalid-id'], ['decorative', true], ['crop', { x: 0, y: 0, width: 1, height: 1 }], ['deleted', 'true'], ['sourceUrl', 'javascript:bad']] as [
            string,
            unknown
        ][]) {
            const old = block.get(field), had = block.has(field);
            block.set(field, value);
            expect(() => documentStepRecords(doc)).toThrow();
            if (had)
                block.set(field, old);
            else
                block.delete(field);
        }
        expect(documentStepRecords(doc)[0]!.deleted).toBe(true);
    }
    finally {
        doc.destroy();
    }
});
test('hidden Step counts toward record budget and global identity uniqueness', () => {
    const { doc, placement } = blank();
    try {
        for (let i = 0; i < 200; i++) {
            const id = createId();
            createDocumentStep(doc, id, 'Named', placement, {});
            removeDocumentStep(doc, id, placement, {});
        }
        expect(documentStepRecords(doc)).toHaveLength(200);
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => createDocumentStep(doc, createId(), 'Overflow', placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        expect(() => createDocumentStep(doc, placement.sectionId, 'Collision', placement, {})).toThrow();
    }
    finally {
        doc.destroy();
    }
});
import { insertDocumentText, getDocumentBody } from './index';
test('hidden Step titles contribute to canonical byte budget', () => { const { doc, placement } = blank(); try {
    for (let i = 0; i < 20; i++) {
        const id = createId();
        createDocumentStep(doc, id, 'N', placement, {});
        removeDocumentStep(doc, id, placement, {});
    }
    for (let i = 0; i < 11; i++) {
        const id = insertDocumentText(doc, { sectionId: placement.sectionId, beforeBlockId:null }, {}), body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText();
        text.insert(0, 'x'.repeat(94000));
        paragraph.insert(0, [text]);
    }
    expect(() => documentStepRecords(doc)).not.toThrow();
    for (const record of documentStepRecords(doc)) {
        const title = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(record.id)!.get('title') as Y.Text);
        title.insert(0, 'x'.repeat(999));
    }
    expect(() => documentStepRecords(doc)).toThrow();
}
finally {
    doc.destroy();
} });

test('ordinary deletion adopts a captured screenshot Step and retains its full payload and nested identities', () => {
    const initial = buildCaptureDraft('document', 'Guide', '', [{ assetId: createId(), width: 9, height: 7, instruction: 'Padded title', altText: 'Screenshot', sourceUrl: 'https://example.com/path', click: { x: .1, y: .2 } }]);
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, initial.state);
        const draft = decodeDraft(initial.state) as import('./draft-types').DocumentDraft, step = draft.sections[0]!.blocks[0]!;
        if (step.type !== 'step') throw new Error('Expected captured Step');
        const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(step.id)!;
        const parts = ['title','altText','body','annotations'].map(field=>block.get(field));
        const placement = {sectionId:draft.sections[0]!.id,previousBlockId:null,nextBlockId:null};
        const hidden = removeDocumentStep(doc,step.id,placement,{});
        expect(hidden.step).toEqual(step);
        expect(documentStepRecords(doc)[0]).toMatchObject({managed:true,deleted:true,step});
        restoreDocumentStep(doc,step.id,placement,{});
        expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(step.id)).toBe(block);
        expect(['title','altText','body','annotations'].map(field=>block.get(field))).toEqual(parts);
        const proposal = {contentId:createId(),generation:1,action:'delete' as const,stepId:step.id,title:null,placement,expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
        expect(JSON.parse(canonicalDocumentStepProposal(proposal))).toEqual(proposal);
    } finally { doc.destroy(); }
});
