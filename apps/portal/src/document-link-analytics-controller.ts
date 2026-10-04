import { validateDocumentLinkAnalytics, type DocumentLinkAnalytics } from '@ossie/shared';
import { LinkAnalyticsController, type LinkAnalyticsTransport, type LinkAnalyticsView } from './link-analytics-controller';

export type DocumentLinkAnalyticsView = LinkAnalyticsView<DocumentLinkAnalytics>;

/** The concrete validator fixes the kind; no receipt is adapted or relabeled. */
export class DocumentLinkAnalyticsController extends LinkAnalyticsController<DocumentLinkAnalytics> {
  constructor(contentId: string, projectId: string, linkId: string, changed: () => void, accessLost: () => void,
    transport?: LinkAnalyticsTransport) {
    super(contentId, projectId, linkId, changed, accessLost, transport, validateDocumentLinkAnalytics);
  }
}
