import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildCaptureDraft,
  createId,
  decodeDraft,
  editDraftLabel,
} from "@ossie/shared";
import { DraftSessionHistory } from "./draft-session-history";

/** Real server-cloned annotation text patches keep the original actor containers. */
function room() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId: createId(), width: 800, height: 600, instruction: "Open settings",
    altText: "Original description", sourceUrl: "https://example.test/settings",
    click: { x: 0.5, y: 0.5 },
  }]).state);
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const [stepId, block] = [...blocks][0]!;
  const label = block.get("altText");
  const actor = new ActorDraftUndo(doc);
  const history = new DraftSessionHistory(actor, () => { });
  const origin = {};
  const mark = {
    id: createId(), type: "highlight", x: 0.1, y: 0.1,
    width: 0.2, height: 0.2, label: "Settings control"
  };
  function value() {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error("Expected Document");
    const step = draft.sections[0]!.blocks[0]!;
    if (step.type !== "step") throw new Error("Expected Step");
    expect(block.get("altText")).toBe(label);
    return step.altText;
  }
  function local(altText: string) {
    actor.edit({ type: "step", id: stepId, field: "altText" }, altText);
    actor.stopCapturing();
  }
  function server(altText: string, marked: boolean) {
    const clone = new Y.Doc();
    try {
      // Each command starts from the current durable bytes and mutates with a
      // remote origin, exactly like the existing annotation Save implementation.
      Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
      const vector = Y.encodeStateVector(doc);
      const target = (clone.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
      const annotations = target.get("annotations") as Y.Array<unknown>;
      clone.transact(() => {
        editDraftLabel(clone, { type: "step", id: stepId, field: "altText" }, altText, origin);
        if (annotations.length) annotations.delete(0, annotations.length);
        if (marked) annotations.insert(0, [mark]);
      }, origin);
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(clone, vector), origin);
    } finally { clone.destroy(); }
  }
  async function native(direction: "undo" | "redo") {
    await history.run(direction, async () => { throw new Error("Unexpected move"); });
    return value();
  }
  return {
    doc, actor, history, stepId, value, local, server, native,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); }
  };
}

test("semantic alt rewrite retains the unavailable native action until explicit Skip", async () => {
  const current = room();
  try {
    current.local("Own description");
    current.server("Reviewed description", true);
    current.server("Own description", false);
    expect(await current.native("undo")).toBe("Own description");
    expect(current.history.unavailable).toContain("remains in your history");
    expect(current.history.undo).toHaveLength(1);
    current.history.skip("undo");
    expect(current.history.undo).toHaveLength(0);
    expect(current.actor.manager.undoStack).toHaveLength(0);
  } finally { current.destroy(); }
});

test("marks-only Save/inverse leaves older native alt Undo and Redo intact", async () => {
  const current = room();
  try {
    current.local("Own description");
    current.server("Own description", true);
    current.server("Own description", false);
    expect(await current.native("undo")).toBe("Original description");
    expect(await current.native("redo")).toBe("Own description");
    expect(current.history.unavailable).toBe("");
  } finally { current.destroy(); }
});

test("a newer native alt group reverses safely, while rewritten older Undo and Redo remain unavailable", async () => {
  const current = room();
  try {
    current.local("Own description");
    current.server("Reviewed description", true);
    current.local("Later description");
    expect(await current.native("undo")).toBe("Reviewed description");
    current.server("Own description", false);
    expect(await current.native("undo")).toBe("Own description");
    expect(current.history.unavailable).not.toBe("");
    current.history.skip("undo");
    current.server("Reviewed description", true);
    expect(await current.native("redo")).toBe("Reviewed description");
    expect(current.history.unavailable).not.toBe("");
    expect(current.history.redo).toHaveLength(1);
  } finally { current.destroy(); }
});

/** Public relative positions independently verify the production run traversal. */
function altCharacters(doc: Y.Doc, stepId: string): Y.ID[] {
  const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
  const text = block.get("altText") as Y.Text;
  return Array.from({ length: text.length }, (_, index) => {
    const id = Y.createRelativePositionFromTypeIndex(text, index).item;
    if (!id) throw new Error("Expected visible character ID");
    return id;
  });
}

function causalAltAvailable(doc: Y.Doc, stepId: string, expected: Y.ID[]) {
  const actual = altCharacters(doc, stepId);
  let position = 0;
  for (const original of expected) {
    let id = original;
    const seen = new Set<string>();
    while (true) {
      const key = `${id.client}:${id.clock}`;
      if (seen.has(key)) return false;
      seen.add(key);
      const item = Y.getItem(doc.store, id);
      if (!(item instanceof Y.Item)) return false;
      const offset = id.clock - item.id.clock;
      if (item.redone) {
        id = Y.createID(item.redone.client, item.redone.clock + offset);
        continue;
      }
      if (item.deleted) return false;
      break;
    }
    while (position < actual.length && !Y.compareIDs(actual[position]!, id)) position++;
    if (position === actual.length) return false;
    position++;
  }
  return true;
}

