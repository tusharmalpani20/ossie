import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft } from './index';
test.each(['tip', 'alert'])('schema accepts active and retained hidden %s body-only blocks', type => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
        const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, section = [...(root.get('sections') as Y.Map<Y.Map<unknown>>).values()][0]!, order = section.get('blockOrder') as Y.Array<string>, id = createId(), body = new Y.XmlFragment();
        body.insert(0, [new Y.XmlElement('paragraph')]);
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', type], ['body', body], ['deleted', false]]));
        order.push([id]);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
        order.delete(0, 1);
        blocks.get(id)!.set('deleted', true);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
    }
    finally {
        doc.destroy();
    }
});
import { createDocumentCallout, removeDocumentCallout, restoreDocumentCallout, documentCalloutRecords, canonicalInitialDocumentCallout, canonicalDocumentCalloutProposal, getDocumentBody, createDocumentText, DocumentMoveConflict, type DocumentCallout } from './index';
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state); return { doc, placement: { sectionId: [...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!, previousBlockId: null, nextBlockId: null } }; }
test.each(['tip', 'alert'] as const)('%s insertion retains map/body and exact static payload through lifecycle', type => { const { doc, placement } = blank(), id = createId(); try {
    const created = createDocumentCallout(doc, id, type, placement, {}), block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, body = getDocumentBody(doc, id);
    expect(JSON.stringify(created.block)).toBe(canonicalInitialDocumentCallout(id, type));
    removeDocumentCallout(doc, id, placement, {});
    expect(documentCalloutRecords(doc)[0]).toMatchObject({ managed: true, deleted: true, block: created.block });
    expect(() => getDocumentBody(doc, id)).toThrow();
    restoreDocumentCallout(doc, id, placement, {});
    expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(block);
    expect(getDocumentBody(doc, id)).toBe(body);
}
finally {
    doc.destroy();
} });
test('strict callout fields, lifecycle metadata and stale gaps reject without relocation', () => { const { doc, placement } = blank(), id = createId(); try {
    for (const type of ['text', 'warning', null])
        expect(() => createDocumentCallout(doc, id, type as DocumentCallout['type'], placement, {})).toThrow();
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => createDocumentCallout(doc, id, 'tip', { ...placement, nextBlockId: createId() }, {})).toThrow(DocumentMoveConflict);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    createDocumentCallout(doc, id, 'tip', placement, {});
    const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
    for (const [field, value] of [['title', 'Tip'], ['assetId', createId()], ['sourceUrl', null], ['annotations', new Y.Array()], ['deleted', 'true']] as [
        string,
        unknown
    ][]) {
        const had = block.has(field), old = block.get(field);
        block.set(field, value);
        expect(() => documentCalloutRecords(doc)).toThrow();
        if (had)
            block.set(field, old);
        else
            block.delete(field);
    }
    const body = { contentId: createId(), generation: 1, action: 'create' as const, blockId: null, calloutType: 'tip' as const, placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDocumentCalloutProposal(body)).calloutType).toBe('tip');
    for (const bad of [{ ...body, calloutType: 'warning' }, { ...body, title: 'Tip' }, { ...body, body: {} }, { ...body, expectedRevision: 0 }])
        expect(() => canonicalDocumentCalloutProposal(bad as typeof body)).toThrow();
}
finally {
    doc.destroy();
} });
test('hidden callouts consume combined record budget and reject order/global ID reuse', () => { const { doc, placement } = blank(); try {
    for (let i = 0; i < 200; i++) {
        const id = createId();
        createDocumentCallout(doc, id, i % 2 ? 'tip' : 'alert', placement, {});
        removeDocumentCallout(doc, id, placement, {});
    }
    expect(documentCalloutRecords(doc)).toHaveLength(200);
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => createDocumentCallout(doc, createId(), 'tip', placement, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    expect(() => createDocumentCallout(doc, placement.sectionId, 'alert', placement, {})).toThrow();
    const first = documentCalloutRecords(doc)[0]!.id, section = (doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).get(placement.sectionId)!;
    (section.get('blockOrder') as Y.Array<string>).push([first]);
    expect(() => documentCalloutRecords(doc)).toThrow();
}
finally {
    doc.destroy();
} });
test('hidden callout bodies alone contribute to aggregate canonical bytes without hidden Steps', () => { const { doc, placement } = blank(); try {
    for (let i = 0; i < 11; i++) {
        const id = createId();
        createDocumentText(doc, id, placement, {});
        const body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText();
        text.insert(0, 'x'.repeat(94000));
        paragraph.insert(0, [text]);
        (placement as import('./document-ordering').DocumentBlockPlacement).nextBlockId = id;
    }
    const id = createId();
    createDocumentCallout(doc, id, 'tip', placement, {});
    removeDocumentCallout(doc, id, placement, {});
    expect(() => documentCalloutRecords(doc)).not.toThrow();
    const body = ((doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!.get('body') as Y.XmlFragment), paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText();
    text.insert(0, 'x'.repeat(94000));
    paragraph.insert(0, [text]);
    expect(() => documentCalloutRecords(doc)).toThrow();
}
finally {
    doc.destroy();
} });

test.each(['tip', 'alert'] as const)('%s deletion protocol has no caller body and retained rich snapshot stays exact', type => {
    const { doc, placement } = blank(), id = createId();
    try {
        createDocumentCallout(doc, id, type, placement, {});
        const fragment = getDocumentBody(doc, id), paragraph = new Y.XmlElement('paragraph'), text = new Y.XmlText();
        // Keep this historical rich-body fixture independent of the new source default.
        fragment.delete(0,fragment.length); fragment.insert(0,[paragraph]);
        text.insert(0, '  Reviewed rich body  ', { bold: {} });
        paragraph.insert(0, [text]);
        const before = documentCalloutRecords(doc)[0]!.block;
        const body = { contentId: createId(), generation: 1, action: 'delete' as const, blockId: id, calloutType: type, placement, expectedRevision: 4, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDocumentCalloutProposal(body))).toEqual(body);
        for (const bad of [{ ...body, blockId: null }, { ...body, body: before.body }, { ...body, expectedRevision: null }, { ...body, sourceOperationId: crypto.randomUUID() }, { ...body, expectedOperationId: crypto.randomUUID() }])
            expect(() => canonicalDocumentCalloutProposal(bad as typeof body)).toThrow();
        removeDocumentCallout(doc, id, placement, {});
        expect(documentCalloutRecords(doc)[0]!.block).toEqual(before);
        restoreDocumentCallout(doc, id, placement, {});
        expect(getDocumentBody(doc, id)).toBe(fragment);
        expect(documentCalloutRecords(doc)[0]!.block).toEqual(before);
    } finally { doc.destroy(); }
});
