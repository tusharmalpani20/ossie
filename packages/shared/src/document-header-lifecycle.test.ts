import { expect, test } from 'bun:test';
import * as Y from 'yjs';
import { buildBlankDraft, createId, decodeDraft } from './index';
test('schema accepts an active and retained hidden title-only Header', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
        const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
        const section = [...(root.get('sections') as Y.Map<Y.Map<unknown>>).values()][0]!;
        const order = section.get('blockOrder') as Y.Array<string>, id = createId(), title = new Y.Text();
        title.insert(0, 'Sources');
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'header'], ['title', title], ['deleted', false]]));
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
import { createDocumentHeader, removeDocumentHeader, restoreDocumentHeader, documentHeaderRecords, canonicalInitialDocumentHeader, canonicalDocumentHeaderProposal, normalizeDocumentHeaderTitle, getDraftLabel, editDraftLabel, getDocumentBody, createDocumentText, type DocumentBlockPlacement } from './index';
test('ordinary Header deletion has a fresh existing-ID proposal and preserves exact edited whitespace', () => {
    const doc = new Y.Doc();
    try {
        Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
        const placement = { sectionId: [...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!, previousBlockId: null, nextBlockId: null };
        const id = createId(), proposal = { contentId: createId(), generation: 1, action: 'delete' as const, headerId: id, title: null, placement, expectedRevision: 3, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDocumentHeaderProposal(proposal))).toEqual(proposal);
        for (const bad of [{ ...proposal, headerId: null }, { ...proposal, title: 'replacement' }, { ...proposal, expectedRevision: null }, { ...proposal, sourceOperationId: crypto.randomUUID() }, { ...proposal, expectedOperationId: crypto.randomUUID() }])
            expect(() => canonicalDocumentHeaderProposal(bad as never)).toThrow();
        createDocumentHeader(doc, id, ' Sources ', placement, {});
        const title = getDraftLabel(doc, { type: 'header', id, field: 'title' });
        editDraftLabel(doc, { type: 'header', id, field: 'title' }, '  Peer References  ', {});
        const hidden = removeDocumentHeader(doc, id, placement, {});
        expect(hidden.header).toEqual({ id, type: 'header', title: '  Peer References  ' });
        expect(restoreDocumentHeader(doc, id, placement, {}).header).toEqual(hidden.header);
        expect(getDraftLabel(doc, { type: 'header', id, field: 'title' })).toBe(title);
    } finally { doc.destroy(); }
});
function blank() {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
    const sectionId = [...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!;
    const placement: DocumentBlockPlacement = { sectionId, previousBlockId: null, nextBlockId: null };
    return { doc, placement };
}
test('Header insertion and native title history retain the map and title without body/media', () => {
    const { doc, placement } = blank(), id = createId(), origin = {};
    try {
        const created = createDocumentHeader(doc, id, ' Sources ', placement, origin);
        expect(created.header).toEqual({ id, type: 'header', title: 'Sources' });
        const title = getDraftLabel(doc, { type: 'header', id, field: 'title' }), map = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        const undo = new Y.UndoManager(title, { trackedOrigins: new Set([origin]) });
        editDraftLabel(doc, { type: 'header', id, field: 'title' }, 'References', origin);
        undo.undo();
        expect(title.toString()).toBe('Sources');
        removeDocumentHeader(doc, id, placement, {});
        expect(documentHeaderRecords(doc)[0]).toEqual({ id, managed: true, deleted: true, header: created.header });
        expect(() => getDraftLabel(doc, { type: 'header', id, field: 'title' })).toThrow();
        expect(() => getDocumentBody(doc, id)).toThrow();
        restoreDocumentHeader(doc, id, placement, {});
        expect(getDraftLabel(doc, { type: 'header', id, field: 'title' })).toBe(title);
        expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(map);
        undo.redo();
        expect(title.toString()).toBe('References');
        undo.destroy();
        expect(canonicalInitialDocumentHeader(id, ' Sources ')).toBe(JSON.stringify(created.header));
    }
    finally {
        doc.destroy();
    }
});
test('Header rejects invalid title, fields, label kinds and stale gap without partial mutation', () => {
    const { doc, placement } = blank(), id = createId();
    try {
        for (const bad of ['', '  ', 'x'.repeat(1001), 'x\0y', '\ud800'])
            expect(() => normalizeDocumentHeaderTitle(bad)).toThrow();
        createDocumentHeader(doc, id, 'Sources', placement, {});
        const before = Y.encodeStateAsUpdate(doc);
        expect(() => createDocumentHeader(doc, createId(), 'Another', placement, {})).toThrow();
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        expect(() => getDraftLabel(doc, { type: 'step', id, field: 'title' })).toThrow();
        expect(() => getDraftLabel(doc, { type: 'header', id, field: 'altText' } as never)).toThrow();
        const block = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;
        block.set('body', new Y.XmlFragment());
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
        block.delete('body');
        block.set('level', 2);
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
        const proposal = { contentId: createId(), generation: 1, action: 'create' as const, headerId: null, title: ' Sources ', placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
        expect(JSON.parse(canonicalDocumentHeaderProposal(proposal)).title).toBe('Sources');
        expect(() => canonicalDocumentHeaderProposal({ ...proposal, title: null })).toThrow();
        expect(() => canonicalDocumentHeaderProposal({ ...proposal, action: 'remove', headerId: id, title: null, expectedRevision: null })).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hidden Headers alone contribute canonical bytes beside visible bodies with no other hidden records', () => {
    const { doc, placement } = blank();
    try {
        for (let i = 0; i < 11; i++) {
            const id = createId();
            createDocumentText(doc, id, placement, {});
            const body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText();
            text.insert(0, 'x'.repeat(94000));
            paragraph.insert(0, [text]);
            placement.nextBlockId = id;
        }
        expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).not.toThrow();
        const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
        for (let i = 0; i < 20; i++) {
            const id = createId(), title = new Y.Text();
            title.insert(0, 'h'.repeat(1000));
            blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'header'], ['title', title], ['deleted', true]]));
        }
        const bytes = Y.encodeStateAsUpdate(doc);
        expect(bytes.byteLength).toBeLessThan(2 * 1024 * 1024);
        expect(() => decodeDraft(bytes)).toThrow();
    }
    finally {
        doc.destroy();
    }
});
test('hidden Headers count toward combined records and globally unique IDs', () => {
    const { doc, placement } = blank();
    try {
        const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
        for (let i = 0; i < 200; i++) {
            const id = createId(), title = new Y.Text();
            title.insert(0, 'Header');
            blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'header'], ['title', title], ['deleted', true]]));
        }
        expect(documentHeaderRecords(doc)).toHaveLength(200);
        expect(() => createDocumentHeader(doc, createId(), 'New', placement, {})).toThrow();
        const doc2 = blank();
        try {
            expect(() => createDocumentHeader(doc2.doc, doc2.placement.sectionId, 'Collision', doc2.placement, {})).toThrow();
        }
        finally {
            doc2.doc.destroy();
        }
    }
    finally {
        doc.destroy();
    }
});
test.each(['duplicate', 'hidden-visible', 'global-collision'])('Header IDs reject %s order/projection ambiguity', mode => {
    const { doc, placement } = blank();
    try {
        const id = mode === 'global-collision' ? placement.sectionId : createId();
        if (mode === 'global-collision') {
            const title = new Y.Text();
            title.insert(0, 'Header');
            (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).set(id, new Y.Map<unknown>([['id', id], ['type', 'header'], ['title', title], ['deleted', true]]));
        }
        else {
            createDocumentHeader(doc, id, 'Header', placement, {});
            const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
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
test('direct native Header title validation rejects malformed Unicode before encoding', () => {
    const {doc,placement}=blank(),id=createId();
    try {
        createDocumentHeader(doc,id,'Header',placement,{});
        const title=getDraftLabel(doc,{type:'header',id,field:'title'});
        doc.transact(()=>{title.delete(0,title.length);title.insert(0,'Malformed\ud800');});
        expect(()=>documentHeaderRecords(doc)).toThrow();
    } finally {doc.destroy();}
});
