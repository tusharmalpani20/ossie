import {afterAll,beforeAll,expect,test} from 'bun:test';
import * as Y from 'yjs';
import {isDeepStrictEqual as equal} from 'node:util';
import {canonicalDemoCtaSaveProposal,editDraftLabel,getDraftCtaSave,type DemoCtaProposal,type DemoCtaSaveProposal} from '@ossie/shared';
import {commitDemoCtaSaveOperation} from './demo-cta-saves';
import {commitCollaborationUpdate} from './collaboration-store';
import {ctaSaveFixture,canonical,hash,inverse,nativeCta,type CtaSaveScenario} from './demo-cta-save-fixture';

// Ordinary runs own their bounded fixture; explicit acceptance runs retain the harness deadline.
const f=ctaSaveFixture();
beforeAll(()=>f.setup());afterAll(()=>f.close());
const expectedCounts=(revision:number,receipts:number,lifecycle_receipts=0)=>({revision,history:revision,audit:revision,receipts,lifecycle_receipts,draft_claims:1,history_claims:revision});
async function changed(s:CtaSaveScenario,p=s.p,client=s.member.client){
 const source=crypto.randomUUID(),saved=await f.post(s.id,source,client,p);expect(saved.status).toBe(200);
 for(const c of [s.a,s.b])await f.wait(()=>equal(getDraftCtaSave(c.doc,p.ctaId),p.after),'Save fanout');
 return {source,saved};
}
const deletion=(s:CtaSaveScenario,revision:number):DemoCtaProposal=>({generation:1,action:'delete',ctaId:s.p.ctaId,cta:null,placement:{screenId:s.screen.id,previousOverlayId:s.guide.id,nextOverlayId:null},expectedRevision:revision,sourceOperationId:null,expectedOperationId:null});
async function unchanged(s:CtaSaveScenario,body:object,status:number){
 const before=await f.snapshot(s.id,s.projectId);expect((await f.post(s.id,crypto.randomUUID(),s.member.client,body)).status).toBe(status);expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
}

test('Member coupled CTA Save, Undo and Redo preserve containers, Guide, immutable receipt and both media files',async()=>{
 const s=await f.captured('cta107-roundtrip');try{
  const media=await f.original(s),identity=nativeCta(s.a.doc,s.p.ctaId).identities(),initial=canonical(s.a.doc),{source,saved}=await changed(s);
  expect(saved.data.operation).toEqual({operationId:source,action:'change',ctaId:s.p.ctaId,before:s.p.before,after:s.p.after,sourceOperationId:null,generation:1,revision:2});
  expect(await f.counts(s.id)).toEqual(expectedCounts(2,1));
  const receipt=(await f.http.db`SELECT * FROM demo_cta_save_operations WHERE actor_id=${s.member.userId} AND operation_id=${source}::uuid`)[0]!;
  expect(receipt.before_bundle).toEqual(s.p.before);expect(receipt.after_bundle).toEqual(s.p.after);
  expect(receipt.proposal_digest).toBe(hash(canonicalDemoCtaSaveProposal({contentId:s.id,...s.p})));expect(String(receipt.causal_anchor)).toMatch(/^[1-9][0-9]*$/);
  const undo=crypto.randomUUID(),u=inverse(s.p,source,source,'undo');expect((await f.post(s.id,undo,s.member.client,u)).status).toBe(200);
  await f.wait(()=>equal(getDraftCtaSave(s.a.doc,s.p.ctaId),s.p.before),'Undo fanout');
  const redo=crypto.randomUUID(),r=inverse(s.p,source,undo,'redo');expect((await f.post(s.id,redo,s.member.client,r)).status).toBe(200);
  await f.wait(()=>equal(getDraftCtaSave(s.a.doc,s.p.ctaId),s.p.after),'Redo fanout');
  expect(nativeCta(s.a.doc,s.p.ctaId).identities()).toEqual(identity);
  const final=canonical(s.a.doc);expect(final.chapters[0]!.screens[0]!.overlays[0]).toEqual(s.guide);const restoredProjection=structuredClone(final);const cta=restoredProjection.chapters[0]!.screens[0]!.overlays.find(o=>o.id===s.p.ctaId)!;if(cta.type!=='cta')throw Error('Expected CTA');Object.assign(cta,s.p.before);expect(restoredProjection).toEqual(initial);
  expect(await f.counts(s.id)).toEqual(expectedCounts(4,3));
  const rows=await f.http.db`SELECT actor_id::text,operation_id::text,source_operation_id::text,proposal_digest,revision FROM demo_cta_save_operations WHERE content_id=${s.id} ORDER BY revision`;
  expect(rows.map((r:{actor_id:string})=>r.actor_id)).toEqual([s.member.userId,s.member.userId,s.member.userId]);
  expect(rows.map((r:{source_operation_id:string|null})=>r.source_operation_id)).toEqual([null,source,source]);
  expect(rows.map((r:{proposal_digest:string})=>r.proposal_digest)).toEqual([s.p,u,r].map(p=>hash(canonicalDemoCtaSaveProposal({contentId:s.id,...p}))));
  expect((await f.http.db`SELECT * FROM demo_cta_save_operations WHERE actor_id=${s.member.userId} AND operation_id=${source}::uuid`)[0]).toEqual(receipt);
  expect(await f.original(s)).toEqual(media);expect(media.hash).toBe(hash(s.bytes));expect(media.thumbnailHash).toMatch(/^[a-f0-9]{64}$/);await f.assertHistory(s.id);
 }finally{await s.close();}
},30000);

