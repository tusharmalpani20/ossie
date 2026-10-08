import { expect, test } from 'bun:test';
import { DocumentCapturePreparation } from './document-capture-preparation';
import type { CaptureEditorHint } from '@ossie/shared';
import { ApiError } from './api';
const projectId='01K6M000000000000000000001',contentId='01K6M000000000000000000002',sectionId='01K6M000000000000000000003';
const scope={origin:'https://ossie.example',projectId,contentId,generation:2};
const placement={sectionId,previousBlockId:null,nextBlockId:null};
const hint:CaptureEditorHint={version:1,origin:scope.origin,projectId,destination:{type:'existing',kind:'document',contentId,expectedGeneration:2,expectedRevision:9,placement}};
function deferred<T>(){let resolve!:(value:T)=>void;let reject!:(reason:unknown)=>void;return {promise:new Promise<T>((done,fail)=>{resolve=done;reject=fail;}),resolve,reject};}
test('explicit checked preparation yields a hint; unconfirmed edits retire it and refuse another read',async()=>{
 let valid=true,reads=0;const current=new DocumentCapturePreparation(scope,placement,()=>valid,()=>{},()=>{},async()=>{reads++;return structuredClone(hint);});
 await current.check();expect(current.view.hint).toEqual(hint);valid=false;current.retire();expect(current.view.hint).toBeNull();await current.check();expect(reads).toBe(1);current.dispose();
});
test('closed or newly unconfirmed editors cannot restore a late saved result even if read ignores abort',async()=>{
 for(const dispose of [false,true]){
  let valid=true,updates=0;const result=deferred<CaptureEditorHint>();const current=new DocumentCapturePreparation(scope,placement,()=>valid,()=>{updates++;},()=>{},async()=>result.promise);
  const job=current.check();if(dispose)current.dispose();else valid=false;const before=updates;result.resolve(structuredClone(hint));await job;
  expect(current.view.hint).toBeNull();if(dispose)expect(updates).toBe(before);
 }
});
test('retired reads cannot replace a freshly checked retry or clear new pending state',async()=>{
 const old=deferred<CaptureEditorHint>();let reads=0;const current=new DocumentCapturePreparation(scope,placement,()=>true,()=>{},()=>{},async()=>++reads===1?old.promise:structuredClone(hint));
 const first=current.check();current.retire();await current.check();old.resolve({...hint,destination:{...hint.destination,expectedRevision:8}});await first;
 expect(current.view.hint?.destination.expectedRevision).toBe(9);expect(current.view.pending).toBe(false);current.dispose();
});
test('fresh denial clears preparation and access; retirement prevents late denial from affecting reopened owner',async()=>{
 let denied=0;const current=new DocumentCapturePreparation(scope,placement,()=>true,()=>{},()=>{denied++;},async()=>{throw new ApiError('Denied',404);});
 await current.check();expect(current.view.hint).toBeNull();expect(denied).toBe(1);current.dispose();
 const late=deferred<CaptureEditorHint>();const retired=new DocumentCapturePreparation(scope,placement,()=>true,()=>{},()=>{denied++;},async()=>late.promise);
 const job=retired.check();retired.dispose();late.reject(new ApiError('Late denial',404));await job;expect(denied).toBe(1);
});

test('autosave after retirement cannot revive an admitted hint without a new explicit check',async()=>{
 let valid=true,reads=0;const current=new DocumentCapturePreparation(scope,placement,()=>valid,()=>{},()=>{},async()=>{reads++;return structuredClone(hint);});
 await current.check();expect(current.view.hint).toEqual(hint);
 valid=false;current.retire();valid=true;expect(current.view.hint).toBeNull();expect(reads).toBe(1);
 await current.check();expect(current.view.hint).toEqual(hint);expect(reads).toBe(2);current.dispose();
});