test("semantic character rewrite blocks only the retained native alt entry despite equal inverse text", () => {
  const current = room();
  try {
    current.local("Own description");
    const boundary = altCharacters(current.doc, current.stepId);
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    current.server("Reviewed description", true);
    current.server("Own description", false);
    expect(current.value()).toBe("Own description");
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(false);
    expect(current.history.undo).toHaveLength(1);
    expect(current.actor.manager.undoStack).toHaveLength(1);
  } finally { current.destroy(); }
});

test("marks-only Save/inverse retains causality and repeated native resurrection remains usable", async () => {
  const current = room();
  try {
    current.local("Own description");
    const boundary = altCharacters(current.doc, current.stepId);
    current.server("Own description", true);
    current.server("Own description", false);
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    current.local("Other description");
    expect(await current.native("undo")).toBe("Own description");
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    expect(await current.native("redo")).toBe("Other description");
    expect(await current.native("undo")).toBe("Own description");
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    expect(await current.native("undo")).toBe("Original description");
  } finally { current.destroy(); }
});

test("deletion-only native alt history detects rewritten surrounding characters", async () => {
  const current = room();
  try {
    current.local("Original description");
    current.local("Original descripton");
    const boundary = altCharacters(current.doc, current.stepId);
    const native = current.actor.manager.undoStack.at(-1)!;
    expect(native.insertions.clients.size).toBe(0);
    current.server("Reviewed description", true);
    current.server("Original descripton", false);
    expect(current.value()).toBe("Original descripton");
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(false);
    expect(await current.native("undo")).toBe("Original descripton");
    expect(current.history.unavailable).not.toBe("");
  } finally { current.destroy(); }
});

test("annotation alt rewrite does not invalidate an unrelated native title group", async () => {
  const current = room();
  try {
    current.actor.edit({ type: "draft", field: "title" }, "My title");
    current.actor.stopCapturing();
    current.server("Reviewed description", true);
    expect(await current.native("undo")).toBe("Reviewed description");
    expect(decodeDraft(Y.encodeStateAsUpdate(current.doc)).title).toBe("Guide");
    expect(current.history.unavailable).toBe("");
  } finally { current.destroy(); }
});

test("peer append remains visible while native Undo reverses only its own alt change", async () => {
  const current = room();
  try {
    current.local("Own description");
    const boundary = altCharacters(current.doc, current.stepId);
    current.server("Own description · peer note", false);
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    expect(await current.native("undo")).toBe("Original description · peer note");
    expect(await current.native("redo")).toBe("Own description · peer note");
  } finally { current.destroy(); }
});

test("a grouped alt update refreshes its boundary and native inverse needs its new boundary", async () => {
  const current = room();
  try {
    const path = { type: "step" as const, id: current.stepId, field: "altText" as const };
    current.actor.edit(path, "Own description");
    const first = altCharacters(current.doc, current.stepId);
    current.actor.edit(path, "Other description");
    current.actor.stopCapturing();
    expect(current.history.undo).toHaveLength(1);
    const updated = altCharacters(current.doc, current.stepId);
    expect(causalAltAvailable(current.doc, current.stepId, first)).toBe(false);
    expect(causalAltAvailable(current.doc, current.stepId, updated)).toBe(true);
    current.server("Other description", true);
    expect(await current.native("undo")).toBe("Original description");
    const inverse = altCharacters(current.doc, current.stepId);
    expect(causalAltAvailable(current.doc, current.stepId, inverse)).toBe(true);
    current.server("Reviewed description", true);
    current.server("Original description", false);
    expect(current.value()).toBe("Original description");
    expect(causalAltAvailable(current.doc, current.stepId, inverse)).toBe(false);
    expect(current.history.redo).toHaveLength(1);
    expect(await current.native("redo")).toBe("Original description");
    expect(current.history.unavailable).not.toBe("");
  } finally { current.destroy(); }
});

