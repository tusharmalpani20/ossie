import { expect, test } from "bun:test";
import { api, ApiError } from "./api";
import { canonicalRedactionState } from "@ossie/shared";
import type {
  DocumentRedactionReview,
  DocumentRedactionStatus,
  DocumentRedactionProposal,
} from "@ossie/shared";
import { RedactionSaveController } from "./redaction-save-controller";
const id = "01M3XCHYABZKBWQS08VDFWX74N",
  stepId = "01M3XCHYABZKBWQS08VDFWX74P",
  sourceId = "01M3XCHYABZKBWQS08VDFWX74Q",
  derivativeId = "01M3XCHYABZKBWQS08VDFWX74R";
const candidate = {
  region: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 },
  altText: "Redacted workflow",
  decorative: false,
};
const review: DocumentRedactionReview = {
  content: {
    id,
    projectId: id,
    kind: "document",
    title: "Workflow",
    revision: 1,
    generation: 1,
  },
  step: {
    id: stepId,
    title: "Step",
    assetId: sourceId,
    annotations: [],
    altText: "Workflow",
    decorative: false,
  },
  source: { width: 800, height: 600, pages: 3 },
  baselineDigest: "a".repeat(64),
};
async function receipt(
  operationId: string,
  generation = 1,
): Promise<DocumentRedactionStatus> {
  const step = {
    id: stepId,
    type: "step" as const,
    title: "Step",
    assetId: derivativeId,
    sourceUrl: null,
    annotations: [],
    altText: candidate.altText,
    body: { type: "doc" as const, content: [] },
  };
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      canonicalRedactionState({
        assetId: derivativeId,
        annotations: [],
        altText: candidate.altText,
        decorative: false,
      }),
    ),
  );
  const stateDigest = [...new Uint8Array(bytes)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  return {
    operation: {
      operationId,
      stepId,
      sourceAssetId: sourceId,
      assetId: derivativeId,
      generation: 1,
      revision: 2,
      stateDigest,
      createdAt: "2026-10-02T00:00:00Z",
    },
    content: { ...review.content, generation, revision: 2 },
    draft: {
      kind: "document",
      schemaVersion: 1,
      title: "Workflow",
      summary: "",
      locale: "en",
      cover: null,
      icon: null,
      tags: [],
      sections: [{ id, title: "Workflow", blocks: [step] }],
    },
    stateBase64: "",
  };
}
test("lost redaction response resolves its derivative receipt using exact GET with zero additional POSTs", async () => {
  const calls: { path: string; body?: DocumentRedactionProposal }[] = [];
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: DocumentRedactionProposal) => {
    calls.push({ path, body });
    if (path.includes("redaction-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost acknowledgement");
    }
    return receipt(uuid);
  }) as typeof api;
  const controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review();
  await controller.save(candidate);
  expect(controller.blocked).toBe(true);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(1);
  expect(calls.filter((call) => call.body)).toHaveLength(1);
  expect(calls.find((call) => call.body)?.body).toEqual({
    ...candidate,
    confirmation: true,
    generation: 1,
    stepId,
    assetId: sourceId,
    baselineDigest: review.baselineDigest,
  });
  expect(calls.at(-1)!.path).toContain(
    `/redaction-operations/${uuid}?generation=1&stepId=${stepId}&proposalDigest=`,
  );
});
test("confirmed absence requires fresh review and explicit confirmation; older generation receipt never merges into a new room", async () => {
  let posts = 0,
    uuid = "",
    absent = true,
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("redaction-review")) return review;
    if (body) {
      posts++;
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    return absent
      ? { ...(await receipt(uuid)), operation: null }
      : receipt(uuid, 2);
  }) as typeof api;
  const controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "stale",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review();
  await controller.save(candidate);
  await controller.check();
  expect(posts).toBe(1);
  expect(controller.view.phase).toBe("failed");
  expect(controller.blocked).toBe(false);
  await controller.save(candidate);
  expect(posts).toBe(1);
  await controller.review();
  await controller.save(candidate);
  absent = false;
  await controller.check();
  expect(posts).toBe(2);
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(0);
  expect(controller.view.outcome?.content.generation).toBe(2);
});

