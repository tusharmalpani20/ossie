import { expect, test } from 'bun:test';
import * as shared from './index';
const projectId = '01M42KX1QWGDZ4426A3XNFS4BW';
const link = { id: '01M42KX1YAJFA2YDJ5KA94KB7Y', contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId, publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'document' as const, name: 'Help article', slug: 'help-article', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'help-article' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 };
const document = { link, contentTitle: 'Find an article', publishedAt: '2026-10-01T00:00:00.000Z', views: 3, started: 3, completed: 1, completionRate: 1 / 3 };
const demo = { ...document, link: { ...link, id: '01M42KX1YAJFA2YDJ5KA94KB7Z', contentId: '01M42KX1W0NAFZ9ESV645KZS2Y', kind: 'demo' as const, createdAt: '2026-10-02T00:00:00.000Z' }, contentTitle: 'Verify references', views: 1, started: 1, completed: 1, completionRate: 1 };
const receipt = { from: '2026-10-01', to: '2026-10-02', status: 'all' as const, page: 1, kind: 'all' as const, projectId, asOf: '2026-10-04T00:00:00.000Z', pageSize: 25 as const, totalLinks: 2, activeLinks: 2, linkedContents: 2, views: 4, started: 4, completed: 2, completionRate: 0.5, previousViews: 3, dailyViews: [{ date: '2026-10-01', views: 3 }, { date: '2026-10-02', views: 1 }], links: [demo, document] };

test('mixed Project metrics weight independent Link counts rather than average completion rates', () => {
  expect(shared.validateProjectAnalytics(receipt)).toEqual(receipt);
  expect(shared.validateProjectAnalytics({ ...receipt, completionRate: (1 + 1 / 3) / 2 })).toBeNull();
  const page = { ...receipt, page: 2, totalLinks: 26, activeLinks: 26, views: 100, started: 100, completed: 50, completionRate: 0.5, links: [demo], dailyViews: [{ date: '2026-10-01', views: 99 }, { date: '2026-10-02', views: 1 }] };
  expect(shared.validateProjectAnalytics(page)).toEqual(page);
});

test('neutral Project query is exact and bounded, with an explicit kind filter', () => {
  const query: shared.ProjectAnalyticsQuery = { from: receipt.from, to: receipt.to, status: receipt.status, page: 1, kind: 'demo' };
  expect(shared.validateProjectAnalyticsQuery(query)).toEqual(query);
  for (const patch of [{ kind: 'unknown' }, { kind: undefined }, { page: 0 }, { page: 1.5 }, { page: 1e6 + 1 }, { from: '2026-02-29' }, { extra: true }]) expect(shared.validateProjectAnalyticsQuery({ ...query, ...patch })).toBeNull();
  expect(shared.validateDemoAnalyticsQuery({ from: receipt.from, to: receipt.to, status: receipt.status, page: 1 })).not.toBeNull();
  expect(shared.validateDemoAnalyticsQuery(query)).toBeNull();
});

test('Project receipts reject scope, kind, order, cohort, page and total corruption', () => {
  for (const patch of [
    { kind: 'demo' }, { kind: 'document' }, { linkedContents: 1 }, { linkedContents: 0 }, { activeLinks: 1 },
    { views: 5 }, { started: 5 }, { completed: 5 }, { previousViews: -1 }, { pageSize: 51 }, { totalLinks: 26 },
    { page: 2 }, { status: 'revoked' }, { asOf: '2026-10-04T00:00:00Z' }, { extra: 'private' },
    { dailyViews: [...receipt.dailyViews].reverse() }, { dailyViews: receipt.dailyViews.slice(1) },
    { links: [...receipt.links].reverse() }, { links: [demo, demo] },
    { links: [demo, { ...document, link: { ...document.link, projectId: document.link.id } }] },
    { links: [demo, { ...document, link: { ...document.link, kind: 'unknown' } }] },
    { links: [demo, { ...document, contentTitle: ' ' }] }, { links: [demo, { ...document, publishedAt: 'invalid' }] },
  ]) expect(shared.validateProjectAnalytics({ ...receipt, ...patch })).toBeNull();
  const expired: shared.ProjectAnalytics = { ...receipt, status: 'expired', activeLinks: 0, totalLinks: 1, linkedContents: 1, views: 1, started: 1, completed: 1, completionRate: 1, links: [{ ...demo, link: { ...demo.link, expiresAt: '2026-10-03T00:00:00.000Z' } }], dailyViews: [{ date: receipt.from, views: 0 }, { date: receipt.to, views: 1 }] };
  expect(shared.validateProjectAnalytics(expired)).toEqual(expired);
  expect(shared.validateProjectAnalytics({ ...expired, links: [{ ...expired.links[0], link: { ...expired.links[0]!.link, revokedAt: '2026-10-02T00:00:00.000Z' } }] })).toBeNull();
});

test('Demo summary binds fixed kind, current title and Content, including unpublished measured zero', () => {
  const summary: shared.DemoAnalyticsSummary = { ...receipt, kind: 'demo', totalLinks: 1, activeLinks: 1, linkedContents: 1, views: 1, started: 1, completed: 1, completionRate: 1, links: [demo], dailyViews: [{ date: receipt.from, views: 0 }, { date: receipt.to, views: 1 }], content: { id: demo.link.contentId, projectId, kind: 'demo', title: demo.contentTitle } };
  expect(shared.validateDemoAnalyticsSummary(summary)).toEqual(summary);
  for (const patch of [{ kind: 'all' }, { content: { ...summary.content, kind: 'document' } }, { content: { ...summary.content, id: link.contentId } }, { content: { ...summary.content, projectId: link.id } }, { content: { ...summary.content, title: 'Different current title' } }, { content: { ...summary.content, extra: true } }]) expect(shared.validateDemoAnalyticsSummary({ ...summary, ...patch })).toBeNull();
  const zero = { ...summary, totalLinks: 0, activeLinks: 0, linkedContents: 0, views: 0, started: 0, completed: 0, completionRate: null, previousViews: 0, links: [], dailyViews: receipt.dailyViews.map(day => ({ ...day, views: 0 })) };
  expect(shared.validateDemoAnalyticsSummary(zero)).toEqual(zero);
  expect(shared.validateDemoAnalyticsSummary({ ...zero, previousViews: 1 })).toBeNull();
});

test('analytics page size accepts bounded choices and binds page length to the selected size', () => {
 for (const pageSize of [25,50,100] as const) {
  const query={from:receipt.from,to:receipt.to,status:receipt.status,page:1,kind:'all' as const,pageSize};
  expect(shared.validateProjectAnalyticsQuery(query)).toEqual(query);
  expect(shared.validateProjectAnalytics({...receipt,pageSize})).toEqual({...receipt,pageSize});
  expect(shared.validateProjectAnalytics({...receipt,pageSize,page:2,links:[]})).not.toBeNull();
 }
 for(const pageSize of [0,26,101,1.5,'50',null]) expect(shared.validateProjectAnalyticsQuery({from:receipt.from,to:receipt.to,status:'all',page:1,kind:'all',pageSize})).toBeNull();
});
