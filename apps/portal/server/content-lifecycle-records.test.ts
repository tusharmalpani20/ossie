import { expect, test } from 'bun:test';
import type { ContentLifecycleReceipt } from '@ossie/shared';
import { ApiError } from './core';
import { extensionDigest } from './extension-protocol';
import { contentLifecycleAuditSummary, contentLifecycleProposalDigest, validateContentLifecycleRecord,
  validateContentLifecyclePredecessor } from './content-lifecycle-records';

const actorId = '01K6M000000000000000000001';
const contentId = '01K6M000000000000000000002';
const projectId = '01K6M000000000000000000003';
const organizationId = '01K6M000000000000000000004';
const auditId = '01K6M000000000000000000005';
const previousAuditId = '01K6M000000000000000000006';
const foreignId = '01K6M000000000000000000007';
const operationId = 'abcdef01-2345-0000-0000-123456789abc';
function tuple(action: 'delete' | 'restore' = 'delete', kind: 'document' | 'demo' = 'document', revision = action === 'delete' ? 2 : 3) {
  const receipt: ContentLifecycleReceipt = { operationId, actorId, action, review: {
    content: { id: contentId, projectId, organizationId, kind, title: 'Retained private copy',
      generation: 2, revision: 9, lifecycleRevision: revision,
      deletedAt: action === 'delete' ? '2020-01-01T00:00:00.000Z' : null,
      recoveryDeadline: action === 'delete' ? '2020-01-31T00:00:00.000Z' : null },
    asOf: '2020-01-02T00:00:00.000Z', canRestore: action === 'delete',
    dependencies: { links: 3, activeLinks: 1, expiredLinks: 1, revokedLinks: 1,
      publications: 2, historyVersions: 9, referencedMedia: 4 } } };
  const receiptText = JSON.stringify(receipt), receiptDigest = extensionDigest(receiptText);
  const source = { kind, expectedGeneration: 2, expectedRevision: 9, expectedLifecycleRevision: revision - 1 };
  const proposal = action === 'delete' ? { ...source, confirmationTitle: 'Retained private copy', dependencies: receipt.review.dependencies } : source;
  // Independent expected bytes, rather than the production digest helper under test.
  const proposalDigest = extensionDigest(JSON.stringify({ contentId, action, proposal }));
  const summary = { operationId, kind, previousLifecycleRevision: revision - 1,
    previousLifecycleAuditId: action === 'delete' && revision === 2 ? null : previousAuditId,
    proposalDigest, receiptDigest };
  const row = { actor_id: actorId, operation_id: operationId, project_id: projectId, content_id: contentId,
    kind, action, proposal_digest: proposalDigest, receipt_text: receiptText, receipt_digest: receiptDigest,
    audit_event_id: auditId };
  const audit = { id: auditId, actor_id: actorId, organization_id: organizationId, project_id: projectId,
    target_id: contentId, operation: `content.${kind}.${action === 'delete' ? 'deleted' : 'restored'}`, summary };
  return { receipt, row, audit, proposal, expected: { actorId, operationId, contentId, projectId, organizationId, kind, action } };
}
function conflict(work: () => unknown) {
  let failure: unknown;
  try { work(); } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(ApiError);
  if (!(failure instanceof ApiError)) throw Error('Corrupt lifecycle records must reject.');
  expect(failure.status).toBe(409);
  expect(failure.message).toBe('This lifecycle operation could not be confirmed. Check the current state.');
}
function reseal(input: ReturnType<typeof tuple>, text: string) {
  const receiptDigest = extensionDigest(text);
  return { row: { ...input.row, receipt_text: text, receipt_digest: receiptDigest },
    audit: { ...input.audit, summary: { ...input.audit.summary, receiptDigest } } };
}

test('historical both-kind outcomes bind complete stored and Audit scope independently of current time', () => {
  for (const kind of ['document', 'demo'] as const) for (const action of ['delete', 'restore'] as const) {
    const value = tuple(action, kind);
    expect(validateContentLifecycleRecord(value.row, value.audit, value.expected, value.row.proposal_digest)).toEqual(value.receipt);
    expect(validateContentLifecycleRecord(value.row, value.audit)).toEqual(value.receipt);
    expect(contentLifecycleAuditSummary(value.receipt, value.row.proposal_digest, value.row.receipt_digest,
      value.audit.summary.previousLifecycleAuditId)).toEqual(value.audit.summary);
  }
  const later = tuple('delete', 'demo', 4);
  expect(validateContentLifecycleRecord(later.row, later.audit)).toEqual(later.receipt);
});

