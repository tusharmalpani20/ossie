import { expect, test } from "bun:test";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { getSchema } from "@tiptap/core";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import {
  absolutePositionToRelativePosition,
  createDecorations,
  prosemirrorJSONToYXmlFragment,
  ySyncPlugin,
  ySyncPluginKey,
  yXmlFragmentToProseMirrorRootNode,
} from "@tiptap/y-tiptap";
import {
  buildBlankDraft,
  decodeDraft,
  getDocumentBody,
  insertDocumentText,
} from "@ossie/shared";
import { documentBodyExtensions } from "./document-body-schema";
import {
  buildDocumentCaret,
  caretLabelOffset,
  caretColor,
  documentCaretPlugin,
  documentSelection,
  sameBodyCaret,
} from "./document-body-carets";

const schema = getSchema(documentBodyExtensions());
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Review", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Document expected");
  const anchor = { sectionId: draft.sections[0]!.id, beforeBlockId: null };
  const id = insertDocumentText(doc, anchor, {}),
    siblingId = insertDocumentText(doc, anchor, {});
  const fragment = getDocumentBody(doc, id),
    sibling = getDocumentBody(doc, siblingId);
  for (const body of [fragment, sibling])
    prosemirrorJSONToYXmlFragment(
      schema,
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Review the source" }],
          },
        ],
      },
      body,
    );
  const awareness = new Awareness(doc);
  return { doc, awareness, id, siblingId, fragment, sibling };
}
function boundState(fragment: Y.XmlFragment) {
  let state = EditorState.create({
    schema,
    doc: yXmlFragmentToProseMirrorRootNode(fragment, schema),
    plugins: [ySyncPlugin(fragment)],
  });
  let dispatches = 0,
    focused = false;
  const dom = new EventTarget();
  const view = {
    get state() {
      return state;
    },
    dom,
    docView: {},
    hasFocus: () => focused,
    dispatch(transaction: Parameters<EditorState["apply"]>[0]) {
      dispatches++;
      state = state.apply(transaction);
    },
  } as unknown as EditorView;
  const binding = ySyncPluginKey.getState(state).binding;
  binding.initView(view);
  binding._prosemirrorChanged(state.doc);
  return {
    get state() {
      return state;
    },
    view,
    focus(value: boolean) {
      focused = value;
    },
    get dispatches() {
      return dispatches;
    },
    binding,
  };
}
test("native caret conversion renders same-body ranges and rejects sibling/unresolved pointers", () => {
  const { doc, awareness, id, fragment, sibling } = fixture();
  const bound = boundState(fragment),
    other = boundState(sibling);
  try {
    const cursor = {
      anchor: absolutePositionToRelativePosition(
        2,
        fragment,
        bound.binding.mapping,
      ),
      head: absolutePositionToRelativePosition(
        8,
        fragment,
        bound.binding.mapping,
      ),
    };
    const remote = {
      field: `body:${id}`,
      user: { id: "other", name: "Maya", color: "#6C4DF6" },
      cursor,
    };
    const peer = (doc.clientID + 1) >>> 0;
    awareness.getStates().set(peer, remote);
    const filter = (own: number, candidate: number, state: unknown) =>
      sameBodyCaret(own, candidate, state, id, true);
    const decorations = () =>
      createDecorations(
        bound.state,
        awareness,
        filter,
        buildDocumentCaret,
        documentSelection,
      ).find();
    expect(decorations().length).toBe(2);
    expect(sameBodyCaret(doc.clientID, doc.clientID, remote, id, true)).toBe(
      false,
    );
    expect(sameBodyCaret(doc.clientID, peer, remote, id, false)).toBe(false);
    expect(
      sameBodyCaret(
        doc.clientID,
        peer,
        { ...remote, field: "body:another" },
        id,
        true,
      ),
    ).toBe(false);
    const siblingCursor = {
      anchor: absolutePositionToRelativePosition(
        2,
        sibling,
        other.binding.mapping,
      ),
      head: absolutePositionToRelativePosition(
        8,
        sibling,
        other.binding.mapping,
      ),
    };
    awareness.getStates().set(peer, { ...remote, cursor: siblingCursor });
    expect(decorations().length).toBe(0);
    awareness.getStates().set(peer, {
      ...remote,
      cursor: {
        anchor: {
          type: { client: peer, clock: 999999 },
          item: null,
          assoc: 0,
        },
        head: cursor.head,
      },
    });
    expect(decorations().length).toBe(0);
    expect(
      sameBodyCaret(
        doc.clientID,
        peer,
        { ...remote, cursor: { ...cursor, html: "untrusted" } },
        id,
        true,
      ),
    ).toBe(false);
  } finally {
    bound.binding.destroy();
    other.binding.destroy();
    awareness.destroy();
    doc.destroy();
  }
});

