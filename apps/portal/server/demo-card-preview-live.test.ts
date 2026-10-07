import {afterAll,beforeAll,expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import * as Y from 'yjs';
import {buildBlankDraft,createDemoCardScreen,createId,decodeDraft,demoNavigation,type DemoDraft} from '@ossie/shared';
import {createHttpFixture,type Client} from './http-test-fixture';
import {createContent} from './content-store';
import {commitCollaborationUpdate,loadCollaborationDraft} from './collaboration-store';
import {createDemoPreviewSnapshotController,type DemoPreviewSnapshotState} from '../src/demo-preview-snapshot';
import type {ContentReceipt} from '../src/content-types';
import {ApiError} from '../src/api';
import type {Session} from './core';

// Private saved-Draft Preview uses the ordinary authenticated Content GET. No room
// lease is needed for its reads; all native source writes are in this fresh schema.
const storage={storageRoot:'',maxFileBytes:1},f=createHttpFixture(storage,{schemaPrefix:'ossie_card_preview_109'});
const hash=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
beforeAll(async()=>{storage.storageRoot=await mkdtemp('/tmp/ossie-card-preview-109-');await f.setup();console.info(JSON.stringify({cardPreviewSchema:f.schema,cardPreviewMedia:storage.storageRoot,cardPreviewPort:new URL(f.origin).port}));});
afterAll(async()=>{try{await f.teardown();}finally{if(storage.storageRoot)await rm(storage.storageRoot,{recursive:true,force:true});}});
async function session(userId:string){return (await f.db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind='portal'`)[0] as Session;}
async function setup(label:string){
 const actor=await f.signup(label),org=await f.organization(actor.client,label),project=await f.request(`/api/organizations/${org}/projects`,actor.client,{name:label,slug:label});expect(project.status).toBe(201);const projectId=project.data.project.id as string,auth=await session(actor.userId);
 const seed=buildBlankDraft('demo','Private authored cards','Saved source only'),doc=new Y.Doc(),welcome=createId(),finish=createId(),welcomeAction=createId(),finishAction=createId();
 try{Y.applyUpdate(doc,seed.state);const chapterId=(seed.canonical as DemoDraft).chapters[0]!.id;
 createDemoCardScreen(doc,finish,finishAction,{cardKind:'finish',title:'Literal Finish',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Explicit completion prose'}]}]},action:{title:'Done',accessibleText:'Finish this walkthrough',style:'primary',destination:{type:'finish'}}},{chapterId,previousScreenId:null,nextScreenId:null},{});
 createDemoCardScreen(doc,welcome,welcomeAction,{cardKind:'welcome',title:'Literal Welcome',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Private welcome prose'}]}]},action:{title:'Start',accessibleText:'Go to Finish card',style:'neutral',destination:{type:'screen',screenId:finish}}},{chapterId,previousScreenId:null,nextScreenId:finish},{});
 seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);
 }finally{doc.destroy();}
 const saved=await f.db.begin(tx=>createContent(tx,auth,{id:projectId,organizationId:org},seed,'blank',[]));return {actor,org,projectId,auth,id:saved.content.id as string,welcome,finish,seed};
}
type Scope=Awaited<ReturnType<typeof setup>>;
async function member(s:Scope,label:string,join=true){const actor=await f.signup(label);await f.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.org},${actor.userId},'member')`;if(join)expect((await f.request(`/api/projects/${s.projectId}/members`,s.actor.client,{userId:actor.userId})).status).toBe(200);return {...actor,auth:await session(actor.userId)};}
async function pin(s:Scope){return {
 content:await f.db`SELECT to_jsonb(c) AS value,to_jsonb(d) AS draft FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${s.id}`,
 history:await f.db`SELECT to_jsonb(h) AS value FROM content_history h WHERE content_id=${s.id} ORDER BY revision`,
 audit:await f.db`SELECT to_jsonb(a) AS value FROM audit_events a WHERE project_id=${s.projectId} ORDER BY id`,
 media:await f.db`SELECT to_jsonb(a) AS value FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`,
 claims:await f.db`SELECT to_jsonb(r) AS value FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_id`,
 publications:await f.db`SELECT to_jsonb(p) AS value FROM demo_publications p WHERE content_id=${s.id} ORDER BY id`,
 links:await f.db`SELECT to_jsonb(l) AS value FROM demo_links l WHERE content_id=${s.id} ORDER BY id`,
 analytics:await f.db`SELECT to_jsonb(a) AS value FROM demo_link_events a WHERE project_id=${s.projectId} ORDER BY id`,
 visits:await f.db`SELECT to_jsonb(v) AS value FROM demo_link_visits v WHERE project_id=${s.projectId} ORDER BY id`,
 project:await f.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`,
};}
async function read(s:Scope,client:Client=s.actor.client):Promise<ContentReceipt>{const result=await f.request(`/api/contents/${s.id}`,client);if(result.status!==200)throw new ApiError(result.data.error,result.status);return result.data as ContentReceipt;}
function controller(s:Scope,load:()=>Promise<ContentReceipt>,canEnter=()=>true){const states:DemoPreviewSnapshotState[]=[],denials={count:0};const control=createDemoPreviewSnapshotController({identity:{contentId:s.id,projectId:s.projectId,generation:1},load,canEnter,onState:value=>states.push(value),onDenied:()=>{denials.count++;}});return {control,states,denials,latest:()=>states.at(-1)!};}

let actual:Scope;
beforeAll(async()=>{actual=await setup('cards-private-preview');});
test('real private card Preview reads exact saved source/counts/start, owns its snapshot and leaves immutable/public analytics untouched',async()=>{
 const s=actual,publication=await f.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`,s.actor.client,{generation:1,revision:1,draftDigest:hash(s.seed.canonical)});expect(publication.status).toBe(200);
 const linked=await f.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`,s.actor.client,{publicationId:publication.data.operation.publication.id,name:'Preview analytics sentinel',slug:'preview-sentinel',expiresAt:null});expect(linked.status).toBe(200);
 const before=await pin(s),response=await fetch(`${f.origin}/api/contents/${s.id}`,{headers:{cookie:s.actor.client.cookie}});expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');const receipt=await response.json() as ContentReceipt;
 expect(receipt.draft).toEqual(decodeDraft(s.seed.state));expect(hash(receipt.draft)).toBe(hash(s.seed.canonical));expect(receipt.content).toMatchObject({id:s.id,projectId:s.projectId,kind:'demo',generation:1,revision:1,chapterCount:1,screenCount:2});
 expect(demoNavigation(receipt.draft as DemoDraft).startScreenId).toBe(s.welcome);expect((receipt.draft as DemoDraft).chapters[0]!.screens.map(screen=>'cardKind' in screen?screen.cardKind:null)).toEqual(['welcome','finish']);
 const view=controller(s,()=>read(s));await view.control.load();expect(view.latest().status).toBe('ready');expect(view.latest()).toMatchObject({receipt:{draft:s.seed.canonical}});
 expect(await pin(s)).toEqual(before);expect(before.media).toHaveLength(0);expect(before.claims).toHaveLength(0);expect(before.analytics).toHaveLength(0);
},30000);

test('actual foreign/nonmember/unauthenticated and revoked membership/session denials retire private card Preview without authoring writes',async()=>{
 const s=await setup('cards-preview-access'),reader=await member(s,'cards-preview-member'),nonmember=await member(s,'cards-preview-nonmember',false),foreign=await f.signup('cards-preview-foreign');await f.organization(foreign.client,'cards-preview-foreign');
 const expired=await member(s,'cards-preview-expired'),before=await pin(s);expect((await f.request(`/api/contents/${s.id}`,reader.client)).status).toBe(200);
 for(const [client,status] of [[{cookie:''},401],[foreign.client,404],[nonmember.client,404]] as const){const result=await f.request(`/api/contents/${s.id}`,client);expect(result.status).toBe(status);expect(JSON.stringify(result.data)).not.toContain('Private welcome prose');const view=controller(s,()=>read(s,client));await view.control.load();expect(view.latest().status).toBe('idle');expect(view.denials.count).toBe(1);}
 await f.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;const lost=controller(s,()=>read(s,reader.client));await lost.control.load();expect(lost.latest().status).toBe('idle');expect(lost.denials.count).toBe(1);
 await f.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${expired.auth.id}`;const revoked=controller(s,()=>read(s,expired.client));await revoked.control.load();expect(revoked.latest().status).toBe('idle');expect(revoked.denials.count).toBe(1);
 expect(await pin(s)).toEqual(before);
},30000);

test('actual saved peer body changes keep the loaded card snapshot immutable, block an unconfirmed in-flight read and refresh explicitly',async()=>{
 const s=await setup('cards-preview-peer'),peer=await member(s,'cards-preview-peer-member'),view=controller(s,()=>read(s));await view.control.load();const old=view.latest();expect(old.status).toBe('ready');
 let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});let eligible=true;const pending=controller(s,async()=>{const result=await read(s);await gate;return result;},()=>eligible);const loading=pending.control.load();
 const current=await loadCollaborationDraft(f.db,peer.auth,s.id,1),doc=new Y.Doc();try{Y.applyUpdate(doc,current.state);const vector=Y.encodeStateVector(doc),screen=(doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.welcome)!;const body=screen.get('body') as Y.XmlFragment,prose=(body.get(0) as Y.XmlElement).get(0) as Y.XmlText;prose.insert(0,'Peer saved ');await commitCollaborationUpdate(f.db,peer.auth,s.id,1,Y.encodeStateAsUpdate(doc,vector),1,undefined,storage);}finally{doc.destroy();}
 eligible=false;release();await loading;expect(pending.latest().status).toBe('blocked');expect(pending.states.some(state=>state.status==='ready')).toBe(false);
 expect(old).toMatchObject({receipt:{content:{revision:1},draft:s.seed.canonical}});const before=await pin(s);await view.control.load();const fresh=view.latest();expect(fresh).toMatchObject({status:'ready',receipt:{content:{revision:2}}});if(fresh.status!=='ready')throw Error('Expected fresh private Preview');expect(JSON.stringify(fresh.receipt.draft)).toContain('Peer saved Private welcome prose');expect(hash(fresh.receipt.draft)).not.toBe(hash(s.seed.canonical));expect(await pin(s)).toEqual(before);
},30000);

for(const mode of ['negative-count','wrong-count','malformed-card','zero-revision'] as const)test(`private Preview refuses ${mode} on an otherwise real authenticated card source`,async()=>{
 const value=structuredClone(await read(actual));if(mode==='negative-count')value.content.screenCount=-1;if(mode==='wrong-count')value.content.screenCount=3;if(mode==='zero-revision')value.content.revision=0;
 if(mode==='malformed-card'){const card=(value.draft as DemoDraft).chapters[0]!.screens[0]!;if(!('cardKind' in card))throw Error('Expected authored card');card.body={type:'doc',content:[]};}
 const view=controller(actual,async()=>value);await view.control.load();expect(view.latest().status).toBe('error');expect(view.denials.count).toBe(0);
});
