import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft } from './index';
test('schema accepts an active and retained hidden payload-free Divider', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
        const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, section = [...(root.get('sections') as Y.Map<Y.Map<unknown>>).values()][0]!, order = section.get('blockOrder') as Y.Array<string>, id = createId();
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'divider'], ['deleted', false]]));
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
import { createDocumentDivider, removeDocumentDivider, restoreDocumentDivider, documentDividerRecords, canonicalInitialDocumentDivider, canonicalDocumentDividerProposal, getDraftLabel, getDocumentBody, createDocumentText, type DocumentBlockPlacement } from './index';
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state); const placement: DocumentBlockPlacement = { sectionId: [...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!, previousBlockId: null, nextBlockId: null }; return { doc, placement }; }
test('ordinary Divider deletion binds an existing ID and fresh revision without insertion ownership', () => {
    const { doc, placement } = blank();
    try {
        const proposal = { contentId: createId(), generation: 1, action: 'delete' as const, dividerId: createId(), placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDocumentDividerProposal(proposal))).toEqual(proposal);
        for (const bad of [{ ...proposal, dividerId: null }, { ...proposal, expectedRevision: null }, { ...proposal, sourceOperationId: crypto.randomUUID() }, { ...proposal, expectedOperationId: crypto.randomUUID() }])
            expect(() => canonicalDocumentDividerProposal(bad as never)).toThrow();
    } finally { doc.destroy(); }
});
test('Divider retains original map across exact lifecycle and denies native payload selectors', () => {
    const { doc, placement } = blank(), id = createId();
    try {
        const created = createDocumentDivider(doc, id, placement, {}), blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>, map = blocks.get(id)!;
        expect(created.divider).toEqual({ id, type: 'divider' });
        expect(canonicalInitialDocumentDivider(id)).toBe(JSON.stringify(created.divider));
        expect(() => getDraftLabel(doc, { type: 'header', id, field: 'title' })).toThrow();
        expect(() => getDraftLabel(doc, { type: 'step', id, field: 'title' })).toThrow();
        expect(() => getDocumentBody(doc, id)).toThrow();
        removeDocumentDivider(doc, id, placement, {});
        expect(documentDividerRecords(doc)[0]).toEqual({ id, managed: true, deleted: true, divider: created.divider });
        restoreDocumentDivider(doc, id, placement, {});
        expect(blocks.get(id)).toBe(map);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(() => createDocumentDivider(doc, createId(), placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
        const proposal = { contentId: createId(), generation: 1, action: 'create' as const, dividerId: null, placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(Object.keys(JSON.parse(canonicalDocumentDividerProposal(proposal)))).toHaveLength(8);
        expect(() => canonicalDocumentDividerProposal({ ...proposal, title: 'Invented' } as never)).toThrow();
        expect(() => canonicalDocumentDividerProposal({ ...proposal, action: 'remove', dividerId: id, expectedRevision: null })).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test.each(['title', 'body', 'assetId', 'level'])('Divider rejects invented %s payload in active and hidden records', field => {
    const { doc, placement } = blank(), id = createId();
    try {
        createDocumentDivider(doc, id, placement, {});
        const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        block.set(field, 'unsupported');
        expect(() => documentDividerRecords(doc)).toThrow();
        block.delete(field);
        removeDocumentDivider(doc, id, placement, {});
        block.set(field, 'unsupported');
        expect(() => documentDividerRecords(doc)).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test.each(['duplicate', 'hidden-visible', 'global-collision'])('Divider IDs reject %s ambiguity', mode => {
    const { doc, placement } = blank();
    try {
        const id = mode === 'global-collision' ? placement.sectionId : createId(), blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
        if (mode === 'global-collision')
            blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'divider'], ['deleted', true]]));
        else {
            createDocumentDivider(doc, id, placement, {});
            if (mode === 'hidden-visible')
                blocks.get(id)!.set('deleted', true);
            else {
                const other = createId(), title = new Y.Text(), order = new Y.Array<string>();
                title.insert(0, 'Other');
                order.push([id]);
                (doc.getMap('draft').get('sections') as Y.Map<Y.Map<unknown>>).set(other, new Y.Map<unknown>([['id', other], ['title', title], ['blockOrder', order]]));
                (doc.getMap('draft').get('sectionOrder') as Y.Array<string>).push([other]);
            }
        }
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hidden Dividers count independently toward combined records and canonical bytes with no other hidden kind', () => {
    const { doc, placement } = blank();
    try {
        for (let i = 0; i < 11; i++) {
            const id = createId();
            createDocumentText(doc, id, placement, {});
            const paragraph = getDocumentBody(doc, id).get(0) as Y.XmlElement, text = new Y.XmlText();
            text.insert(0, 'x'.repeat(94500));
            paragraph.insert(0, [text]);
            placement.nextBlockId = id;
        }
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
        const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
        for (let i = 0; i < 189; i++) {
            const id = createId();
            blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'divider'], ['deleted', true]]));
        }
        expect(blocks.size).toBe(200);
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(bytes.byteLength).toBeLessThan(2 * 1024 * 1024);
        expect(() => decodeDraft(bytes)).toThrow();
    }
    finally {
        doc.destroy();
    }
    const other = blank();
    try {
        const blocks = other.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
        for (let i = 0; i < 200; i++) {
            const id = createId();
            blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'divider'], ['deleted', true]]));
        }
        expect(documentDividerRecords(other.doc)).toHaveLength(200);
        expect(() => createDocumentDivider(other.doc, createId(), other.placement, {})).toThrow();
    }
    finally {
        other.doc.destroy();
    }
});
