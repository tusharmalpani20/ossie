import { defaultDocumentLinkAnalyticsDateRange, validateDemoAnalyticsQuery, type DemoAnalyticsQuery, type DemoAnalyticsSummary as DemoAnalyticsReceipt } from '@ossie/shared';
import { AnalyticsReportingView, type ReportingAdapter } from './AnalyticsReportingView';
import { DemoAnalyticsSummaryController } from './project-analytics-controller';

export type DemoAnalyticsSummaryProps = {
  projectId: string; contentId: string; backLabel?: string; initialQuery?: DemoAnalyticsQuery;
  onBack(): void; onDemo(): void; onProjectAnalytics?(): void;
  onLink(contentId: string, linkId: string, query: DemoAnalyticsQuery): void;
  onQueryChange(query: DemoAnalyticsQuery): void; onAccessLost(): void;
};
const adapter: ReportingAdapter<DemoAnalyticsQuery, DemoAnalyticsReceipt> = {
  defaultQuery: () => ({ ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1 }),
  validateQuery: validateDemoAnalyticsQuery,
  create: (projectId, contentId, changed, accessLost) => {
    if (contentId === undefined) throw new Error('A Demo summary requires a Content scope.');
    return new DemoAnalyticsSummaryController(projectId, contentId, changed, accessLost);
  },
};

export function DemoAnalyticsSummary(props: DemoAnalyticsSummaryProps) {
  return <AnalyticsReportingView {...props} adapter={adapter} mode="demo" onContents={props.onDemo}
    onLink={(row, query) => props.onLink(row.link.contentId, row.link.id, query)} />;
}
