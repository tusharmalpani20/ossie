import { expect, test, spyOn } from 'bun:test';
import * as Y from 'yjs';
import { buildCaptureDraft, createDemoHighlight, createId, decodeDraft, canonicalInitialDemoHighlight, type DemoDraft, type DemoHighlightInput, type DemoHighlightProposal, type DemoHighlightStatus } from '@ossie/shared';
import { demoHighlightDigest, validateDemoHighlightResult, validateDemoHighlightMerge } from './draft-demo-highlight-result';
async function fixture() {
 const doc=new Y.Doc();Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:800,height:600,instruction:'Captured',altText:'Screenshot',sourceUrl:null,click:{x:.5,y:.5}}]).state);
 const original=decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,screen=original.chapters[0]!.screens[0]!,id=createId(),uuid=crypto.randomUUID();
 const input:DemoHighlightInput={title:'Highlight',tooltip:'Literal <b>text</b>',rect:{x:.1,y:.2,width:.3,height:.4},style:'outline',intensity:'medium',color:'highlight'};
 const placement={screenId:screen.id,previousOverlayId:screen.overlays[0]!.id,nextOverlayId:null};createDemoHighlight(doc,id,input,placement,{});
 const proposal:DemoHighlightProposal={generation:1,action:'create',highlightId:null,highlight:input,placement,expectedRevision:3,sourceOperationId:null,expectedOperationId:null};
 const operation={operationId:uuid,action:'create' as const,highlightId:id,placement,highlightDigest:await demoHighlightDigest(canonicalInitialDemoHighlight(id,input)),sourceOperationId:null,generation:1,revision:4};
 const value:DemoHighlightStatus={operation,content:{id:createId(),projectId:createId(),kind:'demo',title:'Demo',generation:1,revision:4},draft:decodeDraft(Y.encodeStateAsUpdate(doc)) as DemoDraft,stateBase64:Buffer.from(Y.encodeStateAsUpdate(doc)).toString('base64')};
 return {doc,value,attempt:{id:uuid,proposal,expectedDigest:null}};
}
test('Highlight result rejects a forged current projection or native bytes even at a later revision',async()=>{
 for(const kind of ['projection','native','title','revision','generation'] as const){
  const f=await fixture();try{
   f.value.content.revision=8;
   if(kind==='projection')f.value.draft.summary='Forged summary';
   if(kind==='native'){const map=(f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.value.operation!.highlightId)!;map.set('rect',{x:.1,y:.2,width:.3,height:.4});f.value.stateBase64=Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');}
   if(kind==='title')f.value.content.title='Wrong title';
   if(kind==='revision')f.value.content.revision=2147483648;
   if(kind==='generation')f.value.content.generation=1000000000;
   await expect(validateDemoHighlightResult(f.value,f.attempt,1)).rejects.toThrow();
  }finally{f.doc.destroy();}
 }
});
test('historical Highlight receipt is independent of a newer strict current envelope',async()=>{
 const f=await fixture();try{
  const newer=buildCaptureDraft('demo','New generation','',[{assetId:createId(),width:640,height:480,instruction:'New capture',altText:'New screenshot',sourceUrl:null,click:{x:.2,y:.3}}]);
  f.value={...f.value,content:{...f.value.content,generation:2,revision:1,title:'New generation'},draft:newer.canonical as DemoDraft,stateBase64:Buffer.from(newer.state).toString('base64')};
  expect((await validateDemoHighlightResult(f.value,f.attempt,1)).operation).toEqual(f.value.operation!);
  f.value.draft.summary='Forged new generation projection';
  await expect(validateDemoHighlightResult(f.value,f.attempt,1)).rejects.toThrow();
 }finally{f.doc.destroy();}
});


test('receipt validation keeps one current response snapshot while SHA is pending',async()=>{
 const f=await fixture();let release!:()=>void,entered=false;
 const held=new Promise<void>(resolve=>release=resolve),original=crypto.subtle.digest.bind(crypto.subtle);
 const map=(f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.value.operation!.highlightId)!;
 map.set('style','scrim');f.value.draft=decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft;f.value.stateBase64=Buffer.from(Y.encodeStateAsUpdate(f.doc)).toString('base64');
 const spy=spyOn(crypto.subtle,'digest').mockImplementation(async(...args:Parameters<typeof crypto.subtle.digest>)=>{entered=true;await held;return original(...args);});
 const outcome=validateDemoHighlightResult(f.value,f.attempt,1);
 try{expect(entered).toBe(true);f.value.content.revision=5;release();await expect(outcome).rejects.toThrow('full Highlight');}
 finally{release();spy.mockRestore();f.doc.destroy();}
});


test('local/native merge preflight preserves peer prose and rejects a malformed retained container without mutation',async()=>{
 const f=await fixture();try{
  const bytes=Uint8Array.from(atob(f.value.stateBase64),char=>char.charCodeAt(0));
  (f.doc.getMap('draft').get('summary') as Y.Text).insert(0,'Peer summary');
  validateDemoHighlightMerge(f.doc,bytes,f.value.operation!.highlightId,f.value.operation!.placement.screenId);
  Y.applyUpdate(f.doc,bytes);expect((decodeDraft(Y.encodeStateAsUpdate(f.doc)) as DemoDraft).summary).toBe('Peer summary');
  const map=(f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(f.value.operation!.highlightId)!;
  map.set('rect',new Uint8Array([1,2,3,4]));const before=Y.encodeStateAsUpdate(f.doc);
  expect(()=>validateDemoHighlightMerge(f.doc,bytes,f.value.operation!.highlightId,f.value.operation!.placement.screenId)).toThrow();
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
 }finally{f.doc.destroy();}
});
