import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as Y from 'yjs';
import {HocuspocusProvider,HocuspocusProviderWebsocket} from '@hocuspocus/provider';
import {ActorDraftUndo,buildBlankDraft,decodeDraft,demoNavigation,getDraftCtaSave,type DemoScreenProposal,type DemoCardInput,type DemoDraft,type DemoCtaSaveProposal} from '@ossie/shared';
import {validatePublicLinkPayload} from '../src/public-link-reader';
import {createHttpFixture,type Client} from './http-test-fixture';
import {createCollaboration} from './collaboration';
import {createApi} from './api';
import {createContent} from './content-store';
import {commitCollaborationUpdate,loadCollaborationDraft} from './collaboration-store';
import type {Session} from './core';

// Real HTTP/service/PostgreSQL acceptance; every write belongs to this fresh schema.
const storage={storageRoot:'',maxFileBytes:1},f=createHttpFixture(storage,{schemaPrefix:'ossie_cards_live_109'});
const connections=new Set<{close():Promise<void>}>();
let service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
beforeAll(async()=>{
 storage.storageRoot=await mkdtemp('/tmp/ossie-cards-live-109-');await f.setup();
 let api:ReturnType<typeof createApi>;
 const websocket={open:(...args:any[])=>(service.adapter.websocket.open as any)(...args),message:(...args:any[])=>(service.adapter.websocket.message as any)(...args),close:(...args:any[])=>(service.adapter.websocket.close as any)(...args)};
 server=Bun.serve({hostname:'127.0.0.1',port:0,websocket,fetch(req,s){return req.headers.get('upgrade')?service.adapter.handleUpgrade(req,s):api(req);}});
 service=await createCollaboration(f.db,server.url.origin,storage);api=createApi(f.db,server.url.origin,storage,service);
 console.log(JSON.stringify({cardsLiveSchema:f.schema,cardsLiveMedia:storage.storageRoot,cardsLivePort:server.port}));
});
afterAll(async()=>{try{for(const connection of [...connections])await connection.close();await service?.close();}finally{server?.stop(true);try{await f.teardown();}finally{if(storage.storageRoot)await rm(storage.storageRoot,{recursive:true,force:true});}}});
async function request(path:string,client:Client,body?:object){const res=await fetch(server.url.origin+path,{signal:AbortSignal.timeout(8000),method:body?'POST':'GET',headers:{cookie:client.cookie,...(body?{origin:server.url.origin,'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:res.status,data:await res.json()};}
async function wait(check:()=>boolean|Promise<boolean>){const end=Date.now()+6000;while(!await check()){if(Date.now()>end)throw Error('Card acceptance sync timed out');await Bun.sleep(15);}}
function canonical(doc:Y.Doc){const draft=decodeDraft(Y.encodeStateAsUpdate(doc));if(draft.kind!=='demo')throw Error('Expected Demo');return draft;}
function connect(client:Client,id:string){
 const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
 class AuthSocket extends Socket{constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:server.url.origin}});}}
 const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1,delay:10,minDelay:10,jitter:false});
 const doc=new Y.Doc({gc:false}),provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});provider.attach();
 let closed=false;const connection={doc,async ready(){await wait(()=>provider.isSynced&&!provider.hasUnsyncedChanges);},async close(){if(closed)return;closed=true;provider.destroy();websocket.destroy();doc.destroy();connections.delete(connection);await Bun.sleep(20);}};connections.add(connection);return connection;
}
async function setup(label:string){
 const actor=await f.signup(label),org=await f.organization(actor.client,label),project=await f.request(`/api/organizations/${org}/projects`,actor.client,{name:label,slug:label});expect(project.status).toBe(201);
 const projectId=project.data.project.id as string,auth=(await f.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${actor.userId} AND s.kind='portal'`)[0] as Session;
 const seed=buildBlankDraft('demo','Cards only','Private summary'),created=await f.db.begin(tx=>createContent(tx,auth,{id:projectId,organizationId:org},seed,'blank',[]));
 const id=created.content.id as string,room=connect(actor.client,id);try{await room.ready();}catch(error){await room.close();throw error;}return {actor,auth,org,projectId,id,room,chapterId:(seed.canonical as DemoDraft).chapters[0]!.id};
}
type Scope=Awaited<ReturnType<typeof setup>>;
function input(kind:'welcome'|'finish'):DemoCardInput{return {cardKind:kind,title:`Literal ${kind} 🐙`,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Private original prose'}]}]},action:{title:'Continue',accessibleText:'Explicit card action',style:'primary',destination:{type:'finish'}}};}
function create(s:Scope,kind:'welcome'|'finish',revision=1,previousScreenId:string|null=null):DemoScreenProposal{return {generation:1,action:'create',screenId:null,screen:input(kind),placement:{chapterId:s.chapterId,previousScreenId,nextScreenId:null},expectedRevision:revision,sourceOperationId:null,expectedOperationId:null};}
const screenPath=(s:Scope,op:string)=>`/api/contents/${s.id}/demo-screen-operations/${op}`;
async function postScreen(s:Scope,p:DemoScreenProposal,op=crypto.randomUUID()){const res=await request(screenPath(s,op),s.actor.client,p);if(res.status===200)await wait(()=>canonical(s.room.doc).chapters[0]!.screens.length===res.data.draft.chapters[0].screens.length);return {...res,op};}
function inverse(s:Scope,receipt:any,source:string,action:'remove'|'restore'):DemoScreenProposal{return {generation:1,action,screenId:receipt.screenId,screen:null,placement:receipt.placement,expectedRevision:null,sourceOperationId:source,expectedOperationId:receipt.operationId};}
function native(doc:Y.Doc,id:string){const root=doc.getMap('draft'),screen=(root.get('screens') as Y.Map<Y.Map<unknown>>).get(id)!;const actionId=(screen.get('overlayOrder') as Y.Array<string>).get(0)!;return {screen,body:screen.get('body') as Y.XmlFragment,action:(root.get('overlays') as Y.Map<Y.Map<unknown>>).get(actionId)!,actionId};}
function text(doc:Y.Doc,id:string){return (native(doc,id).body.get(0) as Y.XmlElement).get(0) as Y.XmlText;}
const identity=(value:Y.AbstractType<any>)=>(value as unknown as {_item:Y.Item})._item.id;
async function revision(s:Scope){return (await f.db`SELECT revision FROM contents WHERE id=${s.id}`)[0].revision as number;}
async function pin(s:Scope){return {content:await f.db`SELECT to_jsonb(c) AS value,to_jsonb(d) AS draft FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`,history:await f.db`SELECT to_jsonb(h) AS value FROM content_history h WHERE content_id=${s.id} ORDER BY revision`,audit:await f.db`SELECT to_jsonb(a) AS value FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,receipts:await f.db`SELECT to_jsonb(o) AS value FROM demo_screen_operations o WHERE content_id=${s.id} ORDER BY operation_id`,actions:await f.db`SELECT to_jsonb(o) AS value FROM demo_cta_save_operations o WHERE content_id=${s.id} ORDER BY operation_id`,publications:await f.db`SELECT to_jsonb(p) AS value FROM demo_publications p WHERE content_id=${s.id} ORDER BY id`,publishReceipts:await f.db`SELECT to_jsonb(p) AS value FROM demo_publication_operations p WHERE content_id=${s.id} ORDER BY id`,screenMarks:await f.db`SELECT to_jsonb(w) AS value FROM demo_screen_watermarks w WHERE content_id=${s.id} ORDER BY screen_id,actor_id`,actionMarks:await f.db`SELECT to_jsonb(w) AS value FROM demo_cta_save_watermarks w WHERE content_id=${s.id} ORDER BY cta_id,actor_id`,refs:await f.db`SELECT to_jsonb(r) AS value FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_id`,project:await f.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`};}
async function noMedia(s:Scope){expect(await f.db`SELECT id FROM media_assets WHERE project_id=${s.projectId}`).toHaveLength(0);expect(await f.db`SELECT asset_id FROM media_references WHERE project_id=${s.projectId}`).toHaveLength(0);}

for(const kind of ['welcome','finish'] as const)test(`${kind} real Create receipt/recovery/replay and guarded inverse retain original native card identities`,async()=>{
 const s=await setup(`cards-${kind}-receipt`);try{
 const p=create(s,kind),saved=await postScreen(s,p);expect(saved.status).toBe(200);
 const card=saved.data.draft.chapters[0].screens[0],receipt=saved.data.operation;expect(card).toMatchObject({cardKind:kind,title:input(kind).title,body:input(kind).body,id:receipt.screenId});expect(card.overlays).toHaveLength(1);expect(card.overlays[0]).toMatchObject({...input(kind).action,type:'cta',rect:{x:0,y:0,width:1,height:1}});expect(receipt.cardSource).toEqual({cardKind:kind,actionId:card.overlays[0].id});
 const originals=native(s.room.doc,card.id),ids=[identity(originals.screen),identity(originals.body),identity(originals.action)];
 const before=await pin(s),read=await request(screenPath(s,saved.op)+'?generation=1',s.actor.client);expect(read.status).toBe(200);expect(read.data.operation).toEqual(receipt);
 expect((await postScreen(s,p,saved.op)).data.operation).toEqual(receipt);expect(await pin(s)).toEqual(before);
 expect((await postScreen(s,{...p,screen:{...input(kind),title:'Changed'}},saved.op)).status).toBe(409);expect(await pin(s)).toEqual(before);
 const undone=await postScreen(s,inverse(s,receipt,saved.op,'remove'));expect(undone.status).toBe(200);expect(canonical(s.room.doc).chapters[0]!.screens).toHaveLength(0);
 const redone=await postScreen(s,inverse(s,undone.data.operation,saved.op,'restore'));expect(redone.status).toBe(200);expect(redone.data.draft.chapters[0].screens[0]).toEqual(card);
 const retained=native(s.room.doc,card.id);expect(retained.screen).toBe(originals.screen);expect(retained.body).toBe(originals.body);expect(retained.action).toBe(originals.action);expect([identity(retained.screen),identity(retained.body),identity(retained.action)]).toEqual(ids);await noMedia(s);
 }finally{await s.room.close();}
},30000);

test('real card body autosave/native actor Undo and CTA semantic inverses preserve peer prose and body/action ownership',async()=>{
 const s=await setup('cards-action-peer');let peer:ReturnType<typeof connect>|undefined;try{
 const saved=await postScreen(s,create(s,'welcome'));expect(saved.status).toBe(200);const id=saved.data.operation.screenId as string,original=native(s.room.doc,id),actor=new ActorDraftUndo(s.room.doc);
 try{
 const old=await revision(s);s.room.doc.transact(()=>text(s.room.doc,id).insert(0,'Actor '),actor.origin);actor.stopCapturing();await wait(async()=>await revision(s)>old);
 const member=await f.signup('cards-peer-member');await f.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${member.userId},'member')`;expect((await f.request(`/api/projects/${s.projectId}/members`,s.actor.client,{userId:member.userId})).status).toBe(200);
 peer=connect(member.client,s.id);await peer.ready();const beforePeer=await revision(s);text(peer.doc,id).insert(text(peer.doc,id).length,' Peer');await wait(async()=>await revision(s)>beforePeer);await wait(()=>text(s.room.doc,id).toString().endsWith(' Peer'));
 const undoRevision=await revision(s);actor.undo();await wait(async()=>await revision(s)>undoRevision);expect(text(s.room.doc,id).toString()).toBe('Private original prose Peer');
 const redoRevision=await revision(s);actor.redo();await wait(async()=>await revision(s)>redoRevision);expect(text(s.room.doc,id).toString()).toBe('Actor Private original prose Peer');
 const before=getDraftCtaSave(s.room.doc,original.actionId)!,after={...before,style:'neutral' as const,destination:{type:'url' as const,url:'https://example.com/next'}};
 const p:DemoCtaSaveProposal={generation:1,action:'change',ctaId:original.actionId,before,after,expectedRevision:await revision(s),sourceOperationId:null,expectedOperationId:null};
 const op=crypto.randomUUID(),path=(uuid:string)=>`/api/contents/${s.id}/demo-cta-save-operations/${uuid}`;
 const changed=await request(path(op),s.actor.client,p);expect(changed.status).toBe(200);await wait(()=>getDraftCtaSave(s.room.doc,original.actionId)?.style==='neutral');
 const peerRevision=await revision(s);text(peer.doc,id).insert(text(peer.doc,id).length,' Later');await wait(async()=>await revision(s)>peerRevision);
 const u={...p,action:'undo' as const,before:after,after:before,expectedRevision:null,sourceOperationId:op,expectedOperationId:op};const undoOp=crypto.randomUUID(),uResult=await request(path(undoOp),s.actor.client,u);expect(uResult.status).toBe(200);
 const r=await request(path(crypto.randomUUID()),s.actor.client,{...p,action:'redo',expectedRevision:null,sourceOperationId:op,expectedOperationId:undoOp});expect(r.status).toBe(200);await wait(()=>text(s.room.doc,id).toString().endsWith(' Peer Later'));
 expect(text(s.room.doc,id).toString()).toBe('Actor Private original prose Peer Later');expect(native(s.room.doc,id).body).toBe(original.body);expect(native(s.room.doc,id).action).toBe(original.action);
 const pinned=await pin(s),recovered=await request(path(op)+'?generation=1',s.actor.client);expect(recovered.status).toBe(200);expect(recovered.data.operation).toEqual(changed.data.operation);expect(await pin(s)).toEqual(pinned);
 const history=await f.db`SELECT h.encoded_state,h.projection,h.actor_id::text,a.actor_id::text AS audit_actor,a.summary FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision`;
 for(const row of history){expect(decodeDraft(row.encoded_state)).toEqual(row.projection);expect(row.actor_id).toBe(row.audit_actor);expect(JSON.stringify(row.summary)).not.toContain('Private original prose');}await noMedia(s);
 }finally{actor.destroy();}
 }finally{await peer?.close();await s.room.close();}
},30000);