test('exact UUID POST/GET recovery requires current authority and rejects mismatches without authoring writes',async()=>{
 const s=await f.captured('cta107-recovery');try{
  const {source,saved}=await changed(s),before=await f.snapshot(s.id,s.projectId);
  const replay=await f.post(s.id,source,s.member.client,s.p);expect(replay.status).toBe(200);expect(replay.data.recovered).toBe(true);expect(replay.data.operation).toEqual(saved.data.operation);
  expect((await f.post(s.id,source,s.member.client)).data.operation).toEqual(saved.data.operation);
  expect((await f.post(s.id,source,s.owner.client)).data.operation).toBeNull();
  expect((await f.post(s.id,source,s.member.client,{...s.p,after:{...s.p.after,style:'neutral'}})).status).toBe(409);
  expect((await f.post(s.id,source,s.member.client,undefined,'demo-cta-save-operations',2)).status).toBe(409);
  const outsider=await f.http.signup('cta107-outsider');expect((await f.post(s.id,source,outsider.client)).status).toBe(404);expect((await f.post(s.id,source,outsider.client,s.p)).status).toBe(404);
  expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
  // Close the Member room before revoking membership; saved UUIDs cannot bypass new access checks.
  await s.a.close();await f.http.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.member.userId}`;
  const revoked=await f.snapshot(s.id,s.projectId);expect((await f.post(s.id,source,s.member.client)).status).toBe(404);expect((await f.post(s.id,source,s.member.client,s.p)).status).toBe(404);expect(await f.snapshot(s.id,s.projectId)).toEqual(revoked);
 }finally{await s.close();}
},30000);

test('Guide, stale, malformed, unsafe URL and hidden CTA Saves fail with a full unchanged snapshot',async()=>{
 const s=await f.captured('cta107-denials');try{
  await unchanged(s,{...s.p,ctaId:s.guide.id},409);
  await unchanged(s,{...s.p,expectedRevision:2},409);
  await unchanged(s,{...s.p,extra:true},422);
  await unchanged(s,{...s.p,after:{...s.p.after,rect:{x:.9,y:.3,width:.4,height:.2}}},422);
  await unchanged(s,{...s.p,after:{...s.p.after,destination:{type:'url',url:'javascript:alert(1)'}}},422);
  const root=crypto.randomUUID();expect((await f.post(s.id,root,s.member.client,deletion(s,1),'demo-cta-operations')).status).toBe(200);
  await f.wait(()=>nativeCta(s.a.doc,s.p.ctaId).map.get('deleted')===true,'hidden CTA fanout');
  await unchanged(s,{...s.p,expectedRevision:2},409);expect(await f.counts(s.id)).toEqual(expectedCounts(2,0,1));
 }finally{await s.close();}
},30000);

test('independent peer native labels survive Save Undo and Redo without changing their native identities',async()=>{
 const s=await f.captured('cta107-peer-label');try{
  const {source}=await changed(s),native=nativeCta(s.a.doc,s.p.ctaId),identity=native.identities();
  editDraftLabel(s.b.doc,{type:'cta',id:s.p.ctaId,field:'title'},'Peer CTA title',{});
  await f.wait(async()=>(await f.counts(s.id)).revision===3,'peer title durable');
  editDraftLabel(s.b.doc,{type:'cta',id:s.p.ctaId,field:'accessibleText'},'Peer accessible action',{});
  await f.wait(async()=>(await f.counts(s.id)).revision===4,'peer accessible label durable');
  const undo=crypto.randomUUID();expect((await f.post(s.id,undo,s.member.client,inverse(s.p,source,source,'undo'))).status).toBe(200);
  expect((await f.post(s.id,crypto.randomUUID(),s.member.client,inverse(s.p,source,undo,'redo'))).status).toBe(200);
  await f.wait(()=>getDraftCtaSave(s.a.doc,s.p.ctaId).style==='primary'&&(native.map.get('title') as Y.Text).toString()==='Peer CTA title','peer labels and Redo fanout');
  expect((native.map.get('accessibleText') as Y.Text).toString()).toBe('Peer accessible action');expect(native.identities()).toEqual(identity);expect(await f.counts(s.id)).toEqual(expectedCounts(6,3));await f.assertHistory(s.id);
 }finally{await s.close();}
},30000);

test('foreign Save roundtrip, lifecycle roundtrip and Screen context changes permanently fence an inverse',async()=>{
 for(const effect of ['save','lifecycle','screen']){
  const s=await f.captured(`cta107-barrier-${effect}`);try{
   const {source}=await changed(s);
   if(effect==='save'){
    const peer:DemoCtaSaveProposal={...s.p,before:s.p.after,after:s.p.before,expectedRevision:2};const {source:p}=await changed(s,peer,s.owner.client);
    expect((await f.post(s.id,crypto.randomUUID(),s.owner.client,inverse(peer,p,p,'undo'))).status).toBe(200);
   }else if(effect==='lifecycle'){
    const p=deletion(s,2),op=crypto.randomUUID();expect((await f.post(s.id,op,s.owner.client,p,'demo-cta-operations')).status).toBe(200);
    await f.wait(()=>nativeCta(s.a.doc,s.p.ctaId).map.get('deleted')===true,'foreign hide delivered');
    expect((await f.post(s.id,crypto.randomUUID(),s.owner.client,{...p,action:'restore',expectedRevision:null,sourceOperationId:op,expectedOperationId:op},'demo-cta-operations')).status).toBe(200);
   }else{
    const op=crypto.randomUUID(),p={generation:1,action:'delete',screenId:s.screen.id,screen:null,placement:{chapterId:canonical(s.a.doc).chapters[0]!.id,previousScreenId:null,nextScreenId:null},expectedRevision:2,sourceOperationId:null,expectedOperationId:null};
    expect((await f.post(s.id,op,s.owner.client,p,'demo-screen-operations')).status).toBe(200);
    expect((await f.post(s.id,crypto.randomUUID(),s.owner.client,{...p,action:'restore',expectedRevision:null,sourceOperationId:op,expectedOperationId:op},'demo-screen-operations')).status).toBe(200);
   }
   await f.wait(()=>{try{return equal(getDraftCtaSave(s.a.doc,s.p.ctaId),s.p.after);}catch{return false;}},'equal visible bundle after foreign roundtrip');
   await unchanged(s,inverse(s.p,source,source,'undo'),409);expect(await f.counts(s.id)).toEqual(expectedCounts(4,effect==='save'?3:1,effect==='lifecycle'?2:0));await f.assertHistory(s.id);
  }finally{await s.close();}
 }
},30000);

test('raw invalid geometry and equal-value ownership rewrites bypassing Save are rejected atomically',async()=>{
 const s=await f.captured('cta107-native-denial');try{
  const before=await f.snapshot(s.id,s.projectId);
  for(const kind of ['invalid','equal']){
   const doc=new Y.Doc();try{Y.applyUpdate(doc,Y.encodeStateAsUpdate(s.a.doc));const vector=Y.encodeStateVector(doc),rect=nativeCta(doc,s.p.ctaId).map.get('rect') as Y.Map<number>;
    doc.transact(()=>rect.set('width',kind==='invalid'?2:rect.get('width')!));
    await expect(commitCollaborationUpdate(f.http.db,s.memberAuth,s.id,1,Y.encodeStateAsUpdate(doc,vector),1,async()=>{})).rejects.toMatchObject({status:422});expect(await f.snapshot(s.id,s.projectId)).toEqual(before);
   }finally{doc.destroy();}
  }
 }finally{await s.close();}
},30000);

test('final lease and session callbacks roll back persisted Save receipt, watermarks, History, Audit and claims',async()=>{
 for(const guard of ['lease','session']){
  const s=await f.captured(`cta107-final-${guard}`);try{
   const before=await f.snapshot(s.id,s.projectId),media=await f.original(s),op=crypto.randomUUID();let reached=false;
   if(guard==='lease')await expect(commitDemoCtaSaveOperation(f.http.db,s.memberAuth,s.id,op,s.p,1,async()=>{reached=true;throw Error('Synthetic CTA Save lease lost');})).rejects.toThrow('Synthetic CTA Save lease lost');
   else{await f.http.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=${s.memberAuth.id}`;
    await expect(commitDemoCtaSaveOperation(f.http.db,s.memberAuth,s.id,op,s.p,1,async()=>{reached=true;await Bun.sleep(600);})).rejects.toMatchObject({status:401});}
   expect(reached).toBe(true);expect(await f.snapshot(s.id,s.projectId)).toEqual(before);expect(await f.original(s)).toEqual(media);expect(await f.counts(s.id)).toEqual(expectedCounts(1,0));
  }finally{await s.close();}
 }
},30000);

// Full Project purge and lifecycle057 remain outside this isolated cohort.
