import { requireScreenshot } from "./test-demo-screenshot";
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, demoNavigation, type DemoDraft } from '@ossie/shared';
import { demoScreenDuplicationScreenName, demoScreenDuplicationGap, currentDemoScreenDuplicationGap, demoScreenDuplicationPreview, demoScreenDuplicationReviewKey } from './demo-screen-duplication-review';
function fixture() {
  return buildCaptureDraft('demo','Demo','',Array.from({length:3},(_,i)=>({assetId:createId(),width:800,height:600,instruction:`Screen ${i+1}`,altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.7}}))).canonical as DemoDraft;
}
test('duplication position keeps the source among exact adjacent gap options and does not mutate inputs',()=>{
  const draft=fixture(),chapter=draft.chapters[0]!,source=requireScreenshot(chapter.screens[1]!),original=structuredClone(draft);
  const gap=demoScreenDuplicationGap(draft,chapter.id,2);
  expect(gap).toEqual({chapterId:chapter.id,previousScreenId:source.id,nextScreenId:requireScreenshot(chapter.screens[2]!).id});
  const id=createId(),guideId=createId(),preview=demoScreenDuplicationPreview(draft,source.id,gap,id,[guideId]);
  expect(preview.chapters[0]!.screens.map(s=>s.id)).toEqual([requireScreenshot(chapter.screens[0]!).id,source.id,id,requireScreenshot(chapter.screens[2]!).id]);
  expect(draft).toEqual(original);
  expect(()=>demoScreenDuplicationGap(draft,chapter.id,-1)).toThrow();expect(()=>demoScreenDuplicationGap(draft,chapter.id,4)).toThrow();
});
test('review preview reports source/copy Next and start consequences with self destination remapped only in copy',()=>{
  const draft=fixture(),chapter=draft.chapters[0]!,source=requireScreenshot(chapter.screens[1]!),id=createId(),guideId=createId();
  const preview=demoScreenDuplicationPreview(draft,source.id,demoScreenDuplicationGap(draft,chapter.id,2),id,[guideId]);
  expect(requireGuide(requireScreenshot(preview.chapters[0]!.screens[2]!).overlays[0]!).destination).toEqual({type:'next'});
  const navigation=demoNavigation(preview);
  expect(navigation.next.find(n=>n.overlayId===requireGuide(source.overlays[0]!).id)?.targetScreenId).toBe(id);
  expect(navigation.next.find(n=>n.overlayId===guideId)?.targetScreenId).toBe(requireScreenshot(chapter.screens[2]!).id);
  expect(navigation.startScreenId).toBe(requireScreenshot(chapter.screens[0]!).id);
  requireGuide(source.overlays[0]!).destination={type:'screen',screenId:source.id};
  const self=demoScreenDuplicationPreview(draft,source.id,demoScreenDuplicationGap(draft,chapter.id,0),id,[guideId]);
  expect(demoNavigation(self).startScreenId).toBe(id);
  expect(requireGuide(requireScreenshot(self.chapters[0]!.screens[0]!).overlays[0]!).destination).toEqual({type:'screen',screenId:id});
  expect(requireGuide(requireScreenshot(self.chapters[0]!.screens[2]!).overlays[0]!).destination).toEqual({type:'screen',screenId:source.id});
});
test('stale gap offers explicit review after retained previous anchor, while missing anchors stay unavailable',()=>{
  const draft=fixture(),chapter=draft.chapters[0]!,gap=demoScreenDuplicationGap(draft,chapter.id,2),peer={...requireScreenshot(chapter.screens[2]!),id:createId(),title:'Peer inserted'};
  chapter.screens.splice(2,0,peer);
  expect(currentDemoScreenDuplicationGap(draft,gap)).toEqual({...gap,nextScreenId:peer.id});
  chapter.screens.splice(1,1);expect(currentDemoScreenDuplicationGap(draft,gap)).toBeNull();
  expect(currentDemoScreenDuplicationGap(draft,{...gap,chapterId:createId()})).toBeNull();
});
test('source body/appearance/Guide order and visible gap labels invalidate review; unrelated Summary does not',()=>{
  const draft=fixture(),source=requireScreenshot(draft.chapters[0]!.screens[1]!),original=demoScreenDuplicationReviewKey(draft,source.id);
  draft.summary='Harmless summary';expect(demoScreenDuplicationReviewKey(draft,source.id)).toBe(original);
  requireGuide(source.overlays[0]!).body='Peer body';expect(demoScreenDuplicationReviewKey(draft,source.id)).not.toBe(original);
  requireGuide(source.overlays[0]!).body='';requireGuide(source.overlays[0]!).appearance={placement:'top',pointerVisible:false};expect(demoScreenDuplicationReviewKey(draft,source.id)).not.toBe(original);
  delete requireGuide(source.overlays[0]!).appearance;requireScreenshot(draft.chapters[0]!.screens[2]!).title='Peer neighbor';expect(demoScreenDuplicationReviewKey(draft,source.id)).not.toBe(original);
  source.overlays.push({...requireGuide(source.overlays[0]!),id:createId(),title:'Second Guide'});const ordered=demoScreenDuplicationReviewKey(draft,source.id);
  source.overlays.reverse();expect(demoScreenDuplicationReviewKey(draft,source.id)).not.toBe(ordered);
  const gap=demoScreenDuplicationGap(draft,draft.chapters[0]!.id,2);draft.chapters[0]!.screens.splice(2,0,{...requireScreenshot(draft.chapters[0]!.screens[2]!),id:createId()});
  expect(()=>demoScreenDuplicationPreview(draft,source.id,gap,createId(),source.overlays.map(()=>createId()))).toThrow('position changed');
});

