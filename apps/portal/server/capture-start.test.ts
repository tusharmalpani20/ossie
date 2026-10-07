import {expect,test} from 'bun:test';
import type {SQL,TransactionSQL} from 'bun';
import {buildCaptureDraft,decodeDraft,type CaptureDestination,type DraftKind} from '@ossie/shared';
import {ApiError,authenticatedMutation,type Session} from './core';
import {captureStartDigest,type CaptureStartProposal} from './capture-start-validation';
import {startCaptureInTransaction} from './capture-start';
import {captureRoutes} from './capture-sessions';
import type {MediaStorage} from './media-storage';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const auth={id:id(1),user_id:id(2)} as Session;
const scope={projectId:id(3),instanceId:id(4),origin:'http://localhost:3000'};
const operationId='1EA64A2C-5564-4E83-916F-5EF9A4C67268';
function fixture(kind:DraftKind){
 const built=buildCaptureDraft(kind,'Target','Private summary',[0,1].map(n=>({assetId:id(20+n),width:800,height:600,instruction:'Action '+n,
  altText:'Private alt',sourceUrl:'https://example.test/private',click:{x:.25,y:.75}})));
 const draft=decodeDraft(built.state),parent=draft.kind==='document'?draft.sections[0]!:draft.chapters[0]!;
 const entries=draft.kind==='document'?draft.sections[0]!.blocks:draft.chapters[0]!.screens;
 const common={type:'existing' as const,contentId:id(5),expectedGeneration:2,expectedRevision:17};
 const destination:CaptureDestination=kind==='document'?{...common,kind,placement:{sectionId:parent.id,previousBlockId:entries[0]!.id,nextBlockId:entries[1]!.id}}
  :{...common,kind,placement:{chapterId:parent.id,previousScreenId:entries[0]!.id,nextScreenId:entries[1]!.id}};
 return {destination,source:{id:id(5),projectId:scope.projectId,organizationId:id(6),kind,title:draft.title,generation:2,revision:17,
  schemaVersion:1,draftGeneration:2,draftRevision:17,draftProjectId:scope.projectId,state:built.state}};
}
// Raw row/write adapter only: actual source, gap, authority, receipt and command code still run.
// This does not execute PostgreSQL locks, constraints or transactions.
function adapter(kind:DraftKind){
 const f=fixture(kind),project={id:scope.projectId,organizationId:id(6)};
 const state={source:f.source as typeof f.source|null,prior:null as {project_id:string;session_id:string|null;proposal_digest:string}|null,
  receipt:null as Record<string,unknown>|null,member:true,live:true,sourceReads:0,writes:[] as {sql:string;values:unknown[]}[],
  afterSource:()=>{},afterWrite:()=>{}};
 const raw=async(strings:TemplateStringsArray,...values:unknown[])=>{
  const sql=strings.join('?').replace(/\s+/g,' ').trim();
  if(/^(INSERT|UPDATE)/.test(sql)||sql.includes('INSERT INTO capture_sessions')){
   state.writes.push({sql,values:structuredClone(values)});state.afterWrite();
   if(sql.includes('INSERT INTO capture_sessions')){
    const [actorId,instanceId,origin,organizationId,projectId,savedKind,destinationType,payload]=values;
    state.receipt={id:id(7),actorId,instanceId,origin,organizationId,projectId,kind:savedKind,state:'active',contentId:null,
     destinationType,frozenDestination:payload===null?null:JSON.parse(String(payload)),revision:1,confirmedCount:0};
    return [{id:id(7)}];
   }
   if(sql.includes('INSERT INTO capture_create_operations'))state.prior={project_id:String(values[2]),session_id:String(values[3]),proposal_digest:String(values[4])};
   return [];
  }
  if(sql.includes('pg_advisory_xact_lock'))return [];
  if(sql.includes('FROM sessions'))return state.live?[{id:auth.id}]:[];
  if(sql.includes('FROM organizations'))return [{id:id(6)}];
  if(sql.includes('FROM organization_memberships'))return state.member?[{role:'member'}]:[];
  if(sql.includes('FROM project_memberships'))return state.member?[{role:'member'}]:[];
  if(sql.includes('FROM projects'))return sql.includes('owner_id')?[{owner_id:auth.user_id,deleted_at:null}]:[{organization_id:id(6)}];
  if(sql.includes('FROM capture_create_operations'))return state.prior?[state.prior]:[];
  if(sql.includes('FROM contents c JOIN content_drafts')){state.sourceReads++;state.afterSource();return state.source?[state.source]:[];}
  if(sql.includes('FROM capture_sessions')){
   if(sql.includes('frozen_destination AS'))return state.receipt?[structuredClone(state.receipt)]:[];
   return state.receipt?[{project_id:state.receipt.projectId,actor_id:state.receipt.actorId,instance_id:state.receipt.instanceId,origin:state.receipt.origin}]:[];
  }
  throw new Error('Unexpected adapter query: '+sql);
 };
 const tx=Object.assign(raw,{unsafe:async()=>state.member?[project]:[]}) as unknown as TransactionSQL;
 const db={begin:async(work:(tx:TransactionSQL)=>Promise<unknown>)=>{
  const before=structuredClone({receipt:state.receipt,prior:state.prior,writes:state.writes});
  try{return await work(tx);}catch(error){state.receipt=before.receipt;state.prior=before.prior;state.writes=before.writes;throw error;}
 }} as unknown as SQL;
 return {f,state,tx,db};
}
const proposal=(destination:CaptureDestination):CaptureStartProposal=>({operationId,destination});
async function rejects(work:()=>Promise<unknown>,status:number){
 try{await work();throw new Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();}
}

