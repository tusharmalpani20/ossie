import { annotationOutcomeMatches } from "./annotation-outcome";
import { expect, test } from "bun:test";
import type {
  DocumentAnnotationReview,
  DocumentAnnotationProposal,
  DocumentAnnotationStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { AnnotationSaveController } from "./annotation-save-controller";
const contentId = "01M3XCHYABZKBWQS08VDFWX74N",
  stepId = "01M3XCHYABZKBWQS08VDFWX74P",
  assetId = "01M3XCHYABZKBWQS08VDFWX74Q";
const baseline = {
  annotations: [],
  altText: "An example workflow",
  decorative: false,
};
const review: DocumentAnnotationReview = {
  content: {
    id: contentId,
    projectId: contentId,
    kind: "document",
    title: "Workflow",
    revision: 1,
    generation: 1,
  },
  step: { id: stepId, title: "Step", assetId, ...baseline },
  source: { width: 800, height: 600 },
  baselineDigest: "a".repeat(64),
};
function status(operationId: string, generation = 1): DocumentAnnotationStatus {
  return {
    content: { ...review.content, generation, revision: 3 },
    draft: { kind: "document" } as DocumentAnnotationStatus["draft"],
    stateBase64: "",
    operation: {
      operationId,
      stepId,
      assetId,
      generation: 1,
      revision: 2,
      stateDigest: "b".repeat(64),
      createdAt: "2026-10-02T00:00:00Z",
      changed: true,
    },
  };
}
test("lost annotation acknowledgement checks the same identity without another POST, including a newer generation", async () => {
  const calls: { path: string; body: unknown }[] = [];
  let id = "",
    accepted: DocumentAnnotationStatus | null = null;
  const request = (async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (path.includes("annotation-review")) return review;
    if (body) {
      id = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    return status(id, 2);
  }) as typeof api;
  const controller = new AnnotationSaveController(
    contentId,
    1,
    stepId,
    () => {},
    async () => "stale",
    (value) => {
      accepted = value;
    },
    request,
  );
  await controller.review();
  await controller.save({
    ...baseline,
    altText: "Changed description",
    crop: { x: 0.2, y: 0.1, width: 0.5, height: 0.6 },
    annotations: [
      {
        id: stepId,
        type: "highlight",
        x: 0.1,
        y: 0.1,
        width: 0.2,
        height: 0.2,
        label: "Highlighted entry",
      },
      {
        id: assetId,
        type: "box",
        x: 0.5,
        y: 0.5,
        width: 0.3,
        height: 0.3,
        label: "Outlined detail",
      },
      {
        id: "01M3XCHYABZKBWQS08VDFWX74R",
        type: "arrow",
        x: 0.8,
        y: 0.8,
        endX: 0.2,
        endY: 0.2,
        label: "Directed entry",
      },
      {
        id: "01M3XCHYABZKBWQS08VDFWX74S",
        type: "blur",
        x: 0.1,
        y: 0.2,
        width: 0.3,
        height: 0.4,
        label: "Appearance softening",
      },
    ],
  });
  expect(controller.blocked).toBe(true);
  expect(
    (calls.find((call) => call.body)?.body as DocumentAnnotationProposal).crop,
  ).toEqual({ x: 0.2, y: 0.1, width: 0.5, height: 0.6 });
  await controller.check();
  expect(controller.view.phase).toBe("saved");
  expect(accepted).toBeNull();
  expect(controller.view.outcome!.content.generation).toBe(2);
  expect(calls.filter((call) => call.body !== undefined)).toHaveLength(1);
  expect(
    (
      calls.find((call) => call.body !== undefined)!
        .body as DocumentAnnotationProposal
    ).annotations.map((mark) => mark.type),
  ).toEqual(["highlight", "box", "arrow", "blur"]);
  expect(calls.at(-1)!.path).toContain(
    `/annotation-operations/${id}?generation=1&stepId=${stepId}&proposalDigest=`,
  );
});
test("known session denial clears immediately without an authority follow-up", async () => {
  let authorityCalls = 0,
    denied = 0;
  const request = (async (path: string) => {
    if (path.includes("annotation-review")) return review;
    throw new ApiError("Session unavailable", 401);
  }) as typeof api;
  const controller = new AnnotationSaveController(
    contentId,
    1,
    stepId,
    () => {},
    async () => {
      authorityCalls++;
      throw new Error("Offline");
    },
    () => {},
    request,
    () => {
      denied++;
    },
  );
  await controller.review();
  await controller.save({ ...baseline, altText: "Changed" });
  expect(authorityCalls).toBe(0);
  expect(denied).toBe(1);
  expect(controller.view.review).toBeNull();
  expect(controller.blocked).toBe(false);
});
test("failed exact status after generation replacement retains the unresolved identity and navigation lock", async () => {
  let id = "",
    checks = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("annotation-review")) return review;
    if (body) {
      id = path.split("/").at(-1)!;
      throw new ApiError("Lost response");
    }
    checks++;
    if (checks === 1) throw new ApiError("Generation changed", 409);
    return status(id, 2);
  }) as typeof api;
  const controller = new AnnotationSaveController(
    contentId,
    1,
    stepId,
    () => {},
    async () => "stale",
    () => {},
    request,
  );
  await controller.review();
  await controller.save({ ...baseline, altText: "Changed" });
  await controller.check();
  expect(controller.view.phase).toBe("unknown");
  expect(controller.blocked).toBe(true);
  await controller.check();
  expect(controller.view.phase).toBe("saved");
});

