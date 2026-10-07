import * as Y from 'yjs';
import { buildCaptureDraft, decodeDraft } from './draft';
import type { CaptureDraftInput, DraftBootstrap } from './draft-types';
import type { DocumentBlockPlacement } from './document-ordering';
import { documentCaptureGap, demoCaptureGap } from './capture-gap-review';
import type { DemoScreenPlacement } from './demo-screen-operations';
import { DRAFT_MAX_ACTIONS, invalidDraft } from './draft-validation';

export type DocumentCaptureInsertion = DraftBootstrap & { insertedIds: string[] };
export type DemoCaptureInsertion = DraftBootstrap & { insertedIds: string[]; insertedGuideIds: string[] };

/** Prepare one complete batch on scratch bytes; persistence belongs to the authorized caller. */
export function prepareDocumentCaptureInsertion(
  state: Uint8Array, actions: readonly CaptureDraftInput[], raw: DocumentBlockPlacement,
): DocumentCaptureInsertion {
  const before = decodeDraft(state);
  if (before.kind !== 'document') return invalidDraft();
  const { section, index } = documentCaptureGap(before, raw);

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

/** Prepare a captured Demo batch without rewriting any pre-existing native nodes. */
export function prepareDemoCaptureInsertion(
  state: Uint8Array, actions: readonly CaptureDraftInput[], raw: DemoScreenPlacement,
): DemoCaptureInsertion {
  const before = decodeDraft(state);
  if (before.kind !== 'demo') return invalidDraft();
  const { chapter, parentIndex, index } = demoCaptureGap(before, raw);
  const following = index < chapter.screens.length || before.chapters.slice(parentIndex + 1).some(c => c.screens.length > 0);
  const captured = buildCaptureDraft('demo', before.title, before.summary, actions);
  if (captured.canonical.kind !== 'demo') return invalidDraft();
  const insertedIds = captured.canonical.chapters[0]!.screens.map(s => s.id);
  const insertedGuideIds = captured.canonical.chapters[0]!.screens.flatMap(s => s.overlays.map(o => o.id));
  const source = new Y.Doc(), scratch = new Y.Doc();
  try {
    Y.applyUpdate(source, captured.state); Y.applyUpdate(scratch, state);
    const root = scratch.getMap('draft'), additions = source.getMap('draft');
    const chapters = root.get('chapters') as Y.Map<Y.Map<unknown>>;
    const screens = root.get('screens') as Y.Map<Y.Map<unknown>>, overlays = root.get('overlays') as Y.Map<Y.Map<unknown>>;
    const newScreens = additions.get('screens') as Y.Map<Y.Map<unknown>>, newGuides = additions.get('overlays') as Y.Map<Y.Map<unknown>>;
    // Hidden Screens retain their native payloads and share the aggregate limit.
    if (screens.size + insertedIds.length > DRAFT_MAX_ACTIONS || overlays.size + insertedGuideIds.length > DRAFT_MAX_ACTIONS || [...insertedIds, ...insertedGuideIds]
      .some(id => screens.has(id) || overlays.has(id) || chapters.has(id))) return invalidDraft();
    const screenClones = insertedIds.map(id => { const node = newScreens.get(id)!.clone(); node.set('deleted', false); return node; });
    const guideClones = insertedGuideIds.map((id, offset) => {
      // Capture bootstrap creates exactly one Guide per Screen in the same order.
      const node = newGuides.get(id)!.clone(); node.set('deleted', false); node.set('screenId', insertedIds[offset]!);
      // Only the new batch's last Guide changes; existing destinations remain exact.
      if (following && offset === insertedGuideIds.length - 1) node.set('destination', new Y.Map<unknown>([['type', 'next']]));
      return node;
    });
    scratch.transact(() => {
      insertedIds.forEach((id, offset) => screens.set(id, screenClones[offset]!));
      insertedGuideIds.forEach((id, offset) => overlays.set(id, guideClones[offset]!));
      (chapters.get(chapter.id)!.get('screenOrder') as Y.Array<string>).insert(index, insertedIds);
    }, { captureInsertion: true });
    const prepared = Y.encodeStateAsUpdate(scratch);
    return { state: prepared, canonical: decodeDraft(prepared), insertedIds, insertedGuideIds };
  } finally { source.destroy(); scratch.destroy(); }
}
