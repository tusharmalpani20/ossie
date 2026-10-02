import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo, buildCaptureDraft, createId, decodeDraft, editDraftLabel,
  type DocumentRedactionStatus,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";
import { createScreenshotAcceptance } from "./draft-screenshot-acceptance";

function fixture() {
  const doc = new Y.Doc();
  const assetId = createId(), derivative = createId();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId, width: 800, height: 600, instruction: "Open settings",
    altText: "Settings screen", sourceUrl: "https://example.test", click: { x: .5, y: .5 },
  }]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const stepId = draft.sections[0]!.blocks[0]!.id;
  const actor = new ActorDraftUndo(doc);
  const history = new DraftSessionHistory(actor, () => { });
  const content = {
    id: createId(), projectId: createId(), kind: "document" as const,
    generation: 1, revision: 2, title: "Guide"
  };
  let checks = 0;
  const room = {
    content, doc, provider: {}, history, denied: false, stale: false,
    check: async () => { checks++; }
  };
  function result(generation = 1): DocumentRedactionStatus {
    const copy = new Y.Doc();
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
      (copy.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!.set("assetId", derivative);
      editDraftLabel(copy, { type: "draft", field: "summary" }, "Newer peer summary", {});
      const draft = decodeDraft(Y.encodeStateAsUpdate(copy));
      if (draft.kind !== "document") throw new Error();
      const before = { assetId, annotations: [], altText: "Settings screen", decorative: false };
      return {
        content: { ...content, generation, revision: 4 }, draft,
        stateBase64: Buffer.from(Y.encodeStateAsUpdate(copy)).toString("base64"),
        operation: {
          operationId: crypto.randomUUID(), stepId, sourceAssetId: assetId,
          assetId: derivative, generation: 1, revision: 3, stateDigest: "a".repeat(64),
          createdAt: "2026-10-02T00:00:00Z", history: { before, after: { ...before, assetId: derivative } }
        },
      };
    } finally { copy.destroy(); }
  }
  return {
    room, result, checks: () => checks,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); }
  };
}

test("confirmed screenshot handoff registers the immutable receipt while applying newer current state", async () => {
  const f = fixture();
  try {
    const accept = createScreenshotAcceptance(() => f.room, f.room.content);
    await accept.acceptRedactionState(f.result());
    expect(f.room.history.undo).toHaveLength(1);
    expect(decodeDraft(Y.encodeStateAsUpdate(f.room.doc)).summary).toBe("Newer peer summary");
  } finally { f.destroy(); }
});

test("old-generation screenshot outcome requests authority without merging or registering", async () => {
  const f = fixture();
  try {
    const bytes = Y.encodeStateAsUpdate(f.room.doc);
    await createScreenshotAcceptance(() => f.room, f.room.content).acceptRedactionState(f.result(2));
    expect(f.checks()).toBe(1);
    expect(f.room.history.undo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(f.room.doc)).toEqual(bytes);
  } finally { f.destroy(); }
});

test("late confirmed handoff reads the current room and cannot target a replacement generation or denied room", async () => {
  for (const change of ["generation", "denied", "unmounted"] as const) {
    const f = fixture();
    try {
      let current: typeof f.room | null = f.room;
      const acceptance = createScreenshotAcceptance(() => current, { ...f.room.content });
      const outcome = f.result();
      // The controller awaited digest verification while authority changed the room.
      if (change === "generation") current = { ...f.room, content: { ...f.room.content, generation: 2 } };
      if (change === "denied") current = { ...f.room, denied: true };
      if (change === "unmounted") current = null;
      const bytes = Y.encodeStateAsUpdate(f.room.doc);
      await acceptance.acceptRedactionState(outcome);
      expect(f.room.history.undo).toHaveLength(0);
      expect(Y.encodeStateAsUpdate(f.room.doc)).toEqual(bytes);
    } finally { f.destroy(); }
  }
});
