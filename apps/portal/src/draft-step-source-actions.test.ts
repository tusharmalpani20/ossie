import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, type DocumentDraft } from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
import { createDraftStepSourceActions } from "./draft-step-source-actions";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Workflow", "", [{ assetId: createId(), width: 800, height: 600, instruction: "Read", altText: "Page", sourceUrl: null, click: { x: .2, y: .3 } }]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, id = draft.sections[0]!.blocks[0]!.id;
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(id)!;
  const undo = new ActorDraftUndo(doc), history = new DraftSessionHistory(undo, () => {});
  let flushes = 0;
  const readiness = { connected: true, synced: true, authorized: true };
  const room = { content: { id: createId(), generation: 1 }, doc, undo, history, denied: false, stale: false,
    nativeSourceReady: () => readiness.connected && readiness.synced && readiness.authorized,
    provider: { unsyncedChanges: 0, flushPendingUpdates() { flushes++; } },
    captureBatches: { view: { pending: false, unknown: false, conflict: false, error: "" } },
    steps: { view: { pending: false, unknown: false, conflict: false, error: "" } },
    annotations: { view: { pending: false, unknown: false, conflict: false, error: "" } } };
  let current: typeof room | null = room;
  const actions = createDraftStepSourceActions(() => current);
  return { doc, block, id, room, readiness, actions, flushes: () => flushes, retire() { current = null; }, close() { history.destroy(); undo.destroy(); doc.destroy(); } };
}

test("source Apply/Clear and no-op flush preserve native containers and one-action session history", async () => {
  const f = fixture();
  try {
    const containers = ["title", "body", "altText", "annotations"].map(key => f.block.get(key));
    const before = decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DocumentDraft;
    const review = f.actions.getStepSource(f.id)!;
    expect(review).toMatchObject({ contentId: f.room.content.id, generation: 1, stepId: f.id, value: null });
    expect(f.actions.editStepSource(review, "https://example.test/guide")).toBe(true);
    expect(f.room.history.undo).toHaveLength(1);
    expect(f.actions.editStepSource(f.actions.getStepSource(f.id)!, "https://example.test/guide")).toBe(true);
    expect(f.room.history.undo).toHaveLength(1);
    expect(f.actions.editStepSource(f.actions.getStepSource(f.id)!, null)).toBe(true);
    expect(f.flushes()).toBe(3);
    expect(f.room.history.undo).toHaveLength(2);
    for (const [i, key] of ["title", "body", "altText", "annotations"].entries()) expect(f.block.get(key)).toBe(containers[i]);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(before);
    const unexpected = async () => { throw Error("Unexpected HTTP semantic operation"); };
    await f.room.history.run("undo", unexpected);
    expect(f.block.get("sourceUrl")).toBe("https://example.test/guide");
    await f.room.history.run("undo", unexpected);
    expect(f.block.get("sourceUrl")).toBeNull();
    await f.room.history.run("redo", unexpected);
    expect(f.block.get("sourceUrl")).toBe("https://example.test/guide");
    expect(review.value).toBeNull();
  } finally { f.close(); }
});

test("changed, equal-value and away/back peer source writes reject old reviews without mutation", () => {
  for (const mode of ["changed", "equal", "roundtrip"] as const) {
    const f = fixture(), peer = new Y.Doc();
    try {
      const review = f.actions.getStepSource(f.id)!;
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
      const block = (peer.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(f.id)!;
      block.set("sourceUrl", mode === "equal" ? null : "https://example.test/peer");
      if (mode === "roundtrip") block.set("sourceUrl", null);
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
      const bytes = Y.encodeStateAsUpdate(f.doc);
      expect(() => f.actions.editStepSource(review, "https://example.test/own")).toThrow("changed");
      expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
      expect(f.room.history.undo).toHaveLength(0);
      expect(f.flushes()).toBe(0);
      expect(f.actions.editStepSource(f.actions.getStepSource(f.id)!, "https://example.test/own")).toBe(true);
    } finally { peer.destroy(); f.close(); }
  }
});

test("retirement, connection, native save and lifecycle gates never dispatch a source write", () => {
  const f = fixture();
  try {
    const review = f.actions.getStepSource(f.id)!, bytes = Y.encodeStateAsUpdate(f.doc);
    for (const field of ["connected", "synced", "authorized"] as const) {
      f.readiness[field] = false;
      expect(f.actions.editStepSource(review, "https://example.test/own")).toBe(false);
      f.readiness[field] = true;
    }
    f.room.provider.unsyncedChanges = 1;
    expect(f.actions.editStepSource(review, null)).toBe(false);
    f.room.provider.unsyncedChanges = 0;
    for (const controller of [f.room.captureBatches, f.room.steps, f.room.annotations])
      for (const field of ["pending", "unknown"] as const) {
        controller.view[field] = true;
        expect(f.actions.editStepSource(review, null)).toBe(false);
        controller.view[field] = false;
      }
    f.room.history.busy = true;
    expect(f.actions.editStepSource(review, null)).toBe(false);
    f.room.history.busy = false;
    for (const field of ["denied", "stale"] as const) {
      f.room[field] = true;
      expect(f.actions.getStepSource(f.id)).toBeNull();
      expect(f.actions.editStepSource(review, null)).toBe(false);
      f.room[field] = false;
    }
    f.retire();
    expect(f.actions.getStepSource(f.id)).toBeNull();
    expect(f.actions.editStepSource(review, null)).toBe(false);
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    expect(f.flushes()).toBe(0);
  } finally { f.close(); }
});

test("scope, hidden source and malformed URLs cannot write or flush; copied identities cannot alter native items", () => {
  const f = fixture();
  try {
    const review = f.actions.getStepSource(f.id)!, bytes = Y.encodeStateAsUpdate(f.doc);
    for (const bad of ["", "javascript:alert(1)", "https://user:secret@example.test/", "https://example.test/?private=1", "https://example.test/#fragment"])
      expect(() => f.actions.editStepSource(review, bad)).toThrow();
    for (const changed of [{ ...review, contentId: createId() }, { ...review, generation: 2 }, { ...review, stepId: createId() }])
      expect(() => f.actions.editStepSource(changed, null)).toThrow("changed");
    f.room.content.generation++;
    expect(() => f.actions.editStepSource(review, null)).toThrow("changed");
    f.room.content.generation--;
    review.identity.source.clock++;
    expect(() => f.actions.editStepSource(review, null)).toThrow("changed");
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    f.block.set("deleted", true);
    expect(f.actions.getStepSource(f.id)).toBeNull();
    expect(() => f.actions.editStepSource(review, null)).toThrow("changed");
    expect(f.flushes()).toBe(0);
  } finally { f.close(); }
});

test("unrelated peer prose survives Apply; a replaced native Step cannot reuse its old review", () => {
  const f = fixture();
  try {
    const review = f.actions.getStepSource(f.id)!, title = f.block.get("title") as Y.Text;
    f.doc.transact(() => title.insert(title.length, " with peer instruction"), {});
    expect(f.actions.editStepSource(review, "https://example.test/source")).toBe(true);
    expect(f.block.get("title")).toBe(title);
    expect(title.toString()).toBe("Read with peer instruction");
    const old = f.actions.getStepSource(f.id)!;
    const blocks = f.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    blocks.set(f.id, f.block.clone());
    const bytes = Y.encodeStateAsUpdate(f.doc);
    expect(() => f.actions.editStepSource(old, null)).toThrow("changed");
    expect(Y.encodeStateAsUpdate(f.doc)).toEqual(bytes);
    expect(f.flushes()).toBe(1);
  } finally { f.close(); }
});