test('both-kind Start serializes the exact checked original into session/create/Audit writes while conserving saved native source',async()=>{
 for(const kind of ['document','demo'] as const){
  const a=adapter(kind),before=new Uint8Array(a.f.source.state),input=proposal(a.f.destination),wire=JSON.stringify(input);
  const result=await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,new AbortController().signal));
  expect(result.captureSession.destination).toEqual(a.f.destination);expect(result.recovered).toBeUndefined();
  expect(a.state.sourceReads).toBe(1);expect(a.state.writes).toHaveLength(4);
  const start=a.state.writes[0]!;expect(start.values.slice(0,7)).toEqual([auth.user_id,scope.instanceId,scope.origin,id(6),scope.projectId,kind,'existing']);
  expect(JSON.parse(String(start.values[7]))).toEqual(a.f.destination);expect(start.values[8]).toBe(30);
  expect(JSON.stringify(start.values)).not.toMatch(/Private summary|Private alt|assetId|sourceUrl/);
  expect(a.state.writes[1]!.values).toEqual([auth.user_id,operationId,scope.projectId,id(7),captureStartDigest(scope,input)]);
  expect(a.state.writes[2]!.values[3]).toBe('capture.session.started');expect(a.state.writes[3]!.sql).toContain('UPDATE projects');
  expect(a.f.source.state).toEqual(before);expect(JSON.stringify(input)).toBe(wire);
 }
});

test('mounted legacy new Start returns private created/recovered HTTP receipts and rejects another saved instance',async()=>{
 for(const kind of ['document','demo'] as const){
  const a=adapter(kind),request=()=>new Request(`${scope.origin}/api/extension/projects/${scope.projectId}/capture-sessions`,
   {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId,kind})});
  const first=await captureRoutes(a.db,{} as MediaStorage,request(),auth,scope.instanceId,scope.origin);
  expect(first?.status).toBe(201);expect(first?.headers.get('Cache-Control')).toBe('no-store');
  const created=await first!.json();expect(created.captureSession.kind).toBe(kind);expect(created.captureSession.destination).toBeUndefined();
  const writes=structuredClone(a.state.writes);
  const explicitNew=new Request(`${scope.origin}/api/extension/projects/${scope.projectId}/capture-sessions`,
   {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId,destination:{type:'new',kind}})});
  const second=await captureRoutes(a.db,{} as MediaStorage,explicitNew,auth,scope.instanceId,scope.origin);
  expect(second?.status).toBe(200);expect(await second!.json()).toEqual({...created,recovered:true});expect(a.state.writes).toEqual(writes);
  a.state.receipt!.instanceId=id(99);
  await rejects(()=>captureRoutes(a.db,{} as MediaStorage,request(),auth,scope.instanceId,scope.origin),404);
 }
});

test('new Start retains legacy digest/receipt shape without reading or storing an existing target',async()=>{
 for(const kind of ['document','demo'] as const){
  const a=adapter(kind),input=proposal({type:'new',kind});
  const result=await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,new AbortController().signal));
  expect(result.captureSession.destination).toBeUndefined();expect(a.state.sourceReads).toBe(0);
  expect(a.state.writes[0]!.values[6]).toBe('new');expect(a.state.writes[0]!.values[7]).toBeNull();
  expect(a.state.writes[1]!.values[4]).toBe(captureStartDigest(scope,input));
 }
});

