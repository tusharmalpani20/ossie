import { expect, test } from 'bun:test';
import * as shared from './index';

const query = { kind: 'document' as const, q: '', sort: 'newest' as const, page: 1, pageSize: 25 as const };
const content = { id: '01K6M000000000000000000001', organizationId: '01K6M000000000000000000002', projectId: '01K6M000000000000000000003', kind: 'document' as const, title: '  Find %_\\ an article  ', generation: 2, revision: 9, lifecycleRevision: 2, deletedAt: '2026-10-05T12:00:00.000Z', recoveryDeadline: '2026-11-04T12:00:00.000Z' };
const item = { content, canRestore: true };
const page = { organizationId: content.organizationId, projectId: content.projectId, asOf: '2026-10-05T12:00:00.000Z', query, page: 1, total: 1, totalAll: 1, items: [item] };

test('recovery query preserves literal whitespace and rejects ambiguous wire fields', () => {
  const literal = { ...query, q: '  source %_\\  ' };
  expect(shared.validateContentRecoveryQuery(literal)).toEqual(literal);
  const params = new URLSearchParams(Object.entries(literal).map(([key,value]) => [key,String(value)]));
  expect(shared.parseContentRecoveryQuery(params)).toEqual(literal);
  for (const change of ['page=01', 'page=1e0', 'pageSize=025', 'kind=all', 'sort=updated']) {
    const changed = new URLSearchParams(params); const [key,value] = change.split('='); changed.set(key!,value!);
    expect(shared.parseContentRecoveryQuery(changed)).toBeNull();
  }
  params.append('q','different'); expect(shared.parseContentRecoveryQuery(params)).toBeNull();
  for (const changed of [{ q: 'x'.repeat(2001) }, { q: 'bad\0search' }, { page: 1000001 }, { pageSize: 10 }, { scope: 'private' }])
    expect(shared.validateContentRecoveryQuery({ ...query, ...changed })).toBeNull();
});

test('recovery metadata clones rows and separates true empty from literal no-match', () => {
  const parsed = shared.validateContentRecoveryPage(page);
  expect(parsed).toEqual(page); parsed!.items[0]!.content.title = 'Clone only';
  expect(content.title).toBe('  Find %_\\ an article  ');
  expect(shared.validateContentRecoveryPage({ ...page, total: 0, totalAll: 0, items: [] })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, query: { ...query, q: 'source %_\\' }, total: 0, totalAll: 2, items: [] })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, total: 0, totalAll: 2, items: [] })).toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, asOf: content.recoveryDeadline, items: [{ ...item, canRestore: false }] })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, asOf: content.recoveryDeadline })).toBeNull();
});

test('requested page is separate from effective clamped page with exact bounded row count', () => {
  expect(shared.validateContentRecoveryPage({ ...page, query: { ...query, page: 100 } })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, query: { ...query, page: 100 }, page: 100 })).toBeNull();
  for (const changed of [{ total: 2 }, { totalAll: 0 }, { items: [] }, { items: [item,item], total: 2, totalAll: 2 }, { total: Infinity }, { totalAll: -1 }, { page: 0 }, { draft: {} }])
    expect(shared.validateContentRecoveryPage({ ...page, ...changed })).toBeNull();
});

test('recently deleted rows have stable descending time and Content-id order', () => {
  const newerId = { ...item, content: { ...content, id: '01K6M000000000000000000004' } };
  const older = { ...item, content: { ...content, id: '01K6M000000000000000000005', deletedAt: '2026-10-04T12:00:00.000Z', recoveryDeadline: '2026-11-03T12:00:00.000Z' } };
  const pair = { ...page, total: 2, totalAll: 2 };
  expect(shared.validateContentRecoveryPage({ ...pair, items: [newerId,item] })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...pair, items: [item,newerId] })).toBeNull();
  expect(shared.validateContentRecoveryPage({ ...pair, items: [item,older] })).not.toBeNull();
  expect(shared.validateContentRecoveryPage({ ...pair, items: [older,item] })).toBeNull();
});

test('recovery page rejects active, unknown legacy, wrong-scope and extra private metadata', () => {
  for (const changed of [{ lifecycleRevision: 1 }, { deletedAt: null, recoveryDeadline: null }, { projectId: content.id }, { organizationId: content.id }, { kind: 'demo' }, { recoveryDeadline: '2026-11-04T12:00:00.001Z' }, { title: ' ' }, { draft: {} }])
    expect(shared.validateContentRecoveryPage({ ...page, items: [{ ...item, content: { ...content, ...changed } }] })).toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, items: [{ ...item, dependencies: {} }] })).toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, items: [{ ...item, content: { ...content, [Symbol('private')]: 'hidden' } }] })).toBeNull();
  expect(shared.validateContentRecoveryPage({ ...page, query: { ...query, kind: 'demo' }, items: [{ ...item, content: { ...content, kind: 'demo' } }] })).not.toBeNull();
});
