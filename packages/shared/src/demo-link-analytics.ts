import { validateDemoPublicationOperation, type DemoPublication } from './demo-publication-operations';
import { validateDemoLink, type DemoLink } from './demo-link-operations';
import { DRAFT_MAX_ACTIONS } from './draft-validation';
import {
  validateDocumentLinkAnalyticsDateRange, defaultDocumentLinkAnalyticsDateRange,
  type DocumentLinkAnalyticsDateRange,
} from './document-link-analytics';

/** Both content kinds use the same real, inclusive UTC calendar-day filter. */
export type DemoLinkAnalyticsDateRange = DocumentLinkAnalyticsDateRange;
export const validateDemoLinkAnalyticsDateRange = validateDocumentLinkAnalyticsDateRange;
export const defaultDemoLinkAnalyticsDateRange = defaultDocumentLinkAnalyticsDateRange;
export type DemoLinkAnalytics = DemoLinkAnalyticsDateRange & {
  link: DemoLink; publication: DemoPublication; views: number; started: number; completed: number;
  completionRate: number | null; previousViews: number;
  dailyViews: { date: string; views: number }[];
  screens: { id: string; title: string; position: number; reached: number }[];
};

export type DemoLinkAnalyticsEvent =
  | { kind: "view"; visitKey: string }
  | { kind: "reached"; visitKey: string; screenId: string }
  | { kind: "finish"; visitKey: string; screenId: string; guideId: string };

const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Finish records only a target identity; the server verifies its saved action.
 * No event accepts caller-declared completion, user text or visitor identity. */
export function validateDemoLinkAnalyticsEvent(value: unknown): DemoLinkAnalyticsEvent | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const event = value as Record<string, unknown>;
  const keys = event.kind === "view" ? ["kind", "visitKey"]
    : event.kind === "reached" ? ["kind", "visitKey", "screenId"]
    : event.kind === "finish" ? ["kind", "visitKey", "screenId", "guideId"] : null;
  if (!keys || Object.keys(event).length !== keys.length || Object.keys(event).some(key => !keys.includes(key)) ||
    typeof event.visitKey !== "string" || !/^[0-9a-f]{64}$/.test(event.visitKey)) return null;
  if (event.kind === "view") return { kind: "view", visitKey: event.visitKey };
  if (typeof event.screenId !== "string" || !id.test(event.screenId)) return null;
  if (event.kind === "reached") return { kind: "reached", visitKey: event.visitKey, screenId: event.screenId };
  return typeof event.guideId === "string" && id.test(event.guideId)
    ? { kind: "finish", visitKey: event.visitKey, screenId: event.screenId, guideId: event.guideId } : null;
}

function exact(value: unknown, keys: string[]): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const object = value as Record<string, unknown>;
  return Object.keys(object).length === keys.length && Object.keys(object).every(key => keys.includes(key)) ? object : null;
}
function count(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }

/** Reach rows are cumulative furthest-position counts. Explicit Finish may occur at
 * an earlier Screen; reaching the last Screen alone is never completion. */
export function validateDemoLinkAnalytics(value: unknown): DemoLinkAnalytics | null {
  const receipt = exact(value, ['link', 'publication', 'from', 'to', 'views', 'started', 'completed', 'completionRate', 'previousViews', 'dailyViews', 'screens']);
  if (!receipt) return null;
  const range = validateDemoLinkAnalyticsDateRange({ from: receipt.from, to: receipt.to });
  if (!range || !count(receipt.views) || !count(receipt.started) || !count(receipt.completed) || !count(receipt.previousViews) ||
    receipt.started > receipt.views || receipt.completed > receipt.started || receipt.completionRate !== (receipt.started ? receipt.completed / receipt.started : null)) return null;
  let link: DemoLink;
  let publication: DemoPublication;
  try {
    link = validateDemoLink(receipt.link);
    // Reuse the existing metadata grammar; this local envelope is never a receipt.
    publication = validateDemoPublicationOperation({ operationId: '00000000-0000-4000-8000-000000000000', publication: receipt.publication }).publication;
  } catch { return null; }
  if (publication.id !== link.publicationId || publication.contentId !== link.contentId || publication.projectId !== link.projectId) return null;
  const start = Date.parse(`${range.from}T00:00:00.000Z`), day = 86400000;
  const totalDays = (Date.parse(`${range.to}T00:00:00.000Z`) - start) / day + 1;
  if (!Array.isArray(receipt.dailyViews) || receipt.dailyViews.length !== totalDays || !Array.isArray(receipt.screens) ||
    receipt.screens.length < 1 || receipt.screens.length > DRAFT_MAX_ACTIONS || receipt.screens.length !== publication.screenCount) return null;
  const dailyViews: DemoLinkAnalytics['dailyViews'] = []; let total = 0;
  for (const [index, value] of receipt.dailyViews.entries()) {
    const row = exact(value, ['date', 'views']), expected = new Date(start + index * day).toISOString().slice(0, 10);
    if (!row || row.date !== expected || !count(row.views)) return null;
    total += row.views; if (!Number.isSafeInteger(total)) return null;
    dailyViews.push({ date: expected, views: row.views });
  }
  if (total !== receipt.views) return null;
  const screens: DemoLinkAnalytics['screens'] = [], ids = new Set<string>();
  for (const [index, value] of receipt.screens.entries()) {
    const row = exact(value, ['id', 'title', 'position', 'reached']);
    if (!row || typeof row.id !== 'string' || !id.test(row.id) || ids.has(row.id) || typeof row.title !== 'string' ||
      row.title.length > 1000 || !row.title.trim() || row.title.includes('\0') || row.position !== index + 1 || !count(row.reached) ||
      row.reached > (screens[index - 1]?.reached ?? receipt.started)) return null;
    ids.add(row.id); screens.push({ id: row.id, title: row.title, position: index + 1, reached: row.reached });
  }
  if (screens[0]!.reached !== receipt.started) return null;
  return { link, publication, ...range, views: receipt.views, started: receipt.started, completed: receipt.completed,
    completionRate: receipt.completionRate as number | null, previousViews: receipt.previousViews, dailyViews, screens };
}
