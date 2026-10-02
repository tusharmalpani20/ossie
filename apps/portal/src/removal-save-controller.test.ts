import { expect, test } from "bun:test";
import { api, ApiError } from "./api";
import { canonicalRemovalState } from "@ossie/shared";
import type {
  DocumentRemovalReview,
  DocumentRemovalStatus,
  DocumentRemovalProposal,
} from "@ossie/shared";
import { RemovalSaveController } from "./removal-save-controller";
const id = "01M3XCHYABZKBWQS08VDFWX74N",
  stepId = "01M3XCHYABZKBWQS08VDFWX74P",
  sourceId = "01M3XCHYABZKBWQS08VDFWX74Q",
  removalId = "01M3XCHYABZKBWQS08VDFWX74R";
const candidate = {};
const review: DocumentRemovalReview = {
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
  baselineDigest: "a".repeat(64),
};
async function receipt(
  operationId: string,
  generation = 1,
): Promise<DocumentRemovalStatus> {
  const step = {
    id: stepId,
    type: "step" as const,
    title: "Step",
    assetId: null as string | null,
    sourceUrl: null,
    annotations: [],
    altText: review.step.altText,
    body: { type: "doc" as const, content: [] },
  };
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      canonicalRemovalState({
        assetId: null,
        annotations: [],
        altText: review.step.altText,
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
test("lost removal response resolves its removal receipt using exact GET with zero additional POSTs", async () => {
  const calls: { path: string; body?: DocumentRemovalProposal }[] = [];
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: DocumentRemovalProposal) => {
    calls.push({ path, body });
    if (path.includes("removal-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost acknowledgement");
    }
    return receipt(uuid);
  }) as typeof api;
  const controller = new RemovalSaveController(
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
  await controller.save();
  expect(controller.blocked).toBe(true);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(1);
  expect(calls.filter((call) => call.body)).toHaveLength(1);
  expect(calls.find((call) => call.body)?.body).toEqual({
    confirmation: true,
    generation: 1,
    stepId,
    assetId: sourceId,
    baselineDigest: review.baselineDigest,
  });
  expect(calls.at(-1)!.path).toContain(
    `/removal-operations/${uuid}?generation=1&stepId=${stepId}&proposalDigest=`,
  );
});
test("confirmed absence requires fresh review and explicit confirmation; older generation receipt never merges into a new room", async () => {
  let posts = 0,
    uuid = "",
    absent = true,
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("removal-review")) return review;
    if (body) {
      posts++;
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    return absent
      ? { ...(await receipt(uuid)), operation: null }
      : receipt(uuid, 2);
  }) as typeof api;
  const controller = new RemovalSaveController(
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
  await controller.save();
  await controller.check();
  expect(posts).toBe(1);
  expect(controller.view.phase).toBe("failed");
  expect(controller.blocked).toBe(false);
  await controller.save();
  expect(posts).toBe(1);
  await controller.review();
  await controller.save();
  absent = false;
  await controller.check();
  expect(posts).toBe(2);
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(0);
  expect(controller.view.outcome?.content.generation).toBe(2);
});

test("a malformed same-revision removal state cannot be applied to the live room", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("removal-review")) return review;
    return {
      ...(await receipt(path.split("/").at(-1)!)),
      operation: {
        ...(await receipt(path.split("/").at(-1)!)).operation!,
        stateDigest: "b".repeat(64),
      },
    };
  }) as typeof api;
  const controller = new RemovalSaveController(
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
  await controller.save();
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("known session denial during creation clears the review and invokes private cleanup before any retry", async () => {
  let cleared = 0,
    posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("removal-review")) return review;
    if (body) posts++;
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  let controller: RemovalSaveController;
  controller = new RemovalSaveController(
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
  await controller.save();
  await controller.check();
  expect(cleared).toBe(1);
  expect(posts).toBe(1);
  expect(controller.view.outcome).toBeNull();
});
test("confirmed earlier removal remains distinct from a newer current target", async () => {
  let uuid = "";
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("removal-review")) return review;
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
  const controller = new RemovalSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => { },
    request,
  );
  await controller.review();
  await controller.save();
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(controller.view.outcome?.operation?.sourceAssetId).toBe(sourceId);
});

test("an image-bearing same-revision result cannot confirm screenshot removal", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("removal-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.assetId = sourceId;
    return value;
  }) as typeof api;
  const controller = new RemovalSaveController(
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
  await controller.save();
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("screenshot-less confirmation must remove the Decorative property rather than persist false", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("removal-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    Object.assign(step, { decorative: false });
    return value;
  }) as typeof api;
  const controller = new RemovalSaveController(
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
  await controller.save();
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("immutable eligible removal snapshots are checked even when newer current state is different", async () => {
  for (const malformed of ["digest", "before", "after", "valid"] as const) {
    let accepted = 0;
    const request = (async (path: string) => {
      if (path.includes("removal-review")) return review;
      const value = await receipt(path.split("/").at(-1)!);
      value.operation!.history = {
        before: { assetId: review.step.assetId, annotations: review.step.annotations, altText: review.step.altText, decorative: review.step.decorative },
        after: { assetId: null, annotations: [], altText: review.step.altText, decorative: false },
      };
      value.content.revision = 3;
      if (malformed === "digest") value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "before") value.operation!.history.before.assetId = removalId;
      if (malformed === "after") value.operation!.history.after.altText = "Wrong hidden description";
      const target = value.draft.sections[0]!.blocks[0]!; if (target.type !== "step") throw new Error();
      target.assetId = removalId; target.altText = "Current peer description";
      return value;
    }) as typeof api;
    const controller = new RemovalSaveController(id, 1, stepId, () => { }, async () => "allowed", () => { accepted++; }, request);
    await controller.review(); await controller.save();
    expect(accepted).toBe(malformed === "valid" ? 1 : 0);
    expect(controller.view.phase).toBe(malformed === "valid" ? "saved" : "unknown");
    expect(controller.view.currentMatches).toBe(false);
  }
});
