import {
  defaultDocumentLinkAnalyticsDateRange, validateProjectAnalyticsQuery, validateProjectAnalytics,
  validateDemoAnalyticsQuery, validateDemoAnalyticsSummary,
  type ProjectAnalyticsQuery, type ProjectAnalytics, type DemoAnalyticsQuery, type DemoAnalyticsSummary,
} from '@ossie/shared';
import { AnalyticsRollupController, type AnalyticsRollupTransport } from './analytics-rollup-controller';
import type { AnalyticsReadDeadline } from './analytics-read';

/** Neutral Project reports bind the selected kind as well as the cohort/page. */
export class ProjectAnalyticsController extends AnalyticsRollupController<ProjectAnalyticsQuery, ProjectAnalytics> {
  constructor(projectId: string, changed: () => void, accessLost: () => void,
    transport?: AnalyticsRollupTransport, deadline?: AnalyticsReadDeadline) {
    super(projectId, changed, accessLost, {
      defaultQuery: { ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1, kind: 'all' },
      endpoint: `/api/projects/${encodeURIComponent(projectId)}/analytics`, includeKind: true,
      validateQuery: validateProjectAnalyticsQuery, validateReceipt: validateProjectAnalytics,
      matches: (data, query) => data.kind === query.kind,
    }, transport, deadline);
  }
}

/** A Demo summary never accepts the legacy Document grammar or another Demo. */
export class DemoAnalyticsSummaryController extends AnalyticsRollupController<DemoAnalyticsQuery, DemoAnalyticsSummary> {
  constructor(projectId: string, contentId: string, changed: () => void, accessLost: () => void,
    transport?: AnalyticsRollupTransport, deadline?: AnalyticsReadDeadline) {
    super(projectId, changed, accessLost, {
      defaultQuery: { ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1 },
      endpoint: `/api/contents/${encodeURIComponent(contentId)}/analytics`,
      validateQuery: validateDemoAnalyticsQuery, validateReceipt: validateDemoAnalyticsSummary,
      matches: data => data.content.id === contentId && data.content.projectId === projectId,
    }, transport, deadline);
  }
}
