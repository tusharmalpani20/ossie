import { expect, test } from 'bun:test';
import * as shared from './index';

const dependencies = { links: 2, activeLinks: 1, expiredLinks: 0, revokedLinks: 1,
  publications: 1, historyVersions: 3, referencedMedia: 2 };
const content = { id: '01K6M000000000000000000001', organizationId: '01K6M000000000000000000002',
  projectId: '01K6M000000000000000000003', kind: 'demo' as const, title: ' Current walkthrough ',
  generation: 2, revision: 7, lifecycleRevision: 2,
  deletedAt: '2020-01-01T12:00:00.000Z', recoveryDeadline: '2020-01-31T12:00:00.000Z' };
const deleted = { content, asOf: content.deletedAt, canRestore: true, dependencies };
const restored = { content: { ...content, lifecycleRevision: 3, deletedAt: null, recoveryDeadline: null },
  asOf: '2020-01-02T12:00:00.000Z', canRestore: false, dependencies };
const identity = { operationId: 'abcdef01-2345-0000-0000-123456789abc', actorId: '01K6M000000000000000000004' };
const deletion = { ...identity, action: 'delete' as const, review: deleted };
const restoration = { ...identity, action: 'restore' as const, review: restored };
const againDeleted = { ...deleted, content: { ...content, title: 'Later title', generation: 3, revision: 10,
  lifecycleRevision: 4, deletedAt: '2020-02-01T12:00:00.000Z', recoveryDeadline: '2020-03-02T12:00:00.000Z' },
  asOf: '2020-02-01T12:00:00.000Z' };

test('historical outcomes remain separate from newer current lifecycle state', () => {
  expect(typeof shared.validateContentLifecycleResult).toBe('function');
  for (const value of [{ operation: null, review: restored }, { operation: deletion, review: restored },
    { operation: restoration, review: againDeleted }]) {
    expect(shared.validateContentLifecycleResult(value)).toEqual(value);
  }
  // A current expired deletion can describe the same immutable successful Delete.
  const expired = { ...deleted, asOf: content.recoveryDeadline, canRestore: false };
  expect(shared.validateContentLifecycleResult({ operation: deletion, review: expired })).not.toBeNull();
});

test('result binds same scope, monotonic lifecycle and historical time', () => {
  for (const field of ['id','organizationId','projectId'] as const) {
    expect(shared.validateContentLifecycleResult({ operation: deletion, review: { ...restored,
      content: { ...restored.content, [field]: identity.actorId } } })).toBeNull();
  }
  expect(shared.validateContentLifecycleResult({ operation: deletion, review: { ...restored,
    content: { ...restored.content, kind: 'document' } } })).toBeNull();
  expect(shared.validateContentLifecycleResult({ operation: restoration, review: deleted })).toBeNull();
  expect(shared.validateContentLifecycleResult({ operation: restoration, review: { ...restored,
    asOf: '2020-01-01T12:00:00.000Z' } })).toBeNull();
});

test('same lifecycle revision preserves marker and deleted source snapshot', () => {
  for (const change of [{ deletedAt: null, recoveryDeadline: null }, { generation: 3 }, { revision: 8 },
    { title: 'Different deleted source' }, { deletedAt: '2020-01-01T13:00:00.000Z', recoveryDeadline: '2020-01-31T13:00:00.000Z' }]) {
    expect(shared.validateContentLifecycleResult({ operation: deletion, review: { ...deleted,
      asOf: '2020-01-02T12:00:00.000Z', canRestore: change.deletedAt === null ? false : true, content: { ...content, ...change } } })).toBeNull();
  }
  expect(shared.validateContentLifecycleResult({ operation: deletion, review: deleted })).not.toBeNull();
});

test('same Restore permits advanced authoring but refuses regression or unchanged-fence title substitution', () => {
  for (const change of [{ revision: 6 }, { generation: 1 }, { title: 'Unrecorded title' }]) {
    expect(shared.validateContentLifecycleResult({ operation: restoration, review: { ...restored,
      content: { ...restored.content, ...change } } })).toBeNull();
  }
  for (const change of [{ revision: 8, title: 'Edited walkthrough' }, { generation: 3, revision: 9, title: 'Restored Draft source' }]) {
    expect(shared.validateContentLifecycleResult({ operation: restoration, review: { ...restored,
      content: { ...restored.content, ...change } } })).not.toBeNull();
  }
});

test('exact plain envelope and nested validators return independent cloned snapshots', () => {
  const value = { operation: deletion, review: restored };
  for (const invalid of [null, [], { ...value, recovered: true }, { review: restored }, { ...value, operation: undefined },
    Object.assign(Object.create({ inherited: true }), value), { ...value, [Symbol('private')]: true },
    Object.defineProperty({ ...value }, 'private', { value: true }),
    { ...value, operation: { ...deletion, actorId: 'bad-id' } },
    { ...value, review: { ...restored, dependencies: { ...dependencies, links: 1 } } }]) {
    expect(shared.validateContentLifecycleResult(invalid)).toBeNull();
  }
  const before = JSON.stringify(value), result = shared.validateContentLifecycleResult(value)!;
  expect(result).not.toBe(value); expect(result.operation).not.toBe(value.operation);
  expect(result.review.content).not.toBe(restored.content);
  expect(result.review.dependencies).not.toBe(result.operation!.review.dependencies);
  result.review.content.title = 'Local copy'; result.operation!.review.dependencies.links = 0;
  expect(JSON.stringify(value)).toBe(before);
});
