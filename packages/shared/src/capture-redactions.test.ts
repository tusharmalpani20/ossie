import {expect,test} from 'bun:test';
import {canonicalCaptureRedactionProposal,validateCaptureRedactionProposal,validateCaptureRedactionOperation,type CaptureRedactionProposal} from './capture-redactions';
const session='01K6M000000000000000000001',action='01K6M000000000000000000002',source='01K6M000000000000000000003',asset='01K6M000000000000000000004';
const operation='abcdef01-2345-0000-0000-123456789abc',digest='a'.repeat(64);
const proposal=():CaptureRedactionProposal&{captureSessionId:string}=>({captureSessionId:session,actionId:action,sourceAssetId:source,region:{x:.123456789,y:.2,width:.3,height:.4},confirmation:true});
const scope=()=>({operationId:operation,captureSessionId:session,actionId:action,sourceAssetId:source,proposalDigest:digest});
const receipt=()=>({...scope(),assetId:asset,width:800,height:600,createdAt:'2026-10-08T09:00:00.000Z'});

test('transient redaction review intent is a strict independent copy before queued recovery work',()=>{
 const {captureSessionId:_session,...value}=proposal(),result=validateCaptureRedactionProposal(value);
 expect(result).toEqual(value);value.region.x=.5;expect(result.region.x).toBe(.123456789);
 for(const extra of [{captureSessionId:session},{operationId:operation},{assetId:asset}])expect(()=>validateCaptureRedactionProposal({...value,...extra})).toThrow();
 let called=false;const getter={...value};Object.defineProperty(getter,'sourceAssetId',{enumerable:true,get(){called=true;return source;}});
 expect(()=>validateCaptureRedactionProposal(getter)).toThrow();expect(called).toBe(false);
});

