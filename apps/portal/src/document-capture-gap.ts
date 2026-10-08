import type { DocumentBlockPlacement, DocumentDraft } from '@ossie/shared';
/** The editor's original neighboring identities must still describe this same visible gap. */
export function documentCaptureGapPresent(draft: DocumentDraft | null, placement: DocumentBlockPlacement): boolean {
 const section = draft?.sections.find(row => row.id === placement.sectionId);
 if (!section) return false;
 const ids = section.blocks.map(block => block.id), index = placement.nextBlockId === null ? ids.length : ids.indexOf(placement.nextBlockId);
 return index >= 0 && (ids[index - 1] ?? null) === placement.previousBlockId && (ids[index] ?? null) === placement.nextBlockId;
}
