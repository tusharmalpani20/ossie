import { expect, test } from "bun:test";
import * as Y from "yjs";
import { ulid } from "ulid";
import { buildCaptureDraft, decodeDraft } from "./draft";
import { getDocumentBody, insertDocumentText } from "./draft-body-editing";
import { documentBlockPlacement, moveDocumentBlock, DocumentMoveConflict, type DocumentBlockMove } from "./document-ordering";
import type { DocumentDraft } from "./draft-types";

function read(doc: Y.Doc): DocumentDraft {
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error("Expected Document");
  return draft;
}
function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildCaptureDraft("document", "Synthetic order", "", ["First", "Second", "Third"].map(instruction => ({
    instruction, altText: "Synthetic image", assetId: ulid(), width: 800, height: 600, sourceUrl: "https://example.test/source", click: { x: .5, y: .5 },
  }))).state);
  const section = read(doc).sections[0]!, emptyId = ulid(), title = new Y.Text(); title.insert(0, "Empty destination");
  const root = doc.getMap<unknown>("draft");
  (root.get("sections") as Y.Map<unknown>).set(emptyId, new Y.Map<unknown>([["id", emptyId], ["title", title], ["blockOrder", new Y.Array<string>()]]));
  (root.get("sectionOrder") as Y.Array<string>).push([emptyId]);
  const ids = section.blocks.map(block => block.id);
  return { doc, sectionId: section.id, emptyId, ids };
}

test("exact moves preserve nested bodies and all Step metadata while replicated order remains valid", () => {
  const { doc, sectionId, emptyId, ids } = fixture(), [a, b, c] = ids as [string, string, string];
  const peer = new Y.Doc(); Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  try {
    const original = read(doc), body = getDocumentBody(doc, b);
    const paragraph = body.get(0) as Y.XmlElement, text = new Y.XmlText(); text.insert(0, "Peer explanation"); paragraph.insert(0, [text]);
    const afterText = read(doc).sections[0]!.blocks[1]!;
    const result = moveDocumentBlock(doc, { blockId: b, source: documentBlockPlacement(read(doc), b), destination: { sectionId, previousBlockId: c, nextBlockId: null } }, {});
    expect(result).toEqual({ before: { sectionId, previousBlockId: a, nextBlockId: c }, after: { sectionId, previousBlockId: c, nextBlockId: null }, fromPosition: 2, toPosition: 3 });
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, c, b]);
    expect(read(doc).sections[0]!.blocks[2]).toEqual(afterText);
    expect(getDocumentBody(doc, b)).toBe(body);
    moveDocumentBlock(doc, { blockId: b, source: result.after, destination: { sectionId: emptyId, previousBlockId: null, nextBlockId: null } }, {});
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, c]);
    expect(read(doc).sections[1]!.blocks).toEqual([afterText]);
    expect(read(doc).sections[0]!.blocks).toEqual([original.sections[0]!.blocks[0]!, original.sections[0]!.blocks[2]!]);
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc), {});
    expect(read(peer)).toEqual(read(doc));
    expect(getDocumentBody(doc, b)).toBe(body);
  } finally { doc.destroy(); peer.destroy(); }
});

test("adjacent up/down and Text moves use the gap after removing the selected block", () => {
  const { doc, sectionId, emptyId, ids } = fixture(), [a, b, c] = ids as [string, string, string];
  try {
    moveDocumentBlock(doc, { blockId: b, source: documentBlockPlacement(read(doc), b), destination: { sectionId, previousBlockId: null, nextBlockId: a } }, {});
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([b, a, c]);
    moveDocumentBlock(doc, { blockId: b, source: documentBlockPlacement(read(doc), b), destination: { sectionId, previousBlockId: a, nextBlockId: c } }, {});
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, b, c]);
    const textId = insertDocumentText(doc, { sectionId, beforeBlockId: b }, {}), body = getDocumentBody(doc, textId);
    moveDocumentBlock(doc, { blockId: textId, source: documentBlockPlacement(read(doc), textId), destination: { sectionId: emptyId, previousBlockId: null, nextBlockId: null } }, {});
    expect(read(doc).sections[1]!.blocks.map(block => block.id)).toEqual([textId]);
    expect(getDocumentBody(doc, textId)).toBe(body);
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, b, c]);
  } finally { doc.destroy(); }
});

