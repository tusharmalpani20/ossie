import { legacyParagraph } from './test-legacy-body';
import { expect, test } from "bun:test";
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { ySyncPlugin, ySyncPluginKey, yXmlFragmentToProseMirrorRootNode } from "@tiptap/y-tiptap";
import { ActorDraftUndo, buildCaptureDraft, createDemoTextNote, createId, decodeDraft, getDemoTextNoteBody, type DraftBody } from "@ossie/shared";
import { documentBodyExtensions } from "./document-body-schema";
import { borrowedBodyUndo } from "./document-body-undo";

const schema = getSchema(documentBodyExtensions());
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("demo", "Demo", "", [{assetId: createId(), width: 800, height: 600, instruction: "Guide", altText: "Screenshot", sourceUrl: null, click: {x: .5, y: .5}}]).state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "demo") throw Error("Demo required");
  const screen = draft.chapters[0]!.screens[0]!, id = createId();
  createDemoTextNote(doc, id, {title: "Review", rect: {x: .1, y: .2, width: .4, height: .3}}, {screenId: screen.id, previousOverlayId: screen.overlays[0]!.id, nextOverlayId: null}, {});
  const fragment = getDemoTextNoteBody(doc, id), actor = new ActorDraftUndo(doc);
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const note = () => {
    const current = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (current.kind !== "demo") throw Error("Demo required");
    const found = current.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === id);
    if (found?.type !== "text") throw Error("Note required");
    return found;
  };
  return {doc, id, fragment, actor, note, close: () => {actor.destroy(); doc.destroy();}};
}
function bind(fragment: Y.XmlFragment, actor: ActorDraftUndo) {
  const sync = ySyncPlugin(fragment), undo = borrowedBodyUndo(actor.manager);
  let state = EditorState.create({schema, doc: yXmlFragmentToProseMirrorRootNode(fragment, schema), plugins: [sync, undo]});
  // The real binding needs only this view interface; no DOM or replacement Undo behavior.
  const view = {get state() {return state;}, hasFocus: () => false, dispatch(transaction: Parameters<EditorState["apply"]>[0]) {state = state.apply(transaction);}} as unknown as EditorView;
  const binding = ySyncPluginKey.getState(state).binding;
  binding.initView(view);
  const borrowed = undo.spec.view!(view);
  return {
    edit(change: (current: EditorState) => ReturnType<EditorState["apply"]>["tr"]) {
      state = state.apply(change(state)); binding._prosemirrorChanged(state.doc); actor.stopCapturing();
    },
    close() {
      borrowed.destroy?.(); binding.destroy();
      for (const item of [...actor.manager.undoStack, ...actor.manager.redoStack]) expect(item.meta.has(binding)).toBe(false);
    },
  };
}

test("the existing PM schema writes canonical rich Note prose into its original XML fragment", () => {
  const f = fixture(), view = bind(f.fragment, f.actor);
  const expected: DraftBody = {type: "doc", content: [
    {type: "heading", attrs: {level: 2}, content: [{type: "text", text: "Before continuing"}]},
    {type: "paragraph", content: [{type: "text", text: "Read ", marks: [{type: "bold"}, {type: "italic"}]}, {type: "hardBreak"}, {type: "text", text: "the checklist", marks: [{type: "link", attrs: {href: "https://example.test/checklist", target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null}}]}]},
    {type: "bulletList", content: [{type: "listItem", content: [{type: "paragraph", content: [{type: "text", text: "Check the homepage"}]}]}]},
    {type: "orderedList", attrs: {start: 3}, content: [{type: "listItem", content: [{type: "paragraph", content: [{type: "text", text: "Leave feedback"}]}]}]},
  ]};
  try {
    const rich = schema.nodeFromJSON(expected);
    view.edit(state => state.tr.replaceWith(0, state.doc.content.size, rich.content));
    expect(f.note().body).toEqual(expected);
    expect(getDemoTextNoteBody(f.doc, f.id)).toBe(f.fragment);
    expect(f.note().title).toBe("Review");
    expect(f.note().rect).toEqual({x: .1, y: .2, width: .4, height: .3});
  } finally {view.close(); f.close();}
});

test("repeated borrowed Note binding disposal retains actor Undo and independent peer prose/formatting", () => {
  const f = fixture();
  const paragraph = legacyParagraph(f.fragment), original = new Y.XmlText();
  original.insert(0, "Original"); paragraph.insert(0, [original]);
  try {
    for (let index = 1; index <= 3; index++) {
      const view = bind(f.fragment, f.actor);
      try {view.edit(state => state.tr.insertText(`Edit ${index}. `, 1));}
      finally {view.close();}
      expect(f.actor.manager.undoStack).toHaveLength(index);
      expect(getDemoTextNoteBody(f.doc, f.id)).toBe(f.fragment);
    }
    const peer = new Y.Doc();
    try {
      Y.applyUpdate(peer, Y.encodeStateAsUpdate(f.doc));
      const peerText = (getDemoTextNoteBody(peer, f.id).get(0) as Y.XmlElement).get(0) as Y.XmlText;
      peerText.format(peerText.length - 8, 8, {bold: {}}); peerText.insert(peerText.length, " peer", {italic: {}});
      Y.applyUpdate(f.doc, Y.encodeStateAsUpdate(peer), {});
    } finally {peer.destroy();}
    f.actor.edit({type: "draft", field: "summary"}, "Own summary"); f.actor.stopCapturing();
    expect(f.actor.manager.undoStack).toHaveLength(4);
    f.actor.undo(); expect(decodeDraft(Y.encodeStateAsUpdate(f.doc)).summary).toBe("");
    f.actor.undo();
    expect(f.note().body).toEqual({type: "doc", content: [{type: "paragraph", content: [
      {type: "text", text: "Edit 2. Edit 1. "}, {type: "text", text: "Original", marks: [{type: "bold"}]}, {type: "text", text: " peer", marks: [{type: "italic"}]},
    ]}]});
    expect(getDemoTextNoteBody(f.doc, f.id)).toBe(f.fragment); expect(f.fragment.get(0)).toBe(paragraph); expect(paragraph.get(0)).toBe(original);
    f.actor.redo();
    expect(yXmlFragmentToProseMirrorRootNode(f.fragment, schema).textContent).toBe("Edit 3. Edit 2. Edit 1. Original peer");
    expect(f.note().body.content[0]).toMatchObject({content: [{text: "Edit 3. Edit 2. Edit 1. "}, {text: "Original", marks: [{type: "bold"}]}, {text: " peer", marks: [{type: "italic"}]}]});
  } finally {f.close();}
});
