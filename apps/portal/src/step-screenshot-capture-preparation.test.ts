import { expect,test } from 'bun:test';
import { StepScreenshotCapturePreparation } from './step-screenshot-capture-preparation';
import { ApiError } from './api';
import type { StepScreenshotCaptureHint } from '@ossie/shared';
const scope={origin:'https://ossie.example',projectId:'01K6M000000000000000000001',contentId:'01K6M000000000000000000002',stepId:'01K6M000000000000000000003',
 generation:2,actorUserId:'01K6M000000000000000000004',organizationId:'01K6M000000000000000000005'};
const hint:StepScreenshotCaptureHint={version:1,origin:scope.origin,projectId:scope.projectId,actorUserId:scope.actorUserId,organizationId:scope.organizationId,
 target:{contentId:scope.contentId,stepId:scope.stepId,generation:2,baselineDigest:'a'.repeat(64),causalSequence:'9'}};
function deferred<T>(){let resolve!:(value:T)=>void;return {promise:new Promise<T>(done=>resolve=done),resolve};}
test('explicit check admits a hint only on the same current native identity; retirement requires explicit refresh',async()=>{
 let identity:object={},reads=0;const controller=new StepScreenshotCapturePreparation(scope,()=>true,()=>identity,()=>{},()=>{},async()=>{reads++;return hint;});
 await controller.check();expect(controller.view.hint).toEqual(hint);expect(controller.matchesIdentity()).toBe(true);
 identity={};expect(controller.matchesIdentity()).toBe(false);controller.retire();expect(controller.view.hint).toBeNull();expect(reads).toBe(1);
 await controller.check();expect(controller.view.hint).toEqual(hint);expect(reads).toBe(2);controller.dispose();
});
test('late equal canonical reply cannot revive an identity changed away/back, denied scope or disposed owner',async()=>{
 for(const retire of ['native','authority','dispose'] as const){
  const reply=deferred<StepScreenshotCaptureHint>();let valid=true,identity:object={},denied=0;
  const controller=new StepScreenshotCapturePreparation(scope,()=>valid,()=>identity,()=>{},()=>{denied++;},()=>reply.promise);
  const check=controller.check();expect(controller.view.pending).toBe(true);
  if(retire==='native')identity={};else if(retire==='authority')valid=false;else controller.dispose();
  reply.resolve(hint);await check;expect(controller.view.hint).toBeNull();expect(denied).toBe(0);controller.dispose();
 }
});
test('current access denial clears private hint; late older checks cannot override explicit refresh',async()=>{
 let denied=0;const first=deferred<StepScreenshotCaptureHint>(),identity={};let reads=0;
 const controller=new StepScreenshotCapturePreparation(scope,()=>true,()=>identity,()=>{},()=>{denied++;},async()=>{if(++reads===1)return first.promise;throw new ApiError('Unavailable',404);});
 const old=controller.check();controller.retire();await controller.check();expect(denied).toBe(1);expect(controller.view.hint).toBeNull();
 first.resolve(hint);await old;expect(controller.view.hint).toBeNull();expect(controller.view.error).toBe('Unavailable');controller.dispose();
});
