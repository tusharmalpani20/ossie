import { expect, test } from "bun:test";
import * as Y from "yjs";
import { buildBlankDraft, decodeDraft } from "./draft";
import { getDocumentBody, insertDocumentText } from "./draft-body-editing";
import { ulid } from "ulid";
import { createDocumentText, removeDocumentText, restoreDocumentText, documentTextRecords } from "./document-text-lifecycle";
import { documentBlockPlacement, moveDocumentBlock } from "./document-ordering";
import { ActorDraftUndo } from "./draft-editing";

function fixture() {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
  if (draft.kind !== "document") throw new Error();
  const sectionId = draft.sections[0]!.id;
  const id = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
  const root = doc.getMap("draft");
  const records = root.get("blocks") as Y.Map<Y.Map<unknown>>;
  const sections = root.get("sections") as Y.Map<Y.Map<unknown>>;
  const order = sections.get(sectionId)!.get("blockOrder") as Y.Array<string>;
  return { doc, id, block: records.get(id)!, order };
}

test("inactive Text retains its validated body but has no visible membership", () => {
  const { doc, id, block, order } = fixture();
  try {
    const body = getDocumentBody(doc, id);
    doc.transact(() => { block.set("deleted", true); order.delete(0, 1); });
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    expect(draft.sections[0]!.blocks).toEqual([]);
    expect(block.get("body")).toBe(body);
    expect(() => getDocumentBody(doc, id)).toThrow();
    doc.transact(() => { block.set("deleted", false); order.insert(0, [id]); });
    expect(getDocumentBody(doc, id)).toBe(body);
  } finally { doc.destroy(); }
});

test("semantic Text lifecycle preserves nested identity through moves, inactive roundtrip and restore", () => {
  const { doc, id: legacyId, block: legacyBlock } = fixture();
  const peer = new Y.Doc();
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id, id = ulid();
    const placement = { sectionId, previousBlockId: null, nextBlockId: legacyId };
    const created = createDocumentText(doc, id, placement, {});
    expect(created).toEqual({ placement, body: { type: "doc", content: [{ type: "paragraph", content: [] }] } });
    const body = getDocumentBody(doc, id);
    const block = (doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(id);
    moveDocumentBlock(doc, { blockId: id, source: placement, destination: { sectionId, previousBlockId: legacyId, nextBlockId: null } }, {});
    let current = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (current.kind !== "document") throw new Error();
    moveDocumentBlock(doc, { blockId: id, source: documentBlockPlacement(current, id), destination: placement }, {});
    removeDocumentText(doc, id, placement, {});
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    expect(documentTextRecords(peer)).toEqual(documentTextRecords(doc));
    expect(documentTextRecords(doc)).toContainEqual({ id, managed: true, deleted: true, body: created.body });
    expect(documentTextRecords(doc)).toContainEqual({ id: legacyId, managed: false, deleted: false, body: created.body });
    expect(() => getDocumentBody(peer, id)).toThrow();
    restoreDocumentText(doc, id, placement, {});
    expect(getDocumentBody(doc, id)).toBe(body);
    expect((doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(id)).toBe(block);
    expect((doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(legacyId)).toBe(legacyBlock);
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    expect(decodeDraft(Y.encodeStateAsUpdate(peer))).toEqual(decodeDraft(Y.encodeStateAsUpdate(doc)));
  } finally { peer.destroy(); doc.destroy(); }
});

test("lifecycle stale gaps, duplicate IDs, invalid flags and inactive membership reject", () => {
  const { doc, id, block, order } = fixture();
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const sectionId = draft.sections[0]!.id;
    const placement = { sectionId, previousBlockId: id, nextBlockId: null };
    const bytes = Y.encodeStateAsUpdate(doc);
    expect(() => createDocumentText(doc, id, placement, {})).toThrow();
    expect(() => createDocumentText(doc, sectionId, placement, {})).toThrow();
    expect(() => createDocumentText(doc, ulid(), { ...placement, previousBlockId: null }, {})).toThrow();
    // The self-neighbor is stale; the actual null/null gap may now adopt legacy Text.
    expect(() => removeDocumentText(doc, id, placement, {})).toThrow();
    expect(() => restoreDocumentText(doc, id, placement, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(bytes);
    block.set("deleted", "true");
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    block.set("deleted", true);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
    order.delete(0, 1);
    expect(documentTextRecords(doc)[0]!.deleted).toBe(true);
    const body = block.get("body") as Y.XmlFragment;
    body.delete(0, 1); body.insert(0, [new Y.XmlElement("script")]);
    expect(() => documentTextRecords(doc)).toThrow();
  } finally { doc.destroy(); }
});

test("retained inactive Text bodies still consume the aggregate canonical budget", () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    for (let count = 0; count < 11; count++) {
      const id = ulid();
      createDocumentText(doc, id, placement, {});
      const body = getDocumentBody(doc, id);
      removeDocumentText(doc, id, placement, {});
      const text = new Y.XmlText(); text.insert(0, "x".repeat(100_000));
      (body.get(0) as Y.XmlElement).insert(0, [text]);
      if (count < 10) expect(documentTextRecords(doc)).toHaveLength(count + 1);
    }
    expect(Y.encodeStateAsUpdate(doc).byteLength).toBeLessThan(2 * 1024 * 1024);
    expect(() => decodeDraft(Y.encodeStateAsUpdate(doc))).toThrow();
  } finally { doc.destroy(); }
});

test("inactive identities consume the existing 200-record creation bound", () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, buildBlankDraft("document", "Guide", "").state);
  try {
    const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
    if (draft.kind !== "document") throw new Error();
    const placement = { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null };
    for (let count = 0; count < 200; count++) {
      const id = ulid();
      createDocumentText(doc, id, placement, {});
      removeDocumentText(doc, id, placement, {});
    }
    expect(documentTextRecords(doc)).toHaveLength(200);
    const before = Y.encodeStateAsUpdate(doc);
    expect(() => createDocumentText(doc, ulid(), placement, {})).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  } finally { doc.destroy(); }
});

