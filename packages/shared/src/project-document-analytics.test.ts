import { expect, test } from 'bun:test';
import { validateProjectDocumentAnalytics, validateProjectDocumentAnalyticsQuery, type ProjectDocumentAnalytics } from './project-document-analytics';
const projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const query = { from: '2026-10-01', to: '2026-10-01', status: 'all' as const, page: 1 };
const row = (suffix: string, views: number, started: number, completed: number) => ({ link: { id: '01M42KX1YAJFA2YDJ5KA94KB7' + suffix, contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId, publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'document' as const, name: 'Help article', slug: 'help-article', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'help-article' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 }, documentTitle: 'Current Document title', publishedAt: '2026-09-30T00:00:00.000Z', views, started, completed, completionRate: started ? completed / started : null });
const receipt: ProjectDocumentAnalytics = { ...query, projectId, asOf: '2026-10-04T00:00:00.000Z', pageSize: 25, totalLinks: 2, activeLinks: 2, linkedDocuments: 1, views: 12, started: 10, completed: 3, completionRate: .3, previousViews: 7, dailyViews: [{ date: query.from, views: 12 }], links: [row('Z', 10, 9, 2), row('Y', 2, 1, 1)] };
test('exact Project query accepts real bounded UTC dates and numeric bounded pages', () => {
  expect(validateProjectDocumentAnalyticsQuery(query)).toEqual(query);
  for (const changed of [{ page: '1' }, { page: 0 }, { page: 1.5 }, { page: 1000001 }, { status: 'deleted' }, { from: '2026-02-29' }, { extra: true }, { to: '2028-10-01' }]) expect(validateProjectDocumentAnalyticsQuery({ ...query, ...changed })).toBeNull();
});
test('weighted multi-Link totals bind scope, full daily cohort and stable page rows', () => {
  expect(validateProjectDocumentAnalytics(receipt)).toEqual(receipt);
  for (const changed of [{ completionRate: (.2222222222222222 + 1) / 2 }, { started: 13 }, { views: Number.MAX_SAFE_INTEGER + 1 }, { previousViews: -1 }, { asOf: '2026-10-04' }, { activeLinks: 3 }, { linkedDocuments: 0 }, { dailyViews: [{ date: query.from, views: 11 }] }, { links: [...receipt.links].reverse() }, { links: [receipt.links[0], receipt.links[0]] }, { links: [receipt.links[0]] }, { links: receipt.links.map(r => ({ ...r, link: { ...r.link, projectId: r.link.id } })) }, { links: receipt.links.map(r => ({ ...r, documentTitle: 'x'.repeat(256) })) }, { extra: 'identity' }]) expect(validateProjectDocumentAnalytics({ ...receipt, ...changed })).toBeNull();
});
test('filtered status uses current asOf and revocation precedence; high pages keep whole totals', () => {
  const expired = { ...receipt, status: 'expired', activeLinks: 0, links: receipt.links.map(r => ({ ...r, link: { ...r.link, expiresAt: receipt.asOf } })) };
  expect(validateProjectDocumentAnalytics(expired)).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...expired, links: expired.links.map(r => ({ ...r, link: { ...r.link, revokedAt: receipt.asOf } })) })).toBeNull();
  expect(validateProjectDocumentAnalytics({ ...expired, status: 'revoked', links: expired.links.map(r => ({ ...r, link: { ...r.link, revokedAt: receipt.asOf } })) })).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...receipt, status: 'active' })).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...receipt, page: 3, links: [] })).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...receipt, page: 2 })).toBeNull();
  const zero = { ...receipt, links: [], totalLinks: 0, activeLinks: 0, linkedDocuments: 0, views: 0, started: 0, completed: 0, completionRate: null, previousViews: 0, dailyViews: [{ date: query.from, views: 0 }] };
  expect(validateProjectDocumentAnalytics(zero)).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...zero, views: 1, dailyViews: [{ date: query.from, views: 1 }] })).toBeNull();
});
test('partial pages retain whole-cohort totals while binding exact page length and row bounds', () => {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const firstPage = { ...receipt, totalLinks: 26, activeLinks: 26, links: Array.from({ length: 25 }, (_, index) => row(alphabet[31 - index]!, index === 0 ? 10 : 0, index === 0 ? 9 : 0, index === 0 ? 2 : 0)) };
  expect(validateProjectDocumentAnalytics(firstPage)).not.toBeNull();
  const secondPage = { ...firstPage, page: 2, links: [row('6', 2, 1, 1)] };
  expect(validateProjectDocumentAnalytics(secondPage)).not.toBeNull();
  expect(validateProjectDocumentAnalytics({ ...secondPage, links: [] })).toBeNull();
  expect(validateProjectDocumentAnalytics({ ...secondPage, links: [row('6', 13, 1, 1)] })).toBeNull();
  expect(validateProjectDocumentAnalytics({ ...firstPage, activeLinks: 24 })).toBeNull();
});
