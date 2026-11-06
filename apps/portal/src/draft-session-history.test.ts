import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  buildCaptureDraft,
  createId,
  editDraftLabel,
  decodeDraft,
  insertDocumentText,
  moveDocumentBlock,
  documentBlockPlacement,
} from "@ossie/shared";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  ySyncPlugin,
  ySyncPluginKey,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import { getDocumentBody } from "@ossie/shared";
import { documentBodyExtensions } from "./document-body-schema";
import { formatMarkdown } from "./document-markdown-format";
import { DraftSessionHistory, type MoveHistory } from "./draft-session-history";

function room() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc);
  const history = new DraftSessionHistory(actor, () => {});
  return {
    doc,
    actor,
    history,
    destroy: () => {
      history.destroy();
      actor.destroy();
      doc.destroy();
    },
  };
}
const nativeOnly = async () => {
  throw new Error("Unexpected semantic action");
};
test("inserted native body groups remain applicable after nested parent Undo/Redo", async () => {
  const { doc, actor, history, destroy } = room();
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const id = insertDocumentText(
      doc,
      { sectionId: draft.sections[0]!.id, beforeBlockId: null },
      actor.origin,
    );
    actor.stopCapturing();
    const fragment = getDocumentBody(doc, id),
      schema = getSchema(documentBodyExtensions());
    let state = EditorState.create({
      schema,
      doc: yXmlFragmentToProseMirrorRootNode(fragment, schema),
      plugins: [ySyncPlugin(fragment)],
    });
    const view = {
      get state() {
        return state;
      },
      hasFocus: () => false,
      dispatch(tr: Parameters<EditorState["apply"]>[0]) {
        state = state.apply(tr);
      },
    } as unknown as EditorView;
    const binding = ySyncPluginKey.getState(state).binding;
    binding.initView(view);
    state = state.apply(state.tr.insertText("Original body", 1));
    binding._prosemirrorChanged(state.doc);
    actor.stopCapturing();
    // Markdown source has no rich-text marks. Exercise the actual toolbar's
    // source transformation so formatting remains a separate native Undo group.
    const format = formatMarkdown(state.doc.textContent, 0, 13, "bold");
    state = state.apply(state.tr.insertText(format.text, format.from + 1, format.to + 1));
    binding._prosemirrorChanged(state.doc);
    actor.stopCapturing();
    binding.destroy();
    const body = () => {
      const current = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (current.kind !== "document") throw new Error();
      const block = current.sections[0]!.blocks[0];
      if (block?.type === "header" || block?.type === "divider" || block?.type === "gif") throw new Error("Body block expected");
      return block;
    };
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "markdown", text: "Original body" });
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "markdown", text: "" });
    await history.run("undo", nativeOnly);
    expect(body()).toBeUndefined();
    await history.run("redo", nativeOnly);
    expect(body()?.id).toBe(id);
    await history.run("redo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "markdown", text: "Original body" });
    await history.run("redo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "markdown", text: "**Original body**" });
    await history.run("undo", nativeOnly);
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "markdown", text: "" });
    await history.run("undo", nativeOnly);
    expect(body()).toBeUndefined();
    expect(history.unavailable).toBe("");
  } finally {
    destroy();
  }
});
test("one chronology preserves native groups around a guarded move and does not pop a failed inverse", async () => {
  const { doc, actor, history, destroy } = room();
  try {
    actor.edit({ type: "draft", field: "title" }, "Before");
    actor.stopCapturing();
    const placement = {
      sectionId: "section",
      previousBlockId: null,
      nextBlockId: null,
    };
    history.confirmMove({
      operationId: "move-1",
      blockId: "block",
      before: placement,
      after: { ...placement, nextBlockId: "other" },
      revision: 3,
      generation: 1,
    });
    actor.edit({ type: "draft", field: "summary" }, "After");
    actor.stopCapturing();
    await history.run("undo", nativeOnly);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("");
    await expect(
      history.run("undo", async () => {
        throw new Error("Peer moved block");
      }),
    ).rejects.toThrow("Peer moved block");
    expect(history.undo.length).toBe(2);
    expect(history.redo.length).toBe(1);
    await history.run("undo", async (entry) => ({
      ...entry,
      operationId: "move-2",
    }));
    await history.run("undo", nativeOnly);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    await history.run("redo", nativeOnly);
    await history.run("redo", async (entry) => {
      expect(entry.operationId).toBe("move-2");
      return { ...entry, operationId: "move-3" };
    });
    await history.run("redo", nativeOnly);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("After");
    expect(history.undo.length).toBe(3);
  } finally {
    destroy();
  }
});
test("a moved Text insertion cannot corrupt order or silently undo an older label", async () => {
  const { doc, actor, history, destroy } = room();
  try {
    actor.edit({ type: "draft", field: "title" }, "Keep this label");
    actor.stopCapturing();
    let draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id;
    const first = insertDocumentText(
      doc,
      { sectionId, beforeBlockId: null },
      actor.origin,
    );
    actor.stopCapturing();
    const second = insertDocumentText(
      doc,
      { sectionId, beforeBlockId: null },
      {},
    );
    draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const before = documentBlockPlacement(draft, first),
      after = { sectionId, previousBlockId: second, nextBlockId: null };
    moveDocumentBlock(
      doc,
      { blockId: first, source: before, destination: after },
      {},
    );
    const bytes = Y.encodeStateAsUpdate(doc);
    await history.run("undo", nativeOnly);
    expect(history.unavailable).toContain("cannot be applied");
    expect(history.undo.length).toBe(2);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    history.skip("undo");
    await history.run("undo", nativeOnly);
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks.map((block) => block.id)).toEqual([
      second,
      first,
    ]);
  } finally {
    destroy();
  }
});
test("overlapping native edits survive repeated Undo/Redo; combined retention is 100 and new edits invalidate redo", async () => {
  const { doc, actor, history, destroy } = room();
  try {
    for (const value of ["AB", "AC", "AD"]) {
      actor.edit({ type: "draft", field: "summary" }, value);
      actor.stopCapturing();
    }
    await history.run("undo", nativeOnly);
    await history.run("redo", nativeOnly);
    for (let i = 0; i < 3; i++) await history.run("undo", nativeOnly);
    expect(history.unavailable).toBe("");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("");
    actor.edit({ type: "draft", field: "summary" }, "New");
    actor.stopCapturing();
    expect(history.redo.length).toBe(0);
    expect(actor.manager.redoStack.length).toBe(0);
    const placement = {
      sectionId: "section",
      previousBlockId: null,
      nextBlockId: null,
    };
    for (let i = 0; i < 105; i++) {
      if (i % 2)
        history.confirmMove({
          operationId: String(i),
          blockId: "block",
          before: placement,
          after: placement,
          revision: i,
          generation: 1,
        } satisfies MoveHistory);
      else {
        actor.edit({ type: "draft", field: "summary" }, String(i));
        actor.stopCapturing();
      }
    }
    expect(history.undo.length).toBe(100);
    expect(actor.manager.undoStack.length).toBe(50);
  } finally {
    destroy();
  }
});


