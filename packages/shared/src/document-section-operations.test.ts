import { expect, test } from 'bun:test';
import { canonicalDocumentSectionProposal, canonicalInitialDocumentSection, createId, type DocumentSectionProposal } from './index';
test('modern Section protocol snapshots empty creation and requires immutable actor source on inverses', () => {
    const id = createId(), source = crypto.randomUUID(), placement = { previousSectionId: null, nextSectionId: null };
    const create: DocumentSectionProposal = { generation: 1, action: 'create', sectionId: null, title: '  Notes  ', placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDocumentSectionProposal(create)).title).toBe('Notes');
    expect(canonicalInitialDocumentSection(id, '  Notes  ')).toBe(JSON.stringify({ id, title: 'Notes', blocks: [] }));
    const del: DocumentSectionProposal = { ...create, action: 'delete', sectionId: id, title: null };
    expect(JSON.parse(canonicalDocumentSectionProposal(del))).toEqual(del);
    const undo: DocumentSectionProposal = { ...del, action: 'restore', expectedRevision: null, sourceOperationId: source, expectedOperationId: source };
    expect(JSON.parse(canonicalDocumentSectionProposal(undo))).toEqual(undo);
    for (const bad of [{ ...del, title: 'caller title' }, { ...del, section: { id, title: 'Caller', blocks: [] } }, { ...undo, sourceOperationId: null }, { ...create, expectedTitleDigest: null }, { ...del, expectedRevision: null }])
        expect(() => canonicalDocumentSectionProposal(bad as DocumentSectionProposal)).toThrow();
});
