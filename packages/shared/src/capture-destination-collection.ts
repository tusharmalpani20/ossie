import type { DraftKind } from './draft-types';
export type CaptureDestinationContent = { id: string; projectId: string; kind: DraftKind; title: string; generation: number; revision: number };
export type CaptureDestinationCollection = { items: CaptureDestinationContent[]; total: number; totalAll: number; page: number; pageSize: 25 | 50 | 100 };
export type CaptureDestinationCollectionQuery = { projectId: string; kind: DraftKind; q: string; page: number; pageSize: 25 | 50 | 100 };
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const fence = (value: unknown): value is number => count(value) && value >= 1 && value <= 1000000000;
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = Object.keys(value);
  return fields.length === keys.length && fields.every(key => keys.includes(key)) ? value as Record<string, unknown> : null;
}

/** JSON wire validation only; collection membership never grants Start or Finish authority. */
export function validateCaptureDestinationCollection(value: unknown, query: CaptureDestinationCollectionQuery): CaptureDestinationCollection | null {
  if (!query || !id(query.projectId) || !['document','demo'].includes(query.kind) || typeof query.q !== 'string'
    || query.q.length > 2000 || query.q.includes('\0') || !count(query.page) || query.page < 1 || query.page > 1000000
    || ![25,50,100].includes(query.pageSize)) return null;
  const row = exact(value, ['items','total','totalAll','page','pageSize']);
  if (!row || !count(row.total) || !count(row.totalAll) || row.total > row.totalAll
    || (query.q === '' && row.total !== row.totalAll) || row.pageSize !== query.pageSize
    || !count(row.page) || row.page !== Math.min(query.page, Math.max(1, Math.ceil(row.total / query.pageSize)))
    || !Array.isArray(row.items) || row.items.length !== Math.min(query.pageSize, Math.max(0, row.total - (row.page - 1) * query.pageSize))) return null;
  const items: CaptureDestinationContent[] = [], seen = new Set<string>();
  for (const value of row.items) {
    const item = exact(value, ['id','projectId','kind','title','generation','revision']);
    if (!item || !id(item.id) || seen.has(item.id) || item.projectId !== query.projectId || item.kind !== query.kind
      || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 255 || item.title.includes('\0')
      || !fence(item.generation) || !fence(item.revision)) return null;
    seen.add(item.id);
    items.push({ id: item.id, projectId: query.projectId, kind: query.kind, title: item.title, generation: item.generation, revision: item.revision });
  }
  return { items, total: row.total, totalAll: row.totalAll, page: row.page, pageSize: query.pageSize };
}
