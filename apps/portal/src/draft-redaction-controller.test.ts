import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildCaptureDraft, createId, decodeDraft, editDraftLabel,
  type DocumentRedactionHistoryProposal, type DocumentRedactionHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { canonicalRedactionState } from "@ossie/shared";
async function redactionDigest(value: Parameters<typeof canonicalRedactionState>[0]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRedactionState(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
import { DraftRedactionController } from "./draft-redaction-controller";
import type { RedactionHistory } from "./draft-session-history";

function fixture() {
  const contentId = createId(), projectId = createId(), assetId = createId(), beforeAsset = createId();
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId, width: 800, height: 600, instruction: "Open settings",
    altText: "Before description", sourceUrl: "https://example.test/settings", click: { x: .5, y: .5 },
  }]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const stepId = draft.sections[0]!.blocks[0]!.id;
  const before = { assetId: beforeAsset, annotations: [], altText: "Before description", decorative: false };
  const after = { ...before, assetId, altText: "After description" };
  const entry: RedactionHistory = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(),
    stepId, sourceAssetId: beforeAsset, assetId, generation: 1, revision: 2, stateDigest: "a".repeat(64),
    createdAt: "2026-10-02T00:00:00Z", history: { before, after },
  };
  async function outcome(id: string, generation = 1, revision = 3): Promise<DocumentRedactionHistoryStatus> {
    const clone = new Y.Doc();
    try {
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
      const target = (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
      target.set("assetId", beforeAsset);
      editDraftLabel(clone, { type: "step", id: stepId, field: "altText" }, before.altText, {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(clone));
      if (draft.kind !== "document") throw new Error();
      return {
        content: { id: contentId, projectId, kind: "document", title: "Guide", revision, generation },
        draft, stateBase64: Buffer.from(Y.encodeStateAsUpdate(clone)).toString("base64"),
        operation: {
          operationId: id, stepId, sourceAssetId: assetId, assetId: beforeAsset, sourceOperationId: entry.sourceOperationId,
          action: "undo", generation: 1, revision: 3, stateDigest: await redactionDigest(before),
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

test("lost redaction inverse response resolves exact status without a second POST, including a newer generation", async () => {
  const f = fixture();
  const calls: { path: string; body: unknown }[] = [];
  let id = "", authorities = 0;
  const request = (async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (body) { id = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    return f.outcome(id, 2);
  }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { authorities++; }, () => true, async () => { }, request);
  const beforeBytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId);
    await until(() => controller.view.unknown);
    expect((calls[0]!.body as DocumentRedactionHistoryProposal).sourceOperationId).toBe(f.entry.sourceOperationId);
    await controller.check();
    expect((await pending).operationId).toBe(id);
    expect(calls.filter(call => call.body)).toHaveLength(1);
    expect(calls[1]!.path).toContain(`/${id}?generation=1&stepId=${f.entry.stepId}&proposalDigest=`);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(beforeBytes);
    expect(authorities).toBe(2);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("redaction inverse absence releases the action for explicit review without replay", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async (_path: string, body?: unknown) => {
    if (body) { posts++; throw new ApiError("Lost acknowledgement"); }
    return { ...await f.outcome("unused"), operation: null };
  }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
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

test("malformed redaction inverse receipt cannot advance history or apply state, even when current state is newer", async () => {
  for (const malformed of ["digest", "older-current", "actual-flags", "wrong-destination", "wrong-source"] as const) {
    const f = fixture();
    const before = Y.encodeStateAsUpdate(f.doc);
    const request = (async (path: string) => {
      const value = await f.outcome(path.split("/").at(-1)!, 1, malformed === "digest" ? 4 : 3);
      if (malformed === "digest") value.operation!.stateDigest = "0".repeat(64);
      if (malformed === "wrong-destination") value.operation!.assetId = createId();
      if (malformed === "wrong-source") value.operation!.sourceAssetId = createId();
      if (malformed === "older-current") value.content.revision = 2;
      if (malformed === "actual-flags") {
        const step = value.draft.sections[0]!.blocks[0]!;
        if (step.type !== "step") throw new Error();
        Object.assign(step, { decorative: false });
      }
      return value;
    }) as typeof api;
    const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
      () => { }, async () => { }, () => true, async () => { }, request);
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    try {
      await until(() => controller.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { controller.destroy(); await pending; f.doc.destroy(); }
  }
});

test("redaction inverse session denial clears unresolved state before a failing authority read", async () => {
  const f = fixture();
  let denied = 0;
  const request = (async () => { throw new ApiError("Session unavailable", 401); }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request, () => { denied++; });
  try {
    const result = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    await until(() => denied === 1);
    expect(await result).toBeInstanceOf(Error);
    expect(controller.view.unknown).toBe(false);
    expect(controller.view.pending).toBe(false);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("failed fresh authority prevents a redaction inverse POST and retains the action for retry", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async () => { posts++; throw new Error("Unexpected POST"); }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { throw new Error("Draft access unconfirmed"); }, () => true, async () => { }, request);
  try {
    await expect(controller.inverse(f.entry, "undo", f.entry.operationId)).rejects.toThrow("Draft access unconfirmed");
    expect(posts).toBe(0);
    expect(controller.view.pending).toBe(false);
    expect(controller.view.error).toContain("unconfirmed");
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("confirmed redaction inverse applies the destination asset to the current room", async () => {
  const f = fixture();
  let proposed: DocumentRedactionHistoryProposal | null = null;
  const request = (async (path: string, body?: DocumentRedactionHistoryProposal) => {
    proposed = body ?? null;
    return f.outcome(path.split("/").at(-1)!);
  }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request);
  try {
    const receipt = await controller.inverse(f.entry, "undo", f.entry.operationId);
    expect(proposed!.assetId).toBe(f.entry.history!.after.assetId);
    expect(receipt.sourceAssetId).toBe(f.entry.history!.after.assetId);
    expect(receipt.assetId).toBe(f.entry.history!.before.assetId);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: receipt.assetId, altText: "Before description" });
    expect(controller.view).toMatchObject({ pending: false, unknown: false, error: "" });
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("an earlier inverse receipt resolves when a newer peer removed the screenshot", async () => {
  const f = fixture();
  let id = "", posts = 0;
  const request = (async (path: string, body?: unknown) => {
    if (body) { posts++; id = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    const value = await f.outcome(id, 1, 4);
    const clone = new Y.Doc();
    try {
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(f.doc));
      (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.entry.stepId)!.set("assetId", null);
      const draft = decodeDraft(Y.encodeStateAsUpdate(clone));
      if (draft.kind !== "document") throw new Error();
      value.draft = draft;
      value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(clone)).toString("base64");
      return value;
    } finally { clone.destroy(); }
  }) as typeof api;
  const controller = new DraftRedactionController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request);
  try {
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId);
    await until(() => controller.view.unknown);
    await controller.check();
    expect((await pending).assetId).toBe(f.entry.history!.before.assetId);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null });
    expect(posts).toBe(1);
  } finally { controller.destroy(); f.doc.destroy(); }
});