test('capture redaction binds one explicit original-source region in fixed canonical order without changing inputs',()=>{
 const value=proposal(),before=structuredClone(value),reordered={confirmation:true as const,region:{height:.4,width:.3,y:.2,x:.123456789},sourceAssetId:source,actionId:action,captureSessionId:session};
 const canonical=canonicalCaptureRedactionProposal(value);
 expect(canonical).toBe(`{"captureSessionId":"${session}","actionId":"${action}","sourceAssetId":"${source}","region":{"x":0.123456789,"y":0.2,"width":0.3,"height":0.4},"confirmation":true}`);
 expect(canonicalCaptureRedactionProposal(reordered)).toBe(canonical);expect(value).toEqual(before);
 value.region.x=.1;expect(canonicalCaptureRedactionProposal(value)).not.toBe(canonical);
});
for(const field of ['captureSessionId','actionId','sourceAssetId'] as const)test(`redaction proposal rejects malformed ${field}`,()=>{
 for(const value of ['',source.toLowerCase(),'81K6M000000000000000000003',1,null])expect(()=>canonicalCaptureRedactionProposal({...proposal(),[field]:value} as never)).toThrow();
});
test('redaction proposals reject missing confirmation, overrides, unknown fields and invalid normalized regions',()=>{
 for(const value of [{...proposal(),confirmation:false},{...proposal(),confirmation:1},{...proposal(),assetId:asset},{...proposal(),altText:'Private'},{...proposal(),revision:1},{...proposal(),region:{x:.9,y:0,width:.2,height:.2}},{...proposal(),region:{x:1,y:0,width:Number.MIN_VALUE,height:.2}},{...proposal(),region:{x:0,y:0,width:0,height:.2}},{...proposal(),region:{x:0,y:0,width:.2,height:NaN}},{...proposal(),region:{...proposal().region,extra:1}}])expect(()=>canonicalCaptureRedactionProposal(value as never)).toThrow();
 const missing={...proposal()} as Partial<ReturnType<typeof proposal>>;delete missing.confirmation;expect(()=>canonicalCaptureRedactionProposal(missing as never)).toThrow();
});
test('proposal exact-data guards reject hidden/symbol/prototype/accessor fields without evaluating getters',()=>{
 let called=false;const getter=proposal();Object.defineProperty(getter,'actionId',{enumerable:true,get(){called=true;return action;}});
 const region=proposal();Object.defineProperty(region.region,'x',{enumerable:true,get(){called=true;return .1;}});
 const hidden=proposal();Object.defineProperty(hidden,'private',{value:true});const symbol=proposal();Object.defineProperty(symbol,Symbol('private'),{value:true});const regionSymbol=proposal();Object.defineProperty(regionSymbol.region,Symbol('private'),{value:true});const regionPrototype=proposal();regionPrototype.region=Object.assign(Object.create({secret:true}),regionPrototype.region);
 for(const value of [getter,region,hidden,symbol,regionSymbol,regionPrototype,Object.assign(Object.create({secret:true}),proposal()),Object.assign(Object.create({secret:true}),proposal().region)])expect(()=>canonicalCaptureRedactionProposal(value as never)).toThrow();expect(called).toBe(false);
});
test('confirmed capture redaction receipt owns its copy and binds every frozen scope field',()=>{
 const value=receipt(),frozen=scope(),result=validateCaptureRedactionOperation(value,frozen);expect(result).toEqual(value);expect(result).not.toBe(value);
 value.width=1;expect(result?.width).toBe(800);frozen.actionId=asset;expect(result?.actionId).toBe(action);
 for(const key of ['operationId','captureSessionId','actionId','sourceAssetId','proposalDigest'] as const){const expected=scope();expected[key]=key==='operationId'?'abcdef01-2345-0000-0000-123456789abd':key==='proposalDigest'?'b'.repeat(64):asset;expect(validateCaptureRedactionOperation(receipt(),expected)).toBeNull();}
});
test('UUID receipt binding is case-insensitive and returns canonical operation identity',()=>{
 expect(validateCaptureRedactionOperation({...receipt(),operationId:operation.toUpperCase()},scope())?.operationId).toBe(operation);
 expect(validateCaptureRedactionOperation(receipt(),{...scope(),operationId:operation.toUpperCase()})?.operationId).toBe(operation);
});
test('receipt rejects source-equals-derivative, malformed identities/digests, dimensions and dates',()=>{
 for(const value of [{...receipt(),assetId:source},{...receipt(),assetId:'invalid'},{...receipt(),operationId:'not-a-uuid'},{...receipt(),proposalDigest:'A'.repeat(64)},{...receipt(),proposalDigest:'a'.repeat(63)},{...receipt(),width:0},{...receipt(),width:32769},{...receipt(),height:1.5},{...receipt(),height:Infinity},{...receipt(),createdAt:'not-a-date'},{...receipt(),createdAt:'2026-02-31T00:00:00.000Z'},{...receipt(),createdAt:'2026-10-08'},{...receipt(),createdAt:'x'.repeat(41)}])expect(validateCaptureRedactionOperation(value,scope())).toBeNull();
 expect(validateCaptureRedactionOperation({...receipt(),width:1,height:32768},scope())).not.toBeNull();
});
test('receipt and frozen scope exact-data guards reject private fields and accessors without disclosure',()=>{
 let called=false;const getter=receipt();Object.defineProperty(getter,'assetId',{enumerable:true,get(){called=true;return asset;}});const scoped=scope();Object.defineProperty(scoped,'actionId',{enumerable:true,get(){called=true;return action;}});
 const hidden=receipt();Object.defineProperty(hidden,'storage_key',{value:'private'});const symbol=receipt();Object.defineProperty(symbol,Symbol('private'),{value:'private'});
 for(const value of [getter,hidden,symbol,{...receipt(),storageKey:'private'},Object.assign(Object.create({private:true}),receipt()),null,[]])expect(validateCaptureRedactionOperation(value,scope())).toBeNull();expect(validateCaptureRedactionOperation(receipt(),scoped)).toBeNull();expect(validateCaptureRedactionOperation(receipt(),{...scope(),assetId:asset} as never)).toBeNull();expect(called).toBe(false);
});
