import * as Y from "yjs";
import type { DocumentDraft, DocumentSection, DocumentBlock } from "./draft-types";
import { DRAFT_MAX_ACTIONS, draftId, draftString, invalidDraft, materializeDraft } from "./draft-validation";
import { materializeDraftBody } from "./draft-body-validation";
import { materializeDocumentStep, materializeDocumentHeader, materializeDocumentDivider, materializeDocumentGif } from "./draft-validation";
import { DocumentMoveConflict } from "./document-ordering";
import { documentSectionPlacement, validateDocumentSectionPlacement, type DocumentSectionPlacement } from "./document-section-ordering";
export type DocumentSectionRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    title: string;
    section: DocumentSection;
};
/** All validated Section records, including full retained deletion units. */
export function documentSectionRecords(doc: Y.Doc): DocumentSectionRecord[] {
    const draft = materializeDraft(doc);
    if (draft.kind !== "document")
        return [];
    const sections = doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>;
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    return [...sections].map(([id, section]) => {
        const title = (section.get("title") as Y.Text).toString();
        const payload: DocumentSection = { id, title, blocks: (section.get("blockOrder") as Y.Array<string>).toArray().map(blockId => {
                const block = blocks.get(blockId)!;
                switch (block.get("type")) {
                    case "step": return materializeDocumentStep(blockId, block);
                    case "header": return materializeDocumentHeader(blockId, block);
                    case "divider": return materializeDocumentDivider(blockId, block);
                    case "gif": return materializeDocumentGif(blockId, block);
                    default: return { id: blockId, type: block.get("type") as "text" | "tip" | "alert", body: materializeDraftBody(block.get("body")) } satisfies DocumentBlock;
                }
            }) };
        return { id, managed: section.has("deleted"), deleted: section.get("deleted") === true, title, section: payload };
    }).sort((a, b) => a.id.localeCompare(b.id));
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== "object")
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== "document")
        return invalidDraft();
    const root = doc.getMap("draft");
    return { draft, sections: root.get("sections") as Y.Map<Y.Map<unknown>>, blocks: root.get("blocks") as Y.Map<Y.Map<unknown>>, order: root.get("sectionOrder") as Y.Array<string> };
}
function destination(draft: DocumentDraft, raw: DocumentSectionPlacement) {
    const placement = validateDocumentSectionPlacement(raw), ids = draft.sections.map(section => section.id), index = placement.nextSectionId === null ? ids.length : ids.indexOf(placement.nextSectionId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousSectionId || (ids[index] ?? null) !== placement.nextSectionId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
function insert(sections: Y.Map<Y.Map<unknown>>, order: Y.Array<string>, id: string, title: string, index: number) {
    const text = new Y.Text();
    text.insert(0, title);
    sections.set(id, new Y.Map<unknown>([["id", id], ["title", text], ["blockOrder", new Y.Array<string>()], ["deleted", false]]));
    order.insert(index, [id]);
}
/** Server scratch only; future title edits keep their original Y.Text identity. */
export function createDocumentSection(doc: Y.Doc, id: string, title: string, raw: DocumentSectionPlacement, origin: object) {
    draftId(id);
    const name = draftString(title, 1, 255).trim();
    if (!name)
        return invalidDraft();
    const { draft, sections, blocks, order } = state(doc, origin);
    if (sections.has(id) || blocks.has(id) || sections.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = destination(draft, raw);
    doc.transact(() => insert(sections, order, id, name, index), origin);
    return { placement, title: name };
}
export function removeDocumentSection(doc: Y.Doc, id: string, raw: DocumentSectionPlacement, origin: object) {
    draftId(id);
    const { draft, sections, blocks, order } = state(doc, origin), placement = validateDocumentSectionPlacement(raw), current = documentSectionPlacement(draft, id);
    if (JSON.stringify(current) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const section = sections.get(id)!;
    if (section.get("deleted") === true || draft.sections.length < 2)
        throw new DocumentMoveConflict("Keep at least one active Section in this Document.");
    const title = (section.get("title") as Y.Text).toString(), index = order.toArray().indexOf(id);
    doc.transact(() => {
        order.delete(index, 1);
        section.set("deleted", true);
        for (const blockId of (section.get("blockOrder") as Y.Array<string>).toArray())
            blocks.get(blockId)!.set("deleted", true);
    }, origin);
    return { placement, title };
}
export function restoreDocumentSection(doc: Y.Doc, id: string, raw: DocumentSectionPlacement, origin: object) {
    draftId(id);
    const { draft, sections, blocks, order } = state(doc, origin), section = sections.get(id);
    if (!section || section.get("deleted") !== true)
        throw new DocumentMoveConflict("This Section insertion is no longer available.");
    const { placement, index } = destination(draft, raw), title = (section.get("title") as Y.Text).toString();
    doc.transact(() => {
        for (const blockId of (section.get("blockOrder") as Y.Array<string>).toArray())
            blocks.get(blockId)!.set("deleted", false);
        section.set("deleted", false);
        order.insert(index, [id]);
    }, origin);
    return { placement, title };
}
