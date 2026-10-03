import { assertDocumentBlockReleased } from "./document-section-ownership";
import * as Y from 'yjs';
import type { DocumentHeader, DocumentDraft } from './draft-types';
import { draftId, invalidDraft, materializeDraft, materializeDocumentHeader, DRAFT_MAX_ACTIONS } from './draft-validation';
import { DocumentMoveConflict, documentBlockPlacement, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
export type DocumentHeaderRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    header: DocumentHeader;
};
export function normalizeDocumentHeaderTitle(value: unknown): string {
    if (typeof value !== 'string')
        return invalidDraft();
    const title = value.trim();
    if (!title || title.length > 1000 || title.includes('\0') || Array.from(title).some(char => char.length === 1 && char.charCodeAt(0) >= 0xd800 && char.charCodeAt(0) <= 0xdfff))
        return invalidDraft();
    return title;
}
export function initialDocumentHeader(id: string, title: string): DocumentHeader {
    return { id: draftId(id), type: 'header', title: normalizeDocumentHeaderTitle(title) };
}
export function canonicalInitialDocumentHeader(id: string, title: string): string {
    return JSON.stringify(initialDocumentHeader(id, title));
}
export function documentHeaderRecords(doc: Y.Doc): DocumentHeaderRecord[] {
    const draft = materializeDraft(doc);
    if (draft.kind !== 'document')
        return [];
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    return [...blocks].flatMap(([id, block]) => block.get('type') === 'header' ? [{ id, managed: block.has('deleted'), deleted: block.get('deleted') === true, header: materializeDocumentHeader(id, block) }] : []).sort((a, b) => a.id.localeCompare(b.id));
}
function state(doc: Y.Doc, origin: object) {
    if (!origin || typeof origin !== 'object')
        return invalidDraft();
    const draft = materializeDraft(doc);
    if (draft.kind !== 'document')
        return invalidDraft();
    const root = doc.getMap('draft');
    return { draft, blocks: root.get('blocks') as Y.Map<Y.Map<unknown>>, sections: root.get('sections') as Y.Map<Y.Map<unknown>> };
}
function gap(draft: DocumentDraft, raw: DocumentBlockPlacement) {
    const placement = validateDocumentBlockPlacement(raw), section = draft.sections.find(s => s.id === placement.sectionId);
    if (!section)
        throw new DocumentMoveConflict();
    const ids = section.blocks.map(b => b.id), index = placement.nextBlockId === null ? ids.length : ids.indexOf(placement.nextBlockId);
    if (index < 0 || (ids[index - 1] ?? null) !== placement.previousBlockId || (ids[index] ?? null) !== placement.nextBlockId)
        throw new DocumentMoveConflict();
    return { placement, index };
}
export function createDocumentHeader(doc: Y.Doc, id: string, title: string, raw: DocumentBlockPlacement, origin: object) {
    const header = initialDocumentHeader(id, title), { draft, blocks, sections } = state(doc, origin);
    if (blocks.has(id) || sections.has(id) || blocks.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw), name = new Y.Text();
    name.insert(0, header.title);
    doc.transact(() => {
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'header'], ['title', name], ['deleted', false]]));
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, header };
}
export function removeDocumentHeader(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), placement = validateDocumentBlockPlacement(raw), current = documentBlockPlacement(draft, id);
    if (JSON.stringify(current) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const block = blocks.get(id)!;
    if (block.get('type') !== 'header' || block.get('deleted') !== false)
        throw new DocumentMoveConflict();
    const header = materializeDocumentHeader(id, block);
    const order = sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    doc.transact(() => {
        order.delete(index, 1);
        block.set('deleted', true);
    }, origin);
    return { placement, header };
}
export function restoreDocumentHeader(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  assertDocumentBlockReleased(doc, id);
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), block = blocks.get(id);
    if (!block || block.get('type') !== 'header' || block.get('deleted') !== true)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), header = materializeDocumentHeader(id, block);
    doc.transact(() => {
        block.set('deleted', false);
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, header };
}
