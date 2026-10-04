import type { DemoLinkOperation } from "@ossie/shared";
import { DemoLinkController } from "./demo-link-controller";
import { validateDemoLinkReview, type DemoLinkReview } from "./demo-link-review-validation";
import {
  useContentLinks, type ContentLinksInputs, type ContentLinksAdapter,
} from "./useContentLinks";

// A module constant keeps the concrete kind boundary stable across renders.
const adapter: ContentLinksAdapter<DemoLinkOperation, DemoLinkReview> = {
  createController: (contentId, projectId, context, changed) =>
    new DemoLinkController(contentId, projectId, context, changed),
  validateReview: validateDemoLinkReview,
};

export function useDemoLinks(inputs: ContentLinksInputs) {
  return useContentLinks(inputs, adapter);
}
