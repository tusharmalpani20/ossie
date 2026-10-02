import { test, expect } from "bun:test";
import * as Y from "yjs";
import {
  ActorDraftUndo,
  buildBlankDraft,
  createDocumentText,
  createId,
  decodeDraft,
  getDocumentBody,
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
import { documentBodyExtensions } from "./document-body-schema";
import { DraftSessionHistory } from "./draft-session-history";

const schema = getSchema(documentBodyExtensions());
function bodyView(fragment: Y.XmlFragment) {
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
  return {
    insert(text: string, position: number) {
      state = state.apply(state.tr.insertText(text, position));
      binding._prosemirrorChanged(state.doc);
    },
    destroy: () => binding.destroy(),
  };
}

test("first author's native body Undo retains prose appended by a peer in the same new XmlText", async () => {
  const a = new Y.Doc(),
    b = new Y.Doc();
  Y.applyUpdate(a, buildBlankDraft("document", "Guide", "").state);
  const actor = new ActorDraftUndo(a);
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const history = new DraftSessionHistory(actor, () => {});
  let ownView: ReturnType<typeof bodyView> | null = null,
    peerView: ReturnType<typeof bodyView> | null = null;
  try {
    let draft = decodeDraft(Y.encodeStateAsUpdate(a));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id,
      id = createId(),
      neighbor = createId();
    createDocumentText(
      a,
      id,
      { sectionId, previousBlockId: null, nextBlockId: null },
      {},
    );
    createDocumentText(
      a,
      neighbor,
      { sectionId, previousBlockId: id, nextBlockId: null },
      {},
    );
    const fragment = getDocumentBody(a, id);
    ownView = bodyView(fragment);
    ownView.insert("Own prose ", 1);
    actor.stopCapturing();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    peerView = bodyView(getDocumentBody(b, id));
    peerView.insert("Peer prose", 11);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b), {});
    const body = () =>
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent;
    expect(body()).toBe("Own prose Peer prose");
    draft = decodeDraft(Y.encodeStateAsUpdate(a));
    if (draft.kind !== "document") throw new Error();
    const before = documentBlockPlacement(draft, id),
      after = { sectionId, previousBlockId: neighbor, nextBlockId: null };
    moveDocumentBlock(
      a,
      { blockId: id, source: before, destination: after },
      {},
    );
    history.confirmMove({
      operationId: "own-move",
      blockId: id,
      before,
      after,
      generation: 1,
      revision: 4,
    });
    const move = async (
      entry: Parameters<Parameters<typeof history.run>[1]>[0],
      direction: "undo" | "redo",
    ) => {
      moveDocumentBlock(
        a,
        {
          blockId: id,
          source: direction === "undo" ? entry.after : entry.before,
          destination: direction === "undo" ? entry.before : entry.after,
        },
        {},
      );
      return { ...entry, operationId: `${direction}-move` };
    };
    await history.run("undo", move);
    expect(body()).toBe("Own prose Peer prose");
    await history.run("undo", move);
    expect(body()).toBe("Peer prose");
    expect(history.unavailable).toBe("");
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a), {});
    expect(
      yXmlFragmentToProseMirrorRootNode(getDocumentBody(b, id), schema)
        .textContent,
    ).toBe("Peer prose");
    await history.run("redo", move);
    expect(body()).toBe("Own prose Peer prose");
    await history.run("redo", move);
    expect(body()).toBe("Own prose Peer prose");
    expect(getDocumentBody(a, id)).toBe(fragment);
  } finally {
    ownView?.destroy();
    peerView?.destroy();
    history.destroy();
    actor.destroy();
    a.destroy();
    b.destroy();
  }
});