test("stale sources, nonadjacent destinations, missing sections and no-ops reject atomically", () => {
  const { doc, sectionId, ids } = fixture(), [a, b, c] = ids as [string, string, string];
  try {
    const source = documentBlockPlacement(read(doc), b), before = Y.encodeStateAsUpdate(doc);
    const proposals: DocumentBlockMove[] = [
      { blockId: b, source: { ...source, previousBlockId: null }, destination: { sectionId, previousBlockId: c, nextBlockId: null } },
      { blockId: b, source, destination: { sectionId, previousBlockId: null, nextBlockId: c } },
      { blockId: b, source, destination: { sectionId, previousBlockId: b, nextBlockId: c } },
      { blockId: b, source, destination: { sectionId: ulid(), previousBlockId: null, nextBlockId: null } },
      { blockId: b, source, destination: { sectionId, previousBlockId: a, nextBlockId: ulid() } },
      { blockId: b, source, destination: source },
      { blockId: ulid(), source, destination: { sectionId, previousBlockId: c, nextBlockId: null } },
    ];
    for (const proposal of proposals) {
      expect(() => moveDocumentBlock(doc, proposal, {})).toThrow(DocumentMoveConflict);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
    for (const proposal of [null, { blockId: b, source, destination: { sectionId, previousBlockId: c } }, { blockId: b, source, destination: source, unexpected: true }]) {
      expect(() => moveDocumentBlock(doc, proposal as DocumentBlockMove, {})).toThrow();
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    }
  } finally { doc.destroy(); }
});

test("a stale second move never corrupts the accepted first move", () => {
  const { doc, sectionId, ids } = fixture(), [a, b, c] = ids as [string, string, string];
  try {
    const source = documentBlockPlacement(read(doc), b);
    moveDocumentBlock(doc, { blockId: b, source, destination: { sectionId, previousBlockId: c, nextBlockId: null } }, {});
    const saved = Y.encodeStateAsUpdate(doc);
    expect(() => moveDocumentBlock(doc, { blockId: b, source, destination: { sectionId, previousBlockId: null, nextBlockId: a } }, {})).toThrow(DocumentMoveConflict);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(saved);
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, c, b]);
  } finally { doc.destroy(); }
});

test("a peer body edit based on the previous order survives a committed server move", () => {
  const { doc, sectionId, ids } = fixture(), [a, b, c] = ids as [string, string, string];
  const peer = new Y.Doc(); Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  try {
    const base = Y.encodeStateVector(doc), body = getDocumentBody(doc, b);
    const text = new Y.XmlText(); text.insert(0, "Written while this Step was moving");
    (getDocumentBody(peer, b).get(0) as Y.XmlElement).insert(0, [text]);
    moveDocumentBlock(doc, { blockId: b, source: documentBlockPlacement(read(doc), b), destination: { sectionId, previousBlockId: c, nextBlockId: null } }, {});
    const committedMove = Y.encodeStateAsUpdate(doc, base), pendingText = Y.encodeStateAsUpdate(peer, base);
    Y.applyUpdate(doc, pendingText, {}); Y.applyUpdate(peer, committedMove, {});
    expect(read(doc)).toEqual(read(peer));
    expect(read(doc).sections[0]!.blocks.map(block => block.id)).toEqual([a, c, b]);
    expect(getDocumentBody(doc, b)).toBe(body);
    expect((read(doc).sections[0]!.blocks[2]! as Exclude<import("./draft-types").DocumentBlock, import("./draft-types").DocumentHeader | import("./draft-types").DocumentDivider | import("./draft-types").DocumentGif>).body).toEqual({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Written while this Step was moving" }] }] });
  } finally { doc.destroy(); peer.destroy(); }
});
