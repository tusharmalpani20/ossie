import { expect,test } from 'bun:test';
import type { SQL } from 'bun';
import { createHash } from 'node:crypto';
import type { CaptureDestination } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { captureRoutes } from './capture-sessions';
import type { CaptureFinishService } from './capture-finish';
import type { MediaStorage } from './media-storage';
import { captureStartProposal,captureStartDigest } from './capture-start-validation';
const operationId='1EA64A2C-5564-4E83-916F-5EF9A4C67268';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const scope={projectId:id(1),instanceId:id(2),origin:'http://localhost:3000'};
function target(kind:'document'|'demo'):Extract<CaptureDestination,{type:'existing'}>{
 const common={type:'existing' as const,contentId:id(3),expectedGeneration:2,expectedRevision:17};
 return kind==='document'?{...common,kind,placement:{sectionId:id(4),previousBlockId:id(5),nextBlockId:id(6)}}
  :{...common,kind,placement:{chapterId:id(4),previousScreenId:id(5),nextScreenId:id(6)}};
}
function rejects(run:()=>unknown){
 try{run();throw new Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);expect((error as ApiError).data).toBeUndefined();}
}

test('legacy new Start retains original UUID spelling and byte-identical operation digests for both kinds',()=>{
 for(const kind of ['document','demo'] as const){
  const body={operationId,kind},before=JSON.stringify(body),parsed=captureStartProposal(body);
  expect(parsed).toEqual({operationId,destination:{type:'new',kind}});expect(parsed.operationId).toBe(operationId);
  const expected=createHash('sha256').update(JSON.stringify({...scope,kind})).digest('hex');
  expect(captureStartDigest(scope,parsed)).toBe(expected);expect(JSON.stringify(body)).toBe(before);
  const explicit=captureStartProposal({operationId,destination:{type:'new',kind}});
  expect(explicit).toEqual(parsed);expect(captureStartDigest(scope,explicit)).toBe(expected);
 }
});

test('prepared both-kind existing Start copies exact target/fences/gap and canonicalizes field order without source metadata',()=>{
 for(const kind of ['document','demo'] as const){
  const destination=target(kind),body={operationId,destination},before=JSON.stringify(body),parsed=captureStartProposal(body);
  expect(parsed).toEqual(body);expect(parsed).not.toBe(body);expect(parsed.destination).not.toBe(destination);
  if(parsed.destination.type!=='existing')throw new Error('Expected existing destination');
  expect(parsed.destination.placement).not.toBe(destination.placement);expect(JSON.stringify(body)).toBe(before);
  const reordered={destination:Object.fromEntries(Object.entries(destination).reverse()),operationId};
  reordered.destination.placement=Object.fromEntries(Object.entries(destination.placement).reverse());
  expect(captureStartDigest(scope,captureStartProposal(reordered))).toBe(captureStartDigest(scope,parsed));
  destination.contentId=id(99);expect(parsed.destination.contentId).toBe(id(3));
  expect(JSON.stringify(parsed)).not.toMatch(/title|summary|assetId|sourceUrl|organizationId/);
 }
});

test('each exact empty/start/end gap has its own binding and no omitted neighbor defaults',()=>{
 for(const kind of ['document','demo'] as const){
  const destination=target(kind),parent=kind==='document'?'sectionId':'chapterId',previous=kind==='document'?'previousBlockId':'previousScreenId',next=kind==='document'?'nextBlockId':'nextScreenId';
  const digests=new Set<string>();
  for(const [left,right] of [[null,null],[null,id(6)],[id(5),null],[id(5),id(6)]] as const){
   digests.add(captureStartDigest(scope,captureStartProposal({operationId,destination:{...destination,placement:{[parent]:id(4),[previous]:left,[next]:right}}})));
  }
  expect(digests.size).toBe(4);
  rejects(()=>captureStartProposal({operationId,destination:{...destination,placement:{[parent]:id(4),[next]:id(6)}}}));
 }
});

test('scope, Content, kind, initial fences and exact anchors change the original operation digest',()=>{
 for(const kind of ['document','demo'] as const){
  const destination=target(kind),proposal=captureStartProposal({operationId,destination}),original=captureStartDigest(scope,proposal);
  for(const changed of [{...scope,projectId:id(99)},{...scope,instanceId:id(99)},{...scope,origin:'http://localhost:3001'}])expect(captureStartDigest(changed,proposal)).not.toBe(original);
  for(const changed of [{...destination,contentId:id(99)},{...destination,expectedGeneration:3},{...destination,expectedRevision:18},target(kind==='document'?'demo':'document'),
   {...destination,placement:kind==='document'?{sectionId:id(99),previousBlockId:id(5),nextBlockId:id(6)}:{chapterId:id(99),previousScreenId:id(5),nextScreenId:id(6)}}]){
   expect(captureStartDigest(scope,captureStartProposal({operationId,destination:changed}))).not.toBe(original);
  }
  expect(captureStartDigest(scope,captureStartProposal({operationId,kind}))).not.toBe(original);
 }
});

test('ambiguous, incomplete, malformed or caller-owned scope/metadata bodies never normalize into another Start',()=>{
 for(const body of [null,[],{}, {operationId}, {kind:'document'}, {operationId:'not-a-uuid',kind:'document'}, {operationId,kind:'pdf'},
  {operationId,kind:'document',destination:target('document')}, {operationId,destination:null},{operationId,destination:{...target('document'),expectedRevision:0}},
  ...['projectId','instanceId','origin','organizationId','title','summary','assetId','sourceUrl','fallback'].map(field=>({operationId,destination:target('document'),[field]:'private'}))])rejects(()=>captureStartProposal(body));
});

test('existing Start requires complete room Finish admission before touching SQL; malformed Starts still reject',async()=>{
 let accesses=0;
 const db=new Proxy({}, {get(){accesses++;throw new Error('No database access authorized by this contract test');}}) as SQL;
 const auth={user_id:id(7)} as Session,storage={} as MediaStorage;
 const gateOnly:Partial<CaptureFinishService>={moveRequest:async(_auth,_id,work)=>work()};
 const finishOnly:Partial<CaptureFinishService>={finishExistingCapture:async()=>{throw new Error('Must not finish while starting');}};
 for(const destination of [target('document'),target('demo')])for(const service of [undefined,{},gateOnly,finishOnly]){
  const request=new Request(`${scope.origin}/api/extension/projects/${scope.projectId}/capture-sessions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId,destination})});
  try{await captureRoutes(db,storage,request,auth,scope.instanceId,scope.origin,service);throw new Error('Expected rejection');}
  catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(503);}
 }
 for(const body of [{operationId,kind:'document',destination:target('document')},{operationId,kind:'document',projectId:id(99)},{operationId,kind:'pdf'}]){
  const request=new Request(`${scope.origin}/api/extension/projects/${scope.projectId}/capture-sessions`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  try{await captureRoutes(db,storage,request,auth,scope.instanceId,scope.origin);throw new Error('Expected rejection');}
  catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(422);}
 }
 expect(accesses).toBe(0);
});
