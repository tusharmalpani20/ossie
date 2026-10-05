import {expect,test} from 'bun:test';
import {buildCaptureDraft,decodeDraft,validateCaptureFinishDestinationReview,type CaptureDestination,type DraftKind} from '@ossie/shared';
import {ApiError,type Session} from './core';
import {captureFinishReviewRoutes,type CaptureFinishReviewSnapshot} from './capture-finish-review';
const id=(n:number)=>'01M42KX1QWGDZ4426A3X'+String(n).padStart(6,'0');
const sessionId=id(1),projectId=id(2),auth={id:id(3),user_id:id(4)} as Session;
function fixture(kind:DraftKind){
 const built=buildCaptureDraft(kind,'Native target','Private summary',[0,1].map(n=>({assetId:id(20+n),width:800,height:600,
  instruction:'Native action '+n,altText:'Private image alt',sourceUrl:'https://example.test/private',click:{x:.25,y:.75}})));
 const draft=decodeDraft(built.state),parent=draft.kind==='document'?draft.sections[0]!:draft.chapters[0]!;
 const entries=draft.kind==='document'?draft.sections[0]!.blocks:draft.chapters[0]!.screens;
 const base={type:'existing' as const,contentId:id(5),expectedGeneration:1,expectedRevision:2};
 const destination:Extract<CaptureDestination,{type:'existing'}>=kind==='document'?{...base,kind,placement:{sectionId:parent.id,previousBlockId:entries[0]!.id,nextBlockId:entries[1]!.id}}
  :{...base,kind,placement:{chapterId:parent.id,previousScreenId:entries[0]!.id,nextScreenId:entries[1]!.id}};
 const snapshot:CaptureFinishReviewSnapshot={captureSessionId:sessionId,projectId,captureRevision:9,confirmedCount:4,destination,
  source:{content:{id:id(5),projectId,kind,title:draft.title,generation:2,revision:17},state:built.state,schemaVersion:1}};
 return{snapshot,scope:{captureSessionId:sessionId,projectId,destination},parent,entries};
}
const request=(suffix='',method='GET',signal?:AbortSignal)=>new Request(`http://localhost/api/extension/capture-sessions/${sessionId}/destination-review${suffix}`,{method,signal});
async function rejects(work:()=>Promise<unknown>,status:number){try{await work();throw new Error('Expected rejection');}catch(error){expect(error).toBeInstanceOf(ApiError);expect((error as ApiError).status).toBe(status);expect((error as ApiError).data).toBeUndefined();}}

test('original-session GET refreshes only saved authoring fences and returns copied exact both-kind geometry with private cache treatment',async()=>{
 for(const kind of ['document','demo'] as const){
  const f=fixture(kind),before=new Uint8Array(f.snapshot.source.state),wire=JSON.stringify(f.snapshot.destination);
  const response=await captureFinishReviewRoutes(request(),auth,async(actor,captureId,signal)=>{
   expect(actor).toBe(auth);expect(captureId).toBe(sessionId);expect(signal.aborted).toBe(false);return f.snapshot;
  });
  expect(response?.status).toBe(200);expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
  const result=await response!.json(),parsed=validateCaptureFinishDestinationReview(result,f.scope);
  expect(parsed).not.toBeNull();expect(parsed?.destination).toEqual({...f.snapshot.destination,expectedGeneration:2,expectedRevision:17});
  expect(parsed?.captureRevision).toBe(9);expect(parsed?.confirmedCount).toBe(4);expect(parsed?.review.gap.position).toBe(2);
  expect(parsed?.review.gap.parent.id).toBe(f.parent.id);expect(JSON.stringify(result)).not.toMatch(/Private summary|Private image|assetId|sourceUrl|annotations|overlays/);
  expect(f.snapshot.source.state).toEqual(before);expect(JSON.stringify(f.snapshot.destination)).toBe(wire);
  parsed!.destination.contentId=id(99);expect(result.destination.contentId).toBe(id(5));
 }
});

test('wrong scope, retargeted gap/kind, mismatched fences or private extras cannot pass the shared Finish-review receipt boundary',async()=>{
 for(const kind of ['document','demo'] as const){
  const f=fixture(kind),response=await captureFinishReviewRoutes(request(),auth,async()=>f.snapshot),valid=await response!.json();
  expect(validateCaptureFinishDestinationReview(valid,f.scope)).not.toBeNull();
  for(const bad of [{...valid,captureSessionId:id(99)},{...valid,captureRevision:0},{...valid,confirmedCount:201},{...valid,extra:'Private payload'},
   {...valid,destination:{...valid.destination,contentId:id(99)}},{...valid,destination:{...valid.destination,type:'new'}},
   {...valid,destination:{...valid.destination,expectedRevision:18}},{...valid,destination:{...valid.destination,placement:kind==='document'?{sectionId:id(99),previousBlockId:null,nextBlockId:null}:{chapterId:id(99),previousScreenId:null,nextScreenId:null}}},
   {...valid,review:{...valid.review,content:{...valid.review.content,projectId:id(99)}}}])expect(validateCaptureFinishDestinationReview(bad,f.scope)).toBeNull();
 }
});

