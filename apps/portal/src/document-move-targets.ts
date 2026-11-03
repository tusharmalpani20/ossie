import { documentBlockPlacement, documentSectionPlacement, type DocumentDraft, type DocumentBlockMove, type DocumentSectionMove } from '@ossie/shared';

/** Neighbor proposals exclude the source exactly as the guarded move API requires. */
export function adjacentBlockMove(draft: DocumentDraft, blockId: string, direction: -1 | 1): DocumentBlockMove | null {
  const section = draft.sections.find(section => section.blocks.some(block => block.id === blockId));
  if (!section) return null;
  const index = section.blocks.findIndex(block => block.id === blockId), target = index + direction;
  if (target < 0 || target >= section.blocks.length) return null;
  const others = section.blocks.filter(block => block.id !== blockId);
  return { blockId, source: documentBlockPlacement(draft, blockId), destination: {
    sectionId: section.id, previousBlockId: others[target - 1]?.id ?? null, nextBlockId: others[target]?.id ?? null,
  } };
}
export function adjacentSectionMove(draft: DocumentDraft, sectionId: string, direction: -1 | 1): DocumentSectionMove | null {
  const index = draft.sections.findIndex(section => section.id === sectionId), target = index + direction;
  if (index < 0 || target < 0 || target >= draft.sections.length) return null;
  const others = draft.sections.filter(section => section.id !== sectionId);
  return { sectionId, source: documentSectionPlacement(draft, sectionId), destination: {
    previousSectionId: others[target - 1]?.id ?? null, nextSectionId: others[target]?.id ?? null,
  } };
}
