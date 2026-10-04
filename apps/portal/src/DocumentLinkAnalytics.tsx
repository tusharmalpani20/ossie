import { ContentLinkAnalytics, type ContentLinkAnalyticsCommonProps } from './ContentLinkAnalytics';

export function DocumentLinkAnalytics(props: ContentLinkAnalyticsCommonProps) {
  return <ContentLinkAnalytics {...props} contentKind="document" />;
}
