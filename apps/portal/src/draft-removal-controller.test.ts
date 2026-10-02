import { expect, test } from "bun:test";
import * as Y from "yjs";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  buildCaptureDraft, createId, decodeDraft, editDraftLabel,
  type DocumentRemovalHistoryProposal, type DocumentRemovalHistoryStatus,
} from "@ossie/shared";
import { api, ApiError } from "./api";
import { canonicalRemovalHistoryState } from "@ossie/shared";
async function removalDigest(value: Parameters<typeof canonicalRemovalHistoryState>[0]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRemovalHistoryState(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
import { DraftRemovalController } from "./draft-removal-controller";
import type { RemovalHistory } from "./draft-session-history";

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
  const after = { assetId: null as null, annotations: [] as [], altText: "Before description", decorative: false as false };
  const entry: RemovalHistory = {
    operationId: crypto.randomUUID(), sourceOperationId: crypto.randomUUID(),
    stepId, sourceAssetId: beforeAsset, generation: 1, revision: 2, stateDigest: "a".repeat(64),
    createdAt: "2026-10-02T00:00:00Z", history: { before, after },
  };
  async function outcome(id: string, generation = 1, revision = 3): Promise<DocumentRemovalHistoryStatus> {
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
          operationId: id, stepId, sourceAssetId: null, assetId: beforeAsset, sourceOperationId: entry.sourceOperationId,
          action: "undo", generation: 1, revision: 3, stateDigest: await removalDigest(before),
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

test("lost removal inverse response resolves exact status without a second POST, including a newer generation", async () => {
  const f = fixture();
  const calls: { path: string; body: unknown }[] = [];
  let id = "", authorities = 0;
  const request = (async (path: string, body?: unknown) => {
    calls.push({ path, body });
    if (body) { id = path.split("/").at(-1)!; throw new ApiError("Lost acknowledgement"); }
    return f.outcome(id, 2);
  }) as typeof api;
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { authorities++; }, () => true, async () => { }, request);
  const beforeBytes = Y.encodeStateAsUpdate(f.doc);
  try {
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId);
    await until(() => controller.view.unknown);
    expect((calls[0]!.body as DocumentRemovalHistoryProposal).sourceOperationId).toBe(f.entry.sourceOperationId);
    await controller.check();
    expect((await pending).operationId).toBe(id);
    expect(calls.filter(call => call.body)).toHaveLength(1);
    expect(calls[1]!.path).toContain(`/${id}?generation=1&stepId=${f.entry.stepId}&proposalDigest=`);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(beforeBytes);
    expect(authorities).toBe(2);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("removal inverse absence releases the action for explicit review without replay", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async (_path: string, body?: unknown) => {
    if (body) { posts++; throw new ApiError("Lost acknowledgement"); }
    return { ...await f.outcome("unused"), operation: null };
  }) as typeof api;
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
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

test("malformed removal inverse receipt cannot advance history or apply state, even when current state is newer", async () => {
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
    const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
      () => { }, async () => { }, () => true, async () => { }, request);
    const pending = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    try {
      await until(() => controller.view.unknown);
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
    } finally { controller.destroy(); await pending; f.doc.destroy(); }
  }
});

test("removal inverse session denial clears unresolved state before a failing authority read", async () => {
  const f = fixture();
  let denied = 0;
  const request = (async () => { throw new ApiError("Session unavailable", 401); }) as typeof api;
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request, () => { denied++; });
  try {
    const result = controller.inverse(f.entry, "undo", f.entry.operationId).catch(reason => reason);
    await until(() => denied === 1);
    expect(await result).toBeInstanceOf(Error);
    expect(controller.view.unknown).toBe(false);
    expect(controller.view.pending).toBe(false);
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("failed fresh authority prevents a removal inverse POST and retains the action for retry", async () => {
  const f = fixture();
  let posts = 0;
  const request = (async () => { posts++; throw new Error("Unexpected POST"); }) as typeof api;
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { throw new Error("Draft access unconfirmed"); }, () => true, async () => { }, request);
  try {
    await expect(controller.inverse(f.entry, "undo", f.entry.operationId)).rejects.toThrow("Draft access unconfirmed");
    expect(posts).toBe(0);
    expect(controller.view.pending).toBe(false);
    expect(controller.view.error).toContain("unconfirmed");
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("confirmed removal inverse applies the destination asset to the current room", async () => {
  const f = fixture();
  let proposed: DocumentRemovalHistoryProposal | null = null;
  const request = (async (path: string, body?: DocumentRemovalHistoryProposal) => {
    proposed = body ?? null;
    return f.outcome(path.split("/").at(-1)!);
  }) as typeof api;
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
    () => { }, async () => { }, () => true, async () => { }, request);
  try {
    const receipt = await controller.inverse(f.entry, "undo", f.entry.operationId);
    expect(proposed!.assetId).toBeNull();
    expect(receipt.sourceAssetId).toBe(f.entry.history!.after.assetId);
    expect(receipt.assetId).toBe(f.entry.history!.before.assetId);
    const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: receipt.assetId, altText: "Before description" });
    expect(controller.view).toMatchObject({ pending: false, unknown: false, error: "" });
  } finally { controller.destroy(); f.doc.destroy(); }
});

test("an earlier removal inverse receipt resolves when a newer peer removed the screenshot", async () => {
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
  const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider,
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

test("Redo sends the retained original source and confirms a strict null destination", async () => {
  for (const malformed of ["valid", "blank-alt", "missing-null", "marks", "crop", "decorative", "digest"] as const) {
    const f = fixture();
    if (malformed === "blank-alt") {
      f.entry.history!.before = { ...f.entry.history!.before, altText: "", decorative: true };
      f.entry.history!.after.altText = "";
    }
    const original = Y.encodeStateAsUpdate(f.doc); let proposal: DocumentRemovalHistoryProposal | null = null;
    const request = (async (path: string, body?: DocumentRemovalHistoryProposal) => {
      proposal = body ?? null; const value = await f.outcome(path.split("/").at(-1)!);
      value.operation!.sourceAssetId = f.entry.history!.before.assetId;
      value.operation!.assetId = null; value.operation!.action = "redo";
      value.operation!.stateDigest = await removalDigest(f.entry.history!.after);
      const clone = new Y.Doc(); try {
        Y.applyUpdate(clone, original);
        (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.entry.stepId)!.set("assetId", null);
        const draft = decodeDraft(Y.encodeStateAsUpdate(clone)); if (draft.kind !== "document") throw new Error();
        value.draft = draft; value.stateBase64 = Buffer.from(Y.encodeStateAsUpdate(clone)).toString("base64");
      } finally { clone.destroy(); }
      const target = value.draft.sections[0]!.blocks[0]!; if (target.type !== "step") throw new Error();
      if (malformed === "blank-alt") target.altText = "";
      if (malformed === "missing-null") delete (target as Partial<typeof target>).assetId;
      if (malformed === "marks") target.annotations = [{ id: createId(), type: "box", x: .1, y: .1, width: .2, height: .2, label: "Unexpected mark" }];
      if (malformed === "crop") Object.assign(target, { crop: null });
      if (malformed === "decorative") Object.assign(target, { decorative: false });
      if (malformed === "digest") value.operation!.stateDigest = "0".repeat(64);
      return value;
    }) as typeof api;
    const controller = new DraftRemovalController(f.contentId, 1, f.doc, {} as HocuspocusProvider, () => { }, async () => { }, () => true, async () => { }, request);
    const pending = controller.inverse(f.entry, "redo", f.entry.operationId).catch(reason => reason);
    try {
      if (malformed === "valid" || malformed === "blank-alt") {
        await until(() => !controller.view.pending);
        expect(controller.view.unknown).toBe(false);
        const receipt = await pending; expect(receipt).not.toBeInstanceOf(Error);
        expect(proposal!.assetId).toBe(f.entry.history!.before.assetId);
        const draft = decodeDraft(Y.encodeStateAsUpdate(f.doc)); if (draft.kind !== "document") throw new Error();
        expect(draft.sections[0]!.blocks[0]).toMatchObject({ assetId: null, annotations: [] });
      } else {
        await until(() => controller.view.unknown); expect(Y.encodeStateAsUpdate(f.doc)).toEqual(original);
      }
    } finally { controller.destroy(); await pending; f.doc.destroy(); }
  }
});
