import { expect, test } from "bun:test";
import { api, ApiError } from "./api";
import { canonicalReplacementState } from "@ossie/shared";
import type {
  DocumentReplacementReview,
  DocumentReplacementStatus,
  DocumentReplacementProposal,
} from "@ossie/shared";
import { ReplacementSaveController } from "./replacement-save-controller";
const id = "01M3XCHYABZKBWQS08VDFWX74N",
  stepId = "01M3XCHYABZKBWQS08VDFWX74P",
  sourceId = "01M3XCHYABZKBWQS08VDFWX74Q",
  replacementId = "01M3XCHYABZKBWQS08VDFWX74R";
const candidate = {
  altText: "Redacted workflow",
  decorative: false,
};
const review: DocumentReplacementReview = {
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
  replacement: {
    id: replacementId,
    title: "Chosen workflow",
    width: 800,
    height: 600,
    mimeType: "image/png",
    altText: "Suggested workflow",
  },
  baselineDigest: "a".repeat(64),
};
async function receipt(
  operationId: string,
  generation = 1,
): Promise<DocumentReplacementStatus> {
  const step = {
    id: stepId,
    type: "step" as const,
    title: "Step",
    assetId: replacementId,
    sourceUrl: null,
    annotations: [],
    altText: candidate.altText,
    body: { type: "doc" as const, content: [] },
  };
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(
      canonicalReplacementState({
        assetId: replacementId,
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
      assetId: replacementId,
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
test("lost replacement response resolves its replacement receipt using exact GET with zero additional POSTs", async () => {
  const calls: { path: string; body?: DocumentReplacementProposal }[] = [];
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: DocumentReplacementProposal) => {
    calls.push({ path, body });
    if (path.includes("replacement-review")) return review;
    if (body) {
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost acknowledgement");
    }
    return receipt(uuid);
  }) as typeof api;
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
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
    replacementAssetId: replacementId,
  });
  expect(calls.at(-1)!.path).toContain(
    `/replacement-operations/${uuid}?generation=1&stepId=${stepId}&proposalDigest=`,
  );
});
test("confirmed absence requires fresh review and explicit confirmation; older generation receipt never merges into a new room", async () => {
  let posts = 0,
    uuid = "",
    absent = true,
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("replacement-review")) return review;
    if (body) {
      posts++;
      uuid = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    return absent
      ? { ...(await receipt(uuid)), operation: null }
      : receipt(uuid, 2);
  }) as typeof api;
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  await controller.check();
  expect(posts).toBe(1);
  expect(controller.view.phase).toBe("failed");
  expect(controller.blocked).toBe(false);
  await controller.save(candidate);
  expect(posts).toBe(1);
  await controller.review(replacementId);
  await controller.save(candidate);
  absent = false;
  await controller.check();
  expect(posts).toBe(2);
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBe(0);
  expect(controller.view.outcome?.content.generation).toBe(2);
});

test("a malformed same-revision replacement state cannot be applied to the live room", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("replacement-review")) return review;
    return {
      ...(await receipt(path.split("/").at(-1)!)),
      operation: {
        ...(await receipt(path.split("/").at(-1)!)).operation!,
        stateDigest: "b".repeat(64),
      },
    };
  }) as typeof api;
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("known session denial during creation clears the review and invokes private cleanup before any retry", async () => {
  let cleared = 0,
    posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("replacement-review")) return review;
    if (body) posts++;
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  let controller: ReplacementSaveController;
  controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  await controller.check();
  expect(cleared).toBe(1);
  expect(posts).toBe(1);
  expect(controller.view.outcome).toBeNull();
});
test("confirmed earlier replacement remains distinct from a newer current target", async () => {
  let uuid = "";
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("replacement-review")) return review;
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
  const controller = new ReplacementSaveController(
    id,
    1,
    stepId,
    () => { },
    async () => "allowed",
    () => { },
    request,
  );
  await controller.review(replacementId);
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(replacementId);
});

test("a same-revision receipt cannot retain old Crop even with a self-consistent state digest", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("replacement-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Step fixture");
    step.crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        canonicalReplacementState({
          assetId: step.assetId!,
          annotations: step.annotations,
          altText: step.altText,
          decorative: false,
          crop: step.crop,
        }),
      ),
    );
    value.operation!.stateDigest = [...new Uint8Array(bytes)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    return value;
  }) as typeof api;
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("a receipt for another destination cannot confirm the reviewed replacement", async () => {
  let accepted = 0;
  const request = (async (path: string) => {
    if (path.includes("replacement-review")) return review;
    const value = await receipt(path.split("/").at(-1)!);
    value.operation!.assetId = sourceId;
    return value;
  }) as typeof api;
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  expect(accepted).toBe(0);
  expect(controller.view.phase).toBe("unknown");
});

test("a prior confirmed replacement stays resolved after a newer same-generation screenshot removal", async () => {
  let uuid = "",
    accepted = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("replacement-review")) return review;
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
  const controller = new ReplacementSaveController(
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
  await controller.review(replacementId);
  await controller.save(candidate);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(accepted).toBe(1);
  expect(controller.blocked).toBe(false);
  expect(controller.view.outcome?.operation?.assetId).toBe(replacementId);
});

test("an eligible replacement receipt registers even after a newer peer removal", async () => {
  let accepted: DocumentReplacementStatus | null = null;
  const before = { assetId: sourceId, annotations: [], altText: review.step.altText, decorative: false };
  const after = { assetId: replacementId, annotations: [], ...candidate };
  const request = (async (path: string, body?: unknown) => {
    if (!body) return review;
    const value = await receipt(path.split("/").at(-1)!);
    value.operation!.history = { before, after };
    value.content.revision = 3;
    const step = value.draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error();
    step.assetId = null;
    return value;
  }) as typeof api;
  const controller = new ReplacementSaveController(id, 1, stepId, () => { }, async () => "allowed",
    value => { accepted = value; }, request);
  await controller.review(replacementId);
  await controller.save(candidate);
  expect(controller.view.phase).toBe("saved");
  expect(controller.view.currentMatches).toBe(false);
  expect(accepted!.operation!.history).toEqual({ before, after });
});

test("eligible immutable replacement result is checked independently of newer current state", async () => {
  for (const malformed of ["digest", "source", "destination", "marks"] as const) {
    let accepted = 0;
    const request = (async (path: string, body?: unknown) => {
      if (!body) return review;
      const value = await receipt(path.split("/").at(-1)!);
      value.content.revision = 3;
      value.operation!.history = {
        before: { assetId: sourceId, annotations: [], altText: review.step.altText, decorative: false },
        after: { assetId: replacementId, annotations: [], ...candidate },
      };
      if (malformed === "digest") value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "source") value.operation!.history.before.assetId = replacementId;
      if (malformed === "destination") value.operation!.history.after.assetId = sourceId;
      if (malformed === "marks") value.operation!.history.after.annotations = [{
        id: sourceId, type: "box", x: .1, y: .1,
        width: .2, height: .2, label: "Unexpected retained mark"
      }];
      return value;
    }) as typeof api;
    const controller = new ReplacementSaveController(id, 1, stepId, () => { }, async () => "allowed",
      () => { accepted++; }, request);
    await controller.review(replacementId);
    await controller.save(candidate);
    expect(controller.view.phase).toBe("unknown");
    expect(accepted).toBe(0);
    controller.destroy();
  }
});
