import { expect, test } from 'bun:test';
import * as analytics from './demo-link-analytics';

const receipt: analytics.DemoLinkAnalytics = {
  link: { id: '01M42KX1YAJFA2YDJ5KA94KB7Y', contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId: '01M42KX1QWGDZ4426A3XNFS4BW', publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'demo', name: 'Reference walkthrough', slug: 'reference-walkthrough', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'reference-walkthrough' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 },
  publication: { id: '01M42KX1YAJFA2YDJ5KA94KB70', contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId: '01M42KX1QWGDZ4426A3XNFS4BW', kind: 'demo', title: 'Saved reference walkthrough', summary: 'Review the references', publishedAt: '2026-10-01T00:00:00.000Z', publishedBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, source: { generation: 1, revision: 2, draftDigest: 'a'.repeat(64) }, chapterCount: 1, screenCount: 3, overlayCount: 3, mediaCount: 2 },
  from: '2026-10-01', to: '2026-10-02', views: 6, started: 4, completed: 2, completionRate: 0.5, previousViews: 9,
  dailyViews: [{ date: '2026-10-01', views: 2 }, { date: '2026-10-02', views: 4 }],
  screens: [{ id: '01M42KX1W0NAFZ9ESV645KZS20', title: 'Inspect reference', position: 1, reached: 4 }, { id: '01M42KX1W0NAFZ9ESV645KZS21', title: 'Optional follow-up', position: 2, reached: 1 }, { id: '01M42KX1W0NAFZ9ESV645KZS22', title: 'Final reference', position: 3, reached: 0 }],
};

test('Demo report accepts early Finish without last-Screen reach, and last-Screen reach without Finish', () => {
  expect(analytics.validateDemoLinkAnalytics(receipt)).toEqual(receipt);
  const skippedToEnd = { ...receipt, completed: 0, completionRate: 0, screens: receipt.screens.map(screen => ({ ...screen, reached: 4 })) };
  expect(analytics.validateDemoLinkAnalytics(skippedToEnd)).toEqual(skippedToEnd);
  const zero = { ...receipt, views: 0, started: 0, completed: 0, completionRate: null, dailyViews: receipt.dailyViews.map(day => ({ ...day, views: 0 })), screens: receipt.screens.map(screen => ({ ...screen, reached: 0 })) };
  expect(analytics.validateDemoLinkAnalytics(zero)).toEqual(zero);
});

test('Demo report binds strict kind, counts, UTC cohorts and cumulative Screen identities', () => {
  for (const patch of [
    { publication: { ...receipt.publication, screenCount: 4 } },
    { publication: null }, { publication: { ...receipt.publication, kind: 'document' } },
    { publication: { ...receipt.publication, id: receipt.link.contentId } },
    { publication: { ...receipt.publication, contentId: receipt.link.id } },
    { publication: { ...receipt.publication, projectId: receipt.link.id } },
    { publication: { ...receipt.publication, draft: 'private source' } },

    { link: { ...receipt.link, kind: 'document' } }, { link: { ...receipt.link, publicationId: '../other' } },
    { views: -1 }, { started: 7 }, { completed: 5 }, { previousViews: Number.MAX_SAFE_INTEGER + 1 },
    { completionRate: null }, { completionRate: 0.6 }, { views: 6.5 }, { extra: 'identity' },
    { from: '2026-02-29' }, { dailyViews: [...receipt.dailyViews].reverse() },
    { dailyViews: receipt.dailyViews.slice(1) }, { dailyViews: receipt.dailyViews.map(day => ({ ...day, views: 0 })) },
    { dailyViews: [{ date: '2026-10-01', views: Number.MAX_SAFE_INTEGER }, { date: '2026-10-02', views: 1 }], views: Number.MAX_SAFE_INTEGER },
    { screens: [] }, { screens: receipt.screens.map(screen => ({ ...screen, reached: 2 })) },
    { screens: receipt.screens.map(screen => ({ ...screen, position: 1 })) },
    { screens: receipt.screens.map(screen => ({ ...screen, id: receipt.screens[0]!.id })) },
    { screens: [receipt.screens[0], { ...receipt.screens[1], reached: 5 }, receipt.screens[2]] },
    { screens: receipt.screens.map(screen => ({ ...screen, title: ' ' })) },
    { screens: receipt.screens.map(screen => ({ ...screen, title: 'x'.repeat(1001) })) },
    { screens: receipt.screens.map(screen => ({ ...screen, id: screen.id.toLowerCase() })) },
    { screens: receipt.screens.map(screen => ({ ...screen, title: 'Bad\0title' })) },
    { screens: receipt.screens.map(screen => ({ ...screen, sourceUrl: 'private' })) },
  ]) expect(analytics.validateDemoLinkAnalytics({ ...receipt, ...patch })).toBeNull();
  expect(analytics.validateDemoLinkAnalytics(Object.assign(Object.create(null), receipt))).toBeNull();
});

test('Demo range defaults and validators preserve shared real inclusive UTC boundaries', () => {
  expect(analytics.defaultDemoLinkAnalyticsDateRange(new Date('2026-10-04T23:59:59.999Z'))).toEqual({ from: '2026-09-07', to: '2026-10-04' });
  expect(analytics.validateDemoLinkAnalyticsDateRange({ from: '2024-01-01', to: '2024-12-31' })).not.toBeNull();
  for (const range of [{ from: '2024-01-01', to: '2025-01-01' }, { from: '2026-04-31', to: '2026-05-01' }, { from: '2026-10-02', to: '2026-10-01' }, { from: '1969-12-31', to: '1970-01-01' }, { from: '2026-10-01', to: '2026-10-02', extra: true }]) expect(analytics.validateDemoLinkAnalyticsDateRange(range)).toBeNull();
});
