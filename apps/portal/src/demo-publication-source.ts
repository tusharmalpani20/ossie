import type { DemoPublicationProposal } from "@ossie/shared";
import { api } from "./api";
import { SavedPublicationSource, publicationDraftDigest, type SavedPublicationSourceContext } from "./saved-publication-source";
export { publicationDraftDigest } from "./saved-publication-source";
export type DemoPublicationSourceContext = SavedPublicationSourceContext;

/** Keeps the Demo API while sharing exact saved-source and authority fences. */
export class DemoPublicationSource extends SavedPublicationSource {
  constructor(contentId: string, projectId: string, context: DemoPublicationSourceContext,
    request: typeof api = api, hash: (canonical: string) => Promise<string> = publicationDraftDigest) {
    super("demo", contentId, projectId, context, request, hash);
  }
  override source(): DemoPublicationProposal | null { return super.source(); }
  override prepare(): Promise<DemoPublicationProposal | null> { return super.prepare(); }
}
