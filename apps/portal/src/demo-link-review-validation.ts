import {
  validateDemoLink, validateDemoPublicationOperation,
  type DemoLink, type DemoPublication,
} from "@ossie/shared";
import {
  validatePublicationLinkReview, publicationLinkCandidates,
  type PublicationLinkReview,
} from "./link-review-validation-kernel";

export type DemoLinkReview = PublicationLinkReview<DemoLink, DemoPublication>;
const validators = {
  link: validateDemoLink,
  publicationOperation: validateDemoPublicationOperation,
};
export function validateDemoLinkReview(
  value: unknown, contentId: string, projectId: string,
): DemoLinkReview {
  return validatePublicationLinkReview(value, contentId, projectId, validators);
}
/** A caller may explicitly choose a confirmed historical copy not yet targeted by any Link. */
export function demoLinkPublicationCandidates(
  review: DemoLinkReview | null, explicit: DemoPublication | undefined,
  contentId: string, projectId: string,
): DemoPublication[] {
  return publicationLinkCandidates(review, explicit, contentId, projectId, validators);
}
