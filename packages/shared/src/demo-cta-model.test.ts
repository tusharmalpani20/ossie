import {expect,test} from 'bun:test';
import * as Y from 'yjs';
import {buildCaptureDraft,createId,decodeDraft,type DemoCta} from './index';

function fixture(){
 const doc=new Y.Doc();
 Y.applyUpdate(doc,buildCaptureDraft('demo','Demo','',[{assetId:createId(),width:1200,height:800,instruction:'Existing Guide',altText:'Original screenshot',sourceUrl:null,click:{x:.4,y:.5}}]).state);
 const root=doc.getMap('draft'),[screenId,screen]=[...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!,id=createId();
 const expected:DemoCta={id,type:'cta',title:'Continue',accessibleText:'Complete this Demo',rect:{x:.2,y:.3,width:.3,height:.1},trigger:'click',enabled:true,destination:{type:'finish'},style:'primary'};
 const map=new Y.Map<unknown>([['id',id],['type','cta'],['title',new Y.Text(expected.title)],['accessibleText',new Y.Text(expected.accessibleText)],['rect',new Y.Map(Object.entries(expected.rect))],['trigger','click'],['enabled',true],['destination',new Y.Map([['type','finish']])],['style','primary'],['screenId',screenId],['deleted',false]]);
 const baseline=decodeDraft(Y.encodeStateAsUpdate(doc));
 (root.get('overlays') as Y.Map<unknown>).set(id,map);(screen.get('overlayOrder') as Y.Array<string>).push([id]);
 return {doc,id,map,screenId,screen,expected,baseline};
}
test('mixed CTA decoding preserves the original Guide canonical bytes',()=>{
 const f=fixture();try{
  const draft=decodeDraft(Y.encodeStateAsUpdate(f.doc));
  if(draft.kind!=='demo'||f.baseline.kind!=='demo')throw Error('Demo required');
  const overlays=draft.chapters[0]!.screens[0]!.overlays;
  expect(overlays[1]).toEqual(f.expected);
  expect(JSON.stringify(overlays[0])).toBe(JSON.stringify(f.baseline.chapters[0]!.screens[0]!.overlays[0]));
 }finally{f.doc.destroy();}
});
test('hidden CTA stays strictly validated while excluded from the visible projection',()=>{
 const f=fixture();try{
  f.map.set('deleted',true);(f.screen.get('overlayOrder') as Y.Array<string>).delete(1,1);
  expect(decodeDraft(Y.encodeStateAsUpdate(f.doc))).toEqual(f.baseline);
  (f.map.get('rect') as Y.Map<number>).set('width',.9);
  expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();
 }finally{f.doc.destroy();}
});
test('CTA rejects out of bounds, extra native fields and missing ownership',()=>{
 for(const mutation of [(f:ReturnType<typeof fixture>)=>(f.map.get('rect') as Y.Map<number>).set('height',0),(f:ReturnType<typeof fixture>)=>f.map.set('style','arbitrary-css'),(f:ReturnType<typeof fixture>)=>f.map.set('body',new Y.Text()),(f:ReturnType<typeof fixture>)=>f.map.delete('screenId')]){
  const f=fixture();try{mutation(f);expect(()=>decodeDraft(Y.encodeStateAsUpdate(f.doc))).toThrow();}finally{f.doc.destroy();}
 }
});

import {createDemoCta,removeDemoCta,restoreDemoCta,demoCtaRecords,canonicalInitialDemoCta} from './index';
test('semantic CTA lifecycle preserves nested native identity and mixed adjacency',()=>{
 const f=fixture();try{
  const id=createId(),input={title:' New CTA ',accessibleText:' Finish Demo ',rect:{x:.1,y:.1,width:.4,height:.2},destination:{type:'finish' as const},style:'neutral' as const};
  const placement={screenId:f.screenId,previousOverlayId:f.id,nextOverlayId:null};
  const created=createDemoCta(f.doc,id,input,placement,{}),map=(f.doc.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).get(id)!;
  const identities=()=>[map._item!.id,...['title','accessibleText','rect','destination'].map(key=>(map.get(key) as Y.AbstractType<unknown>)._item!.id)];
  const original=identities();
  expect(JSON.stringify(created.cta)).toBe(canonicalInitialDemoCta(id,input));
  expect(created.cta.title).toBe('New CTA');
  expect(removeDemoCta(f.doc,id,placement,{})).toEqual(created);
  expect(demoCtaRecords(f.doc).find(record=>record.id===id)?.deleted).toBe(true);
  expect(restoreDemoCta(f.doc,id,placement,{})).toEqual(created);
  expect(identities()).toEqual(original);
  expect(demoCtaRecords(f.doc).map(record=>record.id).sort()).toEqual([f.id,id].sort());
 }finally{f.doc.destroy();}
});
test('stale CTA gap and colliding identity fail without changing caller state',()=>{
 const f=fixture();try{
  const input={title:'CTA',accessibleText:'Continue',rect:{x:0,y:0,width:1,height:1},destination:{type:'finish' as const},style:'primary' as const},before=Y.encodeStateAsUpdate(f.doc);
  expect(()=>createDemoCta(f.doc,createId(),input,{screenId:f.screenId,previousOverlayId:null,nextOverlayId:null},{})).toThrow();
  expect(()=>createDemoCta(f.doc,f.id,input,{screenId:f.screenId,previousOverlayId:f.id,nextOverlayId:null},{})).toThrow();
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
  expect(()=>removeDemoCta(f.doc,f.id,{screenId:f.screenId,previousOverlayId:null,nextOverlayId:null},{})).toThrow();
  expect(Y.encodeStateAsUpdate(f.doc)).toEqual(before);
 }finally{f.doc.destroy();}
});

import {DRAFT_MAX_CANONICAL_BYTES,materializeDraft} from './draft-validation';
import {DRAFT_BODY_MAX_CHARACTERS} from './draft-body-validation';
test('CTA removal exceeding retained canonical budget rejects without mutating caller',()=>{
 const doc=new Y.Doc();try{
  Y.applyUpdate(doc,buildCaptureDraft('demo','Near limit','',Array.from({length:12},()=>({assetId:createId(),width:1200,height:800,instruction:'Guide',altText:'Screenshot',sourceUrl:null,click:{x:.4,y:.5}}))).state);
  const root=doc.getMap('draft'),[screenId,screen]=[...(root.get('screens') as Y.Map<Y.Map<unknown>>)][0]!,order=screen.get('overlayOrder') as Y.Array<string>,id=createId();
  const placement={screenId,previousOverlayId:order.get(0),nextOverlayId:null};
  createDemoCta(doc,id,{title:'Continue',accessibleText:'Continue reading',rect:{x:.1,y:.2,width:.3,height:.1},destination:{type:'finish'},style:'primary'},placement,{});
  let remaining=DRAFT_MAX_CANONICAL_BYTES-new TextEncoder().encode(JSON.stringify(materializeDraft(doc))).byteLength;
  for(const overlay of (root.get('overlays') as Y.Map<Y.Map<unknown>>).values())if(overlay.get('type')==='guide'){
   const count=Math.min(remaining,DRAFT_BODY_MAX_CHARACTERS);(overlay.get('body') as Y.Text).insert(0,'x'.repeat(count));remaining-=count;
  }
  expect(remaining).toBe(0);
  expect(new TextEncoder().encode(JSON.stringify(materializeDraft(doc))).byteLength).toBe(DRAFT_MAX_CANONICAL_BYTES);
  const before=Y.encodeStateAsUpdate(doc);
  expect(()=>removeDemoCta(doc,id,placement,{})).toThrow();
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  expect(()=>materializeDraft(doc)).not.toThrow();
 }finally{doc.destroy();}
});

import {DRAFT_MAX_STATE_BYTES} from './draft-validation';
test('CTA restore exceeding encoded budget rejects without mutating retained caller',()=>{
 const f=fixture();let padded:Y.Doc|undefined;try{
  f.doc.gc=false;
  const placement={screenId:f.screenId,previousOverlayId:(f.screen.get('overlayOrder') as Y.Array<string>).get(0),nextOverlayId:null};
  removeDemoCta(f.doc,f.id,placement,{});
  const source=Y.encodeStateAsUpdate(f.doc);
  let padding=DRAFT_MAX_STATE_BYTES-source.byteLength;
  for(let attempt=0;attempt<4;attempt++){
   padded?.destroy();padded=new Y.Doc({gc:false});Y.applyUpdate(padded,source);padded.clientID=f.doc.clientID;
   const guide=[...(padded.getMap('draft').get('overlays') as Y.Map<Y.Map<unknown>>).values()].find(overlay=>overlay.get('type')==='guide')!,body=guide.get('body') as Y.Text;
   body.insert(0,'x'.repeat(padding));body.delete(0,padding);
   const difference=DRAFT_MAX_STATE_BYTES-Y.encodeStateAsUpdate(padded).byteLength;
   if(!difference)break;padding+=difference;
  }
  const before=Y.encodeStateAsUpdate(padded!);
  expect(before.byteLength).toBe(DRAFT_MAX_STATE_BYTES);
  expect(()=>materializeDraft(padded!)).not.toThrow();
  expect(()=>restoreDemoCta(padded!,f.id,placement,{})).toThrow();
  expect(Y.encodeStateAsUpdate(padded!)).toEqual(before);
  expect(demoCtaRecords(padded!).find(record=>record.id===f.id)?.deleted).toBe(true);
 }finally{padded?.destroy();f.doc.destroy();}
});
