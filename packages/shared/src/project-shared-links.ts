import { validateDocumentLink, type DocumentLink } from './document-link-operations';
import { validateDemoLink, type DemoLink } from './demo-link-operations';
export const PROJECT_SHARED_LINKS_PAGE_SIZES = [25, 50, 100] as const;
export type ProjectSharedLinksQuery = { q: string; kind: 'all' | 'document' | 'demo'; status: 'all' | 'active' | 'expired' | 'revoked'; sort: 'newest' | 'oldest'; page: number; pageSize: typeof PROJECT_SHARED_LINKS_PAGE_SIZES[number] };
export type ProjectSharedLinkItem = { link: DocumentLink | DemoLink; contentTitle: string; publishedAt: string; views: number };
export type ProjectSharedLinks = ProjectSharedLinksQuery & { projectId: string; canManage: boolean; publicBaseUrl: string; asOf: string; total: number; counts: { total: number; active: number; expired: number; revoked: number }; items: ProjectSharedLinkItem[] };
const queryKeys = ['q', 'kind', 'status', 'sort', 'page', 'pageSize'];
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const result = value as Record<string, unknown>;
  return Object.keys(result).length === keys.length && Object.keys(result).every(key => keys.includes(key)) ? result : null;
}
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function date(value: unknown): value is string { return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }
function publicBase(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' && [url.origin, url.origin + '/'].includes(value); } catch { return false; }
}
export function validateProjectSharedLinksQuery(value: unknown): ProjectSharedLinksQuery | null {
  const query = exact(value, queryKeys);
  if (!query || typeof query.q !== 'string' || query.q.length > 2000 || query.q.includes('\0') || !['all','document','demo'].includes(query.kind as string) || !['all','active','expired','revoked'].includes(query.status as string) || !['newest','oldest'].includes(query.sort as string) || !count(query.page) || query.page < 1 || query.page > 1000000 || !PROJECT_SHARED_LINKS_PAGE_SIZES.some(size => size === query.pageSize)) return null;
  return { q: query.q, kind: query.kind as ProjectSharedLinksQuery['kind'], status: query.status as ProjectSharedLinksQuery['status'], sort: query.sort as ProjectSharedLinksQuery['sort'], page: query.page, pageSize: query.pageSize as ProjectSharedLinksQuery['pageSize'] };
}
/** Require every wire key exactly once, with canonical integer spelling. */
export function parseProjectSharedLinksQuery(params: URLSearchParams): ProjectSharedLinksQuery | null {
  if (!(params instanceof URLSearchParams) || [...params.keys()].length !== queryKeys.length || queryKeys.some(key => params.getAll(key).length !== 1) || !/^[1-9][0-9]*$/.test(params.get('page')!) || !/^(25|50|100)$/.test(params.get('pageSize')!)) return null;
  return validateProjectSharedLinksQuery({ q: params.get('q'), kind: params.get('kind'), status: params.get('status'), sort: params.get('sort'), page: Number(params.get('page')), pageSize: Number(params.get('pageSize')) });
}
/** Counts describe the whole eligible collection, before search/kind/status filters. Metadata does not verify playable media. */
export function validateProjectSharedLinks(value: unknown): ProjectSharedLinks | null {
  const receipt = exact(value, ['projectId','canManage','publicBaseUrl','asOf',...queryKeys,'total','counts','items']);
  if (!receipt) return null;
  const query = validateProjectSharedLinksQuery(Object.fromEntries(queryKeys.map(key => [key, receipt[key]]))), totals = exact(receipt.counts, ['total','active','expired','revoked']);
  if (!query || !totals || typeof receipt.projectId !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(receipt.projectId) || typeof receipt.canManage !== 'boolean' || !publicBase(receipt.publicBaseUrl) || !date(receipt.asOf) || !count(receipt.total) || !count(totals.total) || !count(totals.active) || !count(totals.expired) || !count(totals.revoked)) return null;
  const counts = { total: totals.total, active: totals.active, expired: totals.expired, revoked: totals.revoked };
  const sum = counts.active + counts.expired + counts.revoked;
  if (!Number.isSafeInteger(sum) || sum !== totals.total || receipt.total > totals.total || query.status !== 'all' && receipt.total > counts[query.status] || query.q === '' && query.kind === 'all' && receipt.total !== (query.status === 'all' ? totals.total : counts[query.status])) return null;
  if (!Array.isArray(receipt.items) || receipt.items.length !== Math.min(query.pageSize, Math.max(0, receipt.total - (query.page - 1) * query.pageSize))) return null;
  const items: ProjectSharedLinkItem[] = [], ids = new Set<string>(), statuses = { active: 0, expired: 0, revoked: 0 };
  for (const candidate of receipt.items) {
    const row = exact(candidate, ['link','contentTitle','publishedAt','views']);
    if (!row) return null;
    let link: DocumentLink | DemoLink;
    try { const kind = (row.link as { kind?: unknown } | null)?.kind; link = kind === 'document' ? validateDocumentLink(row.link) : validateDemoLink(row.link); } catch { return null; }
    const identity = `${link.kind}:${link.id}`;
    if (link.projectId !== receipt.projectId || query.kind !== 'all' && query.kind !== link.kind || ids.has(identity) || typeof row.contentTitle !== 'string' || !row.contentTitle.trim() || row.contentTitle.length > 255 || row.contentTitle.includes('\0') || !date(row.publishedAt) || !count(row.views)) return null;
    const status = link.revokedAt !== null ? 'revoked' : link.expiresAt !== null && Date.parse(link.expiresAt) <= Date.parse(receipt.asOf) ? 'expired' : 'active';
    if (query.status !== 'all' && query.status !== status) return null;
    const previous = items.at(-1)?.link;
    if (previous) {
      const order = Date.parse(previous.createdAt) - Date.parse(link.createdAt) || (previous.id > link.id ? 1 : previous.id < link.id ? -1 : 0) || (previous.kind > link.kind ? 1 : previous.kind < link.kind ? -1 : 0);
      if (query.sort === 'newest' ? order <= 0 : order >= 0) return null;
    }
    ids.add(identity); statuses[status]++;
    items.push({ link, contentTitle: row.contentTitle, publishedAt: row.publishedAt, views: row.views });
  }
  if (Object.entries(statuses).some(([key,n]) => n > counts[key as keyof typeof statuses])) return null;
  if (query.q === '' && query.kind === 'all' && query.status === 'all' && query.page === 1 && receipt.total <= query.pageSize && Object.entries(statuses).some(([key,n]) => n !== counts[key as keyof typeof statuses])) return null;
  return { projectId: receipt.projectId, canManage: receipt.canManage, publicBaseUrl: new URL(receipt.publicBaseUrl).origin, asOf: receipt.asOf, ...query, total: receipt.total, counts, items };
}
