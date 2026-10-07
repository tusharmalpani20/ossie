import { requireScreenshot } from "./test-demo-screenshot";
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, decodeDraft, type DemoDraft, type DemoTextNote } from '@ossie/shared';
import { assertTextNoteDeletionReview, assertTextNoteInsertionReview, textNoteContext, textNoteReviewKey } from './demo-text-note-dialog-review';

function fixture() {
  const draft = decodeDraft(buildCaptureDraft('demo', 'Demo', '', [{assetId:createId(),width:800,height:600,instruction:'Choose workspace',altText:'Workspace',sourceUrl:null,click:{x:.5,y:.5}}]).state);
  if (draft.kind !== 'demo') throw Error('Demo required');
  const screen = requireScreenshot(draft.chapters[0]!.screens[0]!);
  const note: DemoTextNote = {id:createId(),type:'text',title:' Caption ',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Same words',marks:[{type:'bold'}]}]}]},rect:{x:.1,y:.2,width:.4,height:.3},enabled:true};
  screen.overlays.push(note);
  return {draft,screen,note};
}
test('destructive review preserves literal rich body and mixed neighbours, rejecting formatting-only mismatch', () => {
  const f = fixture(), placement = textNoteContext(f.draft,f.note.id).placement!;
  const review = {draft:structuredClone(f.draft),note:structuredClone(f.note),placement,revision:4};
  expect(() => assertTextNoteDeletionReview(review,f.draft,f.note.id,f.screen.id)).not.toThrow();
  expect(review.note.title).toBe(' Caption ');
  expect(placement.previousOverlayId).toBe(f.screen.overlays[0]!.id);
  const peer = structuredClone(f.draft), changed = requireScreenshot(peer.chapters[0]!.screens[0]!).overlays[1]!;
  if (changed.type !== 'text') throw Error('Note required');
  const paragraph = changed.body.content[0]!;
  if (paragraph.type !== 'paragraph') throw Error('Paragraph required');
  const text = paragraph.content[0]!;
  if (text.type !== 'text') throw Error('Text required');
  text.marks = [{type:'italic'}];
  expect(textNoteReviewKey(peer)).not.toBe(textNoteReviewKey(f.draft));
  expect(() => assertTextNoteDeletionReview(review,peer,f.note.id,f.screen.id)).toThrow();
  expect(() => assertTextNoteDeletionReview({...review,note:changed},f.draft,f.note.id,f.screen.id)).toThrow();
  expect(() => assertTextNoteDeletionReview({...review,placement:{...placement,previousOverlayId:null}},f.draft,f.note.id,f.screen.id)).toThrow();
});
test('fresh insertion review binds the full Screen, exact mixed end gap and current snapshot', () => {
  const f = fixture(), placement = {screenId:f.screen.id,previousOverlayId:f.note.id,nextOverlayId:null};
  const review = {draft:structuredClone(f.draft),screen:structuredClone(f.screen),placement,revision:4};
  expect(() => assertTextNoteInsertionReview(review,f.draft,f.screen.id)).not.toThrow();
  expect(() => assertTextNoteInsertionReview({...review,placement:{...placement,previousOverlayId:f.screen.overlays[0]!.id}},f.draft,f.screen.id)).toThrow();
  expect(() => assertTextNoteInsertionReview({...review,screen:{...review.screen,title:'Different Screen'}},f.draft,f.screen.id)).toThrow();
  expect(() => assertTextNoteInsertionReview(review,f.draft,createId())).toThrow();
  const current: DemoDraft = structuredClone(f.draft); requireScreenshot(current.chapters[0]!.screens[0]!).title = 'Peer renamed';
  expect(() => assertTextNoteInsertionReview(review,current,f.screen.id)).toThrow();
  expect(() => assertTextNoteInsertionReview({...review,revision:0},f.draft,f.screen.id)).toThrow();
});
