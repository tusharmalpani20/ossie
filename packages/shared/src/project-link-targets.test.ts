import { expect, test } from 'bun:test';
import * as shared from './index';
const projectId = '01K6M000000000000000000001', contentId = '01K6M000000000000000000002';
const query = { kind: 'all' as const, q: '', page: 1 };
const target = (id: string, kind: 'document' | 'demo' = 'document', publishedAt = '2026-10-05T00:00:00.000Z') => ({
  content: { id: contentId, projectId, kind, title: 'Reference walkthrough' }, publication: { id, publishedAt },
});
const newest = target('01K6M000000000000000000005');
const older = target('01K6M000000000000000000004', 'document', '2026-10-04T00:00:00.000Z');
const demo = { ...target('01K6M000000000000000000003', 'demo', '2026-10-03T00:00:00.000Z'), content: { ...newest.content, id: '01K6M000000000000000000006', kind: 'demo' as const, title: 'Find an article' } };
const receipt = { projectId, canManage: true, ...query, pageSize: 25 as const, total: 3, items: [newest, older, demo] };

test('target discovery preserves mixed-kind and multiple retained Publication descriptors with current Content titles', () => {
  expect(shared.validateProjectLinkTargetsQuery(query)).toEqual(query);
  const parsed = shared.validateProjectLinkTargets(receipt);
  expect(parsed).toEqual(receipt);
  expect(parsed?.items).toHaveLength(3);
  parsed!.items[0]!.content.title = 'Changed only in parsed copy';
  parsed!.items[0]!.publication.publishedAt = '2020-01-01T00:00:00.000Z';
  expect(newest.content.title).toBe('Reference walkthrough');
  expect(newest.publication.publishedAt).toBe('2026-10-05T00:00:00.000Z');
  expect(shared.validateProjectLinkTargets({ ...receipt, canManage: false })).not.toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, kind: 'document', total: 2, items: [newest, older] })).not.toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, kind: 'demo', total: 1, items: [demo] })).not.toBeNull();
});

test('query grammar is bounded and URL keys cannot be missing, repeated or silently normalized', () => {
  const literal = { ...query, q: '  New %_ guide  ', page: 1000000 };
  expect(shared.validateProjectLinkTargetsQuery(literal)).toEqual(literal);
  expect(shared.parseProjectLinkTargetsQuery(new URLSearchParams({ kind: 'all', q: literal.q, page: '1000000' }))).toEqual(literal);
  expect(shared.validateProjectLinkTargetsQuery({ ...query, q: 'x'.repeat(2000) })).not.toBeNull();
  for (const change of [{ kind: 'pdf' }, { kind: null }, { q: 'x'.repeat(2001) }, { q: '\0' }, { q: 1 }, { page: 0 }, { page: -1 }, { page: 1.5 }, { page: 1000001 }, { page: Infinity }, { page: '1' }, { pageSize: 25 }]) expect(shared.validateProjectLinkTargetsQuery({ ...query, ...change })).toBeNull();
  expect(shared.validateProjectLinkTargetsQuery(Object.assign(Object.create({ canManage: true }), query))).toBeNull();
  for (const params of ['kind=all&q=&page=1&kind=demo', 'kind=all&q=&q=&page=1', 'kind=all&q=&page=1&page=2', 'kind=all&q=&page=1&other=1', 'kind=all&page=1', 'kind=all&q=&page=01', 'kind=all&q=&page=1.0', 'kind=all&q=&page=1e2', 'kind=all&q=&page=+1']) expect(shared.parseProjectLinkTargetsQuery(new URLSearchParams(params))).toBeNull();
});

test('receipts reject foreign scope, extra metadata, invalid kind/title/date, duplicates and unstable ordering', () => {
  const badItems = [
    [newest, newest, demo], [older, newest, demo],
    [newest, { ...older, publication: { ...older.publication, publishedAt: newest.publication.publishedAt, id: '01K6M000000000000000000007' } }, demo],
    [{ ...newest, content: { ...newest.content, projectId: contentId } }, older, demo],
    [{ ...newest, content: { ...newest.content, kind: 'pdf' } }, older, demo],
    [{ ...newest, content: { ...newest.content, title: ' ' } }, older, demo],
    [{ ...newest, content: { ...newest.content, title: 'Bad\0title' } }, older, demo],
    [{ ...newest, publication: { ...newest.publication, id: '../foreign' } }, older, demo],
    [{ ...newest, content: { ...newest.content, title: 'x'.repeat(256) } }, older, demo],
    [{ ...newest, publication: { ...newest.publication, publishedAt: '2026-10-05' } }, older, demo],
    [{ ...newest, publication: { ...newest.publication, draft: {} } }, older, demo],
    [{ ...newest, content: { ...newest.content, id: contentId.toLowerCase() } }, older, demo],
  ];
  for (const items of badItems) expect(shared.validateProjectLinkTargets({ ...receipt, items })).toBeNull();
  for (const changed of [{ projectId: projectId.toLowerCase() }, { canManage: 'true' }, { pageSize: 50 }, { total: 4 }, { total: -1 }, { total: 1.5 }, { kind: 'document' }, { verified: true }]) expect(shared.validateProjectLinkTargets({ ...receipt, ...changed })).toBeNull();
});

test('zero and out-of-range pages remain truthful, with exact fixed-size populated pages', () => {
  expect(shared.validateProjectLinkTargets({ ...receipt, total: 0, items: [] })).not.toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, page: 2, items: [] })).not.toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, page: 2 })).toBeNull();
  const items = Array.from({ length: 25 }, (_, index) => target('01K6M' + (100 - index).toString().padStart(21, '0')));
  expect(shared.validateProjectLinkTargets({ ...receipt, total: 26, items })).not.toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, total: 26, items: items.slice(0, 24) })).toBeNull();
  expect(shared.validateProjectLinkTargets({ ...receipt, total: 26, page: 2, items: [older] })).not.toBeNull();
});
