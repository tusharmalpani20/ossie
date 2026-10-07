import { expect, test } from 'bun:test';
import { canonicalDocumentPublicationProposal, validateDocumentPublicationOperation } from './document-publication-operations';

const contentId = '01M421QBQQSW8TNHJK51TNNJA2', projectId = '01M3WKQ2W37W6PZ7P23GXAZ784';
const proposal = { generation: 2, revision: 32, draftDigest: 'a'.repeat(64) };
const operation = {
  operationId: '827bdccb-46b0-457d-9366-e6f316ae0335',
  publication: {
    id: '01M421QBQV007HG60ZESZEV0V8', contentId, projectId, kind: 'document' as const,
    title: 'Find a source', summary: 'A short workflow', publishedAt: '2026-10-04T00:00:00.000Z',
    publishedBy: { id: '01M3WKMF0BKGDD0YQV58AKE134', name: 'Synthetic author' },
    source: proposal, sectionCount: 2, blockCount: 5, stepCount: 3, mediaCount: 2,
  },
};
test('publish proposal freezes content and saved source in a stable literal order', () => {
  expect(canonicalDocumentPublicationProposal({ draftDigest: proposal.draftDigest, revision: 32, contentId, generation: 2 }))
    .toBe(`{"contentId":"${contentId}","generation":2,"revision":32,"draftDigest":"${'a'.repeat(64)}"}`);
  expect(canonicalDocumentPublicationProposal({ contentId, ...proposal, revision: 33 }))
    .not.toBe(canonicalDocumentPublicationProposal({ contentId, ...proposal }));
});
test('publish proposal rejects hidden snapshot/theme inputs and malformed source fences', () => {
  for (const value of [null, [], { contentId, ...proposal, snapshot: {} }, { contentId, ...proposal, theme: 'ossie-pop' },
    { contentId, ...proposal, generation: 0 }, { contentId, ...proposal, revision: 1.5 },
    { contentId, ...proposal, draftDigest: 'A'.repeat(64) }, { contentId: 'private', ...proposal }])
    expect(() => canonicalDocumentPublicationProposal(value as never)).toThrow();
});
test('confirmed receipt retains immutable metadata and owns independent nested values', () => {
  const result = validateDocumentPublicationOperation(operation);
  expect(result).toEqual(operation);
  expect(result).not.toBe(operation);
  expect(result.publication.source).not.toBe(proposal);
  result.publication.source.revision = 99;
  expect(proposal.revision).toBe(32);
});
test('receipt rejects phantom success, extra authority fields and impossible snapshot counts', () => {
  for (const value of [null, { ...operation, recovered: true }, { ...operation, operationId: 'bad' },
    { ...operation, publication: { ...operation.publication, kind: 'demo' } },
    { ...operation, publication: { ...operation.publication, theme: 'ossie-pop' } },
    { ...operation, publication: { ...operation.publication, sectionCount: 0 } },
    { ...operation, publication: { ...operation.publication, stepCount: 6 } },
    { ...operation, publication: { ...operation.publication, mediaCount: 7 } },
    { ...operation, publication: { ...operation.publication, publishedAt: '2026-02-30T00:00:00.000Z' } },
    { ...operation, publication: { ...operation.publication, title: '  ' } },
    { ...operation, publication: { ...operation.publication, source: { ...proposal, revision: Infinity } } }])
    expect(() => validateDocumentPublicationOperation(value)).toThrow();
});

test('confirmed Document counts allow one distinct cover original beyond block images', () => {
  const value = { ...operation, publication: { ...operation.publication, mediaCount: 6 } };
  expect(validateDocumentPublicationOperation(value).publication.mediaCount).toBe(6);
  expect(() => validateDocumentPublicationOperation({ ...value, publication: { ...value.publication, mediaCount: 7 } })).toThrow();
});
