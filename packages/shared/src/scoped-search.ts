export type ScopedSearchItem = { id: string; kind: 'project' | 'document' | 'demo'; title: string; projectId: string; projectName: string; snippet?: string };
export type ScopedSearchResult = { scope: 'organization' | 'project'; scopeId: string; query: string; page: number; pageSize: 25; total: number; items: ScopedSearchItem[] };
export const SCOPED_SEARCH_MAX_QUERY = 200;
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const text = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max && !value.includes('\0');
/** Bind every response to the exact scope and query requested, including late responses. */
export function validateScopedSearchResult(raw: unknown, scope: ScopedSearchResult['scope'], scopeId: string, query: string): ScopedSearchResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.scope !== scope || value.scopeId !== scopeId || !id(scopeId) || value.query !== query || !text(query, SCOPED_SEARCH_MAX_QUERY) || !query.trim() || value.pageSize !== 25 ||
    typeof value.total !== 'number' || !Number.isSafeInteger(value.total) || value.total < 0 || typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1 ||
    value.page > Math.max(1, Math.ceil(value.total / 25)) || !Array.isArray(value.items) || value.items.length !== Math.min(25, Math.max(0, value.total - (value.page - 1) * 25))) return null;
  const items: ScopedSearchItem[] = [], seen = new Set<string>();
  for (const rawItem of value.items) {
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) return null;
    const item = rawItem as Record<string, unknown>;
    if (!id(item.id) || seen.has(item.id) || !id(item.projectId) || !text(item.title, 255) || !item.title.trim() || !text(item.projectName, 120) || !item.projectName.trim() ||
      (item.kind !== 'project' && item.kind !== 'document' && item.kind !== 'demo') || (scope === 'project' && (item.kind === 'project' || item.projectId !== scopeId)) ||
      (item.kind === 'project' && (item.id !== item.projectId || item.title !== item.projectName)) || (item.snippet !== undefined && !text(item.snippet, 240))) return null;
    seen.add(item.id);
    items.push({ id: item.id, kind: item.kind as ScopedSearchItem['kind'], title: item.title, projectId: item.projectId, projectName: item.projectName, ...(item.snippet === undefined ? {} : { snippet: item.snippet as string }) });
  }
  return { scope, scopeId, query, page: value.page, pageSize: 25, total: value.total, items };
}
