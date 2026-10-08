import { expect, test } from 'bun:test';
import { attachmentProposal } from './document-attachments';
const contentId = '01K6M000000000000000000001';
const proposal = { generation: 1, stepId: '01K6M000000000000000000002', assetId: null,
  attachmentAssetId: '01K6M000000000000000000003', baselineDigest: 'a'.repeat(64),
  altText: 'Article reference list', decorative: false, confirmation: true as const };
test('capture attachment grammar freezes its operation reference without changing ordinary Library proposals', () => {
  expect(attachmentProposal(contentId, proposal)).toEqual(proposal);
  expect(attachmentProposal(contentId, { ...proposal, captureOperationId: 'abcd1234-5678-90ab-cdef-1234567890ab' }))
    .toEqual({ ...proposal, captureOperationId: 'abcd1234-5678-90ab-cdef-1234567890ab' });
  expect(() => attachmentProposal(contentId, { ...proposal, captureOperationId: 'invalid' })).toThrow('Review the chosen screenshot');
});
