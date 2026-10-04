import { draftId, draftString, invalidDraft } from "./draft-validation";

export type LinkCreateProposal = {
  publicationId: string;
  name: string;
  slug: string;
  expiresAt: string | null;
};
export type LinkRevokeProposal = { linkId: string; revision: number };
export type LinkRenameProposal = LinkRevokeProposal & { name: string };
export type LinkPath = {
  organizationSlug: string;
  projectSlug: string;
  linkSlug: string;
};
export type LinkKind = "document" | "demo";
export type Link<K extends LinkKind> = {
  id: string;
  projectId: string;
  contentId: string;
  publicationId: string;
  kind: K;
  name: string;
  slug: string;
  path: LinkPath;
  createdAt: string;
  createdBy: { id: string; name: string };
  expiresAt: string | null;
  revokedAt: string | null;
  revision: number;
};
export type LinkOperation<K extends LinkKind> = {
  operationId: string;
  action: "create" | "revoke" | "rename";
  link: Link<K>;
};
export type LinkStatus<K extends LinkKind> = { operation: LinkOperation<K> | null };

function object(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  )
    return invalidDraft();
  const result = value as Record<string, unknown>;
  if (
    Object.keys(result).length !== keys.length ||
    Object.keys(result).some((key) => !keys.includes(key))
  )
    return invalidDraft();
  return result;
}
function label(value: unknown): string {
  const result = draftString(value, 1, 255);
  if (!result.trim()) return invalidDraft();
  return result;
}
function slug(value: unknown): string {
  const result = draftString(value, 2, 63);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(result)) return invalidDraft();
  return result;
}
function date(value: unknown): string {
  if (typeof value !== "string") return invalidDraft();
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString() !== value)
    return invalidDraft();
  return value;
}
function nullableDate(value: unknown): string | null {
  return value === null ? null : date(value);
}
function revision(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > 1e9
  )
    return invalidDraft();
  return value;
}

/** Strict wire input; database time decides whether the requested expiry is still future. */
export function validateLinkCreateProposal(
  value: unknown,
): LinkCreateProposal {
  const p = object(value, ["publicationId", "name", "slug", "expiresAt"]);
  return {
    publicationId: draftId(p.publicationId),
    name: label(p.name),
    slug: slug(p.slug),
    expiresAt: nullableDate(p.expiresAt),
  };
}
export function validateLinkRevokeProposal(
  value: unknown,
): LinkRevokeProposal {
  const p = object(value, ["linkId", "revision"]);
  return { linkId: draftId(p.linkId), revision: revision(p.revision) };
}
/** Renaming changes only the internal label at an explicitly reviewed revision. */
export function validateLinkRenameProposal(value: unknown): LinkRenameProposal {
  const p = object(value, ["linkId", "revision", "name"]);
  return { linkId: draftId(p.linkId), revision: revision(p.revision), name: label(p.name) };
}
/** The immutable proposal digest includes content scope, although that scope is in the route. */
export function canonicalLinkCreateProposal(
  value: LinkCreateProposal & { contentId: string },
): string {
  const p = object(value, [
    "contentId",
    "publicationId",
    "name",
    "slug",
    "expiresAt",
  ]);
  return JSON.stringify({
    contentId: draftId(p.contentId),
    ...validateLinkCreateProposal({
      publicationId: p.publicationId,
      name: p.name,
      slug: p.slug,
      expiresAt: p.expiresAt,
    }),
  });
}
export function canonicalLinkRevokeProposal(
  value: LinkRevokeProposal & { contentId: string },
): string {
  const p = object(value, ["contentId", "linkId", "revision"]);
  return JSON.stringify({
    contentId: draftId(p.contentId),
    ...validateLinkRevokeProposal({
      linkId: p.linkId,
      revision: p.revision,
    }),
  });
}

export function canonicalLinkRenameProposal(value: LinkRenameProposal & { contentId: string }): string {
  const p = object(value, ["contentId", "linkId", "revision", "name"]);
  return JSON.stringify({
    contentId: draftId(p.contentId),
    ...validateLinkRenameProposal({ linkId: p.linkId, revision: p.revision, name: p.name }),
  });
}

/** Private metadata retains the frozen public path rather than substituting current parent slugs. */
export function validateLink<K extends LinkKind>(value: unknown, kind: K): Link<K> {
  const p = object(value, [
    "id",
    "projectId",
    "contentId",
    "publicationId",
    "kind",
    "name",
    "slug",
    "path",
    "createdAt",
    "createdBy",
    "expiresAt",
    "revokedAt",
    "revision",
  ]);
  if (p.kind !== kind) return invalidDraft();
  const storedPath = object(p.path, [
      "organizationSlug",
      "projectSlug",
      "linkSlug",
    ]),
    creator = object(p.createdBy, ["id", "name"]);
  const linkSlug = slug(p.slug);
  const path = {
    organizationSlug: slug(storedPath.organizationSlug),
    projectSlug: slug(storedPath.projectSlug),
    linkSlug: slug(storedPath.linkSlug),
  };
  if (path.linkSlug !== linkSlug) return invalidDraft();
  const createdAt = date(p.createdAt),
    expiresAt = nullableDate(p.expiresAt),
    revokedAt = nullableDate(p.revokedAt);
  if (
    (expiresAt !== null && Date.parse(expiresAt) < Date.parse(createdAt)) ||
    (revokedAt !== null && Date.parse(revokedAt) < Date.parse(createdAt))
  )
    return invalidDraft();
  return {
    id: draftId(p.id),
    projectId: draftId(p.projectId),
    contentId: draftId(p.contentId),
    publicationId: draftId(p.publicationId),
    kind,
    name: label(p.name),
    slug: linkSlug,
    path,
    createdAt,
    createdBy: { id: draftId(creator.id), name: label(creator.name) },
    expiresAt,
    revokedAt,
    revision: revision(p.revision),
  };
}
/** Historical operation receipts validate their original orientation, never the current clock. */
export function validateLinkOperation<K extends LinkKind>(
  value: unknown, kind: K,
): LinkOperation<K> {
  const p = object(value, ["operationId", "action", "link"]);
  if (
    typeof p.operationId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      p.operationId,
    ) ||
    !["create", "revoke", "rename"].includes(p.action as string)
  )
    return invalidDraft();
  const link = validateLink(p.link, kind);
  if (
    (p.action === "create" && (link.revokedAt !== null || link.revision !== 1)) ||
    (p.action === "revoke" && (link.revokedAt === null || link.revision < 2)) ||
    (p.action === "rename" && link.revision < 2)
  )
    return invalidDraft();
  return {
    operationId: p.operationId.toLowerCase(),
    action: p.action as LinkOperation<K>["action"],
    link,
  };
}
/** Only an authorized exact status envelope can communicate authoritative absence. */
export function validateLinkStatus<K extends LinkKind>(value: unknown, kind: K): LinkStatus<K> {
  const p = object(value, ["operation"]);
  return {
    operation:
      p.operation === null ? null : validateLinkOperation(p.operation, kind),
  };
}
