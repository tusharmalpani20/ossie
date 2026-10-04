import { validateDemoLinkAnalytics, type DemoLinkAnalytics } from '@ossie/shared';
import { LinkAnalyticsController, type LinkAnalyticsTransport, type LinkAnalyticsView } from './link-analytics-controller';

export type DemoLinkAnalyticsView = LinkAnalyticsView<DemoLinkAnalytics>;

/** The concrete validator fixes the kind; no receipt is adapted or relabeled. */
export class DemoLinkAnalyticsController extends LinkAnalyticsController<DemoLinkAnalytics> {
  constructor(contentId: string, projectId: string, linkId: string, changed: () => void, accessLost: () => void,
    transport?: LinkAnalyticsTransport) {
    super(contentId, projectId, linkId, changed, accessLost, transport, validateDemoLinkAnalytics);
  }
}
