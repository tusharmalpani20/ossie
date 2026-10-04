import {
  parseProjectSharedLinksQuery, validateProjectSharedLinksQuery,
  defaultDocumentLinkAnalyticsDateRange, type ProjectSharedLinksQuery,
} from '@ossie/shared';

const keys = ['q', 'kind', 'status', 'sort', 'page', 'pageSize'] as const;
const keyFor = (key: string) => `links${key[0]!.toUpperCase()}${key.slice(1)}`;
export function defaultSharedLinksQuery(): ProjectSharedLinksQuery {
  return { q: '', kind: 'all', status: 'all', sort: 'newest', page: 1, pageSize: 25 };
}
function readQuery(params: URLSearchParams): ProjectSharedLinksQuery | undefined {
  const query = new URLSearchParams();
  for (const key of keys) {
    const values = params.getAll(keyFor(key));
    if (values.length !== 1) return undefined;
    query.set(key, values[0]!);
  }
  return parseProjectSharedLinksQuery(query) ?? undefined;
}
export function sharedLinksQuery(params: URLSearchParams): ProjectSharedLinksQuery {
  return readQuery(params) ?? defaultSharedLinksQuery();
}
function writeQuery(params: URLSearchParams, query: ProjectSharedLinksQuery) {
  const valid = validateProjectSharedLinksQuery(query);
  if (!valid) throw new Error('Choose valid Shared Links filters and page.');
  for (const key of keys) params.set(keyFor(key), String(valid[key]));
}
/** A fresh view retires analytics/editor parameters rather than borrowing their page/status. */
export function sharedLinksParams(query: ProjectSharedLinksQuery): URLSearchParams {
  const params = new URLSearchParams({ view: 'links' });
  writeQuery(params, query);
  return params;
}
export function sharedLinksAnalyticsParams(contentId: string, linkId: string,
  kind: 'document' | 'demo', query: ProjectSharedLinksQuery,
  range = defaultDocumentLinkAnalyticsDateRange()): URLSearchParams {
  const params = new URLSearchParams({ view: 'analytics', contentId, linkId, analyticsKind: kind,
    analyticsSource: 'links', from: range.from, to: range.to, status: 'all', page: '1' });
  writeQuery(params, query);
  return params;
}
export function sharedLinksContentAnalyticsParams(contentId: string, kind: 'document' | 'demo',
  query: ProjectSharedLinksQuery, range = defaultDocumentLinkAnalyticsDateRange()): URLSearchParams {
  const params = new URLSearchParams({ view: 'analytics', contentId, analyticsKind: kind,
    summarySource: 'links', from: range.from, to: range.to, status: 'all', page: '1' });
  writeQuery(params, query);
  return params;
}
/** Only a complete typed same-Project collection query can select the Links return path. */
export function sharedLinksReturnQuery(params: URLSearchParams): ProjectSharedLinksQuery | undefined {
  return (params.getAll('analyticsSource').length === 1 && params.get('analyticsSource') === 'links'
    || params.getAll('summarySource').length === 1 && params.get('summarySource') === 'links')
    ? readQuery(params) : undefined;
}
