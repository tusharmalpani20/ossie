import { expect, test } from 'bun:test';
import { prepareDemoCaptureHint } from './demo-capture-handoff';
const contentId='01K6M000000000000000000002', projectId='01K6M000000000000000000001', chapterId='01K6M000000000000000000003';
const previous='01K6M000000000000000000004', next='01K6M000000000000000000005';
const scope={origin:'https://ossie.example',projectId,contentId,generation:2};
const placement={chapterId,previousScreenId:previous,nextScreenId:next};
const saved=()=>({content:{id:contentId,projectId,kind:'demo',generation:2,revision:9},draft:{kind:'demo',chapters:[{id:chapterId,screens:[{id:previous},{id:next}]}]}});
test('fresh saved state prepares the original exact gap without retaining prose or mutating it',()=>{
 const receipt=saved(),before=JSON.stringify(receipt),anchor={...placement};
 const hint=prepareDemoCaptureHint(scope,anchor,receipt);
 expect(hint).toEqual({version:1,origin:scope.origin,projectId,destination:{type:'existing',kind:'demo',contentId,expectedGeneration:2,expectedRevision:9,placement}});
 anchor.nextScreenId=previous;expect(hint.destination.placement.nextScreenId).toBe(next);
 expect(JSON.stringify(receipt)).toBe(before);
});
test('moved neighbors and changed scope/generation refuse instead of finding another position',()=>{
 for(const patch of [{id:next},{projectId:next},{kind:'document'},{generation:3},{revision:0}]){
  const receipt=saved();Object.assign(receipt.content,patch);expect(()=>prepareDemoCaptureHint(scope,placement,receipt)).toThrow();
 }
 const receipt=saved();receipt.draft.chapters[0]!.screens.reverse();expect(()=>prepareDemoCaptureHint(scope,placement,receipt)).toThrow();
 expect(()=>prepareDemoCaptureHint(scope,{...placement,chapterId:next},saved())).toThrow();
});
test('first, last and empty positions retain literal boundaries',()=>{
 for(const [screens,anchor] of [
  [[{id:previous},{id:next}],{chapterId,previousScreenId:null,nextScreenId:previous}],
  [[{id:previous},{id:next}],{chapterId,previousScreenId:next,nextScreenId:null}],
  [[],{chapterId,previousScreenId:null,nextScreenId:null}],
 ] as const){
  const receipt=saved();receipt.draft.chapters[0]!.screens=[...screens];
  expect(prepareDemoCaptureHint(scope,anchor,receipt).destination.placement).toEqual(anchor);
 }
 for(const raw of [null,{}, {content:saved().content,draft:{kind:'demo',chapters:null}}])expect(()=>prepareDemoCaptureHint(scope,placement,raw)).toThrow();
});
