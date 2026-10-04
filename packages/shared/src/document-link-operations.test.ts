import { expect, test } from "bun:test";
import { createId } from "./index";
import {
  canonicalDocumentLinkCreateProposal,
  canonicalDocumentLinkRevokeProposal,
  validateDocumentLink,
  validateDocumentLinkCreateProposal,
  validateDocumentLinkRevokeProposal,
  validateDocumentLinkOperation,
  validateDocumentLinkStatus,
} from "./document-link-operations";

function link() {
  return {
    id: createId(),
    projectId: createId(),
    contentId: createId(),
    publicationId: createId(),
    kind: "document" as const,
    name: "  Public onboarding  ",
    slug: "onboarding-2026",
    path: {
      organizationSlug: "ossie-team",
      projectSlug: "client-training",
      linkSlug: "onboarding-2026",
    },
    createdAt: "2025-01-01T10:00:00.000Z",
    createdBy: { id: createId(), name: "  Project Owner  " },
    expiresAt: "2025-02-01T10:00:00.000Z",
    revokedAt: null as string | null,
    revision: 1,
  };
}
function proposal() {
  return {
    publicationId: createId(),
    name: "  Public onboarding  ",
    slug: "onboarding-2026",
    expiresAt: "2025-02-01T10:00:00.000Z",
  };
}

test("create and revoke proposals have exact wire shapes and stable scoped digest order", () => {
  const create = proposal(),
    contentId = createId(),
    revoke = { linkId: createId(), revision: 4 };
  expect(validateDocumentLinkCreateProposal(create)).toEqual(create);
  expect(
    validateDocumentLinkCreateProposal({ ...create, expiresAt: null })
      .expiresAt,
  ).toBeNull();
  expect(validateDocumentLinkRevokeProposal(revoke)).toEqual(revoke);
  expect(
    canonicalDocumentLinkCreateProposal({
      expiresAt: create.expiresAt,
      slug: create.slug,
      name: create.name,
      publicationId: create.publicationId,
      contentId,
    }),
  ).toBe(JSON.stringify({ contentId, ...create }));
  expect(
    canonicalDocumentLinkRevokeProposal({
      revision: revoke.revision,
      linkId: revoke.linkId,
      contentId,
    }),
  ).toBe(JSON.stringify({ contentId, ...revoke }));
});

test("create cannot smuggle authority, appearance, audience, target or snapshot fields", () => {
  const create = proposal();
  for (const extra of [
    { canManage: true },
    { theme: "purple" },
    { audience: "public" },
    { draft: {} },
    { contentId: createId() },
    { projectId: createId() },
  ]) {
    expect(() =>
      validateDocumentLinkCreateProposal({ ...create, ...extra }),
    ).toThrow();
  }
  expect(() =>
    validateDocumentLinkCreateProposal({
      publicationId: create.publicationId,
      name: create.name,
      slug: create.slug,
    }),
  ).toThrow();
  expect(() =>
    canonicalDocumentLinkCreateProposal({
      contentId: createId(),
      ...create,
      theme: "purple",
    } as never),
  ).toThrow();
  expect(() =>
    canonicalDocumentLinkRevokeProposal({
      contentId: createId(),
      linkId: createId(),
      revision: 1,
      publicationId: createId(),
    } as never),
  ).toThrow();
});

test("readable slug boundaries and nonblank bounded labels are strict without rewriting", () => {
  const create = proposal();
  for (const slug of ["ab", "a1", "a-b", "a".repeat(63)])
    expect(validateDocumentLinkCreateProposal({ ...create, slug }).slug).toBe(
      slug,
    );
  for (const slug of [
    "a",
    "a".repeat(64),
    "Uppercase",
    " leading",
    "trailing ",
    "double--dash",
    "-prefix",
    "suffix-",
    "path/name",
    "has_underscore",
    "name?query",
    "%61b",
    "\u00e9x",
  ]) {
    expect(() =>
      validateDocumentLinkCreateProposal({ ...create, slug }),
    ).toThrow();
  }
  expect(
    validateDocumentLinkCreateProposal({ ...create, name: "x".repeat(255) })
      .name,
  ).toHaveLength(255);
  for (const name of ["", " \t\n", "x".repeat(256), "bad\0name", null])
    expect(() =>
      validateDocumentLinkCreateProposal({ ...create, name }),
    ).toThrow();
});