test("confirmed absence requires a fresh review and explicit Save instead of replay", async () => {
  let posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (path.includes("annotation-review")) return review;
    if (body) {
      posts++;
      throw new ApiError("Lost response");
    }
    return { ...status("unused"), operation: null };
  }) as typeof api;
  const controller = new AnnotationSaveController(
    contentId,
    1,
    stepId,
    () => {},
    async () => "allowed",
    () => {},
    request,
  );
  await controller.review();
  await controller.save({ ...baseline, altText: "Changed" });
  await controller.check();
  expect(controller.view.phase).toBe("failed");
  expect(controller.blocked).toBe(false);
  expect(posts).toBe(1);
  await controller.save({ ...baseline, altText: "Changed" });
  expect(posts).toBe(1);
  await controller.review();
  await controller.save({ ...baseline, altText: "Changed" });
  expect(posts).toBe(2);
});

test("authority clearing during state acceptance prevents late private receipt publication", async () => {
  let release!: () => void, started!: () => void;
  const accepting = new Promise<void>((resolve) => {
    started = resolve;
  });
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = (async (path: string, body?: unknown) =>
    path.includes("annotation-review")
      ? review
      : status(path.split("/").at(-1)!)) as typeof api;
  const controller = new AnnotationSaveController(
    contentId,
    1,
    stepId,
    () => {},
    async () => "allowed",
    async () => {
      started();
      await pending;
    },
    request,
  );
  await controller.review();
  const saving = controller.save({ ...baseline, altText: "Changed" });
  await accepting;
  controller.clear();
  release();
  await saving;
  expect(controller.view.outcome).toBeNull();
  expect(controller.view.review).toBeNull();
  expect(controller.view.phase).toBe("loading");
});

test("receipt identity does not imply its annotations remain current after a peer change", () => {
  const result = status("receipt");
  result.draft = {
    kind: "document",
    schemaVersion: 1,
    title: "Workflow",
    summary: "",
    locale: "en",
    cover: null,
    icon: null,
    tags: [],
    sections: [
      {
        id: "section",
        title: "Workflow",
        blocks: [
          {
            id: stepId,
            type: "step",
            title: "Step",
            sourceUrl: null,
            assetId,
            altText: baseline.altText,
            annotations: [],
            body: { type: "doc", content: [] },
          },
        ],
      },
    ],
  };
  expect(annotationOutcomeMatches(baseline, result, stepId, 1)).toBe(true);
  const block = result.draft.sections[0]!.blocks[0]!;
  if (block.type === "header" || block.type === "divider" || block.type === "gif") throw new Error("Step expected");
  block.body = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Later peer prose" }],
      },
    ],
  };
  expect(annotationOutcomeMatches(baseline, result, stepId, 1)).toBe(true);
  const step = result.draft.sections[0]!.blocks[0]!;
  if (step.type !== "step") throw new Error("Step fixture");
  step.crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
  expect(annotationOutcomeMatches(baseline, result, stepId, 1)).toBe(false);
  expect(
    annotationOutcomeMatches(
      { ...baseline, crop: step.crop },
      result,
      stepId,
      1,
    ),
  ).toBe(true);
  delete step.crop;
  step.altText = "Newer peer description";
  expect(annotationOutcomeMatches(baseline, result, stepId, 1)).toBe(false);
  expect(
    annotationOutcomeMatches(
      baseline,
      { ...result, content: { ...result.content, generation: 2 } },
      stepId,
      1,
    ),
  ).toBe(false);
});

test("eligible earlier Save receipt reaches registration even when newer peer state is current", async () => {
  const staged = { ...baseline, altText: "Changed description" };
  const { annotationDigest } = await import("./annotation-receipt");
  const digest = await annotationDigest(staged);
  let accepted: DocumentAnnotationStatus | null = null;
  const request = (async (path: string, body?: unknown) => {
    if (!body) return review;
    return { ...status(path.split("/").at(-1)!), operation: {
      ...status("unused").operation!, operationId: path.split("/").at(-1)!, stateDigest: digest,
      history: { before: baseline, after: staged },
    } };
  }) as typeof api;
  const controller = new AnnotationSaveController(contentId, 1, stepId, () => {}, async () => "allowed",
    value => { accepted = value; }, request);
  await controller.review();
  await controller.save(staged);
  expect(controller.view.phase).toBe("saved");
  expect(accepted!).not.toBeNull();
  expect(accepted!.operation!.history!.after).toEqual(staged);
  expect(accepted!.content.revision).toBeGreaterThan(accepted!.operation!.revision);
});

test("malformed immutable Save snapshots and older current revision cannot register history", async () => {
  const staged = { ...baseline, altText: "Changed description" };
  const { annotationDigest } = await import("./annotation-receipt");
  const digest = await annotationDigest(staged);
  for (const malformed of ["digest", "baseline", "unchanged", "older-current"] as const) {
    let accepted = 0;
    const request = (async (path: string, body?: unknown) => {
      if (!body) return review;
      const value = { ...status(path.split("/").at(-1)!), operation: {
        ...status("unused").operation!, operationId: path.split("/").at(-1)!, stateDigest: digest,
        history: { before: baseline, after: staged },
      } };
      if (malformed === "digest") value.operation.stateDigest = "0".repeat(64);
      if (malformed === "baseline") value.operation.history.before = { ...baseline, altText: "Foreign baseline" };
      if (malformed === "unchanged") value.operation.history.before = staged;
      if (malformed === "older-current") value.content.revision = 1;
      return value;
    }) as typeof api;
    const controller = new AnnotationSaveController(contentId, 1, stepId, () => {}, async () => "allowed",
      () => { accepted++; }, request);
    await controller.review();
    await controller.save(staged);
    expect(controller.view.phase).toBe("unknown");
    expect(accepted).toBe(0);
    controller.destroy();
  }
});
