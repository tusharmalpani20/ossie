import type { DemoScreenshotScreen, DemoDraft, DemoScreen, DemoTextNote, DemoTextNotePlacement } from '@ossie/shared';
import { demoTextNotePlacement, sameDemoTextNotePlacement } from './draft-demo-text-note-result';

export type DemoTextNoteDeletionReview = { draft: DemoDraft; note: DemoTextNote; placement: DemoTextNotePlacement; revision: number };
export type DemoTextNoteInsertionReview = { draft: DemoDraft; screen: DemoScreen; placement: DemoTextNotePlacement; revision: number };
// Include the complete rich tree: equal plain text can still have changed marks or links.
// Summary is unrelated to the named parent, retained note and mixed Overlay gap.
export const textNoteReviewKey = (draft: DemoDraft) => JSON.stringify({title:draft.title,chapters:draft.chapters});
export function textNoteContext(draft: DemoDraft, id: string) {
  for (const chapter of draft.chapters) for (const screen of chapter.screens) {
    if ("cardKind" in screen) continue;
    const note = screen.overlays.find((overlay): overlay is DemoTextNote => overlay.type === 'text' && overlay.id === id);
    if (note) return {chapter,screen,note,placement:demoTextNotePlacement(draft,id)};
  }
  return {chapter:undefined,screen:undefined,note:undefined,placement:null};
}
export function textNoteEndContext(draft: DemoDraft, screenId: string) {
  const screen = draft.chapters.flatMap(chapter=>chapter.screens).find((screen): screen is DemoScreenshotScreen=>screen.id===screenId && !("cardKind" in screen));
  return {screen,placement:screen?{screenId,previousOverlayId:screen.overlays.at(-1)?.id??null,nextOverlayId:null}:null};
}
const revisionValid = (revision: number) => Number.isSafeInteger(revision) && revision > 0 && revision <= 2147483646;
export function assertTextNoteInsertionReview(review: DemoTextNoteInsertionReview, current: DemoDraft, screenId: string) {
  const target = textNoteEndContext(review.draft,screenId);
  if (!target.screen || !target.placement || review.screen.id!==screenId ||
      JSON.stringify(target.screen)!==JSON.stringify(review.screen) ||
      !sameDemoTextNotePlacement(target.placement,review.placement) ||
      textNoteReviewKey(review.draft)!==textNoteReviewKey(current) || !revisionValid(review.revision))
    throw Error('The current Screen and Text note position could not be reviewed. Review the current position again.');
}
export function assertTextNoteDeletionReview(review: DemoTextNoteDeletionReview, current: DemoDraft, noteId: string, screenId: string) {
  const target = textNoteContext(review.draft,noteId);
  if (!target.note || target.screen?.id!==screenId || !target.placement ||
      JSON.stringify(target.note)!==JSON.stringify(review.note) ||
      !sameDemoTextNotePlacement(target.placement,review.placement) ||
      textNoteReviewKey(review.draft)!==textNoteReviewKey(current) || !revisionValid(review.revision))
    throw Error('The exact Text note and Screen position could not be reviewed. Review the current Text note again.');
}
