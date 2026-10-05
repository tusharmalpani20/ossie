import {expect,test} from 'bun:test';
import type {CaptureDestination} from '@ossie/shared';
import {ApiError} from './core';
import {readStoredCaptureDestination,requireNewCaptureDestination,type StoredCaptureDestination} from './capture-session-destination';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
function destination(kind:'document'|'demo'):Extract<CaptureDestination,{type:'existing'}>{
 const common={type:'existing' as const,contentId:id(1),expectedGeneration:2,expectedRevision:17};
 return kind==='document'?{...common,kind,placement:{sectionId:id(2),previousBlockId:id(3),nextBlockId:id(4)}}
  :{...common,kind,placement:{chapterId:id(2),previousScreenId:id(3),nextScreenId:id(4)}};
}
const row=(kind:'document'|'demo'):StoredCaptureDestination=>({kind,state:'paused',contentId:null,destinationType:'existing',frozenDestination:destination(kind)});
function rejects(run:()=>unknown,status=503){
 try{run();throw new Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();}
}

test('legacy new records omit a destination only when the explicit stored type and empty payload agree',()=>{
 for(const kind of ['document','demo'] as const){
  for(const state of ['active','paused','discarded','expired','finished'])expect(readStoredCaptureDestination({kind,state,contentId:null,destinationType:'new',frozenDestination:null})).toBeNull();
  rejects(()=>readStoredCaptureDestination({...row(kind),destinationType:'new'}));
 }
 requireNewCaptureDestination({});requireNewCaptureDestination({destination:{type:'new',kind:'document'}});
});

test('active, paused and discarded existing receipts return copied canonical original both-kind targets',()=>{
 for(const kind of ['document','demo'] as const){
  for(const state of ['active','paused','discarded']){
   const input={...row(kind),state},before=JSON.stringify(input),parsed=readStoredCaptureDestination(input);
   expect(parsed).toEqual(destination(kind));expect(parsed).not.toBe(input.frozenDestination);expect(JSON.stringify(input)).toBe(before);
   if(!parsed)throw new Error('Expected target');parsed.contentId=id(99);expect(input.frozenDestination).toEqual(destination(kind));
  }
 }
});

test('missing, foreign-kind or malformed existing target facts fail instead of reverting to legacy new',()=>{
 for(const kind of ['document','demo'] as const){
  for(const changed of [{frozenDestination:null},{frozenDestination:undefined},{destinationType:undefined},{destinationType:'append'},
   {frozenDestination:{type:'new',kind}},{frozenDestination:destination(kind==='document'?'demo':'document')},
   {frozenDestination:{...destination(kind),title:'Private title'}},{frozenDestination:{...destination(kind),projectId:id(99)}},
   {frozenDestination:{...destination(kind),expectedRevision:0}},{state:'unknown'},{kind:'pdf'},
   {kind:{toString:()=>kind}},{state:{toString:()=> 'paused'}}])rejects(()=>readStoredCaptureDestination({...row(kind),...changed}));
 }
});

test('expired existing captures hide original target facts whether erasure has completed or remains pending',()=>{
 for(const kind of ['document','demo'] as const){
  rejects(()=>readStoredCaptureDestination({...row(kind),state:'expired'}),410);
  rejects(()=>readStoredCaptureDestination({...row(kind),state:'expired',frozenDestination:null}),410);
 }
});

test('finished existing binding requires the same saved Content and cannot be submitted to new-only Finish',()=>{
 for(const kind of ['document','demo'] as const){
  const input={...row(kind),state:'finished',contentId:id(1)},parsed=readStoredCaptureDestination(input);
  expect(parsed).toEqual(destination(kind));rejects(()=>readStoredCaptureDestination({...input,contentId:id(99)}));
  rejects(()=>readStoredCaptureDestination({...input,contentId:null}));rejects(()=>requireNewCaptureDestination({destination:destination(kind)}),422);
 }
});
