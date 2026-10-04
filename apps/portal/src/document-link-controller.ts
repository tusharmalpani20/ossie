import {
  validateDocumentLinkCreateProposal,
  validateDocumentLinkRevokeProposal,
  validateDocumentLinkRenameProposal,
  validateDocumentLinkStatus,
  type DocumentLinkOperation,
} from "@ossie/shared";
import { api } from "./api";
import {
  LinkController, type LinkContext, type LinkProposal, type LinkView,
} from "./link-operation-controller";

export type DocumentLinkContext = LinkContext;
export type DocumentLinkProposal = LinkProposal;
export type DocumentLinkView = LinkView<DocumentLinkOperation>;

/** Strict document receipts share the public Link operation lifecycle. */
export class DocumentLinkController extends LinkController<DocumentLinkOperation> {
  constructor(
    contentId: string,
    projectId: string,
    context: DocumentLinkContext,
    changed: () => void,
    request: typeof api = api,
  ) {
    super(contentId, projectId, context, changed, {
      create: validateDocumentLinkCreateProposal,
      revoke: validateDocumentLinkRevokeProposal,
      rename: validateDocumentLinkRenameProposal,
      status: validateDocumentLinkStatus,
    }, "Document", request);
  }
}