function screenshotRoom(hiddenAlt: string) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Guide", "", [{
    assetId: createId(), width: 800, height: 600, instruction: "Open settings",
    altText: "Original image", sourceUrl: "https://example.test/settings", click: { x: .5, y: .5 },
  }]).state);
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  const [stepId, step] = [...blocks][0]!;
  const label = step.get("altText") as Y.Text;
  // A previously confirmed removal retains the same alt container, now hidden.
  doc.transact(() => {
    step.set("assetId", null);
    label.delete(0, label.length);
    label.insert(0, hiddenAlt);
  }, {});
  const actor = new ActorDraftUndo(doc);
  const history = new DraftSessionHistory(actor, () => {});
  const destination = createId();
  function attach() {
    const server = new Y.Doc();
    try {
      Y.applyUpdate(server, Y.encodeStateAsUpdate(doc));
      const vector = Y.encodeStateVector(doc);
      const target = (server.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)!;
      const origin = {};
      server.transact(() => {
        target.set("assetId", destination);
        editDraftLabel(server, { type: "step", id: stepId, field: "altText" }, label.toString(), origin);
      }, origin);
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(server, vector), {});
    } finally { server.destroy(); }
  }
  function current() {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error("Expected Document");
    const result = draft.sections[0]!.blocks[0]!;
    if (result.type !== "step") throw new Error("Expected Step");
    return result;
  }
  return { doc, actor, history, stepId, step, label, destination, attach, current,
    destroy() { history.destroy(); actor.destroy(); doc.destroy(); } };
}

test("native blank hidden-alt Undo after remote attachment is unavailable and skippable without changing the image", async () => {
  const room = screenshotRoom("");
  try {
    room.actor.edit({ type: "step", id: room.stepId, field: "altText" }, "Settings screenshot");
    room.actor.stopCapturing();
    room.attach();
    const bytes = Y.encodeStateAsUpdate(room.doc);
    const entry = room.history.undo[0];
    await room.history.run("undo", nativeOnly);
    expect(room.history.unavailable).toContain("cannot be applied");
    expect(room.history.undo).toHaveLength(1);
    expect(room.history.undo[0]).toBe(entry);
    expect(room.history.redo).toHaveLength(0);
    expect(Y.encodeStateAsUpdate(room.doc)).toEqual(bytes);
    expect(room.current()).toMatchObject({ assetId: room.destination, altText: "Settings screenshot" });
    room.history.skip("undo");
    expect(room.history.undo).toHaveLength(0);
    expect(room.actor.manager.undoStack).toHaveLength(0);
    expect(room.history.unavailable).toBe("");
    expect(Y.encodeStateAsUpdate(room.doc)).toEqual(bytes);
  } finally { room.destroy(); }
});

test("valid hidden-alt native Undo and Redo after remote attachment preserve the Step and image containers", async () => {
  const room = screenshotRoom("Earlier screenshot description");
  try {
    const body = room.step.get("body"), marks = room.step.get("annotations");
    const section = [...(room.doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).values()][0]!;
    const order = section.get("blockOrder");
    room.actor.edit({ type: "step", id: room.stepId, field: "altText" }, "Current screenshot description");
    room.actor.stopCapturing();
    room.attach();
    expect(room.history.undo).toHaveLength(1);
    await room.history.run("undo", nativeOnly);
    expect(room.current()).toMatchObject({ assetId: room.destination, altText: "Earlier screenshot description", sourceUrl: "https://example.test/settings", annotations: [] });
    expect(room.history.unavailable).toBe("");
    await room.history.run("redo", nativeOnly);
    expect(room.current()).toMatchObject({ assetId: room.destination, altText: "Current screenshot description" });
    expect(room.history.unavailable).toBe("");
    expect((room.doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(room.stepId)).toBe(room.step);
    expect(room.step.get("altText")).toBe(room.label);
    expect(room.step.get("body")).toBe(body);
    expect(room.step.get("annotations")).toBe(marks);
    expect(section.get("blockOrder")).toBe(order);
  } finally { room.destroy(); }
});
