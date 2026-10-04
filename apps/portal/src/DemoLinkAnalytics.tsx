import { ContentLinkAnalytics, type ContentLinkAnalyticsCommonProps } from './ContentLinkAnalytics';

export function DemoLinkAnalytics(props: ContentLinkAnalyticsCommonProps) {
  return <ContentLinkAnalytics {...props} contentKind="demo" />;
}
