import { requireScreenshot } from "./test-demo-screenshot";
import { requireGuide } from "../../../packages/shared/src/test-demo-guide";
import { expect, test } from 'bun:test';
import { buildCaptureDraft, createId, type DemoDraft } from '@ossie/shared';
import { demoScreenReplacementPreview, demoScreenReplacementReviewKey, demoScreenReplacementInbound, demoScreenReplacementAltError } from './demo-screen-replacement-review';
function fixture() { return buildCaptureDraft('demo','Demo','',Array.from({length:2},()=>({assetId:createId(),width:640,height:360,instruction:'  Source  ',altText:'Screenshot',sourceUrl:null,click:{x:.2,y:.7}}))).canonical as DemoDraft; }
test('replacement preview preserves literal Guide payload and normalized geometry across aspect ratios, without mutating input',()=>{
 const draft=fixture(),source=requireScreenshot(draft.chapters[0]!.screens[0]!),before=structuredClone(draft);requireGuide(source.overlays[0]!).body='  Complete body\nwith spacing  ';requireGuide(source.overlays[0]!).appearance={placement:'bottom',pointerVisible:false};source.crop={x:.25,y:.25,width:.5,height:.5};
 const original=structuredClone(draft),screen=demoScreenReplacementPreview(source,{assetId:createId(),altText:'  Portrait source  ',width:360,height:640},true);
 expect(screen.overlays).toEqual(source.overlays);expect(screen.overlays[0]).not.toBe(source.overlays[0]);expect(screen.id).toBe(source.id);expect(screen.title).toBe(source.title);expect(screen.altText).toBe('  Portrait source  ');expect(screen.width).toBe(360);expect(screen.height).toBe(640);expect(draft).toEqual(original);
 expect(screen.crop).toEqual(source.crop);expect(screen.crop).not.toBe(source.crop);screen.crop!.x=.4;expect(source.crop.x).toBe(.25);
 expect(demoScreenReplacementPreview(source,{assetId:createId(),altText:'Different',width:360,height:640},false).overlays).toEqual([]);expect(before.chapters[0]!.screens[1]).toEqual(draft.chapters[0]!.screens[1]);
});
test('review detects full source, labels, navigation and visible order changes while ignoring unrelated summary',()=>{
 const draft=fixture(),source=requireScreenshot(draft.chapters[0]!.screens[0]!),key=demoScreenReplacementReviewKey(draft,source.id);draft.summary='Other prose';expect(demoScreenReplacementReviewKey(draft,source.id)).toBe(key);
 for(const mutate of [(d:DemoDraft)=>{requireScreenshot(d.chapters[0]!.screens[0]!).width=360;},(d:DemoDraft)=>{requireScreenshot(d.chapters[0]!.screens[0]!).crop={x:.25,y:.25,width:.5,height:.5};},(d:DemoDraft)=>{requireGuide(requireScreenshot(d.chapters[0]!.screens[0]!).overlays[0]!).body='Peer';},(d:DemoDraft)=>{requireScreenshot(d.chapters[0]!.screens[1]!).title='Peer';},(d:DemoDraft)=>{d.chapters[0]!.screens.reverse();},(d:DemoDraft)=>{requireGuide(requireScreenshot(d.chapters[0]!.screens[1]!).overlays[0]!).destination={type:'screen',screenId:source.id};}]) {const copy=structuredClone(draft);mutate(copy);expect(demoScreenReplacementReviewKey(copy,source.id)).not.toBe(key);}
});
test('review identifies surviving explicit inbound Screen destinations with literal titles',()=>{
 const draft=fixture(),source=requireScreenshot(draft.chapters[0]!.screens[0]!),other=requireGuide(requireScreenshot(draft.chapters[0]!.screens[1]!).overlays[0]!);other.destination={type:'screen',screenId:source.id};
 expect(demoScreenReplacementInbound(draft,source)).toEqual([{screenId:requireScreenshot(draft.chapters[0]!.screens[1]!).id,guideId:other.id,title:other.title,targetId:source.id}]);other.destination={type:'finish'};expect(demoScreenReplacementInbound(draft,source)).toEqual([]);
});
test('alt description requires meaningful valid Unicode and preserves literal accepted input',()=>{
 expect(demoScreenReplacementAltError('   ')).toBeTruthy();expect(demoScreenReplacementAltError('x'.repeat(1001))).toBeTruthy();expect(demoScreenReplacementAltError('\ud800')).toBeTruthy();expect(demoScreenReplacementAltError('  Portrait 🐙  ')).toBe('');
});

