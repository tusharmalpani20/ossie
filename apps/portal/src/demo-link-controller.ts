import {
  validateDemoLinkCreateProposal,
  validateDemoLinkRevokeProposal,
  validateDemoLinkRenameProposal,
  validateDemoLinkStatus,
  type DemoLinkOperation,
} from "@ossie/shared";
import { api } from "./api";
import {
  LinkController, type LinkContext, type LinkProposal, type LinkView,
} from "./link-operation-controller";

export type DemoLinkContext = LinkContext;
export type DemoLinkProposal = LinkProposal;
export type DemoLinkView = LinkView<DemoLinkOperation>;

/** Strict demo receipts share the public Link operation lifecycle. */
export class DemoLinkController extends LinkController<DemoLinkOperation> {
  constructor(
    contentId: string,
    projectId: string,
    context: DemoLinkContext,
    changed: () => void,
    request: typeof api = api,
  ) {
    super(contentId, projectId, context, changed, {
      create: validateDemoLinkCreateProposal,
      revoke: validateDemoLinkRevokeProposal,
      rename: validateDemoLinkRenameProposal,
      status: validateDemoLinkStatus,
    }, "Demo", request);
  }
}
