import { expect, test } from 'bun:test';
import * as shared from './index';

const operationId = 'abcdef01-2345-0000-0000-123456789abc';
const actorId = '01K6M000000000000000000004';
const dependencies = { links: 3, activeLinks: 1, expiredLinks: 1, revokedLinks: 1,
  publications: 2, historyVersions: 7, referencedMedia: 4 };
const content = { id: '01K6M000000000000000000001', organizationId: '01K6M000000000000000000002',
  projectId: '01K6M000000000000000000003', kind: 'document' as const, title: '  Retained instructions  ',
  generation: 2, revision: 7, lifecycleRevision: 2,
  deletedAt: '2020-01-01T12:00:00.000Z', recoveryDeadline: '2020-01-31T12:00:00.000Z' };
const deletion = { operationId, actorId, action: 'delete' as const,
  review: { content, asOf: content.deletedAt, canRestore: true, dependencies } };
const restoration = { operationId, actorId, action: 'restore' as const,
  review: { content: { ...content, lifecycleRevision: 3, deletedAt: null, recoveryDeadline: null },
    asOf: '2020-01-02T12:00:00.000Z', canRestore: false, dependencies } };

test('historical delete and restore receipts accept exact states for either kind without fresh-clock authority', () => {
  expect(typeof shared.validateContentLifecycleReceipt).toBe('function');
  for (const receipt of [deletion, restoration]) for (const kind of ['document', 'demo'] as const) {
    const input = { ...receipt, review: { ...receipt.review, content: { ...receipt.review.content, kind } } };
    expect(shared.validateContentLifecycleReceipt(input)).toEqual(input);
  }
  // The lower-case UUID grammar deliberately permits non-v4/variant identities.
  expect(shared.validateContentLifecycleReceipt({ ...deletion, operationId: '00000000-0000-0000-0000-000000000000' })).not.toBeNull();
});

test('action binds lifecycle state and minimum transition revision', () => {
  for (const receipt of [{ ...deletion, action: 'restore' }, { ...restoration, action: 'delete' },
    { ...deletion, action: 'purge' }, { ...deletion, action: 'Delete' }]) {
    expect(shared.validateContentLifecycleReceipt(receipt)).toBeNull();
  }
  for (const revision of [0, 1, 1.5, '2']) {
    expect(shared.validateContentLifecycleReceipt({ ...deletion,
      review: { ...deletion.review, content: { ...content, lifecycleRevision: revision } } })).toBeNull();
  }
  for (const revision of [1, 2, 2.5, '3']) {
    expect(shared.validateContentLifecycleReceipt({ ...restoration,
      review: { ...restoration.review, content: { ...restoration.review.content, lifecycleRevision: revision } } })).toBeNull();
  }
  expect(shared.validateContentLifecycleReceipt({ ...deletion,
    review: { ...deletion.review, content: { ...content, lifecycleRevision: 8 } } })).not.toBeNull();
  expect(shared.validateContentLifecycleReceipt({ ...restoration,
    review: { ...restoration.review, content: { ...restoration.review.content, lifecycleRevision: 9 } } })).not.toBeNull();
});

test('delete receipts require the exact recovery deadline and restorable asOf snapshot', () => {
  for (const changed of [{ recoveryDeadline: null }, { deletedAt: null },
    { recoveryDeadline: '2020-01-31T12:00:00.001Z' }, { deletedAt: '2020-01-01T12:00:00Z' }]) {
    expect(shared.validateContentLifecycleReceipt({ ...deletion,
      review: { ...deletion.review, content: { ...content, ...changed } } })).toBeNull();
  }
  expect(shared.validateContentLifecycleReceipt({ ...deletion, review: { ...deletion.review,
    asOf: content.recoveryDeadline, canRestore: false } })).toBeNull();
  expect(shared.validateContentLifecycleReceipt({ ...deletion, review: { ...deletion.review,
    asOf: '2020-01-31T11:59:59.999Z' } })).not.toBeNull();
  expect(shared.validateContentLifecycleReceipt({ ...restoration,
    review: { ...restoration.review, canRestore: true } })).toBeNull();
});

test('receipts reject noncanonical identities, alternate keys and nonplain or extra outer fields', () => {
  for (const value of [null, [], 'receipt', Object.create(null),
    Object.assign(Object.create({ inherited: true }), deletion), { ...deletion, operation: operationId },
    { ...deletion, actor: actorId }, { ...deletion, draft: {} }]) {
    expect(shared.validateContentLifecycleReceipt(value)).toBeNull();
  }
  for (const id of [operationId.toUpperCase(), 'not-an-operation', operationId.replaceAll('-', ''), 1, null]) {
    expect(shared.validateContentLifecycleReceipt({ ...deletion, operationId: id })).toBeNull();
  }
  for (const id of [actorId.toLowerCase(), '81K6M000000000000000000004', 'bad-id', 1, null]) {
    expect(shared.validateContentLifecycleReceipt({ ...deletion, actorId: id })).toBeNull();
  }
  const missing = { actorId, action: 'delete', review: deletion.review };
  expect(shared.validateContentLifecycleReceipt({ ...missing, operation: operationId })).toBeNull();
  expect(shared.validateContentLifecycleReceipt({ ...deletion, [Symbol('private')]: true })).toBeNull();
  expect(shared.validateContentLifecycleReceipt(Object.defineProperty({ ...deletion }, 'private', { value: true }))).toBeNull();
});

test('review validation remains strict and cloned receipts do not mutate aliased retained snapshots', () => {
  for (const review of [{ ...deletion.review, draft: {} }, { ...deletion.review, canRestore: 'true' },
    { ...deletion.review, content: { ...content, projectId: actorId.toLowerCase() } },
    { ...deletion.review, dependencies: { ...dependencies, links: 2 } }]) {
    expect(shared.validateContentLifecycleReceipt({ ...deletion, review })).toBeNull();
  }
  const before = JSON.stringify(deletion);
  Object.freeze(content); Object.freeze(dependencies); Object.freeze(deletion.review); Object.freeze(deletion);
  const first = shared.validateContentLifecycleReceipt(deletion)!;
  const second = shared.validateContentLifecycleReceipt({ ...deletion })!;
  expect(first).not.toBe(deletion); expect(first.review).not.toBe(deletion.review);
  expect(first.review.content).not.toBe(content); expect(first.review.dependencies).not.toBe(dependencies);
  first.review.content.title = 'Receipt copy only'; first.review.dependencies.links = 0;
  expect(JSON.stringify(deletion)).toBe(before);
  expect(second.review.content.title).toBe(content.title);
  expect(second.review.dependencies.links).toBe(3);
});
