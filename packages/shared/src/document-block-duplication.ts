import * as Y from 'yjs';
import type { DocumentBlock, DocumentStep } from './draft-types';
import { DRAFT_MAX_ACTIONS, DRAFT_MAX_STATE_BYTES, draftId, invalidDraft, materializeDraft } from './draft-validation';
import { DocumentMoveConflict, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';

export type DocumentBlockDuplicateSource = {
  blockId: string;
  blockDigest: string;
  annotationIds: string[];
};

/** The caller supplies a materialized source; accepted text is never normalized again. */
export function copiedDocumentBlock(source: DocumentBlock, newBlockId: string, newAnnotationIds: string[]): DocumentBlock {
  draftId(newBlockId);
  const annotations = source.type === 'step' ? source.annotations : [];
  if (!Array.isArray(newAnnotationIds) || newAnnotationIds.length !== annotations.length) return invalidDraft();
  const oldIds = new Set([draftId(source.id), ...annotations.map(mark => draftId(mark.id))]);
  const freshIds = [newBlockId, ...newAnnotationIds.map(draftId)];
  if (new Set(freshIds).size !== freshIds.length || freshIds.some(id => oldIds.has(id))) return invalidDraft();
  const copy = structuredClone(source);
  copy.id = newBlockId;
  if (copy.type === 'step') copy.annotations = copy.annotations.map((mark, index) => ({ ...mark, id: newAnnotationIds[index]! }));
  return copy;
}

/** Clone visible native content, including formatting objects, without transplanting Yjs history. */
function freshValue(value: unknown): unknown {
  if (value instanceof Y.XmlText) {
    const copy = new Y.XmlText();
    copy.applyDelta(structuredClone(value.toDelta()));
    return copy;
  }
  if (value instanceof Y.XmlElement) {
    const copy = new Y.XmlElement(value.nodeName);
    for (const [key, attribute] of Object.entries(value.getAttributes())) copy.setAttribute(key, structuredClone(attribute));
    copy.insert(0, value.toArray().map(child => freshValue(child) as Y.XmlElement | Y.XmlText));
    return copy;
  }
  if (value instanceof Y.XmlFragment) {
    const copy = new Y.XmlFragment();
    copy.insert(0, value.toArray().map(child => freshValue(child) as Y.XmlElement | Y.XmlText));
    return copy;
  }
  if (value instanceof Y.Text) return new Y.Text(value.toString());
  if (value instanceof Y.Array) {
    const copy = new Y.Array<unknown>();
    copy.insert(0, value.toArray().map(freshValue));
    return copy;
  }
  if (value instanceof Y.Map) return new Y.Map([...value.entries()].map(([key, entry]) => [key, freshValue(entry)]));
  return structuredClone(value);
}

function insertCopy(doc: Y.Doc, sourceId: string, block: DocumentBlock, placement: DocumentBlockPlacement, index: number, origin: object) {
  const root = doc.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
  const sections = root.get('sections') as Y.Map<Y.Map<unknown>>;
  const copy = freshValue(blocks.get(sourceId)!) as Y.Map<unknown>;
  copy.set('id', block.id);
  copy.set('deleted', false);
  if (block.type === 'step') {
    const annotations = new Y.Array<DocumentStep['annotations'][number]>();
    annotations.insert(0, structuredClone(block.annotations));
    copy.set('annotations', annotations);
  }
  doc.transact(() => {
    blocks.set(block.id, copy);
    (sections.get(placement.sectionId)!.get('blockOrder') as Y.Array<string>).insert(index, [block.id]);
  }, origin);
}

/** Server scratch operation: validate the complete retained candidate before caller mutation. */
export function duplicateDocumentBlock(doc: Y.Doc, newBlockId: string, sourceBlockId: string, newAnnotationIds: string[], raw: DocumentBlockPlacement, origin: object): { block: DocumentBlock; placement: DocumentBlockPlacement } {
  if (!origin || typeof origin !== 'object') return invalidDraft();
  const draft = materializeDraft(doc);
  if (draft.kind !== 'document') return invalidDraft();
  const source = draft.sections.flatMap(section => section.blocks).find(block => block.id === draftId(sourceBlockId));
  if (!source) throw new DocumentMoveConflict('This source block is no longer available. Review the current Document.');
  const block = copiedDocumentBlock(source, newBlockId, newAnnotationIds), root = doc.getMap('draft');
  const blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>, sections = root.get('sections') as Y.Map<Y.Map<unknown>>;
  const ids = [block.id, ...newAnnotationIds];
  const retainedAnnotationIds = new Set([...blocks.values()].flatMap(value => value.get('type') === 'step'
    ? (value.get('annotations') as Y.Array<{ id: string }>).toArray().map(mark => mark.id) : []));
  // Allocation avoids existing IDs without changing the schema's per-Step mark uniqueness rule.
  if (blocks.size + 1 > DRAFT_MAX_ACTIONS || ids.some(id => blocks.has(id) || sections.has(id) || retainedAnnotationIds.has(id))) return invalidDraft();
  const placement = validateDocumentBlockPlacement(raw), section = draft.sections.find(section => section.id === placement.sectionId);
  if (!section) throw new DocumentMoveConflict('The destination Section is no longer available. Choose another Section.');
  const order = section.blocks.map(block => block.id), index = placement.nextBlockId === null ? order.length : order.indexOf(placement.nextBlockId);
  if (index < 0 || (order[index - 1] ?? null) !== placement.previousBlockId || (order[index] ?? null) !== placement.nextBlockId) throw new DocumentMoveConflict();
  const candidate = new Y.Doc({ gc: doc.gc });
  try {
    Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
    // Match native client/clock allocation so the preflight byte budget covers the actual copy.
    candidate.clientID = doc.clientID;
    insertCopy(candidate, source.id, block, placement, index, origin);
    if (Y.encodeStateAsUpdate(candidate).byteLength > DRAFT_MAX_STATE_BYTES) return invalidDraft();
    materializeDraft(candidate);
  } finally { candidate.destroy(); }
  insertCopy(doc, source.id, block, placement, index, origin);
  return { block, placement };
}
