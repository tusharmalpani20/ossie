import { validateDocumentLink, type DocumentLink } from './document-link-operations';
import { DRAFT_MAX_ACTIONS } from './draft-validation';
export type DocumentLinkAnalyticsEvent = { kind: 'view'; visitKey: string } | { kind: 'reached'; visitKey: string; stepId: string };
export type DocumentLinkAnalyticsDateRange = { from: string; to: string };
export type DocumentLinkAnalytics = DocumentLinkAnalyticsDateRange & { link: DocumentLink; views: number; started: number; completed: number; completionRate: number | null; previousViews: number; dailyViews: { date: string; views: number }[]; steps: { id: string; title: string; position: number; reached: number }[] };
const DAY = 86400000;
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
function exact(value: unknown, keys: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const object = value as Record<string, unknown>;
  return Object.keys(object).length === keys.length && Object.keys(object).every(key => keys.includes(key)) ? object : null;
}
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function day(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.slice(0, 4) < '1970') return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : null;
}

/** No event accepts user text, identity, referrer or a caller-declared completion. */
export function validateDocumentLinkAnalyticsEvent(value: unknown): DocumentLinkAnalyticsEvent | null {
  const kind = value && typeof value === 'object' ? (value as { kind?: unknown }).kind : undefined;
  const event = exact(value, kind === 'reached' ? ['kind', 'visitKey', 'stepId'] : ['kind', 'visitKey']);
  if (!event || typeof event.visitKey !== 'string' || !/^[0-9a-f]{64}$/.test(event.visitKey)) return null;
  if (event.kind === 'view') return { kind: 'view', visitKey: event.visitKey };
  return event.kind === 'reached' && typeof event.stepId === 'string' && id.test(event.stepId)
    ? { kind: 'reached', visitKey: event.visitKey, stepId: event.stepId } : null;
}

export function validateDocumentLinkAnalyticsDateRange(value: unknown): DocumentLinkAnalyticsDateRange | null {
  const range = exact(value, ['from', 'to']);
  if (!range) return null;
  const from = day(range.from), to = day(range.to);
  if (from === null || to === null || to < from || (to - from) / DAY + 1 > 366) return null;
  return { from: range.from as string, to: range.to as string };
}

/** UTC calendar days avoid local-zone offsets and daylight-saving changes. */
export function defaultDocumentLinkAnalyticsDateRange(now = new Date()): DocumentLinkAnalyticsDateRange {
  if (!Number.isFinite(now.getTime())) throw new Error('Choose a valid analytics date.');
  const to = now.toISOString().slice(0, 10), timestamp = day(to);
  if (timestamp === null) throw new Error('Choose an analytics date from 1970 through 9999.');
  const from = new Date(Math.max(0, timestamp - 27 * DAY)).toISOString().slice(0, 10);
  return { from, to };
}

/** Cumulative rows describe furthest reached position, including skipped earlier Steps. */
export function validateDocumentLinkAnalytics(value: unknown): DocumentLinkAnalytics | null {
  const receipt = exact(value, ['link', 'from', 'to', 'views', 'started', 'completed', 'completionRate', 'previousViews', 'dailyViews', 'steps']);
  if (!receipt) return null;
  const range = validateDocumentLinkAnalyticsDateRange({ from: receipt.from, to: receipt.to });
  if (!range || !count(receipt.views) || !count(receipt.started) || !count(receipt.completed) || !count(receipt.previousViews) ||
    receipt.started > receipt.views || receipt.completed > receipt.started || receipt.completionRate !== (receipt.started ? receipt.completed / receipt.started : null)) return null;
  let link: DocumentLink;
  try { link = validateDocumentLink(receipt.link); } catch { return null; }
  const start = day(range.from)!, totalDays = (day(range.to)! - start) / DAY + 1;
  if (!Array.isArray(receipt.dailyViews) || receipt.dailyViews.length !== totalDays || !Array.isArray(receipt.steps) || receipt.steps.length > DRAFT_MAX_ACTIONS) return null;
  const dailyViews: DocumentLinkAnalytics['dailyViews'] = []; let total = 0;
  for (const [index, value] of receipt.dailyViews.entries()) {
    const row = exact(value, ['date', 'views']), expected = new Date(start + index * DAY).toISOString().slice(0, 10);
    if (!row || row.date !== expected || !count(row.views)) return null;
    total += row.views; if (!Number.isSafeInteger(total)) return null;
    dailyViews.push({ date: expected, views: row.views });
  }
  if (total !== receipt.views) return null;
  const steps: DocumentLinkAnalytics['steps'] = [], ids = new Set<string>();
  for (const [index, value] of receipt.steps.entries()) {
    const row = exact(value, ['id', 'title', 'position', 'reached']);
    if (!row || typeof row.id !== 'string' || !id.test(row.id) || ids.has(row.id) || typeof row.title !== 'string' ||
      row.title.length > 1000 || !row.title.trim() || row.title.includes('\0') || row.position !== index + 1 || !count(row.reached) ||
      row.reached > (steps[index - 1]?.reached ?? receipt.started)) return null;
    ids.add(row.id); steps.push({ id: row.id, title: row.title, position: index + 1, reached: row.reached });
  }
  if (steps.length ? steps[0]!.reached !== receipt.started || steps.at(-1)!.reached !== receipt.completed : receipt.started !== 0 || receipt.completed !== 0) return null;
  return { link, ...range, views: receipt.views, started: receipt.started, completed: receipt.completed, completionRate: receipt.completionRate as number | null,
    previousViews: receipt.previousViews, dailyViews, steps };
}
