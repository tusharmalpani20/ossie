import { validateDocumentLink, type DocumentLink } from './document-link-operations';
import { validateDocumentLinkAnalyticsDateRange, type DocumentLinkAnalyticsDateRange } from './document-link-analytics';
export const PROJECT_DOCUMENT_ANALYTICS_PAGE_SIZE = 25;
export type ProjectDocumentAnalyticsQuery = DocumentLinkAnalyticsDateRange & { status: 'all' | 'active' | 'revoked' | 'expired'; page: number; pageSize?: 25 | 50 | 100 };
type Counts = { views: number; started: number; completed: number; completionRate: number | null };
export type ProjectDocumentAnalyticsLink = Counts & { link: DocumentLink; documentTitle: string; publishedAt: string };
export type ProjectDocumentAnalytics = ProjectDocumentAnalyticsQuery & Counts & { projectId: string; asOf: string; pageSize: 25 | 50 | 100; totalLinks: number; activeLinks: number; linkedDocuments: number; previousViews: number; dailyViews: { date: string; views: number }[]; links: ProjectDocumentAnalyticsLink[] };
function exact(value: unknown, keys: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const result = value as Record<string, unknown>;
  return Object.keys(result).length === keys.length && Object.keys(result).every(key => keys.includes(key)) ? result : null;
}
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function date(value: unknown): value is string { return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }
function counts(value: Record<string, unknown>): Counts | null {
  if (!count(value.views) || !count(value.started) || !count(value.completed) || value.completed > value.started || value.started > value.views || value.completionRate !== (value.started ? value.completed / value.started : null)) return null;
  return { views: value.views, started: value.started, completed: value.completed, completionRate: value.completionRate as number | null };
}
export function validateProjectDocumentAnalyticsQuery(value: unknown): ProjectDocumentAnalyticsQuery | null {
  const hasPageSize = !!value && typeof value === "object" && Object.hasOwn(value, "pageSize");
  const query = exact(value, ['from', 'to', 'status', 'page', ...(hasPageSize ? ["pageSize"] : [])]);
  if (hasPageSize && ![25, 50, 100].includes(query?.pageSize as number)) return null;
  if (!query) return null;
  const range = validateDocumentLinkAnalyticsDateRange({ from: query.from, to: query.to });
  if (!range || !['all', 'active', 'revoked', 'expired'].includes(query.status as string) || !count(query.page) || query.page < 1 || query.page > 1e6) return null;
  return { ...range, status: query.status as ProjectDocumentAnalyticsQuery['status'], page: query.page, ...(hasPageSize ? {pageSize: query.pageSize as 25 | 50 | 100} : {}) };
}
/** Totals cover the full filtered Link cohort; rows cover only the selected page. */
export function validateProjectDocumentAnalytics(value: unknown): ProjectDocumentAnalytics | null {
  const receipt = exact(value, ['from', 'to', 'status', 'page', 'projectId', 'asOf', 'pageSize', 'totalLinks', 'activeLinks', 'linkedDocuments', 'views', 'started', 'completed', 'completionRate', 'previousViews', 'dailyViews', 'links']);
  if (!receipt) return null;
  const query = validateProjectDocumentAnalyticsQuery({ from: receipt.from, to: receipt.to, status: receipt.status, page: receipt.page, pageSize: receipt.pageSize }), totals = counts(receipt);
  if (!query || !totals || typeof receipt.projectId !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(receipt.projectId) || !date(receipt.asOf) || ![25, 50, 100].includes(receipt.pageSize as number) || !count(receipt.totalLinks) || !count(receipt.activeLinks) || !count(receipt.linkedDocuments) || !count(receipt.previousViews) || receipt.activeLinks > receipt.totalLinks || receipt.linkedDocuments > receipt.totalLinks || (receipt.totalLinks === 0) !== (receipt.linkedDocuments === 0) || query.status === 'active' && receipt.activeLinks !== receipt.totalLinks || ['revoked', 'expired'].includes(query.status) && receipt.activeLinks !== 0) return null;
  const start = Date.parse(query.from + 'T00:00:00.000Z'), days = (Date.parse(query.to + 'T00:00:00.000Z') - start) / 86400000 + 1;
  if (!Array.isArray(receipt.dailyViews) || receipt.dailyViews.length !== days || !Array.isArray(receipt.links) || receipt.links.length !== Math.min(query.pageSize!, Math.max(0, receipt.totalLinks - (query.page - 1) * query.pageSize!))) return null;
  const dailyViews: ProjectDocumentAnalytics['dailyViews'] = []; let total = 0;
  for (const [index, item] of receipt.dailyViews.entries()) {
    const row = exact(item, ['date', 'views']), expected = new Date(start + index * 86400000).toISOString().slice(0, 10);
    if (!row || row.date !== expected || !count(row.views)) return null;
    total += row.views; if (!Number.isSafeInteger(total)) return null;
    dailyViews.push({ date: expected, views: row.views });
  }
  if (total !== totals.views || receipt.totalLinks === 0 && (totals.views !== 0 || receipt.previousViews !== 0)) return null;
  const links: ProjectDocumentAnalyticsLink[] = [], ids = new Set<string>(), documents = new Set<string>();
  let rowViews = 0, rowStarted = 0, rowCompleted = 0, rowActive = 0;
  for (const item of receipt.links) {
    const row = exact(item, ['link', 'documentTitle', 'publishedAt', 'views', 'started', 'completed', 'completionRate']);
    if (!row) return null;
    const metrics = counts(row); let link: DocumentLink;
    try { link = validateDocumentLink(row.link); } catch { return null; }
    if (!metrics || link.projectId !== receipt.projectId || ids.has(link.id) || typeof row.documentTitle !== 'string' || !row.documentTitle.trim() || row.documentTitle.length > 255 || row.documentTitle.includes('\0') || !date(row.publishedAt)) return null;
    // Revoked Links remain revoked even after their expiry date passes.
    const status = link.revokedAt !== null ? 'revoked' : link.expiresAt !== null && Date.parse(link.expiresAt) <= Date.parse(receipt.asOf) ? 'expired' : 'active';
    if (query.status !== 'all' && query.status !== status) return null;
    const previous = links.at(-1)?.link;
    if (previous && (Date.parse(previous.createdAt) < Date.parse(link.createdAt) || previous.createdAt === link.createdAt && previous.id <= link.id)) return null;
    ids.add(link.id); documents.add(link.contentId); rowActive += status === 'active' ? 1 : 0;
    rowViews += metrics.views; rowStarted += metrics.started; rowCompleted += metrics.completed;
    if (![rowViews, rowStarted, rowCompleted].every(Number.isSafeInteger)) return null;
    links.push({ link, documentTitle: row.documentTitle, publishedAt: row.publishedAt, ...metrics });
  }
  if (rowViews > totals.views || rowStarted > totals.started || rowCompleted > totals.completed || rowActive > receipt.activeLinks || documents.size > receipt.linkedDocuments) return null;
  if (query.page === 1 && receipt.totalLinks <= query.pageSize! && (rowViews !== totals.views || rowStarted !== totals.started || rowCompleted !== totals.completed || rowActive !== receipt.activeLinks || documents.size !== receipt.linkedDocuments)) return null;
  return { ...query, ...totals, projectId: receipt.projectId, asOf: receipt.asOf, pageSize: query.pageSize!, totalLinks: receipt.totalLinks, activeLinks: receipt.activeLinks, linkedDocuments: receipt.linkedDocuments, previousViews: receipt.previousViews, dailyViews, links };
}
