import {afterAll,beforeAll,expect,test} from 'bun:test';
import * as Y from 'yjs';
import {canonicalInitialDemoCta,editDraftLabel,type DemoCtaProposal} from '@ossie/shared';
import {commitDemoCtaOperation} from './demo-cta-operations';
import {commitCollaborationUpdate} from './collaboration-store';
import {ctaLifecycleFixture,canonical,hash,inverse,nativeCta,type CtaScenario} from './demo-cta-lifecycle-fixture';

// Ordinary runs own their bounded fixture; explicit acceptance runs retain the harness deadline.
const f=ctaLifecycleFixture();
beforeAll(()=>f.setup());
afterAll(()=>f.close());
const deletion=(s:CtaScenario,id:string,revision:number):DemoCtaProposal=>({...s.p,action:'delete',ctaId:id,cta:null,expectedRevision:revision});
async function created(s:CtaScenario){
 const source=crypto.randomUUID(),saved=await f.post(s.id,source,s.member.client,s.p);expect(saved.status).toBe(200);
 const id=saved.data.operation.ctaId as string;
 for(const connection of [s.a,s.b])await f.wait(()=>canonical(connection.doc).chapters[0]!.screens[0]!.overlays.some(o=>o.id===id),'creation fanout');
 return {source,saved,id};
}

test('Member create/remove/restore retains native CTA, sibling work and original media atomically',async()=>{
 const s=await f.captured('cta105-roundtrip');try{
  const media=await f.original(s),{source,saved,id}=await created(s),native=nativeCta(s.a.doc,id),identities=native.identities();
  expect(saved.data.operation.ctaDigest).toBe(hash(canonicalInitialDemoCta(id,s.p.cta!)));
  expect(Object.keys(saved.data.operation).sort()).toEqual(['operationId','action','ctaId','placement','ctaDigest','sourceOperationId','generation','revision'].sort());
  expect(await f.counts(s.id)).toEqual({revision:2,history:2,audit:2,receipts:1,draft_claims:1,history_claims:2});
  const root=(await f.http.db`SELECT initial_cta,cta_digest,proposal_digest,causal_anchor::text FROM demo_cta_operations WHERE actor_id=${s.member.userId} AND operation_id=${source}::uuid`)[0]!;
  expect(root.causal_anchor).toMatch(/^[1-9][0-9]*$/);expect(root.initial_cta.title).toBe('Continue');
  const audit=(await f.http.db`SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.demo_cta_created'`)[0]!;
  expect(audit.summary.changes).toEqual({ctaId:id,ctaTitle:'Continue',action:'create',placement:s.p.placement});
  editDraftLabel(s.b.doc,{type:'draft',field:'summary'},'Independent peer Summary',{});
  await f.wait(async()=>(await f.counts(s.id)).revision===3,'peer Summary durable');
  const undo=crypto.randomUUID();expect((await f.post(s.id,undo,s.member.client,inverse(s.p,id,source,source,'remove'))).status).toBe(200);
  await f.wait(()=>native.map.get('deleted')===true,'hidden CTA fanout');expect(canonical(s.a.doc).summary).toBe('Independent peer Summary');
  const redo=crypto.randomUUID(),restored=await f.post(s.id,redo,s.member.client,inverse(s.p,id,source,undo,'restore'));expect(restored.status).toBe(200);
  await f.wait(()=>native.map.get('deleted')===false,'restored CTA fanout');expect(native.identities()).toEqual(identities);
  expect(restored.data.draft.summary).toBe('Independent peer Summary');expect(restored.data.draft.chapters[0].screens[0].overlays[0]).toEqual(s.guide);
  expect(await f.counts(s.id)).toEqual({revision:5,history:5,audit:5,receipts:3,draft_claims:1,history_claims:5});
  expect((await f.http.db`SELECT initial_cta,cta_digest,proposal_digest,causal_anchor::text FROM demo_cta_operations WHERE actor_id=${s.member.userId} AND operation_id=${source}::uuid`)[0]).toEqual(root);
  expect(await f.original(s)).toEqual(media);expect(media.hash).toBe(hash(s.bytes));await f.assertHistory(s.id);
 }finally{await s.close();}
},30000);

