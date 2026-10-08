import type { DemoDraft, DemoScreenPlacement } from '@ossie/shared';
/** Labels may change; only the original Chapter and adjacent Screen identities own this gap. */
export function demoCaptureGapPresent(draft: DemoDraft | null, placement: DemoScreenPlacement): boolean {
 const chapter = draft?.chapters.find(row => row.id === placement.chapterId);
 if (!chapter) return false;
 const ids = chapter.screens.map(row => row.id);
 const index = placement.nextScreenId === null ? ids.length : ids.indexOf(placement.nextScreenId);
 return index >= 0 && (ids[index - 1] ?? null) === placement.previousScreenId && (ids[index] ?? null) === placement.nextScreenId;
}
