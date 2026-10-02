import { expect, test } from "bun:test";
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  prosemirrorJSONToYXmlFragment,
  ySyncPlugin,
  ySyncPluginKey,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import {
  ActorDraftUndo,
  buildBlankDraft,
  decodeDraft,
  getDocumentBody,
  insertDocumentText,
} from "@ossie/shared";
import { documentBodyExtensions, safeBodyLink } from "./document-body-schema";
import { borrowedBodyUndo } from "./document-body-undo";

const schema = getSchema(documentBodyExtensions());
function room() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Document fixture required");
  const actor = new ActorDraftUndo(doc);
  actor.manager.addTrackedOrigin(ySyncPluginKey);
  const id = insertDocumentText(
    doc,
    { sectionId: draft.sections[0]!.id, beforeBlockId: null },
    actor.origin,
  );
  actor.stopCapturing();
  return { doc, actor, fragment: getDocumentBody(doc, id) };
}
test("native minimal rich schema produces canonical permitted headings, marks, breaks, lists and links", () => {
  const { doc, actor, fragment } = room();
  try {
    const body = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Check the source" }],
        },
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Read ",
              marks: [{ type: "bold" }, { type: "italic" }],
            },
            { type: "hardBreak" },
            {
              type: "text",
              text: "the article",
              marks: [
                {
                  type: "link",
                  attrs: { href: "https://example.test/article" },
                },
              ],
            },
          ],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Find the author" }],
                },
              ],
            },
          ],
        },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Compare references" }],
                },
              ],
            },
          ],
        },
      ],
    };
    prosemirrorJSONToYXmlFragment(schema, body, fragment);
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error("Document expected");
    const block = draft.sections[0]!.blocks[0]!;
    if (block.type === "header" || block.type === "divider" || block.type === "gif") throw new Error("Body block expected");
    const canonical = block.body;
    expect<unknown>(canonical.content[0]).toEqual(body.content[0]);
    expect<unknown>(canonical.content[2]).toEqual(body.content[2]);
    expect<unknown>(canonical.content[3]).toEqual(body.content[3]);
    const paragraph = canonical.content[1];
    if (paragraph?.type !== "paragraph") throw new Error("Paragraph expected");
    expect(paragraph.content[1]).toEqual({ type: "hardBreak" });
    expect(paragraph.content[2]).toEqual({
      type: "text",
      text: "the article",
      marks: [
        {
          type: "link",
          attrs: {
            href: "https://example.test/article",
            target: "_blank",
            rel: "noopener noreferrer nofollow",
            class: null,
            title: null,
          },
        },
      ],
    });
    expect(schema.nodes.heading!.create().attrs.level).toBe(2);
    expect(schema.nodes.orderedList!.create().attrs.type).toBeNull();
    for (const unsafe of [
      "javascript:alert(1)",
      "/relative",
      "https://example.test/\u0000",
      "https://example.test/\ud800",
      "https:\\example.test",
    ])
      expect(safeBodyLink(unsafe)).toBe(false);
  } finally {
    actor.destroy();
    doc.destroy();
  }
});

test("real sync binding edits share actor Undo across repeated borrowed view disposal", () => {
  const { doc, actor, fragment } = room();
  try {
    for (let index = 1; index <= 3; index++) {
      const sync = ySyncPlugin(fragment),
        undo = borrowedBodyUndo(actor.manager);
      let state = EditorState.create({
        schema,
        doc: yXmlFragmentToProseMirrorRootNode(fragment, schema),
        plugins: [sync, undo],
      });
      const view = {
        get state() {
          return state;
        },
        hasFocus: () => false,
        dispatch(transaction: Parameters<EditorState["apply"]>[0]) {
          state = state.apply(transaction);
        },
      } as unknown as EditorView;
      const binding = ySyncPluginKey.getState(state).binding;
      binding.initView(view);
      const borrowed = undo.spec.view!(view);
      const next = state.tr.insertText(`Edit ${index}. `, 1);
      state = state.apply(next);
      binding._prosemirrorChanged(state.doc);
      expect(actor.manager.undoStack.length).toBe(index + 1);
      actor.stopCapturing();
      borrowed.destroy?.();
      binding.destroy();
      for (const entry of actor.manager.undoStack)
        expect(entry.meta.has(binding)).toBe(false);
      expect(decodeDraft(Y.encodeStateAsUpdate(doc)).kind).toBe("document");
    }
    actor.edit({ type: "draft", field: "summary" }, "Local summary");
    actor.stopCapturing();
    expect(actor.manager.undoStack.length).toBe(5);
    actor.undo();
    expect(decodeDraft(Y.encodeStateAsUpdate(doc)).summary).toBe("");
    actor.undo();
    expect(
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent,
    ).toBe("Edit 2. Edit 1. ");
    actor.redo();
    expect(
      yXmlFragmentToProseMirrorRootNode(fragment, schema).textContent,
    ).toBe("Edit 3. Edit 2. Edit 1. ");
  } finally {
    actor.destroy();
    doc.destroy();
  }
});
