import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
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
    state = state.apply(state.tr.addMark(1, 14, schema.marks.bold!.create()));
    binding._prosemirrorChanged(state.doc);
    actor.stopCapturing();
    binding.destroy();
    const body = () => {
      const current = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (current.kind !== "document") throw new Error();
      return current.sections[0]!.blocks[0];
    };
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "Original body" }],
    });
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "paragraph", content: [] });
    await history.run("undo", nativeOnly);
    expect(body()).toBeUndefined();
    await history.run("redo", nativeOnly);
    expect(body()?.id).toBe(id);
    await history.run("redo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({
      type: "paragraph",
      content: [{ type: "text", text: "Original body" }],
    });
    await history.run("redo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Original body", marks: [{ type: "bold" }] },
      ],
    });
    await history.run("undo", nativeOnly);
    await history.run("undo", nativeOnly);
    expect(body()?.body.content[0]).toEqual({ type: "paragraph", content: [] });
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
