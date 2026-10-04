import { expect, test } from "bun:test";
import { createId } from "@ossie/shared";
import {
  linkPublicationCandidates,
  validateLinkReview,
  linkUrl,
  suggestedLinkSlug,
  utcExpiry,
} from "./link-review-validation";
function fixture() {
  const contentId = createId(),
    projectId = createId();
  const publication = {
    id: createId(),
    contentId,
    projectId,
    kind: "document" as const,
    title: "Training guide",
    summary: "",
    publishedAt: "2025-01-01T00:00:00.000Z",
    publishedBy: { id: createId(), name: "Owner" },
    source: { generation: 1, revision: 1, draftDigest: "a".repeat(64) },
    sectionCount: 1,
    blockCount: 1,
    stepCount: 0,
    mediaCount: 0,
  };
  const link = {
    id: createId(),
    contentId,
    projectId,
    publicationId: publication.id,
    kind: "document" as const,
    name: "Training",
    slug: "training",
    path: {
      organizationSlug: "old-org",
      projectSlug: "old-project",
      linkSlug: "training",
    },
    createdAt: publication.publishedAt,
    createdBy: { id: createId(), name: "Owner" },
    expiresAt: null,
    revokedAt: null,
    revision: 1,
  };
  return {
    contentId,
    projectId,
    raw: {
      links: [link],
      canManage: true,
      publicBaseUrl: "https://example.test",
      organizationSlug: "current-org",
      projectSlug: "current-project",
      publication,
      publications: [publication],
    },
  };
}
test("review preserves immutable target metadata and frozen public parents with independent copies", () => {
  const f = fixture(),
    result = validateLinkReview(f.raw, f.contentId, f.projectId);
  expect(linkUrl(result.publicBaseUrl, result.links[0]!)).toBe(
    "https://example.test/old-org/old-project/share/training",
  );
  f.raw.links[0]!.path.linkSlug = "changed";
  f.raw.publication.title = "changed";
  expect(result.links[0]!.path.linkSlug).toBe("training");
  expect(result.publication!.title).toBe("Training guide");
});
test("rejects scope, duplicates, missing targets and extra list authority", () => {
  for (const mutate of [
    (v: any) => {
      v.links[0].projectId = createId();
    },
    (v: any) => {
      v.publications.push(v.publications[0]);
    },
    (v: any) => {
      v.links.push(v.links[0]);
    },
    (v: any) => {
      v.publications = [];
    },
    (v: any) => {
      v.canPublish = true;
    },
    (v: any) => {
      v.publication.title = "inconsistent";
      v.publications = [structuredClone(fixture().raw.publication)];
    },
  ]) {
    const f = fixture();
    mutate(f.raw);
    expect(() => validateLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
  }
});
test("rejects unsafe origins and current parent slugs while allowing no publications", () => {
  for (const base of [
    "javascript:alert(1)",
    "https://user:password@example.test",
    "https://example.test/path",
    "https://example.test?query",
    "https://example.test#hash",
  ]) {
    const f = fixture();
    f.raw.publicBaseUrl = base;
    expect(() => validateLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
  }
  const f = fixture();
  f.raw.organizationSlug = "../org";
  expect(() => validateLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
  expect(
    validateLinkReview(
      {
        ...f.raw,
        organizationSlug: "valid-org",
        links: [],
        publication: null,
        publications: [],
      },
      f.contentId,
      f.projectId,
    ).publication,
  ).toBeNull();
});
test("suggestions are bounded editable slugs and expiry interprets literal input as UTC", () => {
  expect(suggestedLinkSlug("  New Training!  ")).toBe("new-training");
  expect(suggestedLinkSlug("!")).toBe("public-link");
  expect(suggestedLinkSlug("a".repeat(80))).toHaveLength(63);
  expect(utcExpiry("")).toBeNull();
  expect(utcExpiry("2026-10-05T13:30")).toBe("2026-10-05T13:30:00.000Z");
  expect(() => utcExpiry("2026-02-30T13:30")).toThrow();
});
test("explicit historical publication remains a validated candidate even when not latest or linked", () => {
  const f = fixture(),
    old = structuredClone(f.raw.publication);
  old.id = createId();
  old.title = "Earlier copy";
  const review = validateLinkReview(f.raw, f.contentId, f.projectId);
  const candidates = linkPublicationCandidates(
    review,
    old,
    f.contentId,
    f.projectId,
  );
  expect(candidates.map((p) => p.id)).toContain(old.id);
  expect(candidates.find((p) => p.id === old.id)!.title).toBe("Earlier copy");
  old.title = "mutated";
  expect(candidates.find((p) => p.id === old.id)!.title).toBe("Earlier copy");
  expect(() =>
    linkPublicationCandidates(
      review,
      { ...old, projectId: createId() },
      f.contentId,
      f.projectId,
    ),
  ).toThrow();
  expect(() =>
    linkPublicationCandidates(
      review,
      { ...f.raw.publication, title: "forged same identity" },
      f.contentId,
      f.projectId,
    ),
  ).toThrow();
});
