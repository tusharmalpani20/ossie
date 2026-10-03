import { assertDocumentBlockReleased } from "./document-section-ownership";
import * as Y from "yjs";
import type { DraftBody, DocumentDraft } from "./draft-types";
import { DRAFT_MAX_ACTIONS, draftId, invalidDraft, materializeDraft } from "./draft-validation";
import { materializeDraftBody } from "./draft-body-validation";
import { documentBlockPlacement, DocumentMoveConflict, validateDocumentBlockPlacement, type DocumentBlockPlacement } from "./document-ordering";

export type DocumentTextRecord = { id: string; managed: boolean; deleted: boolean; body: DraftBody };

/** Validated hidden state is part of the edit boundary, not a public Draft block. */
export function documentTextRecords(doc: Y.Doc): DocumentTextRecord[] {
  const draft = materializeDraft(doc);
  if (draft.kind !== "document") return [];
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  return [...blocks].flatMap(([id, block]) => block.get("type") === "text" ? [{
    id, managed: block.has("deleted"), deleted: block.get("deleted") === true,
    body: materializeDraftBody(block.get("body")),
  }] : []).sort((a, b) => a.id.localeCompare(b.id));
}

function state(doc: Y.Doc, origin: object) {
  if (!origin || typeof origin !== "object") return invalidDraft();
  const draft = materializeDraft(doc);
  if (draft.kind !== "document") return invalidDraft();
  const root = doc.getMap("draft");
  return { draft, blocks: root.get("blocks") as Y.Map<Y.Map<unknown>>, sections: root.get("sections") as Y.Map<Y.Map<unknown>> };
}
function destination(draft: DocumentDraft, raw: DocumentBlockPlacement) {
  const placement = validateDocumentBlockPlacement(raw);
  const section = draft.sections.find(section => section.id === placement.sectionId);
  if (!section) throw new DocumentMoveConflict("The destination section is no longer available. Choose another section.");
  const ids = section.blocks.map(block => block.id);
  const index = placement.nextBlockId === null ? ids.length : ids.indexOf(placement.nextBlockId);
  if (index < 0 || (ids[index - 1] ?? null) !== placement.previousBlockId || (ids[index] ?? null) !== placement.nextBlockId)
    throw new DocumentMoveConflict();
  return { placement, index };
}

/** Server scratch use: retained maps make later native body Redo identity-safe. */
export function createDocumentText(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  draftId(id);
  const { draft, blocks, sections } = state(doc, origin);
  if (blocks.has(id) || sections.has(id) || blocks.size >= DRAFT_MAX_ACTIONS) return invalidDraft();
  const { placement, index } = destination(draft, raw);
  const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
  const body = new Y.XmlFragment();
  body.insert(0, [new Y.XmlElement("paragraph")]);
  doc.transact(() => {
    blocks.set(id, new Y.Map<unknown>([["id", id], ["type", "text"], ["body", body], ["deleted", false]]));
    order.insert(index, [id]);
  }, origin);
  return { placement, body: materializeDraftBody(body) };
}

export function removeDocumentText(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  draftId(id);
  const { draft, blocks, sections } = state(doc, origin);
  const placement = validateDocumentBlockPlacement(raw), current = documentBlockPlacement(draft, id);
  if (JSON.stringify(current) !== JSON.stringify(placement)) throw new DocumentMoveConflict();
  const block = blocks.get(id)!;
  if (block.get("type") !== "text" || block.get("deleted") === true) return invalidDraft();
  const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
  const index = order.toArray().indexOf(id), body = materializeDraftBody(block.get("body"));
  doc.transact(() => { order.delete(index, 1); block.set("deleted", true); }, origin);
  return { placement, body };
}

export function restoreDocumentText(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  assertDocumentBlockReleased(doc, id);
  draftId(id);
  const { draft, blocks, sections } = state(doc, origin);
  const block = blocks.get(id);
  if (!block || block.get("type") !== "text" || block.get("deleted") !== true) throw new DocumentMoveConflict("This Text insertion is no longer available.");
  const { placement, index } = destination(draft, raw);
  const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
  const body = materializeDraftBody(block.get("body"));
  doc.transact(() => { block.set("deleted", false); order.insert(index, [id]); }, origin);
  return { placement, body };
}
