import {
  publicLinkPath,
  validateDocumentLink,
  validateDocumentPublicationOperation,
  type DocumentLink,
  type DocumentPublication,
} from "@ossie/shared";
export type LinkReview = {
  links: DocumentLink[];
  canManage: boolean;
  publicBaseUrl: string;
  organizationSlug: string;
  projectSlug: string;
  publication: DocumentPublication | null;
  publications: DocumentPublication[];
};
const slug = (value: unknown): value is string =>
  typeof value === "string" &&
  value.length >= 2 &&
  value.length <= 63 &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
function fail(): never {
  throw new Error(
    "The public Link review could not be verified. Refresh before changing Links.",
  );
}
export function validateLinkReview(
  value: unknown,
  contentId: string,
  projectId: string,
): LinkReview {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return fail();
  const v = value as Record<string, unknown>;
  const keys = [
    "links",
    "canManage",
    "publicBaseUrl",
    "organizationSlug",
    "projectSlug",
    "publication",
    "publications",
  ];
  if (
    Object.keys(v).length !== keys.length ||
    Object.keys(v).some((key) => !keys.includes(key)) ||
    !Array.isArray(v.links) ||
    !Array.isArray(v.publications) ||
    typeof v.canManage !== "boolean" ||
    !slug(v.organizationSlug) ||
    !slug(v.projectSlug) ||
    typeof v.publicBaseUrl !== "string"
  )
    return fail();
  let base: URL;
  try {
    base = new URL(v.publicBaseUrl);
  } catch {
    return fail();
  }
  if (
    !["http:", "https:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== "/" ||
    ![base.origin, base.origin + "/"].includes(v.publicBaseUrl)
  )
    return fail();
  const publication = (raw: unknown) => {
    const p = validateDocumentPublicationOperation({
      operationId: "00000000-0000-4000-8000-000000000000",
      publication: raw,
    }).publication;
    if (p.contentId !== contentId || p.projectId !== projectId) return fail();
    return p;
  };
  const publications = v.publications.map(publication),
    latest = v.publication === null ? null : publication(v.publication);
  const targets = new Map(publications.map((p) => [p.id, p]));
  if (
    targets.size !== publications.length ||
    (latest &&
      JSON.stringify(targets.get(latest.id)) !== JSON.stringify(latest)) ||
    (!latest && publications.length)
  )
    return fail();
  const links = v.links.map(validateDocumentLink);
  if (
    new Set(links.map((l) => l.id)).size !== links.length ||
    new Set(links.map((l) => l.slug)).size !== links.length ||
    links.some(
      (l) =>
        l.contentId !== contentId ||
        l.projectId !== projectId ||
        !targets.has(l.publicationId),
    )
  )
    return fail();
  return {
    links,
    canManage: v.canManage,
    publicBaseUrl: base.origin,
    organizationSlug: v.organizationSlug,
    projectSlug: v.projectSlug,
    publication: latest,
    publications,
  };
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
/** A caller may explicitly choose a confirmed historical copy not yet targeted by any Link. */
export function linkPublicationCandidates(
  review: LinkReview | null,
  explicit: DocumentPublication | undefined,
  contentId: string,
  projectId: string,
): DocumentPublication[] {
  const candidates = review?.publications ?? [];
  if (!explicit) return candidates;
  const candidate = validateDocumentPublicationOperation({
    operationId: "00000000-0000-4000-8000-000000000000",
    publication: explicit,
  }).publication;
  if (candidate.contentId !== contentId || candidate.projectId !== projectId)
    return fail();
  const existing = candidates.find((p) => p.id === candidate.id);
  if (existing && JSON.stringify(existing) !== JSON.stringify(candidate))
    return fail();
  return existing ? candidates : [...candidates, candidate];
}
