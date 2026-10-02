import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from "./draft";
import { ActorDraftUndo, editDraftLabel, getDraftLabel } from "./draft-editing";

const title = { type: "draft", field: "title" } as const;
function pair() {
  const state = buildBlankDraft("document", "Workflow", "").state;
  const a = new Y.Doc(), b = new Y.Doc(); Y.applyUpdate(a, state); Y.applyUpdate(b, state);
  return { a, b };
}
test("narrow concurrent label changes merge and replay without replacing another actor's characters", () => {
  const { a, b } = pair();
  try {
    editDraftLabel(a, title, "My Workflow", {});
    editDraftLabel(b, title, "Workflow today", {});
    const left = Y.encodeStateAsUpdate(a), right = Y.encodeStateAsUpdate(b);
    Y.applyUpdate(a, right); Y.applyUpdate(b, left); Y.applyUpdate(a, right);
    expect(getDraftLabel(a, title).toString()).toBe("My Workflow today");
    expect(decodeDraft(Y.encodeStateAsUpdate(b)).title).toBe("My Workflow today");
    expect(editDraftLabel(a, title, "My Workflow today", {})).toBe(false);
  } finally { a.destroy(); b.destroy(); }
});

test("actor Undo groups typing, separates fields, and never undoes a remote actor", () => {
  const { a, b } = pair(), undo = new ActorDraftUndo(a);
  try {
    undo.edit(title, "My Workflow"); undo.edit(title, "Our Workflow");
    expect(undo.manager.undoStack.length).toBe(1);
    editDraftLabel(b, title, "Workflow today", {});
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b), {});
    undo.undo(); expect(getDraftLabel(a, title).toString()).toBe("Workflow today");
    undo.redo(); expect(getDraftLabel(a, title).toString()).toBe("Our Workflow today");
    undo.edit({ type: "draft", field: "summary" }, "Summary");
    expect(undo.manager.undoStack.length).toBe(2);
    undo.undo(); expect(getDraftLabel(a, { type: "draft", field: "summary" }).toString()).toBe("");
    expect(getDraftLabel(a, title).toString()).toBe("Our Workflow today");
  } finally { undo.destroy(); a.destroy(); b.destroy(); }
});

test("rolling 100-action Undo releases evicted retention while overlapping retained deletions remain usable", () => {
  const { a, b } = pair(), undo = new ActorDraftUndo(a);
  try {
    undo.edit(title, "First"); undo.stopCapturing();
    const oldest = undo.manager.undoStack[0]!;
    const initialItems: Y.Item[] = [];
    a.transact(transaction => Y.iterateDeletedStructs(transaction, oldest.deletions, item => { if (item instanceof Y.Item) initialItems.push(item); }));
    expect(initialItems.some(item => item.keep)).toBe(true);
    // A retained group can refer to the same deletion (e.g. merged history).
    undo.edit(title, "Second"); undo.stopCapturing();
    const overlap = undo.manager.undoStack[1]!;
    overlap.deletions = oldest.deletions;
    for (let i = 0; i < 99; i++) { undo.edit(title, `Action ${i}`); undo.stopCapturing(); }
    expect(undo.manager.undoStack.length).toBe(100);
    expect(initialItems.some(item => item.keep)).toBe(true);
    undo.edit(title, "Last"); undo.stopCapturing();
    expect(undo.manager.undoStack.length).toBe(100);
    expect(initialItems.every(item => !item.keep)).toBe(true);
    expect(initialItems.every(item => item.content instanceof Y.ContentDeleted)).toBe(true);
    for (let i = 0; i < 100; i++) undo.undo();
    expect(undo.manager.undoStack.length).toBe(0);
    expect(undo.manager.redoStack.length).toBeLessThanOrEqual(100);
    for (let i = 0; i < 100; i++) undo.redo();
    expect(getDraftLabel(a, title).toString()).toBe("Last");
    expect(undo.manager.undoStack.length).toBeLessThanOrEqual(100);
  } finally { undo.destroy(); a.destroy(); b.destroy(); }
});
test("label editing validates strict paths, native IDs, label bounds and complete surrogate pairs", () => {
  const { a, b } = pair();
  try {
    for (const value of ["", "   ", "x".repeat(256), "bad\0text", "\uD800"]) expect(() => editDraftLabel(a, title, value, {})).toThrow();
    expect(() => getDraftLabel(a, { type: "section", id: "Z".repeat(26), field: "title" })).toThrow();
    expect(() => getDraftLabel(a, { type: "draft", field: "body" } as never)).toThrow();
    expect(() => getDraftLabel(a, { type: "draft", field: "title", id: "extra" } as never)).toThrow();
    editDraftLabel(a, title, "A😀Z", {}); editDraftLabel(a, title, "A😁Z", {});
    expect(getDraftLabel(a, title).toString()).toBe("A😁Z");
    editDraftLabel(a, { type: "draft", field: "summary" }, "", {});
    expect(getDraftLabel(a, { type: "draft", field: "summary" }).toString()).toBe("");
  } finally { a.destroy(); b.destroy(); }
});
test("existing captured labels edit without touching bodies, images or guide destinations", () => {
  const assetId = "01K6DECKBR89TE8WT9PS38EVKN";
  for (const kind of ["document", "demo"] as const) {
    const doc = new Y.Doc(); Y.applyUpdate(doc, buildCaptureDraft(kind, "Workflow", "", [{ assetId, width: 800, height: 600, instruction: "Click button", altText: "Button", sourceUrl: null, click: { x: .5, y: .5 } }]).state);
    try {
      const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind === "document") {
        const section = draft.sections[0]!, step = section.blocks[0]!;
        editDraftLabel(doc, { type: "section", id: section.id, field: "title" }, "Section", {});
        editDraftLabel(doc, { type: "step", id: step.id, field: "altText" }, "Updated image", {});
      } else {
        const chapter = draft.chapters[0]!, screen = chapter.screens[0]!, guide = screen.overlays[0]!;
        editDraftLabel(doc, { type: "chapter", id: chapter.id, field: "title" }, "Chapter", {});
        editDraftLabel(doc, { type: "screen", id: screen.id, field: "title" }, "Screen", {});
        editDraftLabel(doc, { type: "guide", id: guide.id, field: "accessibleText" }, "Continue", {});
      }
      expect(decodeDraft(Y.encodeStateAsUpdate(doc)).kind).toBe(kind);
    } finally { doc.destroy(); }
  }
});

// Binding initialization/normalization must not become an actor's Undo step.
test("actor Undo excludes explicitly nonhistorical binding transactions", () => {
  const { a, b } = pair(), undo = new ActorDraftUndo(a);
  try {
    a.transact(transaction => {
      transaction.meta.set("addToHistory", false);
      getDraftLabel(a, title).insert(0, "Initialized ");
    }, undo.origin);
    expect(undo.manager.undoStack).toHaveLength(0);
    undo.edit(title, "Edited Initialized Workflow");
    undo.undo();
    expect(getDraftLabel(a, title).toString()).toBe("Initialized Workflow");
  } finally { undo.destroy(); a.destroy(); b.destroy(); }
});
