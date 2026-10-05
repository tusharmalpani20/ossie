import * as Y from 'yjs';
import { buildCaptureDraft, decodeDraft } from './draft';
import type { CaptureDraftInput, DraftBootstrap } from './draft-types';
import { DocumentMoveConflict, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import { DRAFT_MAX_ACTIONS, invalidDraft } from './draft-validation';

export type DocumentCaptureInsertion = DraftBootstrap & { insertedIds: string[] };

/** Prepare one complete batch on scratch bytes; persistence belongs to the authorized caller. */
export function prepareDocumentCaptureInsertion(
  state: Uint8Array, actions: readonly CaptureDraftInput[], raw: DocumentBlockPlacement,
): DocumentCaptureInsertion {
  const before = decodeDraft(state);
  if (before.kind !== 'document') return invalidDraft();
  const placement = validateDocumentBlockPlacement(raw);
  const section = before.sections.find(value => value.id === placement.sectionId);
  if (!section) throw new DocumentMoveConflict('The destination Section is no longer available. Review the current Document.');
  const ids = section.blocks.map(value => value.id);
  const index = placement.nextBlockId === null ? ids.length : ids.indexOf(placement.nextBlockId);
  if (index < 0 || (ids[index - 1] ?? null) !== placement.previousBlockId || (ids[index] ?? null) !== placement.nextBlockId)
    throw new DocumentMoveConflict();

  // Reuse the exact capture payload grammar, without transplanting its root or Workflow Section.
  const captured = buildCaptureDraft('document', before.title, before.summary, actions);
  if (captured.canonical.kind !== 'document') return invalidDraft();
  const insertedIds = captured.canonical.sections[0]!.blocks.map(value => value.id);
  const source = new Y.Doc(), scratch = new Y.Doc();
  try {
    Y.applyUpdate(source, captured.state); Y.applyUpdate(scratch, state);
    const root = scratch.getMap('draft'), blocks = root.get('blocks') as Y.Map<Y.Map<unknown>>;
    const sections = root.get('sections') as Y.Map<Y.Map<unknown>>;
    const additions = source.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>;
    // Hidden records remain retained and count against the same aggregate bound.
    if (blocks.size + insertedIds.length > DRAFT_MAX_ACTIONS || insertedIds.some(id => blocks.has(id) || sections.has(id)))
      return invalidDraft();
    const clones = insertedIds.map(id => {
      const node = additions.get(id)!.clone(); node.set('deleted', false); return node;
    });
    scratch.transact(() => {
      insertedIds.forEach((id, offset) => blocks.set(id, clones[offset]!));
      (sections.get(section.id)!.get('blockOrder') as Y.Array<string>).insert(index, insertedIds);
    }, { captureInsertion: true });
    const prepared = Y.encodeStateAsUpdate(scratch);
    // Yjs transactions cannot roll back: failures discard scratch, never touch caller bytes.
    return { state: prepared, canonical: decodeDraft(prepared), insertedIds };
  } finally { source.destroy(); scratch.destroy(); }
}