test('sealed receipt bytes and lower-case SHA claims are checked before private outcome is returned', () => {
  const value = tuple();
  for (const changed of [{ receipt_text: value.row.receipt_text + ' ' }, { receipt_digest: '0'.repeat(64) },
    { receipt_digest: value.row.receipt_digest.toUpperCase() }, { proposal_digest: value.row.proposal_digest.toUpperCase() },
    { proposal_digest: 'not-a-sha' }, { receipt_text: null }]) {
    conflict(() => validateContentLifecycleRecord({ ...value.row, ...changed }, value.audit));
  }
  const invalidJson = reseal(value, '{"review":');
  conflict(() => validateContentLifecycleRecord(invalidJson.row, invalidJson.audit));
  for (const raw of [{ ...value.receipt, draft: {} }, { ...value.receipt, action: 'restore' },
    { ...value.receipt, review: { ...value.receipt.review, dependencies: { ...value.receipt.review.dependencies, links: 2 } } }]) {
    const sealed = reseal(value, JSON.stringify(raw));
    conflict(() => validateContentLifecycleRecord(sealed.row, sealed.audit));
  }
  conflict(() => validateContentLifecycleRecord(value.row, value.audit, value.expected, extensionDigest('Different frozen proposal')));
});

test('the receipt ceiling measures UTF8 bytes, accepting exactly16384 but rejecting multibyte excess', () => {
  const value = tuple();
  const exact = reseal(value, value.row.receipt_text + ' '.repeat(16384 - Buffer.byteLength(value.row.receipt_text)));
  expect(validateContentLifecycleRecord(exact.row, exact.audit)).toEqual(value.receipt);
  const unicode = JSON.stringify({ ...value.receipt,
    review: { ...value.receipt.review, content: { ...value.receipt.review.content, title: '界'.repeat(255) } } });
  const text = unicode + ' '.repeat(16383 - unicode.length);
  expect(text.length).toBeLessThan(16384); expect(Buffer.byteLength(text)).toBeGreaterThan(16384);
  const oversized = reseal(value, text);
  conflict(() => validateContentLifecycleRecord(oversized.row, oversized.audit));
});

test('columns and optional expected scope cannot relabel a valid sealed receipt or disclose another actor operation', () => {
  const value = tuple();
  for (const changed of [{ actor_id: foreignId }, { operation_id: '11111111-1111-1111-1111-111111111111' },
    { project_id: foreignId }, { content_id: foreignId }, { kind: 'demo' }, { action: 'restore' },
    { audit_event_id: foreignId }, { actor_id: null }, { content_id: null }]) {
    conflict(() => validateContentLifecycleRecord({ ...value.row, ...changed }, value.audit));
  }
  for (const changed of [{ actorId: foreignId }, { operationId: '11111111-1111-1111-1111-111111111111' },
    { contentId: foreignId }, { projectId: foreignId }, { organizationId: foreignId },
    { kind: 'demo' as const }, { action: 'restore' as const }]) {
    conflict(() => validateContentLifecycleRecord(value.row, value.audit, { ...value.expected, ...changed }));
  }
  const foreignReceipt = { ...value.receipt, actorId: foreignId };
  const sealed = reseal(value, JSON.stringify(foreignReceipt));
  conflict(() => validateContentLifecycleRecord(sealed.row, sealed.audit));
});

test('Audit actor, target, operation and exact transition summary are immutable receipt bindings', () => {
  const value = tuple();
  for (const changed of [{ id: foreignId }, { actor_id: foreignId }, { organization_id: foreignId },
    { project_id: foreignId }, { target_id: foreignId }, { operation: 'content.demo.deleted' },
    { operation: 'content.document.restored' }, { summary: null }]) {
    conflict(() => validateContentLifecycleRecord(value.row, { ...value.audit, ...changed }));
  }
  for (const changed of [{ operationId: '11111111-1111-1111-1111-111111111111' }, { kind: 'demo' },
    { previousLifecycleRevision: 2 }, { previousLifecycleRevision: '1' }, { previousLifecycleAuditId: previousAuditId },
    { proposalDigest: extensionDigest('Other proposal') }, { receiptDigest: extensionDigest('Other receipt') },
    { previousName: 'Private extra field' }]) {
    conflict(() => validateContentLifecycleRecord(value.row, { ...value.audit, summary: { ...value.audit.summary, ...changed } }));
  }
  const withSymbol = { ...value.audit.summary, [Symbol('private')]: true };
  conflict(() => validateContentLifecycleRecord(value.row, { ...value.audit, summary: withSymbol }));
});

