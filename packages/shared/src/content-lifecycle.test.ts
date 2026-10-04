import { expect, test } from 'bun:test';
import * as shared from './index';
const content = { id: '01K6M000000000000000000001', organizationId: '01K6M000000000000000000002', projectId: '01K6M000000000000000000003', kind: 'document' as const, title: '  Find an article  ', generation: 2, revision: 9, lifecycleRevision: 1, deletedAt: null as string | null, recoveryDeadline: null as string | null };
const dependencies = { links: 3, activeLinks: 1, expiredLinks: 1, revokedLinks: 1, publications: 2, historyVersions: 9, referencedMedia: 4 };
const active = { content, asOf: '2026-10-05T12:00:00.000Z', canRestore: false, dependencies };
const deleted = { ...active, content: { ...content, kind: 'demo' as const, lifecycleRevision: 2, deletedAt: '2026-10-05T12:00:00.000Z', recoveryDeadline: '2026-11-04T12:00:00.000Z' }, canRestore: true };
const source = { kind: 'document' as const, expectedGeneration: 2, expectedRevision: 9, expectedLifecycleRevision: 1 };
const deletion = { ...source, confirmationTitle: content.title, dependencies };

test('active and deleted reviews preserve independent authoring/lifecycle versions and clone metadata', () => {
  expect(shared.CONTENT_RECOVERY_DAYS).toBe(30);
  const parsed = shared.validateContentLifecycleReview(active);
  expect(parsed).toEqual(active);
  expect(shared.validateContentLifecycleReview(deleted)).toEqual(deleted);
  parsed!.content.title = 'Copy only'; parsed!.dependencies.links = 0;
  expect(content.title).toBe('  Find an article  '); expect(dependencies.links).toBe(3);
});

test('recovery uses exact thirty-day UTC duration and excludes the deadline itself', () => {
  expect(shared.validateContentLifecycleReview({ ...deleted, asOf: '2026-11-04T11:59:59.999Z' })).not.toBeNull();
  expect(shared.validateContentLifecycleReview({ ...deleted, asOf: deleted.content.recoveryDeadline, canRestore: false })).not.toBeNull();
  expect(shared.validateContentLifecycleReview({ ...deleted, asOf: '2026-11-05T12:00:00.000Z', canRestore: false })).not.toBeNull();
  for (const changed of [{ content: { ...deleted.content, recoveryDeadline: '2026-11-04T12:00:00.001Z' } }, { asOf: '2026-10-05T11:59:59.999Z' }, { asOf: deleted.content.recoveryDeadline }, { canRestore: false }]) expect(shared.validateContentLifecycleReview({ ...deleted, ...changed })).toBeNull();
  expect(shared.validateContentLifecycleReview({ ...active, canRestore: true })).toBeNull();
  expect(shared.validateContentLifecycleReview({ ...active, content: { ...content, deletedAt: deleted.content.deletedAt } })).toBeNull();
  expect(shared.validateContentLifecycleReview({ ...active, content: { ...content, recoveryDeadline: deleted.content.recoveryDeadline } })).toBeNull();
});

test('reviews reject corrupt scope grammar, versions, dates, dependency partitions and extra private data', () => {
  for (const changed of [{ kind: 'pdf' }, { id: content.id.toLowerCase() }, { projectId: '../escape' }, { organizationId: null }, { title: ' ' }, { title: 'bad\0title' }, { title: 'x'.repeat(256) }, { generation: 0 }, { revision: 1.5 }, { lifecycleRevision: Number.MAX_SAFE_INTEGER + 1 }, { draft: {} }]) expect(shared.validateContentLifecycleReview({ ...active, content: { ...content, ...changed } })).toBeNull();
  for (const changed of [{ links: 4 }, { activeLinks: -1 }, { publications: '2' }, { historyVersions: 1.5 }, { historyVersions: 0 }, { referencedMedia: Infinity }, { activeLinks: Number.MAX_SAFE_INTEGER, links: Number.MAX_SAFE_INTEGER }, { media: [] }]) expect(shared.validateContentLifecycleReview({ ...active, dependencies: { ...dependencies, ...changed } })).toBeNull();
  for (const changed of [{ asOf: '2026-10-05' }, { asOf: '2026-10-05T12:00:00Z' }, { canRestore: 'false' }, { draftDigest: 'private' }]) expect(shared.validateContentLifecycleReview({ ...active, ...changed })).toBeNull();
  expect(shared.validateContentLifecycleReview(Object.assign(Object.create({ readable: true }), active))).toBeNull();
  expect(shared.validateContentLifecycleReview({ ...active, dependencies: { links: 0, activeLinks: 0, expiredLinks: 0, revokedLinks: 0, publications: 0, historyVersions: 1, referencedMedia: 0 } })).not.toBeNull();
});

test('delete and restore proposals are exact independent fences with preserved confirmation and cloned dependencies', () => {
  const parsed = shared.validateContentDeleteProposal(deletion);
  expect(parsed).toEqual(deletion);
  parsed!.dependencies.links = 0;
  expect(dependencies.links).toBe(3);
  expect(shared.validateContentRestoreProposal(source)).toEqual(source);
  expect(shared.validateContentRestoreProposal({ ...source, kind: 'demo' })).not.toBeNull();
  for (const changed of [{ kind: 'pdf' }, { expectedGeneration: 0 }, { expectedRevision: '9' }, { expectedLifecycleRevision: 1.5 }, { operationId: crypto.randomUUID() }]) {
    expect(shared.validateContentRestoreProposal({ ...source, ...changed })).toBeNull();
    expect(shared.validateContentDeleteProposal({ ...deletion, ...changed })).toBeNull();
  }
  for (const confirmationTitle of ['', ' ', 'bad\0title', 'x'.repeat(256)]) expect(shared.validateContentDeleteProposal({ ...deletion, confirmationTitle })).toBeNull();
  expect(shared.validateContentDeleteProposal(source)).toBeNull();
  expect(shared.validateContentRestoreProposal(deletion)).toBeNull();
  expect(shared.validateContentDeleteProposal({ ...deletion, dependencies: { ...dependencies, links: 4 } })).toBeNull();
});
