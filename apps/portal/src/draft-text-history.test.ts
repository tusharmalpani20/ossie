import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  decodeDraft,
  insertDocumentText,
  createDocumentText,
  removeDocumentText,
  restoreDocumentText,
  createId,
  getDocumentBody,
  documentBlockPlacement,
  moveDocumentBlock,
} from "@ossie/shared";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  ySyncPlugin,
  ySyncPluginKey,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import { documentBodyExtensions } from "./document-body-schema";
import { DraftSessionHistory } from "./draft-session-history";

test("a peer's prose and away/back move cannot replace the retained own insertion guard", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  try {
    let draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id,
      neighbor = insertDocumentText(
        doc,
        { sectionId, beforeBlockId: null },
        {},
      );
    const id = createId(),
      placement = { sectionId, previousBlockId: null, nextBlockId: neighbor };
    createDocumentText(doc, id, placement, {});
    history.confirmText({
      operationId: "own-create",
      action: "create",
      blockId: id,
      placement,
      bodyDigest: "original",
      generation: 1,
      revision: 2,
    });
    const fragment = getDocumentBody(doc, id),
      paragraph = fragment.get(0) as Y.XmlElement;
    doc.transact(() => {
      const text = new Y.XmlText();
      paragraph.insert(0, [text]);
      text.insert(0, "Peer's work");
    }, {});
    const away = { sectionId, previousBlockId: neighbor, nextBlockId: null };
    moveDocumentBlock(
      doc,
      { blockId: id, source: placement, destination: away },
      {},
    );
    moveDocumentBlock(
      doc,
      { blockId: id, source: away, destination: placement },
      {},
    );
    const before = Y.encodeStateAsUpdate(doc);
    const move = async () => {
      throw new Error("Unexpected move");
    };
    await expect(
      history.run("undo", move, async (_entry, _direction, latest) => {
        expect(latest).toBe("own-create");
        throw new Error("Peer changed this Text");
      }),
    ).rejects.toThrow("Peer changed");
    expect(history.undo.length).toBe(1);
    expect(history.redo.length).toBe(0);
    expect(history.unavailable).toContain("remains in history");
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    expect(getDocumentBody(doc, id)).toBe(fragment);
    history.skip("undo");
    expect(history.undo.length).toBe(0);
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("native Undo corrects an oversized active body but refuses a retained inactive-body edit", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc),
    history = new DraftSessionHistory(actor, () => {});
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const id = createId(),
      placement = {
        sectionId: draft.sections[0]!.id,
        previousBlockId: null,
        nextBlockId: null,
      };
    createDocumentText(doc, id, placement, {});
    const paragraph = getDocumentBody(doc, id).get(0) as Y.XmlElement;
    doc.transact(() => {
      const text = new Y.XmlText();
      paragraph.insert(0, [text]);
      text.insert(0, "x".repeat(100001));
    }, actor.origin);
    actor.stopCapturing();
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    const move = async () => {
      throw new Error("Unexpected move");
    };
    await history.run("undo", move);
    expect(history.unavailable).toBe("");
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).title).toBe("Guide");
    doc.transact(() => {
      const text = new Y.XmlText();
      paragraph.insert(0, [text]);
      text.insert(0, "Own body");
    }, actor.origin);
    actor.stopCapturing();
    removeDocumentText(doc, id, placement, {});
    const before = Y.encodeStateAsUpdate(doc);
    await history.run("undo", move);
    expect(history.unavailable).toContain("cannot be applied");
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    expect(history.undo.length).toBe(1);
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});

test("semantic Text creation survives own move/inverse and restores the original rich body fragment for native Redo", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(doc);
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const history = new DraftSessionHistory(actor, () => {});
  try {
    let draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id,
      origin = {};
    const neighbor = insertDocumentText(
      doc,
      { sectionId, beforeBlockId: null },
      origin,
    );
    const id = createId();
    createDocumentText(
      doc,
      id,
      { sectionId, previousBlockId: null, nextBlockId: neighbor },
      origin,
    );
    draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const placement = documentBlockPlacement(draft, id),
      fragment = getDocumentBody(doc, id);
    history.confirmText({
      operationId: "create",
      action: "create",
      blockId: id,
      placement,
      bodyDigest: "original",
      generation: 1,
      revision: 2,
    });
    const schema = getSchema(documentBodyExtensions());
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
    state = state.apply(state.tr.insertText("Own body", 1));
    binding._prosemirrorChanged(state.doc);
    actor.stopCapturing();
    binding.destroy();
    const after = { sectionId, previousBlockId: neighbor, nextBlockId: null };
    moveDocumentBlock(
      doc,
      { blockId: id, source: placement, destination: after },
      origin,
    );
    history.confirmMove({
      operationId: "move",
      blockId: id,
      before: placement,
      after,
      generation: 1,
      revision: 4,
    });
    const move = async (
      entry: Parameters<Parameters<typeof history.run>[1]>[0],
      direction: "undo" | "redo",
    ) => {
      moveDocumentBlock(
        doc,
        {
          blockId: id,
          source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after,
        },
        origin,
      );
      return { ...entry, operationId: `${direction}-move` };
    };
    const lifecycle = async (
      entry: {
        blockId: string;
        placement: typeof placement;
        operationId: string;
        bodyDigest: string;
        generation: number;
        revision: number;
      },
      direction: "undo" | "redo",
      latest: string,
    ) => {
      expect(latest).toBe(direction === "undo" ? "undo-move" : "remove");
      if (direction === "undo")
        removeDocumentText(doc, id, entry.placement, origin);
      else restoreDocumentText(doc, id, entry.placement, origin);
      return {
        ...entry,
        action:
          direction === "undo" ? ("remove" as const) : ("restore" as const),
        operationId: direction === "undo" ? "remove" : "restore",
      };
    };
    await history.run("undo", move, lifecycle);
    await history.run("undo", move, lifecycle);
    await history.run("undo", move, lifecycle);
    draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks.map((block) => block.id)).toEqual([
      neighbor,
    ]);
    await history.run("redo", move, lifecycle);
    expect(getDocumentBody(doc, id)).toBe(fragment);
    await history.run("redo", move, lifecycle);
    expect(
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent,
    ).toBe("Own body");
    await history.run("redo", move, lifecycle);
    draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks.map((block) => block.id)).toEqual([
      neighbor,
      id,
    ]);
    expect(history.unavailable).toBe("");
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});