test('only first deletion has a null prior Audit; later transitions need a canonical ID without prior-chain lookup', () => {
  for (const value of [tuple('restore'), tuple('delete', 'document', 4)]) {
    for (const previousLifecycleAuditId of [null, 'bad-id', previousAuditId.toLowerCase()]) {
      conflict(() => validateContentLifecycleRecord(value.row,
        { ...value.audit, summary: { ...value.audit.summary, previousLifecycleAuditId } }));
      conflict(() => contentLifecycleAuditSummary(value.receipt, value.row.proposal_digest, value.row.receipt_digest, previousLifecycleAuditId));
    }
  }
  const value = tuple();
  conflict(() => contentLifecycleAuditSummary(value.receipt, value.row.proposal_digest, value.row.receipt_digest, previousAuditId));
  conflict(() => contentLifecycleAuditSummary(value.receipt, 'bad-sha', value.row.receipt_digest, null));
});

test('proposal digests normalize exact API grammar and reconstruct the sealed outcome independently', () => {
  for (const action of ['delete', 'restore'] as const) for (const kind of ['document', 'demo'] as const) {
    const value = tuple(action, kind);
    expect(contentLifecycleProposalDigest(contentId, action, value.proposal)).toBe(value.row.proposal_digest);
    const reversed = Object.fromEntries(Object.entries(value.proposal).reverse());
    expect(contentLifecycleProposalDigest(contentId, action, reversed)).toBe(value.row.proposal_digest);
    for (const changed of [{ ...value.proposal, expectedRevision: '9' }, { ...value.proposal, private: true }]) {
      let failure: unknown;
      try { contentLifecycleProposalDigest(contentId, action, changed); } catch (error) { failure = error; }
      expect(failure).toBeInstanceOf(ApiError);
      expect((failure as ApiError).status).toBe(422);
    }
    // Matching receipt/Audit hashes are insufficient if the proposal describes other source facts.
    const otherDigest = extensionDigest(JSON.stringify({ contentId, action, proposal: { ...value.proposal, expectedRevision: 8 } }));
    conflict(() => validateContentLifecycleRecord({ ...value.row, proposal_digest: otherDigest },
      { ...value.audit, summary: { ...value.audit.summary, proposalDigest: otherDigest } }));
    const changedRevision = reseal(value, JSON.stringify({ ...value.receipt,
      review: { ...value.receipt.review, content: { ...value.receipt.review.content, revision: 10 } } }));
    conflict(() => validateContentLifecycleRecord(changedRevision.row, changedRevision.audit));
  }
  const value = tuple();
  for (const review of [
    { ...value.receipt.review, content: { ...value.receipt.review.content, title: 'Other reviewed title' } },
    { ...value.receipt.review, dependencies: { ...value.receipt.review.dependencies, activeLinks: 0, expiredLinks: 2 } },
  ]) {
    const sealed = reseal(value, JSON.stringify({ ...value.receipt, review }));
    conflict(() => validateContentLifecycleRecord(sealed.row, sealed.audit));
  }
});

test('returned receipt clones retained private snapshot and leaves stored tuple untouched', () => {
  const value = tuple();
  const before = JSON.stringify(value);
  const result = validateContentLifecycleRecord(value.row, value.audit);
  result.review.content.title = 'Returned copy'; result.review.dependencies.links = 0;
  expect(JSON.stringify(value)).toBe(before);
  expect(validateContentLifecycleRecord(value.row, value.audit)).toEqual(value.receipt);
});

