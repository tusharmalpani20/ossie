import { decodeDraft } from './draft';
import type { DraftKind, DocumentDraft, DocumentBlock, DemoDraft } from './draft-types';
import { invalidDraft } from './draft-validation';
import { DocumentMoveConflict, validateDocumentBlockPlacement, type DocumentBlockPlacement } from './document-ordering';
import { validateDemoScreenPlacement, type DemoScreenPlacement } from './demo-screen-operations';
import { captureGapGeometry } from './capture-gap-geometry';

export type CaptureGapNeighbor = { id: string; type: DocumentBlock['type'] | 'screen'; title: string | null; position: number; ordinal: number | null };
export type CaptureGapReview = { kind: DraftKind; parent: { id: string; title: string; position: number }; position: number; previous: CaptureGapNeighbor | null; next: CaptureGapNeighbor | null };
function gapIndex(ids: string[], previous: string | null, next: string | null) {
  const index = next === null ? ids.length : ids.indexOf(next);
  if (index < 0 || (ids[index-1] ?? null) !== previous || (ids[index] ?? null) !== next) throw new DocumentMoveConflict();
  return index;
}

/** Internal canonical-state helper shared by Demo review and scratch insertion. */
export function demoCaptureGap(draft: DemoDraft, raw: DemoScreenPlacement) {
  const placement = validateDemoScreenPlacement(raw), parentIndex = draft.chapters.findIndex(c => c.id === placement.chapterId);
  if (parentIndex < 0) throw new DocumentMoveConflict('The destination Chapter is no longer available. Review the current Demo.');
  const chapter = draft.chapters[parentIndex]!;
  return { placement, chapter, parentIndex, index: gapIndex(chapter.screens.map(s => s.id), placement.previousScreenId, placement.nextScreenId) };
}
/** Internal canonical-state helper shared by Document review and scratch insertion. */
export function documentCaptureGap(draft: DocumentDraft, raw: DocumentBlockPlacement) {
  const placement = validateDocumentBlockPlacement(raw), parentIndex = draft.sections.findIndex(s => s.id === placement.sectionId);
  if (parentIndex < 0) throw new DocumentMoveConflict('The destination Section is no longer available. Review the current Document.');
  const section = draft.sections[parentIndex]!;
  return { placement, section, parentIndex, index: gapIndex(section.blocks.map(b => b.id), placement.previousBlockId, placement.nextBlockId) };
}

/** Describes encoded geometry only. Caller must bind Content identity, scope and current authoring fences. */
export function describeCaptureGap(state: Uint8Array, kind: DraftKind, raw: unknown): CaptureGapReview {
  const draft = decodeDraft(state);
  if (draft.kind !== kind) return invalidDraft();
  const geometry = captureGapGeometry(draft);
  if (draft.kind === 'document') {
    const { parentIndex, index } = documentCaptureGap(draft, raw as DocumentBlockPlacement), selected = geometry[parentIndex]!;
    return { kind, parent: selected.parent, position: index + 1, previous: selected.entries[index - 1] ?? null, next: selected.entries[index] ?? null };
  }
  const { parentIndex, index } = demoCaptureGap(draft, raw as DemoScreenPlacement);
  const selected = geometry[parentIndex]!;
  return { kind, parent: selected.parent, position: index + 1, previous: selected.entries[index - 1] ?? null, next: selected.entries[index] ?? null };
}