test("published cursor view clears local cursor and removes listeners on repeated disposal", async () => {
  const { doc, awareness, id, fragment } = fixture();
  const bound = boundState(fragment);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      let enabled = true;
      awareness.setLocalStateField("field", `body:${id}`);
      const plugin = documentCaretPlugin(awareness, id, () => enabled);
      const view = plugin.spec.view!(bound.view);
      awareness.setLocalStateField("cursor", {
        anchor: absolutePositionToRelativePosition(
          2,
          fragment,
          bound.binding.mapping,
        ),
        head: absolutePositionToRelativePosition(
          3,
          fragment,
          bound.binding.mapping,
        ),
      });
      enabled = false;
      view.update?.(bound.view, bound.state);
      expect(awareness.getLocalState()?.cursor).toBeNull();
      view.destroy?.();
      await new Promise((resolve) => setTimeout(resolve, 2));
      const before = bound.dispatches;
      const cursor = {
        anchor: absolutePositionToRelativePosition(
          4,
          fragment,
          bound.binding.mapping,
        ),
        head: absolutePositionToRelativePosition(
          5,
          fragment,
          bound.binding.mapping,
        ),
      };
      awareness.setLocalStateField("cursor", cursor);
      (bound.view.dom as EventTarget).dispatchEvent(new Event("focusout"));
      expect(awareness.getLocalState()?.cursor).toEqual(cursor);
      await new Promise((resolve) => setTimeout(resolve, 2));
      expect(bound.dispatches).toBe(before);
    }
  } finally {
    bound.binding.destroy();
    awareness.destroy();
    doc.destroy();
  }
});

test("caret name uses text nodes and colors accept only fixed six-digit hex", () => {
  // A minimal DOM contract makes any accidental innerHTML assignment fail.
  class Element {
    className = "";
    textContent = "";
    title = "";
    style: Record<string, string> = {};
    attrs: Record<string, string> = {};
    children: unknown[] = [];
    set innerHTML(_value: string) {
      throw new Error("HTML interpolation is forbidden");
    }
    setAttribute(key: string, value: string) {
      this.attrs[key] = value;
    }
    append(...children: unknown[]) {
      this.children.push(...children);
    }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => new Element(),
      createTextNode: (text: string) => ({ textContent: text }),
    },
  });
  try {
    const name = '<img src=x onerror="alert(1)">';
    const node = buildDocumentCaret({
      name,
      color: "red;position:fixed",
    }) as unknown as Element;
    expect((node.children[1] as Element).textContent).toBe(name);
    expect((node.children[1] as Element).title).toBe(name);
    expect(node.attrs["aria-hidden"]).toBe("true");
    expect(node.style.borderColor).toBe("#6C4DF6");
    expect(caretColor({ color: "#0a1B2c" })).toBe("#0a1B2c");
    expect(documentSelection({ color: "url(evil)" }).style).toBe(
      "background-color: #6C4DF633",
    );
  } finally {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});

test("name-chip positioning keeps long labels inside narrow body edges", () => {
  const body = { left: 20, right: 350 };
  expect(caretLabelOffset({ left: 330, right: 490 }, body)).toBe(-140);
  expect(caretLabelOffset({ left: 5, right: 165 }, body)).toBe(15);
  expect(caretLabelOffset({ left: 30, right: 190 }, body)).toBe(0);
});

test("delayed old-body teardown preserves the newly focused body cursor", () => {
  const { doc, awareness, id, siblingId, fragment, sibling } = fixture();
  const first = boundState(fragment),
    second = boundState(sibling);
  const oldView = documentCaretPlugin(awareness, id, () => true).spec.view!(
    first.view,
  );
  const newView = documentCaretPlugin(awareness, siblingId, () => true).spec
    .view!(second.view);
  try {
    const cursor = {
      anchor: absolutePositionToRelativePosition(
        2,
        sibling,
        second.binding.mapping,
      ),
      head: absolutePositionToRelativePosition(
        5,
        sibling,
        second.binding.mapping,
      ),
    };
    awareness.setLocalState({ field: `body:${siblingId}`, cursor });
    let clears = 0;
    const changed = () => {
      if (awareness.getLocalState()?.cursor == null) clears++;
    };
    awareness.on("change", changed);
    oldView.destroy?.();
    expect(awareness.getLocalState()?.cursor).toEqual(cursor);
    expect(clears).toBe(0);
    newView.destroy?.();
    expect(awareness.getLocalState()?.cursor).toBeNull();
    expect(clears).toBe(1);
    awareness.off("change", changed);
  } finally {
    first.binding.destroy();
    second.binding.destroy();
    awareness.destroy();
    doc.destroy();
  }
});

test("a newly published same-body cursor survives delayed previous-view disposal", () => {
  const { doc, awareness, id, fragment } = fixture();
  const first = boundState(fragment),
    second = boundState(fragment);
  const plugin = documentCaretPlugin(awareness, id, () => true);
  const oldView = plugin.spec.view!(first.view),
    newView = plugin.spec.view!(second.view);
  try {
    awareness.setLocalState({ field: `body:${id}`, cursor: null });
    first.focus(true);
    oldView.update?.(first.view, first.state);
    expect(awareness.getLocalState()?.cursor).not.toBeNull();
    first.focus(false);
    awareness.setLocalStateField("cursor", null);
    second.focus(true);
    newView.update?.(second.view, second.state);
    const cursor = awareness.getLocalState()?.cursor;
    expect(cursor).not.toBeNull();
    let clears = 0;
    const changed = () => {
      if (awareness.getLocalState()?.cursor == null) clears++;
    };
    awareness.on("change", changed);
    oldView.destroy?.();
    expect(awareness.getLocalState()?.cursor).toEqual(cursor);
    expect(clears).toBe(0);
    newView.destroy?.();
    expect(awareness.getLocalState()?.cursor).toBeNull();
    expect(clears).toBe(1);
    awareness.off("change", changed);
  } finally {
    first.binding.destroy();
    second.binding.destroy();
    awareness.destroy();
    doc.destroy();
  }
});
