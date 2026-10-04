export const PROJECT_LINK_TARGETS_PAGE_SIZE = 25;
export type ProjectLinkTargetsQuery = { kind: 'all' | 'document' | 'demo'; q: string; page: number };
export type ProjectLinkTarget = {
  content: { id: string; projectId: string; kind: 'document' | 'demo'; title: string };
  publication: { id: string; publishedAt: string };
};
export type ProjectLinkTargets = ProjectLinkTargetsQuery & {
  projectId: string;
  canManage: boolean;
  pageSize: 25;
  total: number;
  items: ProjectLinkTarget[];
};
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const result = value as Record<string, unknown>;
  return Object.keys(result).length === keys.length && Object.keys(result).every(key => keys.includes(key)) ? result : null;
}
function id(value: unknown): value is string { return typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value); }
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function date(value: unknown): value is string { return typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value; }
export function validateProjectLinkTargetsQuery(value: unknown): ProjectLinkTargetsQuery | null {
  const query = exact(value, ['kind', 'q', 'page']);
  if (!query || !['all', 'document', 'demo'].includes(query.kind as string) || typeof query.q !== 'string' || query.q.length > 2000 || query.q.includes('\0') || !count(query.page) || query.page < 1 || query.page > 1000000) return null;
  return { kind: query.kind as ProjectLinkTargetsQuery['kind'], q: query.q, page: query.page };
}
/** The wire requires each key once; coercion cannot turn an ambiguous page into a valid query. */
export function parseProjectLinkTargetsQuery(params: URLSearchParams): ProjectLinkTargetsQuery | null {
  const keys = ['kind', 'q', 'page'];
  if (!(params instanceof URLSearchParams) || [...params.keys()].length !== keys.length || keys.some(key => params.getAll(key).length !== 1)) return null;
  const page = params.get('page')!;
  if (!/^[1-9][0-9]*$/.test(page)) return null;
  return validateProjectLinkTargetsQuery({ kind: params.get('kind'), q: params.get('q'), page: Number(page) });
}
/** Descriptors discover retained references; they do not verify Publication snapshots or playable media. */
export function validateProjectLinkTargets(value: unknown): ProjectLinkTargets | null {
  const receipt = exact(value, ['projectId', 'canManage', 'kind', 'q', 'page', 'pageSize', 'total', 'items']);
  if (!receipt) return null;
  const query = validateProjectLinkTargetsQuery({ kind: receipt.kind, q: receipt.q, page: receipt.page });
  if (!query || !id(receipt.projectId) || typeof receipt.canManage !== 'boolean' || receipt.pageSize !== PROJECT_LINK_TARGETS_PAGE_SIZE || !count(receipt.total) || !Array.isArray(receipt.items) || receipt.items.length !== Math.min(25, Math.max(0, receipt.total - (query.page - 1) * 25))) return null;
  const items: ProjectLinkTarget[] = [], ids = new Set<string>();
  for (const candidate of receipt.items) {
    const item = exact(candidate, ['content', 'publication']);
    if (!item) return null;
    const content = exact(item.content, ['id', 'projectId', 'kind', 'title']), publication = exact(item.publication, ['id', 'publishedAt']);
    if (!content || !publication || !id(content.id) || content.projectId !== receipt.projectId || !['document', 'demo'].includes(content.kind as string) || query.kind !== 'all' && query.kind !== content.kind || typeof content.title !== 'string' || !content.title.trim() || content.title.length > 255 || content.title.includes('\0') || !id(publication.id) || !date(publication.publishedAt) || ids.has(publication.id)) return null;
    const previous = items.at(-1)?.publication;
    if (previous && (Date.parse(previous.publishedAt) < Date.parse(publication.publishedAt) || previous.publishedAt === publication.publishedAt && previous.id <= publication.id)) return null;
    ids.add(publication.id);
    items.push({ content: { id: content.id, projectId: receipt.projectId, kind: content.kind as 'document' | 'demo', title: content.title }, publication: { id: publication.id, publishedAt: publication.publishedAt } });
  }
  return { projectId: receipt.projectId, canManage: receipt.canManage, ...query, pageSize: 25, total: receipt.total, items };
}
