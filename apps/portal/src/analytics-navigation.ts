import { validateProjectAnalyticsQuery, validateProjectDocumentAnalyticsQuery,
  type ProjectAnalyticsQuery, type ProjectDocumentAnalyticsQuery } from '@ossie/shared';
type ContentKind = 'document' | 'demo';
const returnKeys = ['projectFrom', 'projectTo', 'projectStatus', 'projectPage', 'projectKind', 'projectPageSize'];
const queryKey = (prefix: string, key: string) => prefix ? `${prefix}${key[0]!.toUpperCase()}${key.slice(1)}` : key;
export function contentAnalyticsQuery(params: URLSearchParams, prefix = '') {
  return validateProjectDocumentAnalyticsQuery({ from: params.get(queryKey(prefix, 'from')), to: params.get(queryKey(prefix, 'to')),
    status: params.get(queryKey(prefix, 'status')), page: Number(params.get(queryKey(prefix, 'page'))),
    ...(params.has(queryKey(prefix, 'pageSize')) ? {pageSize: Number(params.get(queryKey(prefix, 'pageSize')))} : {}) }) ?? undefined;
}
export function projectAnalyticsQuery(params: URLSearchParams, prefix = '') {
  const query = contentAnalyticsQuery(params, prefix);
  return query ? validateProjectAnalyticsQuery({ ...query, kind: params.get(queryKey(prefix, 'kind')) ?? 'all' }) ?? undefined : undefined;
}
function setQuery(params: URLSearchParams, query: ProjectDocumentAnalyticsQuery | ProjectAnalyticsQuery, prefix = '') {
  if (query.pageSize === undefined) params.delete(queryKey(prefix, 'pageSize'));
  for (const [key, value] of Object.entries(query)) params.set(queryKey(prefix, key), String(value));
}
/** Leaving a content report retires its strict-kind reader and summary return context. */
export function projectAnalyticsParams(params: URLSearchParams, query?: ProjectAnalyticsQuery) {
  const next = new URLSearchParams(params); next.set('view', 'analytics');
  for (const key of ['contentId', 'linkId', 'analyticsKind', 'analyticsSource', 'contentEdit', 'memberAction', 'summarySource', ...returnKeys]) next.delete(key);
  if (query) setQuery(next, query);
  return next;
}
export function contentAnalyticsParams(params: URLSearchParams, contentId: string, kind: ContentKind,
  query?: ProjectDocumentAnalyticsQuery, projectReturn?: ProjectAnalyticsQuery) {
  const next = new URLSearchParams(params); next.set('view', 'analytics'); next.set('contentId', contentId);
  next.set('analyticsKind', kind); next.delete('linkId'); next.delete('analyticsSource'); next.delete('kind');
  next.delete('contentEdit'); next.delete('memberAction');
  if (query) setQuery(next, query);
  if (projectReturn) { next.set('summarySource', 'project'); setQuery(next, projectReturn, 'project'); }
  return next;
}
export function linkAnalyticsParams(params: URLSearchParams, contentId: string, linkId: string, kind: ContentKind,
  query: ProjectDocumentAnalyticsQuery | ProjectAnalyticsQuery, source: 'project' | 'summary') {
  const next = new URLSearchParams(params); next.set('view', 'analytics'); next.set('contentId', contentId); next.set('linkId', linkId);
  next.set('analyticsKind', kind); next.set('analyticsSource', source); setQuery(next, query);
  return next;
}