test('exact actor UUID replay, stale review and outsider recovery leave authoritative state unchanged',async()=>{
 const s=await f.captured('cta105-recovery');try{
  const {source,saved,id}=await created(s),before=await f.snapshot(s.id,s.projectId);
  const replay=await f.post(s.id,source,s.member.client,s.p);expect(replay.status).toBe(200);expect(replay.data.recovered).toBe(true);expect(replay.data.operation).toEqual(saved.data.operation);
  expect((await f.post(s.id,source,s.member.client)).data.operation).toEqual(saved.data.operation);
  const other=await f.post(s.id,source,s.owner.client);expect(other.status).toBe(200);expect(other.data.operation).toBeNull();
  expect((await f.post(s.id,source,s.owner.client,inverse(s.p,id,source,source,'remove'))).status).toBe(409);
  expect((await f.post(s.id,source,s.member.client,{...s.p,cta:{...s.p.cta!,title:'Another CTA'}})).status).toBe(409);
  expect((await f.post(s.id,crypto.randomUUID(),s.member.client,s.p)).status).toBe(409);
  expect((await f.post(s.id,crypto.randomUUID(),s.member.client,{...s.p,guideId:null})).status).toBe(422);
  expect((await f.post(s.id,crypto.randomUUID(),s.member.client,{...s.p,cta:{...s.p.cta!,destination:{type:'url',url:'javascript:alert(1)'}}})).status).toBe(422);
  expect((await f.post(s.id,source,s.member.client,undefined,'demo-cta-operations',2)).status).toBe(409);
  const outsider=await f.http.signup('cta105-outsider');expect((await f.post(s.id,source,outsider.client)).status).toBe(404);
  expect((await f.post(s.id,crypto.randomUUID(),outsider.client,s.p)).status).toBe(404);
  expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
  const undo=crypto.randomUUID();expect((await f.post(s.id,undo,s.member.client,inverse(s.p,id,source,source,'remove'))).status).toBe(200);
  const hidden=await f.snapshot(s.id,s.projectId);
  expect((await f.post(s.id,crypto.randomUUID(),s.member.client,inverse(s.p,id,source,source,'restore'))).status).toBe(409);
  expect(await f.snapshot(s.id,s.projectId)).toEqual(hidden);
 }finally{await s.close();}
},30000);

test('ordinary delete seals literal padded CTA payload and retains native containers across inverses',async()=>{
 const s=await f.captured('cta105-delete',true);try{
  const id=s.seededCtaId!,expected=canonical(s.a.doc).chapters[0]!.screens[0]!.overlays.find(o=>o.id===id)!;
  if(expected.type!=='cta')throw Error('Expected seeded CTA');
  expect(expected.title).toBe('  Exact 🐙 label  ');expect(expected.accessibleText).toBe('  Exact action accessibility  ');
  const native=nativeCta(s.a.doc,id),identities=native.identities(),media=await f.original(s),source=crypto.randomUUID(),p=deletion(s,id,1),saved=await f.post(s.id,source,s.member.client,p);expect(saved.status).toBe(200);
  expect(saved.data.operation.ctaDigest).toBe(hash(JSON.stringify(expected)));
  await f.wait(()=>native.map.get('deleted')===true,'ordinary delete hidden fanout');
  const original=(await f.http.db`SELECT initial_cta,cta_digest,proposal_digest,causal_anchor::text FROM demo_cta_operations WHERE operation_id=${source}::uuid AND actor_id=${s.member.userId}`)[0]!;expect(original.initial_cta).toEqual(expected);
  const undo=crypto.randomUUID();expect((await f.post(s.id,undo,s.member.client,inverse(p,id,source,source,'restore'))).status).toBe(200);
  const redo=crypto.randomUUID();expect((await f.post(s.id,redo,s.member.client,inverse(p,id,source,undo,'remove'))).status).toBe(200);
  const again=await f.post(s.id,crypto.randomUUID(),s.member.client,inverse(p,id,source,redo,'restore'));expect(again.status).toBe(200);
  expect(again.data.draft.chapters[0].screens[0].overlays.find((o:{id:string})=>o.id===id)).toEqual(expected);
  await f.wait(()=>native.map.get('deleted')===false,'literal delete inverse fanout');expect(native.identities()).toEqual(identities);
  expect(await f.counts(s.id)).toEqual({revision:5,history:5,audit:5,receipts:4,draft_claims:1,history_claims:5});
  expect((await f.http.db`SELECT initial_cta,cta_digest,proposal_digest,causal_anchor::text FROM demo_cta_operations WHERE operation_id=${source}::uuid AND actor_id=${s.member.userId}`)[0]).toEqual(original);
  expect((await f.http.db`SELECT a.operation FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`).map((r:{operation:string})=>r.operation)).toEqual(['content.draft.created','content.draft.demo_cta_deleted','content.draft.demo_cta_delete_undone','content.draft.demo_cta_delete_redone','content.draft.demo_cta_delete_undone']);
  expect(await f.original(s)).toEqual(media);await f.assertHistory(s.id);
 }finally{await s.close();}
},30000);

