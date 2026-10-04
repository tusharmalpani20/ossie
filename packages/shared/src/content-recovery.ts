import { validateContentLifecycleSummary, type ContentLifecycleKind, type ContentLifecycleSummary } from './content-lifecycle';

export type ContentRecoveryQuery = { kind: ContentLifecycleKind; q: string; sort: 'newest' | 'name'; page: number; pageSize: 25 | 50 | 100 };
export type ContentRecoveryPage = {
  organizationId: string; projectId: string; asOf: string; query: ContentRecoveryQuery;
  page: number; total: number; totalAll: number; items: ContentLifecycleSummary[];
};
const queryKeys = ['kind','q','sort','page','pageSize'];
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const fields = Reflect.ownKeys(value);
  return fields.length === keys.length && fields.every(key => typeof key === 'string' && keys.includes(key)) ? value as Record<string, unknown> : null;
}
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/** Preserve search literally; normalization and wildcard syntax do not belong to this contract. */
export function validateContentRecoveryQuery(value: unknown): ContentRecoveryQuery | null {
  const query = exact(value, queryKeys);
  if (!query || !['document','demo'].includes(query.kind as string) || typeof query.q !== 'string'
    || query.q.length > 2000 || query.q.includes('\0') || !['newest','name'].includes(query.sort as string)
    || !count(query.page) || query.page < 1 || query.page > 1000000 || ![25,50,100].includes(query.pageSize as number)) return null;
  return { kind: query.kind as ContentLifecycleKind, q: query.q, sort: query.sort as ContentRecoveryQuery['sort'],
    page: query.page, pageSize: query.pageSize as ContentRecoveryQuery['pageSize'] };
}
export function parseContentRecoveryQuery(params: URLSearchParams): ContentRecoveryQuery | null {
  if (!(params instanceof URLSearchParams) || [...params.keys()].length !== queryKeys.length
    || queryKeys.some(key => params.getAll(key).length !== 1) || !/^[1-9][0-9]*$/.test(params.get('page')!)
    || !/^(25|50|100)$/.test(params.get('pageSize')!)) return null;
  return validateContentRecoveryQuery({ kind: params.get('kind'), q: params.get('q'), sort: params.get('sort'),
    page: Number(params.get('page')), pageSize: Number(params.get('pageSize')) });
}

/** Counts describe managed deletion records, not verified source bytes or Restore authority. */
export function validateContentRecoveryPage(value: unknown): ContentRecoveryPage | null {
  const row = exact(value, ['organizationId','projectId','asOf','query','page','total','totalAll','items']);
  if (!row || !id(row.organizationId) || !id(row.projectId) || !date(row.asOf)) return null;
  const query = validateContentRecoveryQuery(row.query);
  if (!query || !count(row.total) || !count(row.totalAll) || row.total > row.totalAll
    || (query.q === '' && row.total !== row.totalAll) || !count(row.page)
    || row.page !== Math.min(query.page, Math.max(1, Math.ceil(row.total / query.pageSize)))
    || !Array.isArray(row.items) || row.items.length !== Math.min(query.pageSize, Math.max(0, row.total - (row.page - 1) * query.pageSize))) return null;
  const items: ContentLifecycleSummary[] = [], seen = new Set<string>();
  for (const candidate of row.items) {
    const item = validateContentLifecycleSummary(candidate, row.asOf);
    if (!item || item.content.organizationId !== row.organizationId || item.content.projectId !== row.projectId
      || item.content.kind !== query.kind || item.content.deletedAt === null || item.content.lifecycleRevision < 2
      || seen.has(item.content.id)) return null;
    const previous = items.at(-1)?.content;
    if (previous && query.sort === 'newest') {
      const order = Date.parse(previous.deletedAt!) - Date.parse(item.content.deletedAt)
        || (previous.id > item.content.id ? 1 : -1);
      if (order <= 0) return null;
    }
    seen.add(item.content.id); items.push(item);
  }
  return { organizationId: row.organizationId, projectId: row.projectId, asOf: row.asOf, query,
    page: row.page, total: row.total, totalAll: row.totalAll, items };
}