test("Undo of a first body edit preserves later peer text inside its new shared container", () => {
  const { doc, id } = fixture(), peer = new Y.Doc();
  const actor = new ActorDraftUndo(doc);
  try {
    const paragraph = getDocumentBody(doc, id).get(0) as Y.XmlElement;
    const text = new Y.XmlText();
    doc.transact(() => { paragraph.insert(0, [text]); text.insert(0, "Own prose."); }, actor.origin);
    actor.stopCapturing();
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const peerText = (getDocumentBody(peer, id).get(0) as Y.XmlElement).get(0) as Y.XmlText;
    peerText.insert(peerText.length, " Peer prose.");
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer), {});
    actor.undo();
    expect(text.toString()).toBe(" Peer prose.");
    expect((getDocumentBody(doc, id).get(0) as Y.XmlElement).get(0)).toBe(text);
    actor.redo();
    expect(text.toString()).toBe("Own prose. Peer prose.");
    actor.undo();
    expect(text.toString()).toBe(" Peer prose.");
  } finally { actor.destroy(); peer.destroy(); doc.destroy(); }
});

test('authorized semantic deletion adopts an unflagged Text while preserving map and rich fragment', () => {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, buildBlankDraft('document', 'Guide', '').state);
    const sectionId = [...(doc.getMap('draft').get('sections') as Y.Map<unknown>).keys()][0]!;
    const id = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {});
    const map = (doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!, fragment = getDocumentBody(doc, id);
    const placement = { sectionId, previousBlockId: null, nextBlockId: null };
    removeDocumentText(doc, id, placement, {});
    expect(documentTextRecords(doc).find(record => record.id === id)).toMatchObject({ managed: true, deleted: true });
    restoreDocumentText(doc, id, placement, {});
    expect((doc.getMap('draft').get('blocks') as Y.Map<unknown>).get(id)).toBe(map);
    expect(getDocumentBody(doc, id)).toBe(fragment);
  } finally { doc.destroy(); }
});
