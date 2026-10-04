import { expect, test } from "bun:test";
import * as shared from "./index";

const id = "01K6M000000000000000000001";
const publicationId = "01K6M000000000000000000002";
const proposal = { publicationId, name: "  Workspace walkthrough  ", slug: "workspace-tour", expiresAt: "2026-11-04T00:00:00.000Z" };
function link() {
  return { id, projectId: id, contentId: id, publicationId, kind: "demo" as const,
    name: proposal.name, slug: proposal.slug,
    path: { organizationSlug: "ossie-team", projectSlug: "product-team", linkSlug: proposal.slug },
    createdAt: "2026-10-04T00:00:00.000Z", createdBy: { id, name: "Project Owner" },
    expiresAt: proposal.expiresAt, revokedAt: null as string | null, revision: 1 };
}

test("Demo Link proposals preserve exact labels and canonical content-bound order", () => {
  expect(typeof shared.validateDemoLinkCreateProposal).toBe("function");
  expect(shared.validateDemoLinkCreateProposal(proposal)).toEqual(proposal);
  expect(shared.validateDemoLinkCreateProposal({ ...proposal, expiresAt: null }).expiresAt).toBeNull();
  expect(shared.canonicalDemoLinkCreateProposal({ expiresAt: proposal.expiresAt, slug: proposal.slug, name: proposal.name, publicationId, contentId: id }))
    .toBe(JSON.stringify({ contentId: id, ...proposal }));
  expect(shared.canonicalDemoLinkRevokeProposal({ revision: 3, linkId: id, contentId: id })).toBe(JSON.stringify({ contentId: id, linkId: id, revision: 3 }));
  for (const bad of [{ ...proposal, theme: "pop" }, { ...proposal, audience: "public" }, { ...proposal, completed: true },
    { ...proposal, publicationId: id.toLowerCase() }, { ...proposal, slug: "bad--slug" }, { ...proposal, name: " \n" },
    { ...proposal, expiresAt: "2026-11-04T00:00:00Z" }, { ...proposal, expiresAt: "2026-02-30T00:00:00.000Z" },
    { publicationId, name: proposal.name, slug: proposal.slug }]) expect(() => shared.validateDemoLinkCreateProposal(bad)).toThrow();
  for (const revision of [0, -1, 1.5, 1e9 + 1, Infinity, "1"]) expect(() => shared.validateDemoLinkRevokeProposal({ linkId: id, revision })).toThrow();
  expect(() => shared.canonicalDemoLinkCreateProposal({ contentId: id, ...proposal, canManage: true } as never)).toThrow();
});

test("Demo receipt metadata cannot cross content kind, change frozen path or violate chronology", () => {
  const original = link();
  const before = JSON.stringify(original);
  expect(shared.validateDemoLink(original)).toEqual(original);
  expect(() => shared.validateDocumentLink(original)).toThrow();
  expect(JSON.stringify(original)).toBe(before);
  expect(() => shared.validateDemoLink({ ...original, kind: "document" })).toThrow();
  for (const bad of [{ ...original, path: { ...original.path, linkSlug: "another-link" } },
    { ...original, createdBy: { ...original.createdBy, email: "private@example.invalid" } },
    { ...original, expiresAt: "2026-10-03T00:00:00.000Z" }, { ...original, revokedAt: "2026-10-03T00:00:00.000Z" },
    { ...original, revision: 0 }, { ...original, projectId: "81K6M000000000000000000001" }, { ...original, title: "public title" }])
    expect(() => shared.validateDemoLink(bad)).toThrow();
});

test("Demo proposals and receipts reject inherited authority instead of normalizing foreign objects", () => {
  for (const [validate, value] of [
    [shared.validateDemoLinkCreateProposal, proposal],
    [shared.validateDemoLink, link()],
    [shared.validateDemoLinkStatus, { operation: null }],
  ] as const) {
    expect(() => validate(Object.assign(Object.create({ canManage: true }), value))).toThrow();
    expect(() => validate(Object.assign(Object.create(null), value))).toThrow();
  }
});

test("Demo create/revoke receipts retain original action and exact status independently of clock or input mutation", () => {
  const original = link(), operationId = "12345678-1234-4123-8123-123456789ABC";
  const operation = { operationId, action: "create" as const, link: original };
  const parsed = shared.validateDemoLinkOperation(operation);
  expect(parsed.operationId).toBe(operationId.toLowerCase());
  parsed.link.path.projectSlug = "changed-project";
  expect(original.path.projectSlug).toBe("product-team");
  expect(shared.validateDemoLinkStatus({ operation })).toEqual({ operation: { ...operation, operationId: operationId.toLowerCase() } });
  expect(shared.validateDemoLinkStatus({ operation: null })).toEqual({ operation: null });
  const revoked = { ...original, revision: 2, revokedAt: "2026-10-05T00:00:00.000Z" };
  expect(shared.validateDemoLinkOperation({ operationId, action: "revoke", link: revoked }).link).toEqual(revoked);
  for (const bad of [{ ...operation, action: "revoke" }, { ...operation, link: revoked },
    { ...operation, operationId: "bad" }, { ...operation, link: { ...original, kind: "document" } },
    { ...operation, actorId: id }]) expect(() => shared.validateDemoLinkOperation(bad)).toThrow();
  for (const bad of [{}, { operation: undefined }, { operation: null, absent: true }, { receipt: operation }])
    expect(() => shared.validateDemoLinkStatus(bad)).toThrow();
});
