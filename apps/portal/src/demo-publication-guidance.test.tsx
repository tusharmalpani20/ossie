import {expect, test} from 'bun:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildCaptureDraft,createId,demoPublicationReadiness,type DemoDraft,type DemoGuide,type DemoCta} from '@ossie/shared';
import {DemoNavigationIssues} from './DemoNavigationIssues';

function fixture(kinds: ('guide'|'cta')[]):DemoDraft {
 const draft=buildCaptureDraft('demo','Repair navigation','',[{assetId:createId(),width:800,height:600,instruction:'Continue',altText:'Synthetic reference image',sourceUrl:null,click:{x:.5,y:.5}}]).canonical as DemoDraft;
 const screen=draft.chapters[0]!.screens[0]!;
 const guide=screen.overlays[0] as DemoGuide;
 screen.overlays=kinds.map(kind=>kind==='guide'?{...structuredClone(guide),id:createId(),destination:{type:'screen',screenId:screen.id}}:{id:createId(),type:'cta',title:'Continue CTA',accessibleText:'Continue this Demo',rect:{x:.1,y:.1,width:.4,height:.2},trigger:'click',enabled:true,destination:{type:'screen',screenId:screen.id},style:'primary'} as DemoCta);
 return draft;
}
test.each([['guide'],['cta'],['guide','cta']] as ('guide'|'cta')[][])('unreachable Finish guidance supports every available action in %j',(...kinds)=>{
 const draft=fixture(kinds),before=JSON.stringify(draft),html=renderToStaticMarkup(<DemoNavigationIssues draft={draft}/>);
 expect(demoPublicationReadiness(draft).ready).toBe(false);
 expect(html).toContain("This warning is about the whole Demo.");
 expect(html).toContain('Viewers can’t reach the end of this Demo. Check the route from the first screen, and make sure a Guide or button leads to Finish.');
 expect(html).toContain('You can keep editing. Fix these issues before publishing.');
 expect(JSON.stringify(draft)).toBe(before);
});

import {demoPublicationIssueCopy} from './demo-publication-issue-copy';

test.each(['guide','cta'] as const)('%s destination issues name the exact action while preserving blockers and locations',kind=>{
 for(const code of ['missing-screen','missing-chapter','empty-chapter','terminal-next'] as const){
  const draft=fixture([kind]),chapter=draft.chapters[0]!,screen=chapter.screens[0]!,overlay=screen.overlays[0] as DemoGuide|DemoCta;
  const empty={id:createId(),title:'Empty destination',screens:[]};draft.chapters.push(empty);
  overlay.destination=code==='terminal-next'?{type:'next'}:code==='missing-screen'?{type:'screen',screenId:createId()}:{type:'chapter',chapterId:code==='empty-chapter'?empty.id:createId()};
  const before=JSON.stringify(draft),readiness=demoPublicationReadiness(draft),issue=readiness.issues.find(issue=>issue.code===code)!;
  expect(readiness.ready).toBe(false);
  expect(issue.location).toEqual({field:'destination',chapterId:chapter.id,screenId:screen.id,overlayId:overlay.id});
  const copy=demoPublicationIssueCopy(draft,issue),label=kind==='cta'?'CTA':'Guide';
  expect(copy.action).toBe(`Fix ${label} destination`);
  const visibleName = kind === 'cta' ? 'button' : 'Guide';
  expect(copy.text).toStartWith(`This ${visibleName}’s `);
  if(code==='missing-screen')expect(copy.text).toBe(`This ${visibleName}’s linked screen was deleted. Choose another screen.`);
  expect(JSON.stringify(draft)).toBe(before);
 }
});

test.each([['guide'],['cta'],['guide','cta']] as ('guide'|'cta')[][])('publication no-Finish copy supports %j actions',(...kinds)=>{
 const draft=fixture(kinds),issue=demoPublicationReadiness(draft).issues.find(issue=>issue.code==='no-reachable-finish')!;
 expect(demoPublicationIssueCopy(draft,issue)).toEqual({text:'Viewers can’t reach the end of this Demo. Check the route from the first screen, and make sure a Guide or button leads to Finish.',action:'Review Finish navigation'});
});
