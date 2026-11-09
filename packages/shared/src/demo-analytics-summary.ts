import { draftId, draftString } from './draft-validation';
import { validateProjectAnalytics, type ProjectAnalytics } from './project-analytics';
import { validateProjectDocumentAnalyticsQuery, type ProjectDocumentAnalyticsQuery } from './project-document-analytics';

/** Content summaries retain the UTC/status/page query with optional page size. */
export type DemoAnalyticsQuery = ProjectDocumentAnalyticsQuery;
export const validateDemoAnalyticsQuery = validateProjectDocumentAnalyticsQuery;
export type DemoAnalyticsContent = { id: string; projectId: string; kind: 'demo'; title: string };
export type DemoAnalyticsSummary = ProjectAnalytics & { kind: 'demo'; content: DemoAnalyticsContent };

/** A Demo total never accepts another Demo's Link or current title. */
export function validateDemoAnalyticsSummary(value: unknown): DemoAnalyticsSummary | null {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return null;
  const { content, ...metrics } = value as Record<string, unknown>;
  const result = validateProjectAnalytics(metrics);
  if (!result || result.kind !== 'demo' || !content || typeof content !== 'object' || Array.isArray(content) || Object.getPrototypeOf(content) !== Object.prototype) return null;
  const object = content as Record<string, unknown>;
  if (Object.keys(object).length !== 4 || Object.keys(object).some(key => !['id', 'projectId', 'kind', 'title'].includes(key)) || object.kind !== 'demo') return null;
  try {
    const id = draftId(object.id), projectId = draftId(object.projectId), title = draftString(object.title, 1, 255);
    if (!title.trim() || projectId !== result.projectId || result.linkedContents !== (result.totalLinks ? 1 : 0)
      || result.links.some(row => row.link.contentId !== id || row.contentTitle !== title)) return null;
    return { ...result, kind: 'demo', content: { id, projectId, kind: 'demo', title } };
  } catch { return null; }
}
