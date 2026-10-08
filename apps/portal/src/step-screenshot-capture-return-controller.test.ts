import { expect, test } from 'bun:test';
import { ApiError } from './api';
import { StepScreenshotCaptureReturnController } from './step-screenshot-capture-return-controller';
const scope={origin:'https://ossie.example',projectId:'01K6M000000000000000000001',contentId:'01K6M000000000000000000002',stepId:'01K6M000000000000000000003',generation:2,captureOperationId:'11111111-1111-4111-8111-111111111111'};
const destination={attachmentAssetId:'01K6M000000000000000000004',captureOperationId:scope.captureOperationId};
test('current returned receipt opens only capture-bound review, once, never an attachment save',async()=>{
 const identity={},opened:unknown[]=[];let reads=0;
 const c=new StepScreenshotCaptureReturnController(scope,()=>true,()=>identity,()=>{},()=>{},async value=>{opened.push(value);return true;},async()=>{reads++;return destination;});
 await c.check();await c.check();expect(opened).toEqual([destination]);expect(reads).toBe(1);expect(c.view.opened).toBe(true);c.dispose();
});
test('native away/back, lost readiness and disposal refuse a late receipt and preserve original target',async()=>{
 for(const mode of ['identity','readiness','dispose'] as const){let valid=true,identity:object={},resolve!:(value:typeof destination)=>void,opens=0;
  const c=new StepScreenshotCaptureReturnController(scope,()=>valid,()=>identity,()=>{},()=>{},async()=>{opens++;return true;},()=>new Promise(done=>resolve=done));
  const pending=c.check();if(mode==='identity')identity={};else if(mode==='readiness')valid=false;else c.dispose();
  resolve(destination);await pending;expect(opens).toBe(0);expect(c.view.opened).toBe(false);c.dispose();
 }
});
test('guard passed to saved-room preparation rejects retirement between read and opening',async()=>{
 let identity:object={},allowed: (()=>boolean)|undefined,resolve!:(value:boolean)=>void;
 const c=new StepScreenshotCaptureReturnController(scope,()=>true,()=>identity,()=>{},()=>{},async(_,valid)=>{allowed=valid;return new Promise(done=>resolve=done);},async()=>destination);
 const pending=c.check();await Promise.resolve();identity={};expect(allowed?.()).toBe(false);resolve(false);await pending;expect(c.view.opened).toBe(false);c.dispose();
});

test('late denied read after a room or actor retirement cannot clear the new owner',async()=>{
 let valid=true,reject!:(reason:Error)=>void,denied=0; const identity={};
 const c=new StepScreenshotCaptureReturnController(scope,()=>valid,()=>identity,()=>{},()=>{denied++;},async()=>true,()=>new Promise((_,fail)=>reject=fail));
 const pending=c.check();valid=false;reject(new ApiError('Denied',403));await pending;
 expect(denied).toBe(0);expect(c.view.opened).toBe(false);c.dispose();
});

test('a retired preflight cannot automatically resume when its unresolved guard later clears',async()=>{
 let ready=false,reads=0;const identity={};
 const c=new StepScreenshotCaptureReturnController(scope,()=>ready,()=>identity,()=>{},()=>{},async()=>true,async()=>{reads++;return destination;});
 await c.check();expect(reads).toBe(0);expect(c.view.opened).toBe(false);ready=true;
 await c.check();expect(reads).toBe(0);c.dispose();
});
test('receipt unavailable remains retryable on the same original capture, without clearing Content authority',async()=>{
 let reads=0,denied=0;const identity={};const seen:string[]=[];
 const c=new StepScreenshotCaptureReturnController(scope,()=>true,()=>identity,()=>{},()=>{denied++;},async value=>{seen.push(value.captureOperationId);return true;},async original=>{
  expect(original).toEqual(scope);if(++reads===1)throw new ApiError('Unavailable',404);return destination;
 });
 await c.check();expect(c.view.error).toBe('Unavailable');expect(denied).toBe(0);await c.check();expect(seen).toEqual([scope.captureOperationId]);c.dispose();
});