test('exact prior recovery precedes fresh source checks but refuses changed proposal or corrupt stored binding',async()=>{
 for(const kind of ['document','demo'] as const){
  const a=adapter(kind),input=proposal(a.f.destination),signal=new AbortController().signal;
  await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,signal));
  a.state.prior={project_id:scope.projectId,session_id:id(7),proposal_digest:captureStartDigest(scope,input)};a.state.source=null;a.state.writes=[];a.state.sourceReads=0;
  const result=await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,signal));
  expect(result.recovered).toBe(true);expect(result.captureSession.destination).toEqual(a.f.destination);expect(a.state.sourceReads).toBe(0);expect(a.state.writes).toEqual([]);
  await rejects(()=>startCaptureInTransaction(a.tx,auth,scope,proposal({type:'new',kind}),signal),409);
  a.state.receipt!.frozenDestination={...a.f.destination,contentId:id(99)};
  await rejects(()=>startCaptureInTransaction(a.tx,auth,scope,input,signal),503);
  a.state.prior.session_id=null;await rejects(()=>startCaptureInTransaction(a.tx,auth,scope,input,signal),410);
 }
});

test('stale, missing, wrong-scope or broken saved destinations fail before any Start writes',async()=>{
 for(const kind of ['document','demo'] as const){
  for(const failure of ['stale','missing','scope','bytes','gap']){
   const a=adapter(kind),input=proposal(a.f.destination);
   if(failure==='stale'){a.f.source.revision=18;a.f.source.draftRevision=18;}
   if(failure==='missing')a.state.source=null;
   if(failure==='scope')a.f.source.draftProjectId=id(99);
   if(failure==='bytes')a.f.source.state=new Uint8Array([1,2]);
   if(failure==='gap'&&input.destination.type==='existing')input.destination.placement=kind==='document'?{sectionId:id(99),previousBlockId:null,nextBlockId:null}:{chapterId:id(99),previousScreenId:null,nextScreenId:null};
   await rejects(()=>startCaptureInTransaction(a.tx,auth,scope,input,new AbortController().signal),failure==='stale'||failure==='gap'?409:failure==='missing'?404:503);
   expect(a.state.writes).toEqual([]);expect(a.state.receipt).toBeNull();
  }
 }
});

test('permission loss, cancellation, mutable caller input and final session expiry cannot commit an alternate Start',async()=>{
 for(const kind of ['document','demo'] as const){
  for(const failure of ['member','aborted','sourceAbort','finalAbort','finalSession','callerMutation']){
   const a=adapter(kind),input=proposal(a.f.destination),controller=new AbortController(),localScope={...scope},expected=structuredClone(a.f.destination);
   if(failure==='member')a.state.member=false;
   if(failure==='aborted')controller.abort();
   if(failure==='sourceAbort')a.state.afterSource=()=>controller.abort();
   if(failure==='finalAbort')a.state.afterWrite=()=>controller.abort();
   if(failure==='finalSession')a.state.afterWrite=()=>{a.state.live=false;};
   if(failure==='callerMutation')a.state.afterSource=()=>{
    localScope.projectId=id(99);
    if(input.destination.type==='existing'){
     input.destination.expectedRevision=99;
     input.destination.placement=kind==='document'?{sectionId:id(99),previousBlockId:null,nextBlockId:null}:{chapterId:id(99),previousScreenId:null,nextScreenId:null};
    }
    input.destination={type:'new',kind};
   };
   if(failure==='callerMutation'){
    const result=await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,localScope,input,controller.signal));
    expect(result.captureSession.destination).toEqual(expected);expect(result.captureSession.projectId).toBe(scope.projectId);
   }else{
    await rejects(()=>authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,controller.signal)),failure==='member'?404:failure==='finalSession'?401:408);
    expect(a.state.writes).toEqual([]);expect(a.state.receipt).toBeNull();expect(a.state.prior).toBeNull();
   }
  }
 }
});


test('a matching digest cannot recover an operation or session pointer from another saved Project or Organization',async()=>{
 for(const kind of ['document','demo'] as const){
  for(const failure of ['operationProject','sessionProject','sessionOrganization']){
   const a=adapter(kind),input=proposal({type:'new',kind}),signal=new AbortController().signal;
   await authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,signal));
   a.state.writes=[];a.state.sourceReads=0;
   if(failure==='operationProject')a.state.prior!.project_id=id(99);
   if(failure==='sessionProject')a.state.receipt!.projectId=id(99);
   if(failure==='sessionOrganization')a.state.receipt!.organizationId=id(99);
   await rejects(()=>authenticatedMutation(a.db,auth,tx=>startCaptureInTransaction(tx,auth,scope,input,signal)),503);
   expect(a.state.writes).toEqual([]);expect(a.state.sourceReads).toBe(0);
  }
 }
});