test("all-character deletion on Decorative image remains reversible after returning to empty", async () => {
  const current = room();
  try {
    const block = (current.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(current.stepId)!;
    current.doc.transact(() => block.set("decorative", true), {});
    current.local("");
    const boundary = altCharacters(current.doc, current.stepId);
    expect(boundary).toHaveLength(0);
    current.server("Reviewed description", true);
    current.server("", false);
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    expect(await current.native("undo")).toBe("Original description");
    expect(await current.native("redo")).toBe("");
  } finally { current.destroy(); }
});

test("empty native boundary allows peer text while restoring only its own deletion", async () => {
  const current = room();
  try {
    const block = (current.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(current.stepId)!;
    current.doc.transact(() => block.set("decorative", true), {});
    current.local("");
    const boundary = altCharacters(current.doc, current.stepId);
    current.server("Peer note", false);
    expect(causalAltAvailable(current.doc, current.stepId, boundary)).toBe(true);
    expect(await current.native("undo")).toBe("Original descriptionPeer note");
    expect(await current.native("redo")).toBe("Peer note");
    expect(current.history.unavailable).toBe("");
  } finally { current.destroy(); }
});

test("annotation Saves share chronology, dedupe original receipts, and keep latest own inverse guards", async () => {
  const current = room();
  const original = { annotations: [], altText: "Original description", decorative: false };
  const first = { ...original, altText: "First description" };
  const second = { ...original, altText: "Second description" };
  const receipt = (id: string, revision: number, before: typeof original, after: typeof original) => ({
    operationId: id, stepId: current.stepId, assetId: createId(), generation: 1, revision,
    stateDigest: "a".repeat(64), createdAt: "2026-10-02T00:00:00Z", changed: true,
    history: { before, after },
  });
  try {
    const a = receipt(crypto.randomUUID(), 2, original, first);
    const b = receipt(crypto.randomUUID(), 3, first, second);
    current.server(first.altText, false);
    current.history.confirmAnnotation(a);
    current.history.confirmAnnotation(a);
    current.server(second.altText, false);
    current.history.confirmAnnotation(b);
    expect(current.history.undo).toHaveLength(2);
    const calls: { source: string; latest: string; direction: string }[] = [];
    const inverses = Array.from({ length: 4 }, () => crypto.randomUUID());
    const run = async (direction: "undo" | "redo") => current.history.run(direction,
      async () => { throw new Error("Unexpected move"); }, undefined, undefined, undefined,
      async (entry, direction, latest) => {
        calls.push({ source: entry.sourceOperationId, latest, direction });
        const fields = direction === "undo" ? entry.history!.before : entry.history!.after;
        current.server(fields.altText, fields.annotations.length > 0);
        return { ...entry, action: direction, operationId: inverses[calls.length - 1]!, createdAt: a.createdAt };
      });
    await run("undo"); expect(current.value()).toBe(first.altText);
    await run("undo"); expect(current.value()).toBe(original.altText);
    await run("redo"); expect(current.value()).toBe(first.altText);
    await run("redo"); expect(current.value()).toBe(second.altText);
    expect(calls).toEqual([
      { source: b.operationId, latest: b.operationId, direction: "undo" },
      { source: a.operationId, latest: inverses[0]!, direction: "undo" },
      { source: a.operationId, latest: inverses[1]!, direction: "redo" },
      { source: b.operationId, latest: inverses[2]!, direction: "redo" },
    ]);
    current.history.confirmAnnotation(a);
    expect(current.history.undo).toHaveLength(2);
  } finally { current.destroy(); }
});

test("annotation history ignores noops and fences late evicted receipts while retaining rejected actions", async () => {
  const current = room();
  try {
    const baseline = { annotations: [], altText: "Original description", decorative: false };
    const operation = (revision: number) => ({
      operationId: crypto.randomUUID(), stepId: current.stepId, assetId: createId(),
      generation: 1, revision, createdAt: "2026-10-02T00:00:00Z", stateDigest: "a".repeat(64),
      changed: true, history: { before: baseline, after: { ...baseline, altText: `Description ${revision}` } },
    });
    const first = operation(2);
    current.history.confirmAnnotation({ ...first, changed: false, history: null });
    expect(current.history.undo).toHaveLength(0);
    current.history.confirmAnnotation(first);
    for (let revision = 3; revision < 105; revision++) current.history.confirmAnnotation(operation(revision));
    expect(current.history.undo).toHaveLength(100);
    current.history.confirmAnnotation(first);
    expect(current.history.undo).toHaveLength(100);
    await expect(current.history.run("undo", async () => { throw new Error(); }, undefined, undefined, undefined,
      async () => { throw new Error("Another editor changed this Step."); })).rejects.toThrow("Another editor");
    expect(current.history.undo).toHaveLength(100);
    expect(current.history.unavailable).toContain("explicitly skip");
    current.history.skip("undo");
    expect(current.history.undo).toHaveLength(99);
  } finally { current.destroy(); }
});
