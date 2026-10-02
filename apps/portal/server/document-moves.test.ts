import {afterAll,beforeAll,expect,test} from "bun:test";
import * as Y from "yjs";
import {HocuspocusProvider,HocuspocusProviderWebsocket} from "@hocuspocus/provider";
import {buildCaptureDraft,createId,decodeDraft,documentBlockPlacement,getDocumentBody,insertDocumentText,type DocumentDraft} from "@ossie/shared";
import {createHttpFixture,type Client} from "./http-test-fixture";
import {createApi} from "./api";
import {createCollaboration} from "./collaboration";
import {createContent,purgeProjectContents} from "./content-store";
import {commitDocumentMove,moveProposal} from "./document-moves";
import type {Session} from "./core";
const fixture=createHttpFixture();
let admitted: (()=>void)|null=null;
let service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
beforeAll(async()=>{
  await fixture.setup();service=await createCollaboration(fixture.db,fixture.origin);
  const api=createApi(fixture.db,fixture.origin,undefined,{...service,moveRequest:(auth,id,work)=>service.moveRequest(auth,id,async()=>{const notify=admitted;admitted=null;notify?.();return work();})});
  server=Bun.serve({port:0,websocket:service.adapter.websocket,fetch(req,s){return req.headers.get("upgrade")?service.adapter.handleUpgrade(req,s):api(req);}});
});
afterAll(async()=>{await service?.close();server?.stop(true);await fixture.teardown();});
async function waitFor(check:()=>boolean|Promise<boolean>,label:string){const until=Date.now()+5000;while(Date.now()<until){if(await check())return;await Bun.sleep(10);}throw new Error(`Timed out: ${label}`);}
function canonical(doc:Y.Doc){return decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;}
function connect(client:Client,id:string){
  class AuthSocket extends Socket{constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:fixture.origin}});}}
  const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace("http:","ws:")}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1,delay:10,minDelay:10,jitter:false});
  const doc=new Y.Doc(),provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:"",flushDelay:false});provider.attach();
  return {doc,provider,websocket,async ready(){await waitFor(()=>provider.isSynced&&!provider.hasUnsyncedChanges,"provider synced");},async close(){provider.destroy();websocket.destroy();doc.destroy();await Bun.sleep(20);}};
}
async function request(id:string,op:string,client:Client,body?:object,generation=1,headers:Record<string,string>={}){
  const response=await fetch(`${server.url.origin}/api/contents/${id}/move-operations/${op}${body?"":`?generation=${generation}`}`,{
    method:body?"POST":"GET",headers:{cookie:client.cookie,...(body?{"content-type":"application/json",origin:fixture.origin}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
}
async function setup(label:string){
  const actor=await fixture.signup(label),org=await fixture.organization(actor.client,label);
  const projectId=(await fixture.request(`/api/organizations/${org}/projects`,actor.client,{name:label,slug:label})).data.project.id as string;
  const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const assets:string[]=[];
  for(let i=0;i<2;i++)assets.push((await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${projectId},${actor.userId},'synthetic.png','Synthetic','image/png',800,600,10,${(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-','')},${(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-','').slice(0,48)},${(crypto.randomUUID()+crypto.randomUUID()).replaceAll('-','').slice(0,48)}) RETURNING id::text`)[0].id);
  const bootstrap=buildCaptureDraft("document","Document","",assets.map((assetId,i)=>({assetId,width:800,height:600,instruction:`Step ${i+1}`,altText:`Image ${i+1}`,sourceUrl:null,click:{x:.5,y:.5}})));
  const doc=new Y.Doc();Y.applyUpdate(doc,bootstrap.state);
  const first=canonical(doc).sections[0]!,textId=insertDocumentText(doc,{sectionId:first.id,beforeBlockId:first.blocks[1]!.id},{}),second=createId();
  const root=doc.getMap("draft"),title=new Y.Text();title.insert(0,"Empty section");
  (root.get("sections") as Y.Map<unknown>).set(second,new Y.Map<unknown>([["id",second],["title",title],["blockOrder",new Y.Array<string>()]]));
  (root.get("sectionOrder") as Y.Array<string>).push([second]);bootstrap.state=Y.encodeStateAsUpdate(doc);bootstrap.canonical=canonical(doc);doc.destroy();
  const created=await fixture.db.begin(tx=>createContent(tx,auth,{id:projectId,organizationId:org},bootstrap,"capture",assets));
  const other=await fixture.signup(`${label}-member`);await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${other.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`,actor.client,{userId:other.userId})).status).toBe(200);
  return {actor,other,auth,org,projectId,id:created.content.id as string,assets,first:first.id,second,textId,blocks:bootstrap.canonical.kind==='document'?bootstrap.canonical.sections[0]!.blocks.map(b=>b.id):[]};
}
function proposal(doc:Y.Doc,blockId:string,sectionId:string,previousBlockId:string|null,nextBlockId:string|null,revision:number|null,expectedMoveOperationId:string|null=null){
  return {generation:1,move:{blockId,source:documentBlockPlacement(canonical(doc),blockId),destination:{sectionId,previousBlockId,nextBlockId}},expectedRevision:revision,expectedMoveOperationId};
}
async function counts(id:string){return {history:(await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length,audit:(await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length,operations:(await fixture.db`SELECT id FROM document_move_operations WHERE content_id=${id}`).length};}

test("semantic moves commit and fan out; exact receipt recovery returns current state; inverse preserves peer text",async()=>{
  const s=await setup("move-durable"),a=connect(s.actor.client,s.id),b=connect(s.other.client,s.id);
  try{
    await a.ready();await b.ready();const original=canonical(a.doc),op=crypto.randomUUID(),[step,,last]=s.blocks;
    const body=proposal(a.doc,step!,s.first,last!,null,1),moved=await request(s.id,op,s.actor.client,body);
    expect(moved.status).toBe(200);expect(moved.data.recovered).toBe(false);expect(moved.data.operation).toMatchObject({operationId:op,blockId:step,revision:2,generation:1});
    await waitFor(()=>canonical(b.doc).sections[0]!.blocks[2]?.id===step&&canonical(a.doc).sections[0]!.blocks[2]?.id===step,"committed move fanout");
    expect(canonical(b.doc).sections[0]!.blocks.find(x=>x.id===step)).toEqual(original.sections[0]!.blocks[0]);
    expect(await counts(s.id)).toEqual({history:2,audit:2,operations:1});
    const audit=(await fixture.db`SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.block_moved'`)[0].summary;
    expect(audit.changes).toMatchObject({blockId:step,fromPosition:1,toPosition:3});expect(JSON.stringify(audit)).not.toContain("Step 1");
    const summary=b.doc.getMap("draft").get("summary") as Y.Text;summary.insert(0,"Peer prose survives");await waitFor(()=>!b.provider.hasUnsyncedChanges&&canonical(a.doc).summary==="Peer prose survives","peer edit committed");
    const read=await request(s.id,op,s.actor.client);expect(read.status).toBe(200);expect(read.data.operation.revision).toBe(2);expect(read.data.content.revision).toBe(3);expect(read.data.draft.summary).toBe("Peer prose survives");expect(decodeDraft(Buffer.from(read.data.stateBase64,"base64"))).toEqual(read.data.draft);
    const retry=await request(s.id,op,s.actor.client,body);expect(retry.status).toBe(200);expect(retry.data.recovered).toBe(true);expect(retry.data.content.revision).toBe(3);expect(await counts(s.id)).toEqual({history:3,audit:3,operations:1});
    const inverseId=crypto.randomUUID(),inverse={generation:1,move:{blockId:step,source:moved.data.operation.after,destination:moved.data.operation.before},expectedRevision:null,expectedMoveOperationId:op};
    const undone=await request(s.id,inverseId,s.actor.client,inverse);expect(undone.status).toBe(200);expect(undone.data.draft.summary).toBe("Peer prose survives");
    await waitFor(()=>canonical(b.doc).sections[0]!.blocks[0]?.id===step&&canonical(a.doc).sections[0]!.blocks[0]?.id===step,"inverse fanout");
    const cross=await request(s.id,crypto.randomUUID(),s.actor.client,proposal(a.doc,step!,s.second,null,null,4));expect(cross.status).toBe(200);expect(cross.data.draft.sections[1].blocks[0].id).toBe(step);
    expect((await fixture.db`SELECT asset_id::text FROM media_references WHERE reference_kind='draft' AND reference_id=${s.id}`).map((r:{asset_id:string})=>r.asset_id).sort()).toEqual([...s.assets].sort());
    expect((await request(s.id,op,s.other.client)).data.operation).toBeNull();
    expect((await request(s.id,op,s.actor.client,{...body,expectedRevision:99})).status).toBe(409);
  }finally{await a.close();await b.close();}
});

test("one concurrent revision wins, exact anchors reject, and peer away/back prevents old actor inverse",async()=>{
  const s=await setup("move-guards"),a=connect(s.actor.client,s.id),b=connect(s.other.client,s.id);
  try{
    await a.ready();await b.ready();const [step,,last]=s.blocks,first=crypto.randomUUID(),body=proposal(a.doc,step!,s.first,last!,null,1);
    const results=await Promise.all([request(s.id,first,s.actor.client,body),request(s.id,crypto.randomUUID(),s.other.client,body)]);
    expect(results.map(x=>x.status).sort()).toEqual([200,409]);
    const winner=results.find(x=>x.status===200)!,winnerActor=results[0]!.status===200?s.actor:s.other,peer=winnerActor===s.actor?s.other:s.actor;
    expect((await request(s.id,crypto.randomUUID(),s.actor.client,{...body,expectedRevision:2})).status).toBe(409);
    await waitFor(()=>canonical(a.doc).sections[0]!.blocks[2]?.id===step,"first order");
    const malformedGap=proposal(a.doc,step!,s.first,null,null,2);expect((await request(s.id,crypto.randomUUID(),s.actor.client,malformedGap)).status).toBe(409);
    const away={generation:1,move:{blockId:step,source:winner.data.operation.after,destination:winner.data.operation.before},expectedRevision:2,expectedMoveOperationId:null};
    expect((await request(s.id,crypto.randomUUID(),peer.client,away)).status).toBe(200);
    const back={generation:1,move:{blockId:step,source:winner.data.operation.before,destination:winner.data.operation.after},expectedRevision:3,expectedMoveOperationId:null};
    expect((await request(s.id,crypto.randomUUID(),peer.client,back)).status).toBe(200);
    expect((await request(s.id,crypto.randomUUID(),winnerActor.client,{...away,expectedRevision:null,expectedMoveOperationId:winner.data.operation.operationId})).status).toBe(409);
    expect(await counts(s.id)).toEqual({history:4,audit:4,operations:3});
  }finally{await a.close();await b.close();}
});

test("audit failure rolls back bytes/history/receipt and cannot broadcast; exact UUID can then retry",async()=>{
  const s=await setup("move-rollback"),a=connect(s.actor.client,s.id),b=connect(s.other.client,s.id);
  try{
    await a.ready();await b.ready();const op=crypto.randomUUID(),original=canonical(a.doc),body=proposal(a.doc,s.blocks[0]!,s.second,null,null,1);
    await fixture.db.unsafe(`CREATE FUNCTION reject_move_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.block_moved' THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$`);
    await fixture.db.unsafe(`CREATE TRIGGER reject_move_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_move_audit()`);
    try{expect((await request(s.id,op,s.actor.client,body)).status).toBe(503);}finally{await fixture.db.unsafe('DROP TRIGGER reject_move_audit ON audit_events');await fixture.db.unsafe('DROP FUNCTION reject_move_audit()');}
    expect(await counts(s.id)).toEqual({history:1,audit:1,operations:0});expect(canonical(a.doc)).toEqual(original);expect(canonical(b.doc)).toEqual(original);expect((await request(s.id,op,s.actor.client)).data.operation).toBeNull();
    expect((await request(s.id,op,s.actor.client,body)).status).toBe(200);expect(await counts(s.id)).toEqual({history:2,audit:2,operations:1});
  }finally{await a.close();await b.close();}
});

test("expiry after a content-lock wait and final owner loss reject the whole move transaction",async()=>{
  const s=await setup("move-late-authority"),a=connect(s.actor.client,s.id);
  try{
    await a.ready();const body=proposal(a.doc,s.blocks[0]!,s.second,null,null,1);
    const initial=(await fixture.db`SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0];
    await expect(commitDocumentMove(fixture.db,s.auth,s.id,crypto.randomUUID(),moveProposal(body),1,async()=>{throw new Error("Synthetic ownership loss");})).rejects.toThrow("Synthetic ownership loss");
    expect(await counts(s.id)).toEqual({history:1,audit:1,operations:0});
    expect((await fixture.db`SELECT c.revision,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`)[0]).toEqual(initial);
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE id=${s.auth.id}`;
    let release!:()=>void,locked!:()=>void;const held=new Promise<void>(resolve=>{locked=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});
    const blocker=fixture.db.begin(async tx=>{await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`;locked();await gate;});
    await held;const pending=request(s.id,crypto.randomUUID(),s.actor.client,body);
    await Bun.sleep(600);release();await blocker;
    expect((await pending).status).toBe(401);expect(await counts(s.id)).toEqual({history:1,audit:1,operations:0});
  }finally{await a.close();}
});

test("streamed submit is admitted before body parsing and status cannot falsely report absence",async()=>{
  const s=await setup("move-streamed"),a=connect(s.actor.client,s.id);
  let controller!:ReadableStreamDefaultController<Uint8Array>;
  try{
    await a.ready();const op=crypto.randomUUID(),body=JSON.stringify(proposal(a.doc,s.blocks[0]!,s.second,null,null,1));
    const entered=new Promise<void>(resolve=>{admitted=resolve;});
    const stream=new ReadableStream<Uint8Array>({start(c){controller=c;c.enqueue(new TextEncoder().encode(body.slice(0,20)));}});
    const pending=fetch(`${server.url.origin}/api/contents/${s.id}/move-operations/${op}`,{method:"POST",headers:{cookie:s.actor.client.cookie,origin:fixture.origin,"content-type":"application/json"},body:stream});
    await entered;
    let resolved=false;const status=request(s.id,op,s.actor.client).then(result=>{resolved=true;return result;});
    await Bun.sleep(50);expect(resolved).toBe(false);
    controller.enqueue(new TextEncoder().encode(body.slice(20)));controller.close();
    expect((await pending).status).toBe(200);const recovered=await status;expect(recovered.status).toBe(200);expect(recovered.data.operation.operationId).toBe(op);expect(await counts(s.id)).toEqual({history:2,audit:2,operations:1});
  }finally{admitted=null;try{controller.close();}catch{}await a.close();}
});

test("status and mutation enforce actor/tenant/session/generation/origin; cold rooms and purged IDs do not replay",async()=>{
  const s=await setup("move-authority"),a=connect(s.actor.client,s.id);
  try{
    await a.ready();const op=crypto.randomUUID(),body=proposal(a.doc,s.blocks[0]!,s.second,null,null,1);
    expect((await request(s.id,op,{cookie:""})).status).toBe(401);
    expect((await request(s.id,op,s.actor.client,body,1,{origin:"https://foreign.test"})).status).toBe(403);
    expect((await request(s.id,op,s.actor.client,undefined,2)).status).toBe(409);
    expect((await request(s.id,op,s.actor.client,{...body,expectedMoveOperationId:crypto.randomUUID()})).status).toBe(422);
    expect((await request(s.id,op,s.actor.client,{...body,unknown:true})).status).toBe(422);
    expect((await request(s.id,op,s.actor.client,{...body,move:{...body.move,destination:body.move.source}})).status).toBe(409);
    const foreign=await fixture.signup("move-foreign");expect((await request(s.id,op,foreign.client)).status).toBe(404);expect((await request(s.id,op,foreign.client,body)).status).toBe(404);
    expect((await request(s.id,op,s.actor.client,body)).status).toBe(200);
    await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.other.userId}`;
    expect((await request(s.id,op,s.other.client)).status).toBe(404);
    await a.close();await Bun.sleep(50);expect((await request(s.id,op,foreign.client,body)).status).toBe(404);expect((await request(s.id,op,s.actor.client)).status).toBe(200);expect((await request(s.id,crypto.randomUUID(),s.actor.client,{...body,expectedRevision:2})).status).toBe(503);
    // Purge strips every private move field while retaining actor/UUID identity.
    await fixture.db.begin(tx=>purgeProjectContents(tx,s.projectId));
    const tombstone=(await fixture.db`SELECT content_id,project_id,generation,block_id,proposal_digest,before_placement,after_placement,revision FROM document_move_operations WHERE operation_id=${op}::uuid`)[0];
    expect(Object.values(tombstone).every(x=>x===null)).toBe(true);expect((await request(s.id,op,s.actor.client)).status).toBe(404);
  }finally{await a.close();}
});

test("disconnect during commit keeps the pinned room alive and reloads the committed revision",async()=>{
  const s=await setup("move-disconnect"),a=connect(s.actor.client,s.id);
  let release!:()=>void;let blocker:Promise<unknown>|undefined;
  try{
    await a.ready();const op=crypto.randomUUID(),body=proposal(a.doc,s.blocks[0]!,s.second,null,null,1);
    let locked!:()=>void;const held=new Promise<void>(resolve=>{locked=resolve;}),gate=new Promise<void>(resolve=>{release=resolve;});
    blocker=fixture.db.begin(async tx=>{await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`;locked();await gate;});await held;
    const entered=new Promise<void>(resolve=>{admitted=resolve;});let completed=false;
    const pending=request(s.id,op,s.actor.client,body).then(result=>{completed=true;return result;});await entered;await Bun.sleep(80);expect(completed).toBe(false);
    await a.close();release();await blocker;expect((await pending).status).toBe(200);
    expect((await request(s.id,op,s.actor.client)).data.content.revision).toBe(2);
    const reloaded=connect(s.actor.client,s.id);
    try{
      await reloaded.ready();expect(canonical(reloaded.doc).sections[1]!.blocks[0]?.id).toBe(s.blocks[0]);
      (reloaded.doc.getMap("draft").get("summary") as Y.Text).insert(0,"After reload");
      await waitFor(()=>!reloaded.provider.hasUnsyncedChanges,"reloaded room revision ACK");
      const current=await request(s.id,op,s.actor.client);expect(current.data.content.revision).toBe(3);expect(current.data.draft.summary).toBe("After reload");
    }finally{await reloaded.close();}
  }finally{admitted=null;release?.();await blocker;await a.close();}
});

test("another process without the owner lease cannot report operation absence",async()=>{
  const s=await setup("move-nonowner"),other=await createCollaboration(fixture.db,fixture.origin);
  try{
    const api=createApi(fixture.db,fixture.origin,undefined,other);
    const response=await api(new Request(`${fixture.origin}/api/contents/${s.id}/move-operations/${crypto.randomUUID()}?generation=1`,{headers:{cookie:s.actor.client.cookie}}));
    expect(response.status).toBe(503);expect(await response.json()).not.toHaveProperty("operation");
  }finally{await other.close();}
});

test("two own block moves Undo and Redo chronologically with the latest guard and attached body", async () => {
    const s = await setup("move-chain"), a = connect(s.actor.client, s.id), b = connect(s.other.client, s.id);
    try {
        await a.ready();
        await b.ready();
        const [blockId, textId, last] = s.blocks, body = getDocumentBody(a.doc, blockId!), prose = new Y.XmlText();
        prose.insert(0, "Attached explanation");
        (body.get(0) as Y.XmlElement).insert(0, [prose]);
        await waitFor(() => !a.provider.hasUnsyncedChanges && JSON.stringify(canonical(b.doc)).includes("Attached explanation"), "body committed");
        const original = canonical(a.doc).sections[0]!.blocks[0];
        const first = await request(s.id, crypto.randomUUID(), s.actor.client, proposal(a.doc, blockId!, s.first, textId!, last!, 2));
        expect(first.status).toBe(200);
        const second = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { blockId, source: first.data.operation.after, destination: { sectionId: s.first, previousBlockId: last, nextBlockId: null } }, expectedRevision: 3, expectedMoveOperationId: null });
        expect(second.status).toBe(200);
        let current = second;
        for (const destination of [first.data.operation.after, first.data.operation.before, first.data.operation.after, second.data.operation.after]) {
            current = await request(s.id, crypto.randomUUID(), s.actor.client, { generation: 1, move: { blockId, source: current.data.operation.after, destination }, expectedRevision: null, expectedMoveOperationId: current.data.operation.operationId });
            expect(current.status).toBe(200);
            expect(current.data.draft.sections[0].blocks.find((block: {
                id: string;
            }) => block.id === blockId)).toEqual(original);
        }
        await waitFor(() => canonical(a.doc).sections[0]!.blocks[2]?.id === blockId && canonical(b.doc).sections[0]!.blocks[2]?.id === blockId, "chronological Redo fanout");
        expect(getDocumentBody(a.doc, blockId!)).toBe(body);
        expect(await counts(s.id)).toEqual({ history: 8, audit: 8, operations: 6 });
    }
    finally {
        await a.close();
        await b.close();
    }
});
