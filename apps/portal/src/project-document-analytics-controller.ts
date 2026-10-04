import {
  defaultDocumentLinkAnalyticsDateRange, validateProjectDocumentAnalytics, validateProjectDocumentAnalyticsQuery,
  validateDocumentAnalyticsSummary,
  type ProjectDocumentAnalyticsQuery, type ProjectDocumentAnalytics, type DocumentAnalyticsSummary,
} from '@ossie/shared';
import { AnalyticsRollupController, type AnalyticsRollupTransport, type AnalyticsRollupView } from './analytics-rollup-controller';
import type { AnalyticsReadDeadline } from './analytics-read';
type Receipt = ProjectDocumentAnalytics & { content?: DocumentAnalyticsSummary['content'] };
export type ProjectDocumentAnalyticsView = AnalyticsRollupView<ProjectDocumentAnalyticsQuery,Receipt>;

/** Fixed Document grammar preserves existing endpoint and constructor behavior. */
export class ProjectDocumentAnalyticsController extends AnalyticsRollupController<ProjectDocumentAnalyticsQuery,Receipt> {
  constructor(projectId: string, changed: () => void, accessLost: () => void,
    transport?: AnalyticsRollupTransport, contentId?: string, deadline?: AnalyticsReadDeadline) {
    super(projectId, changed, accessLost, {
      defaultQuery: { ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1 },
      endpoint: contentId === undefined ? `/api/projects/${encodeURIComponent(projectId)}/document-analytics`
        : `/api/contents/${encodeURIComponent(contentId)}/analytics`,
      validateQuery: validateProjectDocumentAnalyticsQuery,
      validateReceipt: value => contentId === undefined ? validateProjectDocumentAnalytics(value) : validateDocumentAnalyticsSummary(value),
      matches: data => contentId === undefined || !!data.content && data.content.id === contentId && data.content.projectId === projectId,
    }, transport, deadline);
  }
}
