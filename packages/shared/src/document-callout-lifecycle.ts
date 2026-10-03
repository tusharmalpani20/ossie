import { assertDocumentBlockReleased } from "./document-section-ownership";
import * as Y from "yjs";
import type { DocumentCallout, DocumentDraft } from "./draft-types";
import { DRAFT_MAX_ACTIONS, draftId, invalidDraft, materializeDraft } from "./draft-validation";
import { materializeDraftBody } from "./draft-body-validation";
import { documentBlockPlacement, DocumentMoveConflict, validateDocumentBlockPlacement, type DocumentBlockPlacement } from "./document-ordering";
export type DocumentCalloutRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    block: DocumentCallout;
};
/** Validated hidden state is part of the edit boundary, not a public Draft block. */
export function documentCalloutRecords(doc: Y.Doc): DocumentCalloutRecord[] {
    const draft = materializeDraft(doc);
    if (draft.kind !== "document")
        return [];
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    return [...blocks].flatMap(([id, block]) => ["tip", "alert"].includes(block.get("type") as string) ? [{
            id, managed: block.has("deleted"), deleted: block.get("deleted") === true,
            block: { id, type: block.get("type") as "tip" | "alert", body: materializeDraftBody(block.get("body")) },
        }] : []).sort((a, b) => a.id.localeCompare(b.id));
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== "object")
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== "document")
        return invalidDraft();
    const root = doc.getMap("draft");
    return { draft, blocks: root.get("blocks") as Y.Map<Y.Map<unknown>>, sections: root.get("sections") as Y.Map<Y.Map<unknown>> };
}
function destination(draft: DocumentDraft, raw: DocumentBlockPlacement) {
    const placement = validateDocumentBlockPlacement(raw);
    const section = draft.sections.find(section => section.id === placement.sectionId);
    if (!section)
        throw new DocumentMoveConflict("The destination section is no longer available. Choose another section.");
    const ids = section.blocks.map(block => block.id);
    const index = placement.nextBlockId === null ? ids.length : ids.indexOf(placement.nextBlockId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousBlockId || (ids[index] ?? null) !== placement.nextBlockId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
/** Server scratch use: retained maps make later native body Redo identity-safe. */
export function createDocumentCallout(doc: Y.Doc, id: string, calloutType: DocumentCallout["type"], raw: DocumentBlockPlacement, origin: object) {
    const block = initialDocumentCallout(id, calloutType);
    const { draft, blocks, sections } = state(doc, origin);
    if (blocks.has(id) || sections.has(id) || blocks.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = destination(draft, raw);
    const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
    const body = new Y.XmlFragment();
    body.insert(0, [new Y.XmlElement("paragraph")]);
    doc.transact(() => {
        blocks.set(id, new Y.Map<unknown>([["id", id], ["type", calloutType], ["body", body], ["deleted", false]]));
        order.insert(index, [id]);
    }, origin);
    return { placement, block };
}
export function removeDocumentCallout(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin);
    const placement = validateDocumentBlockPlacement(raw), current = documentBlockPlacement(draft, id);
    if (JSON.stringify(current) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const block = blocks.get(id)!;
    if (!["tip", "alert"].includes(block.get("type") as string) || block.get("deleted") !== false)
        return invalidDraft();
    const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
    const index = order.toArray().indexOf(id), body = materializeDraftBody(block.get("body"));
    doc.transact(() => { order.delete(index, 1); block.set("deleted", true); }, origin);
    return { placement, block: { id, type: block.get("type") as "tip" | "alert", body } };
}
export function restoreDocumentCallout(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  assertDocumentBlockReleased(doc, id);
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin);
    const block = blocks.get(id);
    if (!block || !["tip", "alert"].includes(block.get("type") as string) || block.get("deleted") !== true)
        throw new DocumentMoveConflict("This callout insertion is no longer available.");
    const { placement, index } = destination(draft, raw);
    const order = sections.get(placement.sectionId)!.get("blockOrder") as Y.Array<string>;
    const body = materializeDraftBody(block.get("body"));
    doc.transact(() => { block.set("deleted", false); order.insert(index, [id]); }, origin);
    return { placement, block: { id, type: block.get("type") as "tip" | "alert", body } };
}
export function initialDocumentCallout(id: string, calloutType: DocumentCallout["type"]): DocumentCallout {
    draftId(id);
    if (calloutType !== "tip" && calloutType !== "alert")
        return invalidDraft();
    return { id, type: calloutType, body: { type: "doc", content: [{ type: "paragraph", content: [] }] } };
}
export function canonicalInitialDocumentCallout(id: string, calloutType: DocumentCallout["type"]): string {
    return JSON.stringify(initialDocumentCallout(id, calloutType));
}
