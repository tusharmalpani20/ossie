import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildCaptureDraft, createId, decodeDraft, editDraftLabel,
  type DocumentAnnotationHistoryProposal, type DocumentAnnotationHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { annotationDigest } from "./annotation-receipt";
import { DraftAnnotationController } from "./draft-annotation-controller";
import type { AnnotationHistory } from "./draft-session-history";

function fixture() {
  const contentId = createId(), projectId = createId(), assetId = createId();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId, width: 800, height: 600, instruction: "Open settings",
    altText: "Before description", sourceUrl: "https://example.test/settings", click: { x: .5, y: .5 },
  }]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const stepId = draft.sections[0]!.blocks[0]!.id;
  const before = { annotations: [], altText: "Before description", decorative: false };
  const after = { ...before, altText: "After description" };
  const entry: AnnotationHistory = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(),
    stepId, assetId, generation: 1, revision: 2, stateDigest: "a".repeat(64), changed: true,
    createdAt: "2026-10-02T00:00:00Z", history: { before, after },
  };
  async function outcome(id: string, generation = 1, revision = 3): Promise<DocumentAnnotationHistoryStatus> {
    const clone = new Y.Doc();
    try {
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
      editDraftLabel(clone, { type: "step", id: stepId, field: "altText" }, before.altText, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(clone));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { id: contentId, projectId, kind: "document", title: "Guide", revision, generation },
        draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(clone)).toString("base64"),
        operation: {
          operationId: id, stepId, assetId, sourceOperationId: entry.sourceOperationId,
          action: "undo", generation: 1, revision: 3, stateDigest: await annotationDigest(before),
          createdAt: entry.createdAt
        },
      };
    } finally { clone.destroy(); }
  }
  return { contentId, doc, entry, outcome };
}
async function until(predicate: () => boolean) {
  for (let i = 0; i < 100 && !predicate(); i++) await new Promise(resolve => setTimeout(resolve, 1));
  expect(predicate()).toBe(true);
}

test("lost inverse response resolves exact status without a second POST, including a newer generation", async () => {
  const f = fixture();
  const calls: { path: string; body: unknown }[] = [];
  let id = "", authorities = 0;
  const request = (async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (body) { id = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    return f.outcome(id, 2);
  }) as typeof api;
  const controller = new DraftAnnotationController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { authorities++; }, () => true, async () => { }, request);
  const beforeBytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId);
    await until(() => controller.view.unknown);
    expect((calls[0]!.body as DocumentAnnotationHistoryProposal).sourceOperationId).toBe(f.entry.sourceOperationId);
    await controller.check();
    expect((await pending).operationId).toBe(id);
    expect(calls.filter(call => call.body)).toHaveLength(1);
    expect(calls[1]!.path).toContain(`/${id}?generation=1&stepId=${f.entry.stepId}&proposalDigest=`);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(beforeBytes);
    expect(authorities).toBe(2);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("authoritative absence releases the action for explicit review without replay", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async (_path: string, body?: unknown) => {
    if (body) { posts++; throw new ApiError("Lost acknowledgement"); }
    return { ...await f.outcome("unused"), operation: null };
  }) as typeof api;
  const controller = new DraftAnnotationController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request);
  try {
    const result = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    await until(() => controller.view.unknown);
    await controller.check();
    expect(await result).toBeInstanceOf(Error);
    expect(controller.view.unknown).toBe(false);
    expect(controller.view.conflict).toBe(true);
    expect(posts).toBe(1);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("malformed inverse receipt cannot advance history or apply state, even when current state is newer", async () => {
  for (const malformed of ["digest", "older-current", "actual-flags"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      const value = await f.outcome(path.split("/").at(-1)!, 1, malformed === "digest" ? 4 : 3);
      if (malformed === "digest") value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "older-current") value.content.revision = 2;
      if (malformed === "actual-flags") {
        const step = value.draft.sections[0]!.blocks[0]!;
        if (step.type !== "step") throw new Error();
        Object.assign(step, { decorative: false });
      }
      return value;
    }) as typeof api;
    const controller = new DraftAnnotationController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
      () => { }, async () => { }, () => true, async () => { }, request);
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    try {
      await until(() => controller.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { controller.destroy(); await pending; f.doc.destroy(); }
  }
});

test("known session denial clears unresolved state before a failing authority read", async () => {
  const f = fixture();
  let denied = 0;
  const request = (async () => { throw new ApiError("Session unavailable", 401); }) as typeof api;
  const controller = new DraftAnnotationController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request, () => { denied++; });
  try {
    const result = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    await until(() => denied === 1);
    expect(await result).toBeInstanceOf(Error);
    expect(controller.view.unknown).toBe(false);
    expect(controller.view.pending).toBe(false);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("failed fresh authority prevents an inverse POST and retains the action for retry", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async () => { posts++; throw new Error("Unexpected POST"); }) as typeof api;
  const controller = new DraftAnnotationController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => {}, async () => { throw new Error("Draft access unconfirmed"); }, () => true, async () => {}, request);
  try {
    await expect(controller.inverse(f.entry, "undo", f.entry.operationId)).rejects.toThrow("Draft access unconfirmed");
    expect(posts).toBe(0);
    expect(controller.view.pending).toBe(false);
    expect(controller.view.error).toContain("unconfirmed");
  } finally { controller.destroy(); f.doc.destroy(); }
});
