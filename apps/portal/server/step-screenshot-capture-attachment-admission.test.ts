import { expect, test } from 'bun:test';
import { attachmentProposal } from './document-attachments';
const contentId = '01K6M000000000000000000001';
const proposal = { generation: 1, stepId: '01K6M000000000000000000002', assetId: null,
  attachmentAssetId: '01K6M000000000000000000003', baselineDigest: 'a'.repeat(64),
  altText: 'Article reference list', decorative: false, confirmation: true as const };
test('preparation grammar does not admit capture attachment before trusted receipt resolution exists', () => {
  expect(attachmentProposal(contentId, proposal)).toEqual(proposal);
  expect(() => attachmentProposal(contentId, { ...proposal, captureOperationId: 'abcd1234-5678-90ab-cdef-1234567890ab' }))
    .toThrow('Review the chosen screenshot');
});