test('real card copy/delete inverses retain fresh copied native IDs; raw kind/body-root/action geometry writes reject atomically',async()=>{
 const s=await setup('cards-copy-raw');try{
 const source=await postScreen(s,create(s,'finish'));expect(source.status).toBe(200);const card=source.data.draft.chapters[0].screens[0];
 const copied=await postScreen(s,{generation:1,action:'duplicate',screenId:card.id,screen:null,placement:{chapterId:s.chapterId,previousScreenId:card.id,nextScreenId:null},expectedRevision:2,sourceOperationId:null,expectedOperationId:null});expect(copied.status).toBe(200);
 const copy=copied.data.draft.chapters[0].screens[1];expect(copy.id).not.toBe(card.id);expect(copy.overlays[0].id).not.toBe(card.overlays[0].id);expect(copy.body).toEqual(card.body);const original=native(s.room.doc,copy.id);
 const deleted=await postScreen(s,{generation:1,action:'delete',screenId:copy.id,screen:null,placement:copied.data.operation.placement,expectedRevision:3,sourceOperationId:null,expectedOperationId:null});expect(deleted.status).toBe(200);
 const restored=await postScreen(s,inverse(s,deleted.data.operation,deleted.op,'restore'));expect(restored.status).toBe(200);expect(native(s.room.doc,copy.id).screen).toBe(original.screen);expect(native(s.room.doc,copy.id).body).toBe(original.body);expect(native(s.room.doc,copy.id).action).toBe(original.action);
 const action=native(s.room.doc,card.id),before=getDraftCtaSave(s.room.doc,action.actionId)!;
 for(const after of [{...before,rect:{...before.rect,width:.5}},{...before,destination:{type:'url' as const,url:'https://example.com/forbidden-finish'}}]){
  const pinned=await pin(s),failed=await request(`/api/contents/${s.id}/demo-cta-save-operations/${crypto.randomUUID()}`,s.actor.client,
   {generation:1,action:'change',ctaId:action.actionId,before,after,expectedRevision:await revision(s),sourceOperationId:null,expectedOperationId:null});
  expect(failed.status).toBe(422);expect(await pin(s)).toEqual(pinned);
 }
 for(const mode of ['kind','body-root','geometry','raw-style']){
 const current=await loadCollaborationDraft(f.db,s.auth,s.id,1),doc=new Y.Doc();try{Y.applyUpdate(doc,current.state);const vector=Y.encodeStateVector(doc),n=native(doc,card.id);
 if(mode==='kind')n.screen.set('cardKind','finish');if(mode==='body-root')n.screen.set('body',n.body.clone());if(mode==='geometry')(n.action.get('rect') as Y.Map<number>).set('width',1);if(mode==='raw-style')n.action.set('style','neutral');
 const pinned=await pin(s);await expect(commitCollaborationUpdate(f.db,s.auth,s.id,1,Y.encodeStateAsUpdate(doc,vector),current.revision,undefined,storage)).rejects.toMatchObject({status:422});expect(await pin(s)).toEqual(pinned);
 }finally{doc.destroy();}}
 await noMedia(s);
 }finally{await s.room.close();}
},30000);

