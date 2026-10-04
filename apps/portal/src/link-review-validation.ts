import {
  publicLinkPath,
  validateDocumentLink, validateDocumentPublicationOperation,
  type DocumentLink, type DocumentPublication,
} from "@ossie/shared";
import {
  validatePublicationLinkReview, publicationLinkCandidates,
  type PublicationLinkReview,
} from "./link-review-validation-kernel";

export type LinkReview = PublicationLinkReview<DocumentLink, DocumentPublication>;
const validators = {
  link: validateDocumentLink,
  publicationOperation: validateDocumentPublicationOperation,
};
export function validateLinkReview(
  value: unknown, contentId: string, projectId: string,
): LinkReview {
  return validatePublicationLinkReview(value, contentId, projectId, validators);
}
/** A caller may explicitly choose a confirmed historical copy not yet targeted by any Link. */
export function linkPublicationCandidates(
  review: LinkReview | null, explicit: DocumentPublication | undefined,
  contentId: string, projectId: string,
): DocumentPublication[] {
  return publicationLinkCandidates(review, explicit, contentId, projectId, validators);
}

export function linkUrl(
  base: string,
  link: Pick<DocumentLink, "path">,
): string {
  return base + publicLinkPath(link.path);
}
export function suggestedLinkSlug(label: string): string {
  const value = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63)
    .replace(/-$/, "");
  return value.length >= 2 ? value : "public-link";
}
/** Native datetime-local values are deliberately interpreted as UTC, never the browser timezone. */
export function utcExpiry(value: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error("Enter a valid UTC date and time.");
  const result = new Date(value + ":00.000Z");
  if (
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 16) !== value
  )
    throw new Error("Enter a valid UTC date and time.");
  return result.toISOString();
}
