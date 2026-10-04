import type { DocumentLinkOperation } from "@ossie/shared";
import { DocumentLinkController } from "./document-link-controller";
import { validateLinkReview, type LinkReview } from "./link-review-validation";
import {
  useContentLinks, type ContentLinksInputs, type ContentLinksAdapter,
} from "./useContentLinks";

// A module constant keeps the concrete kind boundary stable across renders.
const adapter: ContentLinksAdapter<DocumentLinkOperation, LinkReview> = {
  createController: (contentId, projectId, context, changed) =>
    new DocumentLinkController(contentId, projectId, context, changed),
  validateReview: validateLinkReview,
};

export function useDocumentLinks(inputs: ContentLinksInputs) {
  return useContentLinks(inputs, adapter);
}
