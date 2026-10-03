import { assertDocumentBlockReleased } from "./document-section-ownership";
import * as Y from 'yjs';
import type { DocumentStep, DocumentDraft } from './draft-types';
import { draftId, invalidDraft, materializeDraft, materializeDocumentStep, DRAFT_MAX_ACTIONS } from './draft-validation';
import { DocumentMoveConflict, documentBlockPlacement, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
export type DocumentStepRecord = {
    id: string;
    managed: boolean;
    deleted: boolean;
    step: DocumentStep;
};
export function normalizeDocumentStepTitle(value: unknown): string {
    if (typeof value !== 'string')
        return invalidDraft();
    const title = value.trim();
    if (!title || title.length > 1000 || title.includes('\0') || Array.from(title).some(char => char.length === 1 && char.charCodeAt(0) >= 0xd800 && char.charCodeAt(0) <= 0xdfff))
        return invalidDraft();
    return title;
}
export function initialDocumentStep(id: string, title: string): DocumentStep {
    return { id: draftId(id), type: 'step', title: normalizeDocumentStepTitle(title), body: { type: 'doc', content: [{ type: 'paragraph', content: [] }] }, sourceUrl: null, assetId: null, altText: '', annotations: [] };
}
export function canonicalInitialDocumentStep(id: string, title: string): string {
    return JSON.stringify(initialDocumentStep(id, title));
}
export function documentStepRecords(doc: Y.Doc): DocumentStepRecord[] {
    const draft = materializeDraft(doc);
    if (draft.kind !== 'document')
        return [];
    const blocks = doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    return [...blocks].flatMap(([id, block]) => block.get('type') === 'step' ? [{ id, managed: block.has('deleted'), deleted: block.get('deleted') === true, step: materializeDocumentStep(id, block) }] : []).sort((a, b) => a.id.localeCompare(b.id));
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
export function createDocumentStep(doc: Y.Doc, id: string, title: string, raw: DocumentBlockPlacement, origin: object) {
    const step = initialDocumentStep(id, title), { draft, blocks, sections } = state(doc, origin);
    if (blocks.has(id) || sections.has(id) || blocks.size >= DRAFT_MAX_ACTIONS)
        return invalidDraft();
    const { placement, index } = gap(draft, raw), name = new Y.Text(), alt = new Y.Text(), body = new Y.XmlFragment();
    name.insert(0, step.title);
    body.insert(0, [new Y.XmlElement('paragraph')]);
    doc.transact(() => {
        blocks.set(id, new Y.Map<unknown>([['id', id], ['type', 'step'], ['title', name], ['body', body], ['sourceUrl', null], ['assetId', null], ['altText', alt], ['annotations', new Y.Array()], ['deleted', false]]));
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, step };
}
export function removeDocumentStep(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), placement = validateDocumentBlockPlacement(raw), current = documentBlockPlacement(draft, id);
    if (JSON.stringify(current) !== JSON.stringify(placement))
        throw new DocumentMoveConflict();
    const block = blocks.get(id)!;
    if (block.get('type') !== 'step' || block.get('deleted') === true)
        throw new DocumentMoveConflict();
    const step = materializeDocumentStep(id, block);
    const order = sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>, index = order.toArray().indexOf(id);
    doc.transact(() => {
        order.delete(index, 1);
        block.set('deleted', true);
    }, origin);
    return { placement, step };
}
export function restoreDocumentStep(doc: Y.Doc, id: string, raw: DocumentBlockPlacement, origin: object) {
  assertDocumentBlockReleased(doc, id);
    draftId(id);
    const { draft, blocks, sections } = state(doc, origin), block = blocks.get(id);
    if (!block || block.get('type') !== 'step' || block.get('deleted') !== true)
        throw new DocumentMoveConflict();
    const { placement, index } = gap(draft, raw), step = materializeDocumentStep(id, block);
    doc.transact(() => {
        block.set('deleted', false);
        (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [id]);
    }, origin);
    return { placement, step };
}
