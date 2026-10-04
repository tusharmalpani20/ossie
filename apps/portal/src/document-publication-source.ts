import type { DocumentPublicationProposal } from "@ossie/shared";
import { api } from "./api";
import { SavedPublicationSource, publicationDraftDigest, type SavedPublicationSourceContext } from "./saved-publication-source";
export { publicationDraftDigest } from "./saved-publication-source";
export type DocumentPublicationSourceContext = SavedPublicationSourceContext;

/** Keeps the Document API while sharing exact saved-source and authority fences. */
export class DocumentPublicationSource extends SavedPublicationSource {
  constructor(contentId: string, projectId: string, context: DocumentPublicationSourceContext,
    request: typeof api = api, hash: (canonical: string) => Promise<string> = publicationDraftDigest) {
    super("document", contentId, projectId, context, request, hash);
  }
  override source(): DocumentPublicationProposal | null { return super.source(); }
  override prepare(): Promise<DocumentPublicationProposal | null> { return super.prepare(); }
}