test('one predecessor permits first deletion, peer Restore and later Delete after active authoring changes', () => {
  const deleted = tuple().receipt;
  const restored = { ...tuple('restore').receipt, actorId: foreignId,
    review: { ...tuple('restore').receipt.review, asOf: '2020-01-03T00:00:00.000Z' } };
  expect(validateContentLifecyclePredecessor(deleted, null)).toBeUndefined();
  expect(validateContentLifecyclePredecessor(restored, deleted)).toBeUndefined();
  const later = tuple('delete', 'document', 4).receipt;
  later.review.asOf = '2020-01-04T00:00:00.000Z';
  later.review.content = { ...later.review.content, generation: 3, revision: 15, title: 'Active authoring changed this title',
    deletedAt: later.review.asOf, recoveryDeadline: '2020-02-03T00:00:00.000Z' };
  const before = JSON.stringify([restored, later]);
  expect(validateContentLifecyclePredecessor(later, restored)).toBeUndefined();
  expect(JSON.stringify([restored, later])).toBe(before);
  for (const kind of ['document', 'demo'] as const) {
    expect(validateContentLifecyclePredecessor(tuple('restore', kind).receipt, tuple('delete', kind).receipt)).toBeUndefined();
  }
});

test('Restore is fenced by the prior saved Delete window and unchanged authoring source', () => {
  const deleted = tuple().receipt, restored = tuple('restore').receipt;
  for (const asOf of ['2020-01-31T00:00:00.000Z', '2020-02-01T00:00:00.000Z']) {
    conflict(() => validateContentLifecyclePredecessor({ ...restored, review: { ...restored.review, asOf } }, deleted));
  }
  expect(validateContentLifecyclePredecessor({ ...restored,
    review: { ...restored.review, asOf: '2020-01-30T23:59:59.999Z' } }, deleted)).toBeUndefined();
  for (const changed of [{ generation: 3 }, { revision: 10 }, { title: 'Changed hidden title' }]) {
    conflict(() => validateContentLifecyclePredecessor({ ...restored,
      review: { ...restored.review, content: { ...restored.review.content, ...changed } } }, deleted));
  }
});

test('a subsequent Delete permits authoring advances but cannot regress or substitute an unchanged source fence', () => {
  const restored = tuple('restore').receipt;
  const later = tuple('delete', 'document', 4).receipt;
  later.review.asOf = '2020-01-04T00:00:00.000Z';
  later.review.content.deletedAt = later.review.asOf;
  later.review.content.recoveryDeadline = '2020-02-03T00:00:00.000Z';
  for (const changed of [{ generation: 1 }, { revision: 8 }, { title: 'Unrecorded title substitution' }]) {
    conflict(() => validateContentLifecyclePredecessor({ ...later, review: { ...later.review,
      content: { ...later.review.content, ...changed } } }, restored));
  }
  expect(validateContentLifecyclePredecessor(later, restored)).toBeUndefined();
});

test('predecessor rejects wrong identity, skipped lifecycle state, repeated action and reversed chronology', () => {
  const deleted = tuple().receipt, restored = tuple('restore').receipt;
  for (const changed of [{ id: foreignId }, { projectId: foreignId }, { organizationId: foreignId }, { kind: 'demo' as const }]) {
    conflict(() => validateContentLifecyclePredecessor(restored,
      { ...deleted, review: { ...deleted.review, content: { ...deleted.review.content, ...changed } } }));
  }
  conflict(() => validateContentLifecyclePredecessor({ ...restored,
    review: { ...restored.review, content: { ...restored.review.content, lifecycleRevision: 5 } } }, deleted));
  conflict(() => validateContentLifecyclePredecessor(tuple('delete', 'document', 3).receipt, deleted));
  conflict(() => validateContentLifecyclePredecessor(tuple('restore', 'document', 4).receipt, restored));
  conflict(() => validateContentLifecyclePredecessor({ ...restored,
    review: { ...restored.review, asOf: '2020-01-01T23:59:59.999Z' } }, deleted));
  conflict(() => validateContentLifecyclePredecessor(restored, null));
  conflict(() => validateContentLifecyclePredecessor(tuple('delete', 'document', 4).receipt, null));
  conflict(() => validateContentLifecyclePredecessor({ ...restored, actorId: 'bad-id' }, deleted));
  conflict(() => validateContentLifecyclePredecessor(restored, { ...deleted, operationId: 'bad-id' }));
});
