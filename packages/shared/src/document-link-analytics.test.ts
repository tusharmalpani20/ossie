import { expect, test } from 'bun:test';
import { defaultDocumentLinkAnalyticsDateRange, validateDocumentLinkAnalytics, validateDocumentLinkAnalyticsDateRange, validateDocumentLinkAnalyticsEvent, type DocumentLinkAnalytics } from './document-link-analytics';

const key = 'a'.repeat(64), stepId = '01M42KX1W0NAFZ9ESV645KZS20';
const receipt: DocumentLinkAnalytics = {
  link: { id: '01M42KX1YAJFA2YDJ5KA94KB7Y', contentId: '01M42KX1W0NAFZ9ESV645KZS2X', projectId: '01M42KX1QWGDZ4426A3XNFS4BW', publicationId: '01M42KX1YAJFA2YDJ5KA94KB70', kind: 'document', name: 'Help article', slug: 'help-article', path: { organizationSlug: 'original-org', projectSlug: 'original-project', linkSlug: 'help-article' }, createdAt: '2026-10-01T00:00:00.000Z', createdBy: { id: '01M42KX1YAJFA2YDJ5KA94KB71', name: 'Owner' }, expiresAt: null, revokedAt: null, revision: 1 },
  from: '2026-10-01', to: '2026-10-03', views: 6, started: 4, completed: 2, completionRate: 0.5, previousViews: 9,
  dailyViews: [{ date: '2026-10-01', views: 1 }, { date: '2026-10-02', views: 2 }, { date: '2026-10-03', views: 3 }],
  steps: [{ id: stepId, title: 'First Step', position: 1, reached: 4 }, { id: '01M42KX1W0NAFZ9ESV645KZS21', title: 'Second Step', position: 2, reached: 3 }, { id: '01M42KX1W0NAFZ9ESV645KZS22', title: 'Final Step', position: 3, reached: 2 }],
};
test('public analytics accepts only the nonidentifying exact view/reached contracts', () => {
  expect(validateDocumentLinkAnalyticsEvent({ kind: 'view', visitKey: key })).toEqual({ kind: 'view', visitKey: key });
  expect(validateDocumentLinkAnalyticsEvent({ kind: 'reached', visitKey: key, stepId })).toEqual({ kind: 'reached', visitKey: key, stepId });
  for (const value of [null, [], { kind: 'view', visitKey: key, stepId }, { kind: 'view', visitKey: key, text: 'typed input' }, { kind: 'view', visitKey: key, ip: '127.0.0.1' }, { kind: 'view', visitKey: key, referrer: 'https://host.example' }, { kind: 'view', visitKey: key, embeddingOrigin: 'https://host.example' }, { kind: 'completion', visitKey: key }, { type: 'view', visitKey: key }, { kind: 'view', visitKey: key.toUpperCase() }, { kind: 'view', visitKey: key.slice(1) }, { kind: 'reached', visitKey: key }, { kind: 'reached', visitKey: key, stepId: stepId.toLowerCase() }, { kind: 'reached', visitKey: key, stepId: '8' + stepId.slice(1) }]) expect(validateDocumentLinkAnalyticsEvent(value)).toBeNull();
});

test('analytics date filters are real bounded inclusive UTC days and default to the last28 days', () => {
  expect(validateDocumentLinkAnalyticsDateRange({ from: '2024-01-01', to: '2024-12-31' })).toEqual({ from: '2024-01-01', to: '2024-12-31' });
  for (const range of [{ from: '2024-01-01', to: '2025-01-01' }, { from: '2026-02-29', to: '2026-03-01' }, { from: '2026-04-31', to: '2026-05-01' }, { from: '2026-10-03', to: '2026-10-01' }, { from: '2026-1-01', to: '2026-10-01' }, { from: '1969-12-31', to: '1970-01-01' }, { from: '2026-10-01T00:00:00Z', to: '2026-10-02' }, { from: '2026-10-01', to: '2026-10-02', extra: true }]) expect(validateDocumentLinkAnalyticsDateRange(range)).toBeNull();
  expect(defaultDocumentLinkAnalyticsDateRange(new Date('2026-10-04T23:59:59.999Z'))).toEqual({ from: '2026-09-07', to: '2026-10-04' });
  expect(defaultDocumentLinkAnalyticsDateRange(new Date('2026-01-01T00:00:00.000Z'))).toEqual({ from: '2025-12-05', to: '2026-01-01' });
  expect(() => defaultDocumentLinkAnalyticsDateRange(new Date(NaN))).toThrow();
});

test('private receipt confirms measured counts, cohort daily total and cumulative furthest-Step consistency', () => {
  expect(validateDocumentLinkAnalytics(receipt)).toEqual(receipt);
  expect(validateDocumentLinkAnalytics({ ...receipt, steps: [], started: 0, completed: 0, completionRate: null })).not.toBeNull();
  for (const changed of [{ views: -1 }, { views: 1.5 }, { previousViews: Number.MAX_SAFE_INTEGER + 1 }, { started: 7 }, { completed: 5 }, { completionRate: 0.6 }, { completionRate: null }, { dailyViews: receipt.dailyViews.slice(1) }, { dailyViews: [...receipt.dailyViews].reverse() }, { dailyViews: receipt.dailyViews.map(d => ({ ...d, views: 0 })) }, { steps: [] }, { steps: receipt.steps.map(step => ({ ...step, reached: 2 })) }, { steps: receipt.steps.map(step => ({ ...step, position: 1 })) }, { steps: receipt.steps.map(step => ({ ...step, id: stepId })) }, { steps: [receipt.steps[0], { ...receipt.steps[1], reached: 5 }, receipt.steps[2]] }, { extra: 'private metadata' }]) expect(validateDocumentLinkAnalytics({ ...receipt, ...changed })).toBeNull();
  expect(validateDocumentLinkAnalytics({ ...receipt, views: 0, started: 0, completed: 0, completionRate: null, dailyViews: receipt.dailyViews.map(day => ({ ...day, views: 0 })), steps: receipt.steps.map(step => ({ ...step, reached: 0 })) })).not.toBeNull();
});
