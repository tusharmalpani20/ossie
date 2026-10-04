import { expect, test } from 'bun:test';
import * as shared from './index';
const projectId = '01K6M000000000000000000001';
const query = { q: '', kind: 'all' as const, status: 'all' as const, sort: 'newest' as const, page: 1, pageSize: 25 as const };
function item(n: number, kind: 'document' | 'demo' = 'document', changed: Record<string, unknown> = {}) {
  return { link: { id: '01K6M' + n.toString().padStart(21, '0'), projectId, contentId: '01K6M000000000000000000002', publicationId: '01K6M000000000000000000003', kind, name: 'Reference copy', slug: 'reference-copy', path: { organizationSlug: 'fact-book', projectSlug: 'research', linkSlug: 'reference-copy' }, createdAt: '2026-10-04T00:00:00.000Z', createdBy: { id: '01K6M000000000000000000004', name: 'Priya' }, expiresAt: null, revokedAt: null, revision: 1, ...changed }, contentTitle: 'Current research title', publishedAt: '2026-10-03T09:15:00.000Z', views: n };
}
const items = [item(9), item(8, 'demo', { expiresAt: '2026-10-05T00:00:00.000Z' }), item(7, 'demo', { expiresAt: '2026-10-05T00:00:00.000Z', revokedAt: '2026-10-04T12:00:00.000Z', revision: 2 })];
const receipt = { projectId, canManage: false, publicBaseUrl: 'https://ossie.example', asOf: '2026-10-05T00:00:00.000Z', ...query, total: 3, counts: { total: 3, active: 1, expired: 1, revoked: 1 }, items };

test('strict query preserves literal search and accepts deliberate sizes without ambiguous URL coercion', () => {
  const literal = { ...query, q: '  %_ annual  ', page: 1000000, pageSize: 100 as const };
  expect(shared.validateProjectSharedLinksQuery(literal)).toEqual(literal);
  expect(shared.parseProjectSharedLinksQuery(new URLSearchParams(Object.entries(literal).map(([k,v]) => [k,String(v)])))).toEqual(literal);
  for (const change of [{ q: '\0' }, { q: 'x'.repeat(2001) }, { page: 0 }, { page: 1000001 }, { page: 1.5 }, { pageSize: 26 }, { pageSize: '25' }, { kind: 'pdf' }, { status: 'inactive' }, { sort: 'recent' }, { extra: true }]) expect(shared.validateProjectSharedLinksQuery({ ...query, ...change })).toBeNull();
  const { sort: _sort, ...missing } = query;
  expect(shared.validateProjectSharedLinksQuery(missing)).toBeNull();
  expect(shared.validateProjectSharedLinksQuery(Object.assign(Object.create({ scope: 'foreign' }), query))).toBeNull();
  expect(shared.validateProjectSharedLinksQuery({ ...query, q: 'x'.repeat(2000) })).not.toBeNull();
  for (const suffix of ['&q=x', '&other=x', '&page=2']) expect(shared.parseProjectSharedLinksQuery(new URLSearchParams('q=&kind=all&status=all&sort=newest&page=1&pageSize=25' + suffix))).toBeNull();
  for (const page of ['01', '1.0', '1e2', '+1']) expect(shared.parseProjectSharedLinksQuery(new URLSearchParams(`q=&kind=all&status=all&sort=newest&page=${page}&pageSize=25`))).toBeNull();
});

test('mixed receipt clones frozen paths and labels with database-time expired/revoked precedence', () => {
  const parsed = shared.validateProjectSharedLinks(receipt);
  expect(parsed).toEqual(receipt);
  parsed!.items[0]!.link.path.projectSlug = 'changed'; parsed!.counts.active = 0;
  expect(items[0]!.link.path.projectSlug).toBe('research'); expect(receipt.counts.active).toBe(1);
  expect(shared.validateProjectSharedLinks({ ...receipt, status: 'revoked', total: 1, items: [items[2]] })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, status: 'expired', total: 1, items: [items[2]] })).toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, kind: 'document', total: 1, items: [items[0]] })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, kind: 'document' })).toBeNull();
});

