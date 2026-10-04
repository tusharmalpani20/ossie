import { defaultDocumentLinkAnalyticsDateRange, validateProjectDocumentAnalyticsQuery, type ProjectDocumentAnalyticsQuery } from '@ossie/shared';
import { AnalyticsReportingView, type ReportingAdapter } from './AnalyticsReportingView';
import { ProjectDocumentAnalyticsController, type ProjectDocumentAnalyticsView } from './project-document-analytics-controller';

export type ProjectDocumentAnalyticsProps = {
  projectId: string; contentId?: string; backLabel?: string; initialQuery?: ProjectDocumentAnalyticsQuery;
  onBack(): void; onDocuments(): void; onProjectAnalytics?(): void;
  onDocument?(contentId: string, query: ProjectDocumentAnalyticsQuery): void;
  onLink(contentId: string, linkId: string, query: ProjectDocumentAnalyticsQuery): void;
  onQueryChange(query: ProjectDocumentAnalyticsQuery): void; onAccessLost(): void;
};
const adapter: ReportingAdapter<ProjectDocumentAnalyticsQuery, NonNullable<ProjectDocumentAnalyticsView['data']>> = {
  defaultQuery: () => ({ ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1 }),
  validateQuery: validateProjectDocumentAnalyticsQuery,
  create: (projectId, contentId, changed, accessLost) => new ProjectDocumentAnalyticsController(projectId, changed, accessLost, undefined, contentId),
};

/** Keep the established Document endpoints, callback shape and summary/overview modes. */
export function ProjectDocumentAnalytics(props: ProjectDocumentAnalyticsProps) {
  return <AnalyticsReportingView {...props} adapter={adapter} mode={props.contentId === undefined ? 'document-project' : 'document'}
    onContents={props.onDocuments}
    onContent={props.onDocument ? (row, query) => props.onDocument?.(row.link.contentId, query) : undefined}
    onLink={(row, query) => props.onLink(row.link.contentId, row.link.id, query)} />;
}
