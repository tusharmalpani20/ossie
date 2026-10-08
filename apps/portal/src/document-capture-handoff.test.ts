import { expect, test } from 'bun:test';
import { prepareDocumentCaptureHint } from './document-capture-handoff';
const contentId='01K6M000000000000000000002', projectId='01K6M000000000000000000001', sectionId='01K6M000000000000000000003';
const previous='01K6M000000000000000000004', next='01K6M000000000000000000005';
const scope={origin:'https://ossie.example',projectId,contentId,generation:2};
const placement={sectionId,previousBlockId:previous,nextBlockId:next};
const saved=()=>({content:{id:contentId,projectId,kind:'document',generation:2,revision:9},draft:{kind:'document',sections:[{id:sectionId,blocks:[{id:previous},{id:next}]}]}});
test('fresh saved state prepares the original exact gap without retaining prose or mutating it',()=>{
 const receipt=saved(),before=JSON.stringify(receipt),anchor={...placement};
 const hint=prepareDocumentCaptureHint(scope,anchor,receipt);
 expect(hint).toEqual({version:1,origin:scope.origin,projectId,destination:{type:'existing',kind:'document',contentId,expectedGeneration:2,expectedRevision:9,placement}});
 anchor.nextBlockId=previous;expect(hint.destination.placement.nextBlockId).toBe(next);
 expect(JSON.stringify(receipt)).toBe(before);
});
test('moved neighbors and changed scope/generation refuse instead of finding another position',()=>{
 for(const patch of [{id:next},{projectId:next},{kind:'demo'},{generation:3},{revision:0}]){
  const receipt=saved();Object.assign(receipt.content,patch);expect(()=>prepareDocumentCaptureHint(scope,placement,receipt)).toThrow();
 }
 const receipt=saved();receipt.draft.sections[0]!.blocks.reverse();expect(()=>prepareDocumentCaptureHint(scope,placement,receipt)).toThrow();
 expect(()=>prepareDocumentCaptureHint(scope,{...placement,sectionId:next},saved())).toThrow();
});
test('first, last and empty positions retain literal boundaries',()=>{
 for(const [blocks,anchor] of [
  [[{id:previous},{id:next}],{sectionId,previousBlockId:null,nextBlockId:previous}],
  [[{id:previous},{id:next}],{sectionId,previousBlockId:next,nextBlockId:null}],
  [[],{sectionId,previousBlockId:null,nextBlockId:null}],
 ] as const){
  const receipt=saved();receipt.draft.sections[0]!.blocks=[...blocks];
  expect(prepareDocumentCaptureHint(scope,anchor,receipt).destination.placement).toEqual(anchor);
 }
 for(const raw of [null,{}, {content:saved().content,draft:{kind:'document',sections:null}}])expect(()=>prepareDocumentCaptureHint(scope,placement,raw)).toThrow();
});
