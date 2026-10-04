import { expect, test } from 'bun:test';
import { defaultSharedLinksQuery, sharedLinksQuery, sharedLinksParams,
  sharedLinksAnalyticsParams, sharedLinksReturnQuery } from './shared-links-navigation';
import { sharedLinksContentAnalyticsParams } from './shared-links-navigation';
import { linkAnalyticsParams, contentAnalyticsParams } from './analytics-navigation';

const query = { q: 'Safety & %_ check', kind: 'demo' as const, status: 'revoked' as const,
  sort: 'oldest' as const, page: 3, pageSize: 50 as const };

test('Shared Links analytics returns to the exact collection query without borrowing report page/status', () => {
  const collection = sharedLinksParams(query);
  expect(sharedLinksQuery(collection)).toEqual(query);
  const report = sharedLinksAnalyticsParams('demo-id', 'link-id', 'demo', query,
    { from: '2026-10-01', to: '2026-10-05' });
  expect(report.get('view')).toBe('analytics');
  expect(report.get('analyticsKind')).toBe('demo');
  expect(report.get('from')).toBe('2026-10-01');
  expect(report.get('status')).toBe('all'); expect(report.get('page')).toBe('1');
  report.set('page', '9'); report.set('status', 'expired');
  expect(sharedLinksReturnQuery(report)).toEqual(query);
  const back = sharedLinksParams(sharedLinksReturnQuery(report)!);
  expect(sharedLinksQuery(back)).toEqual(query);
  for (const key of ['contentId', 'linkId', 'analyticsSource', 'analyticsKind', 'from', 'to', 'status', 'page']) {
    expect(back.has(key)).toBe(false);
  }
});

test('Share content analytics keeps collection context through summary, Link and summary Back', () => {
  const summary = sharedLinksContentAnalyticsParams('demo-id', 'demo', query,
    { from: '2026-10-01', to: '2026-10-05' });
  expect(summary.get('summarySource')).toBe('links');
  expect(summary.has('linkId')).toBe(false);
  expect(sharedLinksReturnQuery(summary)).toEqual(query);
  const reportQuery = { from: '2026-10-01', to: '2026-10-05', status: 'expired' as const, page: 2 };
  const link = linkAnalyticsParams(summary, 'demo-id', 'link-id', 'demo', reportQuery, 'summary');
  expect(sharedLinksReturnQuery(link)).toEqual(query);
  const back = contentAnalyticsParams(link, 'demo-id', 'demo', reportQuery);
  expect(back.get('summarySource')).toBe('links');
  expect(sharedLinksReturnQuery(back)).toEqual(query);
});

test('Partial, duplicate or invalid collection hints cannot invent a typed analytics return', () => {
  expect(sharedLinksQuery(new URLSearchParams('status=revoked&page=99'))).toEqual(defaultSharedLinksQuery());
  for (const change of ['missing', 'duplicate', 'page', 'size', 'kind', 'source']) {
    const params = sharedLinksAnalyticsParams('document-id', 'other-link', 'document', query);
    if (change === 'missing') params.delete('linksQ');
    if (change === 'duplicate') params.append('linksQ', 'different');
    if (change === 'page') params.set('linksPage', '03');
    if (change === 'size') params.set('linksPageSize', '200');
    if (change === 'kind') params.set('linksKind', 'unavailable');
    if (change === 'source') params.set('analyticsSource', 'project');
    expect(sharedLinksReturnQuery(params)).toBeUndefined();
  }
  const params = sharedLinksAnalyticsParams('document-id', 'other-link', 'document', query);
  params.set('returnUrl', 'https://example.invalid/another-project');
  expect(sharedLinksParams(sharedLinksReturnQuery(params)!).has('returnUrl')).toBe(false);
});