test('foreign CTA lifecycle roundtrip is a lasting source barrier despite equal visible payload',async()=>{
 const s=await f.captured('cta105-foreign');try{
  const {source,id}=await created(s),literal=canonical(s.a.doc).chapters[0]!.screens[0]!.overlays.find(o=>o.id===id),peer=crypto.randomUUID(),p=deletion(s,id,2);
  expect((await f.post(s.id,peer,s.owner.client,p)).status).toBe(200);
  await f.wait(()=>nativeCta(s.a.doc,id).map.get('deleted')===true,'foreign hide fanout');
  expect((await f.post(s.id,crypto.randomUUID(),s.owner.client,inverse(p,id,peer,peer,'restore'))).status).toBe(200);
  await f.wait(()=>canonical(s.a.doc).chapters[0]!.screens[0]!.overlays.some(o=>o.id===id),'foreign restore fanout');
  expect(canonical(s.a.doc).chapters[0]!.screens[0]!.overlays.find(o=>o.id===id)).toEqual(literal);
  const marks=await f.http.db`SELECT actor_id::text,sequence::text FROM demo_cta_watermarks WHERE content_id=${s.id} AND cta_id=${id}`;expect(marks.some((row:{actor_id:string})=>row.actor_id===s.owner.userId)).toBe(true);
  const before=await f.snapshot(s.id,s.projectId);expect((await f.post(s.id,crypto.randomUUID(),s.member.client,inverse(s.p,id,source,source,'remove'))).status).toBe(409);expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
 }finally{await s.close();}
},30000);

test('foreign Screen hide/restore fences the independently hidden CTA source',async()=>{
 const s=await f.captured('cta105-parent');try{
  const {source,id}=await created(s),undo=crypto.randomUUID();expect((await f.post(s.id,undo,s.member.client,inverse(s.p,id,source,source,'remove'))).status).toBe(200);
  const parent=crypto.randomUUID(),p={generation:1,action:'delete',screenId:s.screen.id,screen:null,placement:{chapterId:canonical(s.a.doc).chapters[0]!.id,previousScreenId:null,nextScreenId:null},expectedRevision:3,sourceOperationId:null,expectedOperationId:null};
  expect((await f.post(s.id,parent,s.owner.client,p,'demo-screen-operations')).status).toBe(200);
  expect((await f.post(s.id,crypto.randomUUID(),s.owner.client,{...p,action:'restore',expectedRevision:null,sourceOperationId:parent,expectedOperationId:parent},'demo-screen-operations')).status).toBe(200);
  const before=await f.snapshot(s.id,s.projectId);expect((await f.post(s.id,crypto.randomUUID(),s.member.client,inverse(s.p,id,source,undo,'restore'))).status).toBe(409);expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
 }finally{await s.close();}
},30000);

test('raw CTA label-container replacement and equal-value style ownership changes remain denied',async()=>{
 const s=await f.captured('cta105-raw');try{
  const {id}=await created(s),before=await f.snapshot(s.id,s.projectId);
  for(const kind of ['title','style']){
   const doc=new Y.Doc();try{Y.applyUpdate(doc,Y.encodeStateAsUpdate(s.a.doc));const vector=Y.encodeStateVector(doc),map=nativeCta(doc,id).map;
    doc.transact(()=>{if(kind==='title'){const title=new Y.Text();title.insert(0,'Replacement');map.set('title',title);}else map.set('style',map.get('style'));});
    await expect(commitCollaborationUpdate(f.http.db,s.memberAuth,s.id,1,Y.encodeStateAsUpdate(doc,vector),2,async()=>{})).rejects.toMatchObject({status:422});
    expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
   }finally{doc.destroy();}
  }
 }finally{await s.close();}
},30000);

test('final lease and session guards roll back CTA receipt, causality, History, Audit and claims',async()=>{
 for(const guard of ['lease','session']){
  const s=await f.captured(`cta105-final-${guard}`);try{
   const before=await f.snapshot(s.id,s.projectId),media=await f.original(s),op=crypto.randomUUID();let reached=false;
   if(guard==='lease')await expect(commitDemoCtaOperation(f.http.db,s.memberAuth,s.id,op,s.p,1,async()=>{reached=true;throw Error('Synthetic CTA lease lost');})).rejects.toThrow('Synthetic CTA lease lost');
   else{
    await f.http.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.memberAuth.id}`;
    await expect(commitDemoCtaOperation(f.http.db,s.memberAuth,s.id,op,s.p,1,async()=>{reached=true;await Bun.sleep(600);})).rejects.toMatchObject({status:401});
   }
   expect(reached).toBe(true);expect(await f.snapshot(s.id,s.projectId)).toEqual(before);expect(await f.original(s)).toEqual(media);
   expect((await f.http.db`SELECT * FROM demo_cta_operations WHERE actor_id=${s.member.userId} AND operation_id=${op}::uuid`)).toHaveLength(0);
   expect((await f.http.db`SELECT * FROM demo_cta_watermarks WHERE content_id=${s.id}`)).toHaveLength(0);
  }finally{await s.close();}
 }
},30000);

// Full Project purge is deferred: production purge references the lifecycle table
// from denied057. No substitute table or copied purge SQL is used in this cohort.