test("dates must be literal canonical UTC ISO strings; past expiry is still valid contract input", () => {
  const create = proposal();
  expect(validateDocumentLinkCreateProposal(create).expiresAt).toBe(
    create.expiresAt,
  );
  for (const expiresAt of [
    undefined,
    "2026-10-04",
    "2026-10-04T10:00:00Z",
    "2026-10-04T12:00:00.000+02:00",
    "2026-02-30T10:00:00.000Z",
    "invalid",
    0,
  ]) {
    expect(() =>
      validateDocumentLinkCreateProposal({ ...create, expiresAt }),
    ).toThrow();
  }
});

test("revoke requires an existing ULID and a bounded positive integral revision", () => {
  for (const revision of [1, 1e9])
    expect(
      validateDocumentLinkRevokeProposal({ linkId: createId(), revision })
        .revision,
    ).toBe(revision);
  for (const revision of [0, -1, 1.5, 1e9 + 1, NaN, Infinity, "1"])
    expect(() =>
      validateDocumentLinkRevokeProposal({ linkId: createId(), revision }),
    ).toThrow();
  expect(() =>
    validateDocumentLinkRevokeProposal({ linkId: "not-an-id", revision: 1 }),
  ).toThrow();
  expect(() =>
    validateDocumentLinkRevokeProposal({
      linkId: createId(),
      revision: 1,
      confirmation: true,
    }),
  ).toThrow();
});

test("private Link metadata pins path components and validates immutable chronology", () => {
  const original = link();
  expect(validateDocumentLink(original)).toEqual(original);
  expect(
    validateDocumentLink({ ...original, expiresAt: original.createdAt }),
  ).toEqual({ ...original, expiresAt: original.createdAt });
  for (const mutation of [
    { publicationId: "bad" },
    { kind: "demo" },
    { slug: "other-name" },
    { path: { ...original.path, organizationSlug: "bad--slug" } },
    { path: { ...original.path, projectSlug: "bad/slug" } },
    { path: { ...original.path, extra: "authority" } },
    { createdBy: { ...original.createdBy, email: "private@example.invalid" } },
    { expiresAt: "2024-01-01T10:00:00.000Z" },
    { revokedAt: "2024-01-01T10:00:00.000Z" },
    { canManage: true },
  ])
    expect(() => validateDocumentLink({ ...original, ...mutation })).toThrow();
});

test("historical receipts do not change with time and returned nested values are independent", () => {
  const original = link(),
    operationId = crypto.randomUUID();
  const create = {
    operationId: operationId.toUpperCase(),
    action: "create" as const,
    link: original,
  };
  const before = JSON.stringify(create);
  const result = validateDocumentLinkOperation(create);
  expect(result.operationId).toBe(operationId);
  expect(result.link.expiresAt).toBe("2025-02-01T10:00:00.000Z");
  result.link.path.projectSlug = "different-project";
  result.link.createdBy.name = "different-owner";
  expect(JSON.stringify(create)).toBe(before);
  const revoked = {
    ...original,
    revokedAt: "2025-01-02T10:00:00.000Z",
    revision: 2,
  };
  expect(
    validateDocumentLinkOperation({
      operationId,
      action: "revoke",
      link: revoked,
    }).link,
  ).toEqual(revoked);
});

test("receipt action must match its original Link state and strict operation scope", () => {
  const original = link(),
    operationId = crypto.randomUUID();
  for (const bad of [
    { operationId, action: "create", link: { ...original, revision: 2 } },
    {
      operationId,
      action: "create",
      link: { ...original, revokedAt: original.createdAt },
    },
    { operationId, action: "revoke", link: original },
    {
      operationId,
      action: "revoke",
      link: { ...original, revokedAt: original.createdAt },
    },
    { operationId, action: "rename", link: original },
    { operationId: "bad", action: "create", link: original },
    { operationId, action: "create", link: original, actorId: createId() },
  ])
    expect(() => validateDocumentLinkOperation(bad)).toThrow();
});

test("only the exact one-key status envelope can establish absence or confirmation", () => {
  const operation = {
    operationId: crypto.randomUUID(),
    action: "create" as const,
    link: link(),
  };
  expect(validateDocumentLinkStatus({ operation: null })).toEqual({
    operation: null,
  });
  expect(validateDocumentLinkStatus({ operation })).toEqual({ operation });
  for (const bad of [
    operation,
    {},
    { operation: undefined },
    { receipt: operation },
    { operation, canManage: true },
    { operation: null, absent: true },
  ])
    expect(() => validateDocumentLinkStatus(bad)).toThrow();
});
