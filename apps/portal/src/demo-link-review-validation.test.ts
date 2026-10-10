import { expect, test } from "bun:test";
import { createId } from "@ossie/shared";
import { demoLinkPublicationCandidates, validateDemoLinkReview } from "./demo-link-review-validation";
import {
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
    kind: "demo" as const,
    title: "Training guide",
    summary: "",
    publishedAt: "2025-01-01T00:00:00.000Z",
    publishedBy: { id: createId(), name: "Owner" },
    source: { generation: 1, revision: 1, draftDigest: "a".repeat(64) },
    chapterCount: 1,
    screenCount: 1,
    overlayCount: 1,
    mediaCount: 1,
  };
  const link = {
    id: createId(),
    contentId,
    projectId,
    publicationId: publication.id,
    kind: "demo" as const,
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
    result = validateDemoLinkReview(f.raw, f.contentId, f.projectId);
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
    (v: ReturnType<typeof fixture>["raw"]) => {
      v.links[0].projectId = createId();
    },
    (v: ReturnType<typeof fixture>["raw"]) => {
      v.publications.push(v.publications[0]);
    },
    (v: ReturnType<typeof fixture>["raw"]) => {
      v.links.push(v.links[0]);
    },
    (v: ReturnType<typeof fixture>["raw"]) => {
      v.publications = [];
    },
    (v: ReturnType<typeof fixture>["raw"]) => {
      Object.assign(v, { canPublish: true });
    },
    (v: ReturnType<typeof fixture>["raw"]) => {
      v.publication.title = "inconsistent";
      v.publications = [structuredClone(fixture().raw.publication)];
    },
  ]) {
    const f = fixture();
    mutate(f.raw);
    expect(() => validateDemoLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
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
    expect(() => validateDemoLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
  }
  const f = fixture();
  f.raw.organizationSlug = "../org";
  expect(() => validateDemoLinkReview(f.raw, f.contentId, f.projectId)).toThrow();
  expect(
    validateDemoLinkReview(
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
  const review = validateDemoLinkReview(f.raw, f.contentId, f.projectId);
  const candidates = demoLinkPublicationCandidates(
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
    demoLinkPublicationCandidates(
      review,
      { ...old, projectId: createId() },
      f.contentId,
      f.projectId,
    ),
  ).toThrow();
  expect(() =>
    demoLinkPublicationCandidates(
      review,
      { ...f.raw.publication, title: "forged same identity" },
      f.contentId,
      f.projectId,
    ),
  ).toThrow();
});

test("Demo reviews reject Document Links and Publication metadata instead of converting kind", () => {
  const f = fixture();
  expect(() => validateDemoLinkReview({...f.raw,links:[{...f.raw.links[0],kind:"document"}]},f.contentId,f.projectId)).toThrow();
  const {chapterCount,screenCount,overlayCount,...base} = f.raw.publication;
  const document = {...base,kind:"document",sectionCount:1,blockCount:1,stepCount:0};
  expect(() => validateDemoLinkReview({...f.raw,publication:document,publications:[document]},f.contentId,f.projectId)).toThrow();
});

test("Demo review validates strict Publication counts, source fences and latest membership", () => {
  const f = fixture();
  for (const publication of [
    {...f.raw.publication,screenCount:0},
    {...f.raw.publication,mediaCount:3},
    {...f.raw.publication,source:{...f.raw.publication.source,draftDigest:"not-a-digest"}},
    {...f.raw.publication,publishedBy:{...f.raw.publication.publishedBy,name:" "}},
    {...f.raw.publication,contentId:createId()},
  ]) {
    expect(() => validateDemoLinkReview({...f.raw,publication,publications:[publication]},f.contentId,f.projectId)).toThrow();
  }
  expect(() => validateDemoLinkReview({...f.raw,publication:{...f.raw.publication,title:"another copy"}},f.contentId,f.projectId)).toThrow();
  expect(() => validateDemoLinkReview({...f.raw,publication:null},f.contentId,f.projectId)).toThrow();
  // One Screenshot original plus a distinct cover is a valid immutable copy.
  const covered = {...f.raw.publication, mediaCount:2};
  const result = validateDemoLinkReview({...f.raw, publication:covered, publications:[covered]}, f.contentId, f.projectId);
  expect(result.publication).toEqual(covered);
  expect(result.publications).toEqual([covered]);
});

test("Demo explicit candidates bind immutable source and kind even without a review", () => {
  const f = fixture(), publication=f.raw.publication;
  const candidates=demoLinkPublicationCandidates(null,publication,f.contentId,f.projectId);
  expect(candidates).toEqual([publication]);
  publication.source.revision=2;
  expect(candidates[0]!.source.revision).toBe(1);
  const review=validateDemoLinkReview(f.raw,f.contentId,f.projectId);
  expect(() => demoLinkPublicationCandidates(review,{...publication,source:{...publication.source,generation:2}},f.contentId,f.projectId)).toThrow();
  expect(demoLinkPublicationCandidates(review,publication,f.contentId,f.projectId)).toBe(review.publications);
});

test("review refuses nonplain envelopes, duplicate slugs, foreign content and absent targets", () => {
  const f=fixture(), link=f.raw.links[0]!;
  for (const raw of [
    Object.assign(Object.create({}),f.raw),
    {...f.raw,links:[link,{...link,id:createId()}]},
    {...f.raw,links:[{...link,contentId:createId()}]},
    {...f.raw,links:[{...link,publicationId:createId()}]},
    {...f.raw,canManage:"true"},
    {...f.raw,publications:undefined},
  ]) expect(() => validateDemoLinkReview(raw,f.contentId,f.projectId)).toThrow();
});
