import { expect, test } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  decodeDraft,
  createId,
  createDocumentText,
  insertDocumentText,
  removeDocumentText,
  restoreDocumentText,
  getDocumentBody,
  documentBlockPlacement,
  moveDocumentBlock,
  type DocumentDraft,
  type DocumentBlockPlacement,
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
import {
  DraftSessionHistory,
  type MoveHistory,
  type TextHistory,
} from "./draft-session-history";

function read(doc: Y.Doc): DocumentDraft {
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  return draft;
}

test("repeated own block moves use their latest move guard across native body and Text lifecycle Undo/Redo; peer receipts remain unadopted", async () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const origin = {},
    sectionId = read(doc).sections[0]!.id;
  const a = insertDocumentText(doc, { sectionId, beforeBlockId: null }, origin);
  const b = insertDocumentText(doc, { sectionId, beforeBlockId: null }, origin);
  const id = createId(),
    placement: DocumentBlockPlacement = {
      sectionId,
      previousBlockId: null,
      nextBlockId: a,
    };
  createDocumentText(doc, id, placement, origin);
  const actor = new ActorDraftUndo(doc);
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const history = new DraftSessionHistory(actor, () => {}),
    fragment = getDocumentBody(doc, id);
  const schema = getSchema(documentBodyExtensions());
  let latestMove = "",
    latestStructure = "create",
    serial = 0;
  const forward = (destination: typeof placement) => {
    const source = documentBlockPlacement(read(doc), id);
    moveDocumentBlock(doc, { blockId: id, source, destination }, origin);
    latestMove = latestStructure = `move-${++serial}`;
    return {
      operationId: latestMove,
      blockId: id,
      before: source,
      after: destination,
      generation: 1,
      revision: serial,
    };
  };
  const guards: string[] = [];
  const move = async (
    entry: MoveHistory,
    direction: "undo" | "redo",
    latest?: string,
  ) => {
    expect(latest).toBe(latestMove);
    guards.push(latest!);
    const source = direction === "undo" ? entry.after : entry.before;
    expect(documentBlockPlacement(read(doc), id)).toEqual(source);
    const receipt = forward(direction === "undo" ? entry.before : entry.after);
    return receipt;
  };
  const lifecycle = async (
    entry: TextHistory,
    direction: "undo" | "redo",
    latest: string,
  ) => {
    expect(latest).toBe(latestStructure);
    if (direction === "undo")
      removeDocumentText(doc, id, entry.placement, origin);
    else restoreDocumentText(doc, id, entry.placement, origin);
    latestStructure = direction === "undo" ? "remove" : "restore";
    return {
      ...entry,
      operationId: latestStructure,
      action: direction === "undo" ? ("remove" as const) : ("restore" as const),
    };
  };
  try {
    history.confirmText({
      operationId: "create",
      action: "create",
      blockId: id,
      placement,
      bodyDigest: "empty",
      generation: 1,
      revision: 1,
    });
    history.confirmMove(
      forward({ sectionId, previousBlockId: a, nextBlockId: b }),
    );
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
    history.confirmMove(
      forward({ sectionId, previousBlockId: b, nextBlockId: null }),
    );
    await history.run("undo", move, lifecycle);
    await history.run("undo", move, lifecycle);
    expect(
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent,
    ).toBe("");
    await history.run("undo", move, lifecycle);
    expect(read(doc).sections[0]!.blocks.map((block) => block.id)).toEqual([
      id,
      a,
      b,
    ]);
    await history.run("undo", move, lifecycle);
    expect(read(doc).sections[0]!.blocks.map((block) => block.id)).toEqual([
      a,
      b,
    ]);
    await history.run("redo", move, lifecycle);
    expect(getDocumentBody(doc, id)).toBe(fragment);
    await history.run("redo", move, lifecycle);
    await history.run("redo", move, lifecycle);
    expect(
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent,
    ).toBe("Own body");
    await history.run("redo", move, lifecycle);
    expect(guards).toEqual(["move-2", "move-3", "move-4", "move-5"]);
    expect(read(doc).sections[0]!.blocks.map((block) => block.id)).toEqual([
      a,
      b,
      id,
    ]);
    expect(history.unavailable).toBe("");
    // A peer moves away and back. Exact placement matches, but the actor must
    // still submit its own receipt, never silently adopt the peer's latest UUID.
    const own = latestMove,
      beforePeer = documentBlockPlacement(read(doc), id);
    moveDocumentBlock(
      doc,
      { blockId: id, source: beforePeer, destination: placement },
      origin,
    );
    moveDocumentBlock(
      doc,
      { blockId: id, source: placement, destination: beforePeer },
      origin,
    );
    const bytes = Y.encodeStateAsUpdate(doc),
      count = history.undo.length;
    await expect(
      history.run(
        "undo",
        async (_entry, _direction, latest?: string) => {
          expect(latest).toBe(own);
          throw new Error("Peer changed this block");
        },
        lifecycle,
      ),
    ).rejects.toThrow("Peer changed");
    expect(history.undo.length).toBe(count);
    expect(history.redo.length).toBe(0);
    expect(history.unavailable).toContain("remains in history");
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    expect(getDocumentBody(doc, id)).toBe(fragment);
    history.skip("undo");
    expect(history.undo.length).toBe(count - 1);
  } finally {
    history.destroy();
    actor.destroy();
    doc.destroy();
  }
});
