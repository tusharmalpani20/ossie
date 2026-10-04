import { defaultDocumentLinkAnalyticsDateRange, validateProjectAnalyticsQuery, type ProjectAnalyticsQuery, type ProjectAnalytics } from '@ossie/shared';
import { AnalyticsReportingView, type ReportingAdapter } from './AnalyticsReportingView';
import { ProjectAnalyticsController } from './project-analytics-controller';

export type ProjectAnalyticsOverviewProps = {
  projectId: string; backLabel?: string; initialQuery?: ProjectAnalyticsQuery;
  onBack(): void; onContents(): void;
  onContent?(contentId: string, kind: 'document' | 'demo', query: ProjectAnalyticsQuery): void;
  onLink(contentId: string, linkId: string, kind: 'document' | 'demo', query: ProjectAnalyticsQuery): void;
  onQueryChange(query: ProjectAnalyticsQuery): void; onAccessLost(): void;
};
const adapter: ReportingAdapter<ProjectAnalyticsQuery, ProjectAnalytics> = {
  defaultQuery: () => ({ ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1, kind: 'all' }),
  validateQuery: validateProjectAnalyticsQuery,
  create: (projectId, _contentId, changed, accessLost) => new ProjectAnalyticsController(projectId, changed, accessLost),
};

export function ProjectAnalyticsOverview(props: ProjectAnalyticsOverviewProps) {
  return <AnalyticsReportingView {...props} adapter={adapter} mode="project"
    onContent={props.onContent ? (row, query) => props.onContent?.(row.link.contentId, row.link.kind, query) : undefined}
    onLink={(row, query) => props.onLink(row.link.contentId, row.link.id, row.link.kind, query)} />;
}