test('card-only real Publish/private read/public Link and Restore retain immutable source and require zero media',async()=>{
 const s=await setup('cards-public-source');try{
 const finish=await postScreen(s,create(s,'finish'));expect(finish.status).toBe(200);
 const welcomeInput=input('welcome');welcomeInput.action.destination={type:'screen',screenId:finish.data.operation.screenId};
 const welcome=await postScreen(s,{...create(s,'welcome',2),screen:welcomeInput,placement:{chapterId:s.chapterId,previousScreenId:null,nextScreenId:finish.data.operation.screenId}});expect(welcome.status).toBe(200);
 const draft=welcome.data.draft as DemoDraft,historyId=(await f.db`SELECT id::text FROM content_history WHERE content_id=${s.id} AND revision=3`)[0].id as string;
 expect(demoNavigation(draft).startScreenId).toBe(welcome.data.operation.screenId);expect(demoNavigation(draft).issues).toEqual([]);
 const review=await request(`/api/contents/${s.id}/publication-review`,s.actor.client);expect(review.status).toBe(200);expect(review.data.readiness.ready).toBe(true);
 const proposal={generation:1,revision:3,draftDigest:hash(JSON.stringify(draft))},before=await pin(s);
 console.info('Card acceptance boundary: publication');
 const publication=await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,proposal);
 if(publication.status!==200){
  expect(await pin(s)).toEqual(before);
 }
 expect(publication.status).toBe(200);const publicationId=publication.data.operation.publication.id as string;expect(publication.data.operation.publication.mediaCount).toBe(0);
 console.info('Card acceptance boundary: publication committed');
 const immutable=await f.db`SELECT to_jsonb(p) AS value FROM demo_publications p WHERE id=${publicationId}`;
 for(const count of [-1,4]){
  // This two-Screen source permits at most three originals (Screens plus cover).
  await expect((async()=>await f.db`UPDATE demo_publications SET media_count=${count} WHERE id=${publicationId}`)()).rejects.toThrow('demo_publications_media_count_check');
  expect(await f.db`SELECT to_jsonb(p) AS value FROM demo_publications p WHERE id=${publicationId}`).toEqual(immutable);
 }
 console.info('Card acceptance boundary: private source');
 expect((await request(`/api/contents/${s.id}/publications/${publicationId}`,s.actor.client)).data.draft).toEqual(draft);
 console.info('Card acceptance boundary: public link');
 const link=await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,s.actor.client,{publicationId,name:'Card acceptance',slug:'cards-only',expiresAt:null});expect(link.status).toBe(200);
 const publicPath=`/api/public/links/cards-public-source/cards-public-source/cards-only`,publicRead=await request(publicPath,{cookie:''});expect(publicRead.status).toBe(200);expect(publicRead.data.draft).toEqual(draft);expect(publicRead.data.kind).toBe('demo');expect(validatePublicLinkPayload(publicRead.data)).toEqual(publicRead.data);
 console.info('Card acceptance boundary: later draft body');
 const privateRevision=await revision(s);text(s.room.doc,welcome.data.operation.screenId).insert(0,'Later draft ');await wait(async()=>await revision(s)>privateRevision);
 console.info('Card acceptance boundary: restore');
 const restored=await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`,s.actor.client,{historyId,expectedGeneration:1,expectedRevision:await revision(s),confirmation:true});expect(restored.status).toBe(200);expect(restored.data.draft).toEqual(draft);expect(restored.data.content.generation).toBe(2);
 const restoredBytes=await f.db`SELECT d.encoded_state AS current,h.encoded_state AS source FROM content_drafts d JOIN content_history h ON h.id=${historyId} WHERE d.content_id=${s.id}`;
 expect(Buffer.from(restoredBytes[0].current)).toEqual(Buffer.from(restoredBytes[0].source));
 console.info('Card acceptance boundary: restored immutable read');
 expect(await f.db`SELECT to_jsonb(p) AS value FROM demo_publications p WHERE id=${publicationId}`).toEqual(immutable);expect((await request(`/api/contents/${s.id}/publications/${publicationId}`,s.actor.client)).data.draft).toEqual(draft);expect((await request(publicPath,{cookie:''})).data.draft).toEqual(draft);await noMedia(s);
 }finally{await s.room.close();}
},30000);
