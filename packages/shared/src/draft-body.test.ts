import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ulid } from "ulid";
import { buildBlankDraft, buildCaptureDraft, decodeDraft } from "./draft";
import { materializeDraftBody } from "./draft-body-validation";
import { getDocumentBody, insertDocumentText } from "./draft-body-editing";
import { ActorDraftUndo } from "./draft-editing";
import type { DraftBody, DocumentDraft } from "./draft-types";

function element(name: string, children: (Y.XmlElement | Y.XmlText)[] = [], attrs: Record<string, unknown> = {}) {
  const node = new Y.XmlElement(name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value as string);
  node.insert(0, children); return node;
}
function text(value: string, attributes?: Record<string, unknown>) { const node = new Y.XmlText(); node.insert(0, value, attributes); return node; }
function validate(children: (Y.XmlElement | Y.XmlText)[]) {
  const doc = new Y.Doc(), body = doc.getXmlFragment("body"); body.insert(0, children);
  try { return materializeDraftBody(body); } finally { doc.destroy(); }
}
function document(doc: Y.Doc): DocumentDraft { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document") throw new Error(); return draft; }
function blank() { const doc = new Y.Doc(); Y.applyUpdate(doc, buildBlankDraft("document", "Workflow", "").state); return doc; }
function fixture() {
  return [
    element("heading", [text("Heading")], { level: 2 }),
    element("paragraph", [text("Bold", { bold: {} }), text(" italic", { italic: {} }), element("hardBreak"), text("link", { link: { href: "https://example.test/page?q=authored#section", target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } })]),
    element("bulletList", [element("listItem", [element("paragraph", [text("Bullet")]), element("orderedList", [element("listItem", [element("paragraph", [text("Nested")])])], { start: 1 })])]),
    element("paragraph"),
  ];
}
test("published binding XML paragraphs, headings, marks, links and nested lists project safely", () => {
  const result = validate(fixture());
  expect(result.content[0]).toEqual({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Heading" }] });
  expect(result.content[1]).toMatchObject({ type: "paragraph", content: [{ type: "text", text: "Bold", marks: [{ type: "bold" }] }, { type: "text", text: " italic", marks: [{ type: "italic" }] }, { type: "hardBreak" }, { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.test/page?q=authored#section" } }] }] });
  expect(result.content[2]).toMatchObject({ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }, { type: "orderedList", attrs: { start: 1 } }] }] });
  expect(result.content[3]).toEqual({ type: "paragraph", content: [] });
  expect(validate([element("paragraph", [text("link", { link: { href: "https://example.test" } })])]).content[0]).toMatchObject({ content: [{ marks: [{ attrs: { target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } }] }] });
  expect(validate([element("orderedList", [element("listItem", [element("paragraph")])], { start: 7, type: null })]).content[0]).toMatchObject({ attrs: { start: 7 } });
});

test("unsupported XML structure, unknown attributes, unsafe marks and malformed text are rejected", () => {
  const invalid = [
    [], [element("doc", [element("paragraph")])], [text("outside paragraph")], [element("script")],
    [element("paragraph", [], { style: "color:red" })], [element("heading", [], { level: 1 })],
    [element("heading", [], { level: "2" })], [element("hardBreak")], [element("paragraph", [element("hardBreak", [text("hidden")])])],
    [element("paragraph", [element("image", [], { src: "https://example.test/private" })])],
    [element("bulletList")], [element("bulletList", [element("paragraph")])], [element("listItem", [element("paragraph")])],
    [element("bulletList", [element("listItem", [element("heading", [], { level: 2 })])])],
    [element("orderedList", [element("listItem", [element("paragraph")])], { start: 0 })],
    [element("orderedList", [element("listItem", [element("paragraph")])], { start: 1_000_001 })],
    [element("orderedList", [element("listItem", [element("paragraph")])], { start: 1, type: "a" })],
  ];
  for (const children of invalid) expect(() => validate(children)).toThrow();
  for (const attributes of [{ bold: true }, { bold: { color: "red" } }, { italic: "yes" }, { underline: {} }, { link: { href: "javascript:alert(1)" } }, { link: { href: "data:text/html,x" } }, { link: { href: "http:foo" } }, { link: { href: "https:foo" } }, { link: { href: "https://example.test\\private" } }, { link: { href: "/relative" } }, { link: { href: "https://user:secret@example.test" } }, { link: { href: "https://example.test", target: "_self" } }, { link: { href: "https://example.test", rel: "opener" } }, { link: { href: "https://example.test", title: "hidden prose" } }, { link: { href: "https://example.test", onclick: "evil" } }]) {
    expect(() => validate([element("paragraph", [text("value", attributes)])])).toThrow();
  }
  for (const value of ["null\0byte", "\uD800", "\uDC00"]) expect(() => validate([element("paragraph", [text(value)])])).toThrow();
  const embedded = new Y.XmlText(); embedded.applyDelta([{ insert: { hidden: "embedded" } }]);
  expect(() => validate([element("paragraph", [embedded])])).toThrow();
  const attributed = text("value"); attributed.setAttribute("hidden", "value");
  expect(() => validate([element("paragraph", [attributed])])).toThrow();
});

test("body character, node and depth limits hold at exact boundaries", () => {
  expect(validate([element("paragraph", [text("x".repeat(100_000))])]).content).toHaveLength(1);
  expect(() => validate([element("paragraph", [text("x".repeat(100_001))])])).toThrow();
  expect(() => validate([element("paragraph", [text("x".repeat(60_000))]), element("paragraph", [text("x".repeat(40_001))])])).toThrow();
  expect(validate(Array.from({ length: 1999 }, () => element("paragraph"))).content).toHaveLength(1999);
  expect(() => validate(Array.from({ length: 2000 }, () => element("paragraph")))).toThrow();
  const list = (levels: number): Y.XmlElement => element("bulletList", [element("listItem", [element("paragraph", [text("item")]), ...(levels > 1 ? [list(levels - 1)] : [])])]);
  expect(validate([list(5)]).content).toHaveLength(1);
  expect(() => validate([list(6)])).toThrow();
});

test("first Text insertion, mixed Step bodies and encoded state roundtrip preserve shared fragments", () => {
  const doc = blank();
  try {
    const sectionId = document(doc).sections[0]!.id;
    const id = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
    expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    const body = getDocumentBody(doc, id);
    doc.transact(() => { body.delete(0, 1); body.insert(0, fixture()); });
    const expected: DraftBody = materializeDraftBody(body);
    expect(document(doc).sections[0]!.blocks).toEqual([{ id, type: "text", body: expected }]);
    const clone = new Y.Doc(); Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
    expect(document(clone)).toEqual(document(doc)); clone.destroy();
    expect(getDocumentBody(doc, id)).toBe(body);
  } finally { doc.destroy(); }
  const capture = new Y.Doc(); Y.applyUpdate(capture, buildCaptureDraft("document", "Captured", "", [{ assetId: ulid(), width: 800, height: 600, instruction: "Click", altText: "Button", sourceUrl: null, click: { x: .5, y: .5 } }]).state);
  try {
    const section = document(capture).sections[0]!, step = section.blocks[0]!;
    const id = insertDocumentText(capture, { sectionId: section.id, beforeBlockId: step.id }, {});
    const paragraph = getDocumentBody(capture, step.id).get(0) as Y.XmlElement;
    paragraph.insert(0, [text("Step explanation")]);
    expect(document(capture).sections[0]!.blocks.map(block => block.type)).toEqual(["text", "step"]);
    expect(document(capture).sections[0]!.blocks[0]!.id).toBe(id);
    expect((document(capture).sections[0]!.blocks[1]! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toEqual({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Step explanation" }] }] });
  } finally { capture.destroy(); }
});

test("stale insertion anchors reject atomically and concurrent insertions converge with actor-only Undo", () => {
  const a = blank(), b = new Y.Doc(); Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  const undo = new ActorDraftUndo(a);
  try {
    const sectionId = document(a).sections[0]!.id;
    const own = insertDocumentText(a, { sectionId, beforeBlockId: null }, undo.origin);
    const remote = insertDocumentText(b, { sectionId, beforeBlockId: null }, {});
    const left = Y.encodeStateAsUpdate(a), right = Y.encodeStateAsUpdate(b);
    Y.applyUpdate(a, right, {}); Y.applyUpdate(b, left, {});
    expect(document(a)).toEqual(document(b));
    expect(document(a).sections[0]!.blocks).toHaveLength(2);
    undo.undo();
    expect(document(a).sections[0]!.blocks.map(block => block.id)).toEqual([remote]);
    undo.redo(); expect(document(a).sections[0]!.blocks.map(block => block.id)).toContain(own);
    const before = Y.encodeStateAsUpdate(a);
    for (const anchor of [{ sectionId: ulid(), beforeBlockId: null }, { sectionId, beforeBlockId: ulid() }, { sectionId: "invalid", beforeBlockId: null }]) expect(() => insertDocumentText(a, anchor, undo.origin)).toThrow();
    expect(Y.encodeStateAsUpdate(a)).toEqual(before);
    undo.stopCapturing();
    const body = getDocumentBody(a, own), paragraph = body.get(0) as Y.XmlElement;
    a.transact(() => paragraph.insert(0, [text("own body")]), undo.origin);
    undo.undo(); expect(getDocumentBody(a, own)).toBe(body);
    expect((document(a).sections[0]!.blocks.find(block => block.id === own)! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toEqual({ type: "doc", content: [{ type: "paragraph", content: [] }] });
    undo.redo(); expect((document(a).sections[0]!.blocks.find(block => block.id === own)! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toMatchObject({ content: [{ content: [{ text: "own body" }] }] });
  } finally { undo.destroy(); a.destroy(); b.destroy(); }
});