test('receipt rejects forged scope, unsafe counts, foreign Link grammar and unsafe public bases', () => {
  for (const change of [{ projectId: '01K6M000000000000000000099' }, { canManage: 1 }, { asOf: '2026-10-05' }, { total: 4 }, { counts: { total: 3, active: 2, expired: 1, revoked: 1 } }, { counts: { total: 3, active: 1, expired: 1, revoked: 1, people: 3 } }, { counts: { total: Number.MAX_SAFE_INTEGER, active: Number.MAX_SAFE_INTEGER, expired: 1, revoked: 0 } }, { extra: true }]) expect(shared.validateProjectSharedLinks({ ...receipt, ...change })).toBeNull();
  for (const base of ['javascript:alert(1)', 'https://user:password@example.com', 'https://example.com/prefix', 'https://example.com?x=1', 'https://example.com/#hash', ' https://example.com']) expect(shared.validateProjectSharedLinks({ ...receipt, publicBaseUrl: base })).toBeNull();
  for (const change of [{ views: -1 }, { views: Number.MAX_SAFE_INTEGER + 1 }, { contentTitle: ' ' }, { contentTitle: 'x'.repeat(256) }, { publishedAt: '2026-10-03' }, { link: { ...items[0]!.link, kind: 'pdf' } }, { link: { ...items[0]!.link, publicationId: '../escape' } }, { link: { ...items[0]!.link, projectId: '01K6M000000000000000000099' } }]) expect(shared.validateProjectSharedLinks({ ...receipt, items: [{ ...items[0], ...change }, ...items.slice(1)] })).toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, items: [items[0], items[0], items[2]] })).toBeNull();
});

test('ordering and page lengths are exact while whole counts survive filtered zero and high pages', () => {
  expect(shared.validateProjectSharedLinks({ ...receipt, sort: 'oldest', items: [...items].reverse() })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, items: [...items].reverse() })).toBeNull();
  // Creation milliseconds dominate IDs; ties then use durable ID and fixed kind.
  const timed = [item(1, 'demo', { createdAt: '2026-10-04T00:00:00.001Z' }), item(9)];
  const activeTwo = { ...receipt, total: 2, counts: { total: 2, active: 2, expired: 0, revoked: 0 } };
  expect(shared.validateProjectSharedLinks({ ...activeTwo, items: timed })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...activeTwo, items: [...timed].reverse() })).toBeNull();
  expect(shared.validateProjectSharedLinks({ ...activeTwo, items: [item(9), { ...item(8), views: 0 }] })).not.toBeNull();
  const tied = [item(9, 'document'), item(9, 'demo')];
  expect(shared.validateProjectSharedLinks({ ...receipt, total: 2, counts: { total: 2, active: 2, expired: 0, revoked: 0 }, items: tied })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, total: 2, counts: { total: 2, active: 2, expired: 0, revoked: 0 }, items: [...tied].reverse() })).toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, q: 'absent', total: 0, items: [] })).not.toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, total: 0, items: [] })).toBeNull();
  expect(shared.validateProjectSharedLinks({ ...receipt, page: 2, items: [] })).not.toBeNull();
  for (const pageSize of [25,50,100] as const) {
    const page = Array.from({length: pageSize}, (_,i) => item(200-i));
    const value = { ...receipt, pageSize, total: pageSize+1, counts: { total: pageSize+1, active: pageSize+1, expired: 0, revoked: 0 }, items: page };
    expect(shared.validateProjectSharedLinks(value)).not.toBeNull();
    expect(shared.validateProjectSharedLinks({ ...value, items: page.slice(1) })).toBeNull();
    expect(shared.validateProjectSharedLinks({ ...value, page: 2, items: [item(1)] })).not.toBeNull();
  }
});

test('accepted trailing-slash public base produces one path separator in copied Link URLs', () => {
  const parsed = shared.validateProjectSharedLinks({ ...receipt, publicBaseUrl: 'https://ossie.example/' });
  expect(parsed).not.toBeNull();
  expect(parsed!.publicBaseUrl + shared.publicLinkPath(parsed!.items[0]!.link.path)).toBe('https://ossie.example/fact-book/research/share/reference-copy');
});