test('named reviewed neighbors distinguish equal titles using their actual global Screen ordinal', () => {
  const draft=fixture(),chapter=draft.chapters[0]!;
  requireScreenshot(chapter.screens[1]!).title='  Peer reviewed workspace067  ';requireScreenshot(chapter.screens[2]!).title=requireScreenshot(chapter.screens[1]!).title;
  expect(demoScreenDuplicationScreenName(draft,requireScreenshot(chapter.screens[1]!).id)).toBe('Screen 2 · “  Peer reviewed workspace067  ”');
  expect(demoScreenDuplicationScreenName(draft,requireScreenshot(chapter.screens[2]!).id)).toBe('Screen 3 · “  Peer reviewed workspace067  ”');
  const nextChapter={id:createId(),title:'Next Chapter',screens:[chapter.screens.pop()!]};draft.chapters.push(nextChapter);
  expect(demoScreenDuplicationScreenName(draft,nextChapter.screens[0]!.id)).toBe('Screen 3 · “  Peer reviewed workspace067  ”');
  expect(demoScreenDuplicationScreenName(draft,null)).toBe('No Screen');
  expect(demoScreenDuplicationScreenName(draft,createId())).toBe('Unavailable Screen');
});

test('mixed Screen copy preserves independent Text bodies and source geometry without creating a Next action', () => {
  const draft = fixture(), chapter = draft.chapters[0]!, source = requireScreenshot(chapter.screens[0]!);
  const note = {id:createId(),type:'text' as const,title:'  Review checklist  ',
    body:{type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:'Read the checklist',marks:[{type:'italic' as const}]}]}]},
    rect:{x:.1,y:.2,width:.4,height:.3},enabled:true as const};
  source.overlays.push(note);
  const ids = source.overlays.map(() => createId());
  const preview = demoScreenDuplicationPreview(draft, source.id, demoScreenDuplicationGap(draft, chapter.id, 1), createId(), ids);
  const copied = requireScreenshot(preview.chapters[0]!.screens[1]!).overlays[1]!;
  expect(copied).toEqual({...note,id:ids[1]!});
  if (copied.type !== 'text') throw Error('Expected Text note');
  copied.body.content = [{type:'paragraph',content:[{type:'text',text:'Changed copied body'}]}];
  copied.rect.x = .2;
  expect(note.body.content[0]!.content[0]!.text).toBe('Read the checklist');
  expect(note.rect.x).toBe(.1);
  expect(demoNavigation(preview).next.some(next => next.overlayId === ids[1])).toBe(false);
  const key = demoScreenDuplicationReviewKey(draft, source.id);
  note.body.content[0]!.content[0]!.text = 'Peer body';
  expect(demoScreenDuplicationReviewKey(draft, source.id)).not.toBe(key);
});