test('replacement retains passive Highlight geometry and tooltip while inbound review counts only authored links',()=>{
 const draft=fixture(),source=requireScreenshot(draft.chapters[0]!.screens[0]!),other=requireScreenshot(draft.chapters[0]!.screens[1]!);
 const highlight={id:createId(),type:'highlight' as const,title:'Target',tooltip:'  Literal tooltip  ',rect:{x:.1,y:.2,width:.3,height:.4},style:'scrim' as const,intensity:'high' as const,color:'highlight' as const,enabled:true as const};
 source.overlays.push(highlight);other.overlays.push({...highlight,id:createId()});
 requireGuide(other.overlays[0]!).destination={type:'screen',screenId:source.id};
 expect(demoScreenReplacementInbound(draft,source)).toEqual([{screenId:other.id,guideId:other.overlays[0]!.id,title:other.overlays[0]!.title,targetId:source.id}]);
 const copy=demoScreenReplacementPreview(source,{assetId:createId(),altText:'Portrait',width:360,height:640},true);
 expect(copy.overlays.at(-1)).toEqual(highlight);expect(copy.overlays.at(-1)).not.toBe(highlight);
 const copied=copy.overlays.at(-1)!;if(copied.type!=='highlight')throw Error('Expected Highlight');copied.rect.x=.2;expect(highlight.rect.x).toBe(.1);
 const key=demoScreenReplacementReviewKey(draft,source.id);highlight.tooltip='Changed tooltip';expect(demoScreenReplacementReviewKey(draft,source.id)).not.toBe(key);
});

test('replacement retains Text rich body and rect while excluding passive notes from inbound destinations', () => {
  const draft = fixture(), source = requireScreenshot(draft.chapters[0]!.screens[0]!), other = requireScreenshot(draft.chapters[0]!.screens[1]!);
  const note = {id:createId(),type:'text' as const,title:'Review checklist',
    body:{type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:'Check the mobile layout',marks:[{type:'bold' as const}]}]}]},
    rect:{x:.1,y:.2,width:.4,height:.3},enabled:true as const};
  source.overlays.push(note); other.overlays.push({...structuredClone(note),id:createId()});
  requireGuide(other.overlays[0]!).destination = {type:'screen',screenId:source.id};
  expect(demoScreenReplacementInbound(draft, source)).toHaveLength(1);
  const copy = demoScreenReplacementPreview(source,{assetId:createId(),altText:'Portrait',width:360,height:640},true);
  const retained = copy.overlays.at(-1)!;
  expect(retained).toEqual(note);
  if (retained.type !== 'text') throw Error('Expected Text note');
  retained.body.content = [{type:'paragraph',content:[]}]; retained.rect.width = .2;
  expect(note.body.content[0]!.content[0]!.text).toBe('Check the mobile layout');
  expect(note.rect.width).toBe(.4);
  expect(demoScreenReplacementPreview(source,{assetId:createId(),altText:'Portrait',width:360,height:640},false).overlays).toEqual([]);
  const key = demoScreenReplacementReviewKey(draft, source.id);
  note.body.content[0]!.content[0]!.text = 'Peer updated body';
  expect(demoScreenReplacementReviewKey(draft, source.id)).not.toBe(key);
});
