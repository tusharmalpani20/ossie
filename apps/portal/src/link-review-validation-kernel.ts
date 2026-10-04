import {
  type DocumentLink,
  type DocumentPublication,
  type DemoLink,
  type DemoPublication,
} from "@ossie/shared";
// Concrete wrappers fix the kind validators; no receipt is converted between kinds.
export type LinkReviewValidators<
  L extends DocumentLink | DemoLink,
  P extends DocumentPublication | DemoPublication,
> = {
  link(value: unknown): L;
  publicationOperation(value: unknown): { publication: P };
};

export type PublicationLinkReview<
  L extends DocumentLink | DemoLink,
  P extends DocumentPublication | DemoPublication,
> = {
  links: L[];
  canManage: boolean;
  publicBaseUrl: string;
  organizationSlug: string;
  projectSlug: string;
  publication: P | null;
  publications: P[];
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
export function validatePublicationLinkReview<
  L extends DocumentLink | DemoLink,
  P extends DocumentPublication | DemoPublication,
>(
  value: unknown,
  contentId: string,
  projectId: string,
  validators: LinkReviewValidators<L, P>,
): PublicationLinkReview<L, P> {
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
    const p = validators.publicationOperation({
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
  const links = v.links.map(validators.link);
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
/** A caller may explicitly choose a confirmed historical copy not yet targeted by any Link. */
export function publicationLinkCandidates<
  L extends DocumentLink | DemoLink,
  P extends DocumentPublication | DemoPublication,
>(
  review: PublicationLinkReview<L, P> | null,
  explicit: P | undefined,
  contentId: string,
  projectId: string,
  validators: LinkReviewValidators<L, P>,
): P[] {
  const candidates = review?.publications ?? [];
  if (!explicit) return candidates;
  const candidate = validators.publicationOperation({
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
