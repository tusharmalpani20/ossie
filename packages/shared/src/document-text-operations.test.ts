import { expect, test } from 'bun:test';
import { canonicalDocumentTextProposal, createId, type DocumentTextProposal } from './index';
test('modern Text protocol has strict seven-key source-linked creation, deletion and inverse forms', () => {
    const placement = { sectionId: createId(), previousBlockId: null, nextBlockId: null };
    const create: DocumentTextProposal = { generation: 1, action: 'create', blockId: null, placement, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
    expect(JSON.parse(canonicalDocumentTextProposal(create))).toEqual(create);
    const deletion: DocumentTextProposal = { ...create, action: 'delete', blockId: createId(), expectedRevision: 4 };
    expect(JSON.parse(canonicalDocumentTextProposal(deletion))).toEqual(deletion);
    const inverse: DocumentTextProposal = { ...deletion, action: 'restore', expectedRevision: null, sourceOperationId: crypto.randomUUID(), expectedOperationId: crypto.randomUUID() };
    expect(JSON.parse(canonicalDocumentTextProposal(inverse))).toEqual(inverse);
    for (const bad of [{ ...deletion, blockId: null }, { ...deletion, body: {} }, { ...deletion, expectedBodyDigest: null }, { ...deletion, expectedRevision: 0 }, { ...deletion, sourceOperationId: crypto.randomUUID() }, { ...inverse, sourceOperationId: null }, { ...inverse, expectedRevision: 4 }, { ...inverse, placement: { ...placement, sectionId: [placement.sectionId] } }])
        expect(() => canonicalDocumentTextProposal(bad as DocumentTextProposal)).toThrow();
});