test('hidden/missing original gaps and corrupt or foreign saved source never become append, another target or new Content',async()=>{
 for(const kind of ['document','demo'] as const){
  for(const failure of ['parent','gap','source','scope','kind','count']){
   const f=fixture(kind);
   if(failure==='parent')f.snapshot.destination.placement=kind==='document'?{sectionId:id(99),previousBlockId:null,nextBlockId:null}:{chapterId:id(99),previousScreenId:null,nextScreenId:null};
   if(failure==='gap')f.snapshot.destination.placement=kind==='document'?{sectionId:f.parent.id,previousBlockId:null,nextBlockId:f.entries[1]!.id}:{chapterId:f.parent.id,previousScreenId:null,nextScreenId:f.entries[1]!.id};
   if(failure==='source')f.snapshot.source.state=new Uint8Array([1,2]);
   if(failure==='scope')f.snapshot.source.content.projectId=id(99);
   if(failure==='kind')f.snapshot.source.content.kind=kind==='document'?'demo':'document';
   if(failure==='count')f.snapshot.confirmedCount=201;
   await rejects(()=>captureFinishReviewRoutes(request(),auth,async()=>f.snapshot),failure==='parent'||failure==='gap'?409:503);
  }
 }
});

test('fixed review read rejects methods/query overrides/missing auth and interrupted reads without invoking or disclosing another scope',async()=>{
 let reads=0;const f=fixture('document'),read=async()=>{reads++;return f.snapshot;};
 expect(await captureFinishReviewRoutes(new Request('http://localhost/api/unrelated'),auth,read)).toBeNull();
 await rejects(()=>captureFinishReviewRoutes(request(),null,read),401);
 await rejects(()=>captureFinishReviewRoutes(request('','POST'),auth,read),404);
 for(const suffix of ['?contentId='+id(99),'?projectId='+id(99),'?parentId='+id(99),'?revision=17'])await rejects(()=>captureFinishReviewRoutes(request(suffix),auth,read),422);
 const early=new AbortController();early.abort();await rejects(()=>captureFinishReviewRoutes(request('','GET',early.signal),auth,read),408);expect(reads).toBe(0);
 const late=new AbortController();await rejects(()=>captureFinishReviewRoutes(request('','GET',late.signal),auth,async()=>{late.abort();return f.snapshot;}),408);
 await rejects(()=>captureFinishReviewRoutes(request(),auth,async()=>{throw new ApiError(404,'Unavailable.');}),404);
});

test('production read uses original capture authority and saved source without writes; ended/foreign captures cannot disclose a review',async()=>{
 const {readCaptureFinishReview}=await import('./capture-finish-review');
 for(const kind of ['document','demo'] as const){
  for(const failure of ['none','new','discarded','expired','finished','member','actor','instance','origin','session','source','abort']){
   const f=fixture(kind),signal=new AbortController(),instanceId=id(6),organizationId=id(7);let sourceReads=0;
   const raw=async(strings:TemplateStringsArray)=>{
    const sql=strings.join('?').replace(/\s+/g,' ').trim();
    if(/^(INSERT|UPDATE|DELETE)\b/.test(sql))throw new Error('Review cannot write');
    if(sql.includes('FROM sessions'))return failure==='session'?[]:[{id:auth.id}];
    if(sql.includes('FROM organizations'))return [{id:organizationId}];
    if(sql.includes('FROM organization_memberships')||sql.includes('FROM project_memberships'))return failure==='member'?[]:[{role:'member'}];
    if(sql.includes('FROM projects'))return sql.includes('owner_id')?[{owner_id:auth.user_id,deleted_at:null}]:[{organization_id:organizationId}];
    if(sql.includes('FROM capture_sessions')){
     if(sql.includes('frozen_destination AS'))return [{id:sessionId,instanceId,origin:'http://localhost',projectId,organizationId,kind,
      state:['discarded','expired','finished'].includes(failure)?failure:'paused',contentId:failure==='finished'?id(5):null,
      revision:9,confirmedCount:4,destinationType:failure==='new'?'new':'existing',frozenDestination:failure==='new'?null:f.snapshot.destination}];
     if(sql.includes('state NOT IN'))return ['expired','finished'].includes(failure)?[]:[{id:sessionId}];
     return [{project_id:projectId,actor_id:failure==='actor'?id(99):auth.user_id,instance_id:failure==='instance'?id(99):instanceId,origin:failure==='origin'?'http://other.test':'http://localhost'}];
    }
    if(sql.includes('FROM contents c JOIN content_drafts')){
     sourceReads++;if(failure==='abort')signal.abort();if(failure==='source')return [];
     const source=f.snapshot.source;return [{...source.content,organizationId,schemaVersion:source.schemaVersion,
      draftGeneration:source.content.generation,draftRevision:source.content.revision,draftProjectId:projectId,state:source.state}];
    }
    throw new Error('Unexpected review query: '+sql);
   };
   const tx=Object.assign(raw,{unsafe:async()=>[{id:projectId,organizationId}]}) as unknown as import('bun').TransactionSQL;
   const db={begin:async(work:(tx:import('bun').TransactionSQL)=>Promise<unknown>)=>work(tx)} as unknown as import('bun').SQL;
   const read=()=>readCaptureFinishReview(db,auth,sessionId,instanceId,'http://localhost',signal.signal);
   if(failure==='none'){
    const snapshot=await read();expect(snapshot.destination).toEqual(f.snapshot.destination);expect(snapshot.source.content.revision).toBe(17);
    expect(snapshot.captureRevision).toBe(9);expect(snapshot.source.state).toEqual(f.snapshot.source.state);expect(sourceReads).toBe(1);
   }else{
    const status=failure==='new'?422:failure==='discarded'?409:['expired','finished'].includes(failure)?410:failure==='session'?401:failure==='abort'?408:404;
    await rejects(read,status);expect(sourceReads).toBe(['source','abort'].includes(failure)?1:0);
   }
  }
 }
});
