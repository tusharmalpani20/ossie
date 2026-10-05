import type { DocumentBlock, DocumentBlockPlacement, DocumentDraft } from '@ossie/shared';

export type DocumentBlockDuplicationReview = { draft: DocumentDraft; block: DocumentBlock; placement: DocumentBlockPlacement; revision: number };

/** The source stays visible, so every existing block remains an ordinary gap neighbor. */
export function documentBlockDuplicationGap(draft: DocumentDraft, sectionId: string, index: number): DocumentBlockPlacement {
  const section = draft.sections.find(section => section.id === sectionId);
  if (!section || !Number.isSafeInteger(index) || index < 0 || index > section.blocks.length) throw new Error('Choose an available Section position.');
  return { sectionId, previousBlockId: section.blocks[index - 1]?.id ?? null, nextBlockId: section.blocks[index]?.id ?? null };
}

/** Suggest a current adjacent gap only for an explicit fresh review; retain the frozen proposal. */
export function currentDocumentBlockDuplicationGap(draft: DocumentDraft, placement: DocumentBlockPlacement): DocumentBlockPlacement | null {
  const section = draft.sections.find(section => section.id === placement.sectionId);
  if (!section) return null;
  const index = placement.previousBlockId === null ? 0 : section.blocks.findIndex(block => block.id === placement.previousBlockId) + 1;
  if (placement.previousBlockId !== null && index === 0) return null;
  return documentBlockDuplicationGap(draft, section.id, index);
}

/** Include the full copied payload and the displayed Section/block order and labels. */
export function documentBlockDuplicationReviewKey(draft: DocumentDraft, sourceId: string): string {
  return JSON.stringify(draft.sections.map(section => ({ id: section.id, title: section.title,
    blocks: section.blocks.map(block => block.id === sourceId ? block : { id: block.id, type: block.type, ...('title' in block ? { title: block.title } : {}) }),
  })));
}

export function documentBlockKindName(kind: DocumentBlock['type']): string {
  return kind === 'gif' ? 'GIF' : kind === 'step' ? 'Step' : kind === 'text' ? 'Text' : kind === 'tip' ? 'Tip' : kind === 'alert' ? 'Alert' : kind === 'header' ? 'Header' : 'Divider';
}
