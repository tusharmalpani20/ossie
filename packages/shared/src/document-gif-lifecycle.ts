import { assertDocumentBlockReleased } from "./document-section-ownership";
import * as Y from 'yjs';
import type { DocumentGif, DocumentGifInput, DocumentDraft } from './draft-types';
import { draftId, invalidDraft, materializeDraft, materializeDocumentGif, DRAFT_MAX_ACTIONS, validateDocumentGifInput } from './draft-validation';
import { DocumentMoveConflict, documentBlockPlacement, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
export type DocumentGifRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    gif: DocumentGif;
};
export function initialDocumentGif(id: string, input: DocumentGifInput): DocumentGif { return { id: draftId(id), type: 'gif', ...validateDocumentGifInput(input) }; }
export function canonicalInitialDocumentGif(id: string, input: DocumentGifInput): string { return JSON.stringify(initialDocumentGif(id, input)); }
export function documentGifRecords(doc: Y.Doc): DocumentGifRecord[] {
    const draft = materializeDraft(doc);
    if (draft.kind !== 'document')
        return [];
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    return [...blocks].flatMap(([id, block]) => block.get('type') === 'gif' ? [{ id, managed: block.has('deleted'), deleted: block.get('deleted') === true, gif: materializeDocumentGif(id, block) }] : []).sort((a, b) => a.id.localeCompare(b.id));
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
export function createDocumentGif(doc: Y.Doc, id: string, input: DocumentGifInput, raw: DocumentBlockPlacement, origin: object) {
    const gif = initialDocumentGif(id, input), { draft, blocks, sections } = state(doc, origin);
    if (blocks.has(id) || sections.has(id) || blocks.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw);
    doc.transact(() => {
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'gif'], ['assetId', gif.assetId], ['altText', gif.altText], ...(gif.decorative ? [['decorative', true] as [string, unknown]] : []), ['deleted', false]]));
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, gif };
}
export function removeDocumentGif(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), placement = validateDocumentBlockPlacement(raw), current = documentBlockPlacement(draft, id);
    if (JSON.stringify(current) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const block = blocks.get(id)!;
    if (block.get('type') !== 'gif' || block.get('deleted') !== false)
        throw new DocumentMoveConflict();
    const gif = materializeDocumentGif(id, block);
    const order = sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    doc.transact(() => {
        order.delete(index, 1);
        block.set('deleted', true);
    }, origin);
    return { placement, gif };
}
export function restoreDocumentGif(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  assertDocumentBlockReleased(doc, id);
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), block = blocks.get(id);
    if (!block || block.get('type') !== 'gif' || block.get('deleted') !== true)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), gif = materializeDocumentGif(id, block);
    doc.transact(() => {
        block.set('deleted', false);
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, gif };
}