test("a malformed same-revision derivative state cannot be applied to the live room", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("redaction-review")) return review;
    return {
      ...(await receipt(path.split("/").at(-1)!)),
      operation: {
        ...(await receipt(path.split("/").at(-1)!)).operation!,
        stateDigest: "b".repeat(64),
      },
    };
  }) as typeof api;
  const controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review();
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("known session denial during creation clears the review and invokes private cleanup before any retry", async () => {
  let cleared = 0,
    posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("redaction-review")) return review;
    if (body) posts++;
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  let controller: RedactionSaveController;
  controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => {
      throw new Error("Authority follow-up must not be needed");
    },
    () => { },
    request,
    () => {
      expect(controller.view.review).toBeNull();
      expect(controller.blocked).toBe(false);
      cleared++;
    },
  );
  await controller.review();
  await controller.save(candidate);
  await controller.check();
  expect(cleared).toBe(1);
  expect(posts).toBe(1);
  expect(controller.view.outcome).toBeNull();
});
test("confirmed earlier derivative remains distinct from a newer current target", async () => {
  let uuid = "";
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("redaction-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    const value = await receipt(uuid);
    value.content.revision = 3;
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.altText = "Later peer description";
    return value;
  }) as typeof api;
  const controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => { },
    request,
  );
  await controller.review();
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(derivativeId);
});

test("a prior confirmed redaction stays resolved after a newer same-generation screenshot removal", async () => {
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("redaction-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    const value = await receipt(uuid);
    value.content.revision = 3;
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.assetId = null;
    step.annotations = [];
    delete step.crop;
    delete step.decorative;
    return value;
  }) as typeof api;
  const controller = new RedactionSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => {
      accepted++;
    },
    request,
  );
  await controller.review();
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(accepted).toBe(1);
  expect(controller.blocked).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(derivativeId);
});

test("redaction confirms only immutable reviewed results for eligible or legacy receipts despite newer or replaced current state", async () => {
  for (const generation of [1, 2]) for (const malformed of ["valid", "legacy-valid", "digest", "legacy-digest", "before", "crop", "source"] as const) {
    let accepted = 0;
    const reviewed = { ...review, step: { ...review.step, crop: { x: .1, y: .1, width: .8, height: .8 } } };
    const expected = { assetId: derivativeId, annotations: [], altText: candidate.altText, decorative: false, crop: reviewed.step.crop };
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRedactionState(expected)));
    const staticDigest = [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2, "0")).join("");
    const request = (async (path: string) => {
      if (path.includes("redaction-review")) return reviewed;
      const value = await receipt(path.split("/").at(-1)!, generation); value.content.revision = 3;
      value.operation!.stateDigest = staticDigest;
      value.operation!.history = { before: { assetId: sourceId, annotations: [], altText: review.step.altText, decorative: false, crop: reviewed.step.crop }, after: expected };
      if (malformed.startsWith("legacy")) value.operation!.history = null;
      if (malformed.endsWith("digest")) value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "before") value.operation!.history!.before.altText = "Wrong previous description";
      if (malformed === "crop") delete value.operation!.history!.after.crop;
      if (malformed === "source") value.operation!.assetId = sourceId;
      const target = value.draft.sections[0]!.blocks[0]!; if (target.type !== "step") throw new Error(); target.assetId = null;
      return value;
    }) as typeof api;
    const c = new RedactionSaveController(id, 1, stepId, () => { }, async () => "allowed", () => { accepted++; }, request);
    await c.review(); await c.save(candidate);
    const valid = malformed === "valid" || malformed === "legacy-valid";
    expect(c.view.phase).toBe(valid ? "saved" : "unknown"); expect(accepted).toBe(valid && generation === 1 ? 1 : 0);
    expect(c.view.currentMatches).toBe(false);
  }
});

test("same-revision redaction rejects malformed optional Crop and Decorative fields before handoff", async () => {
  for (const field of ["decorative", "crop"] as const) {
    let accepted = 0;
    const request = (async (path: string) => {
      if (path.includes("redaction-review")) return review;
      const value = await receipt(path.split("/").at(-1)!);
      Object.assign(value.draft.sections[0]!.blocks[0]!, { [field]: field === "crop" ? null : false });
      return value;
    }) as typeof api;
    const controller = new RedactionSaveController(
      id, 1, stepId, () => {}, async () => "allowed", () => { accepted++; }, request,
    );
    await controller.review();
    await controller.save(candidate);
    expect(controller.view.phase).toBe("unknown");
    expect(accepted).toBe(0);
    controller.destroy();
  }
});
