import type { CaptureGapNeighbor } from './capture-gap-review';
export const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
export const position = (value: unknown, max = 200): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= max;
export const title = (value: unknown, max: number): value is string => typeof value === 'string' && !!value.trim() && value.length <= max && !value.includes('\0');
export function exact(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const fields = Reflect.ownKeys(value);
  return fields.length === keys.length && fields.every(key => typeof key === 'string' && keys.includes(key)) ? value as Record<string, unknown> : null;
}
export function neighbor(value: unknown, kind: 'document' | 'demo'): CaptureGapNeighbor | null | undefined {
  if (value === null) return null;
  const row = exact(value, ['id', 'type', 'title', 'position', 'ordinal']);
  if (!row || !id(row.id) || !position(row.position)) return undefined;
  const types = kind === 'demo' ? ['screen'] : ['step', 'text', 'tip', 'alert', 'header', 'divider', 'gif'];
  if (typeof row.type !== 'string' || !types.includes(row.type)) return undefined;
  const numbered = row.type === 'step' || row.type === 'screen';
  const titled = numbered || row.type === 'header';
  if (titled ? !title(row.title, 1000) : row.title !== null) return undefined;
  if (numbered ? !position(row.ordinal) : row.ordinal !== null) return undefined;
  return { id: row.id, type: row.type as CaptureGapNeighbor['type'], title: row.title as string | null,
    position: row.position, ordinal: row.ordinal as number | null };
}

