import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { decodeDraft, type Draft } from '@ossie/shared';
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { LocalAwarenessProvider } from '../src/local-awareness-provider';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { runFreshSourceProcess } from './fresh-source-process';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, type BrowserProcessIdentity } from './browser-zoom-fixture';

// Built App success paths with real API/SQL/WS. Synthetic capture, Publication
// and Link APIs are setup; this does not exercise an installed extension.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
type Kind='document'|'demo';
type Traffic={method:string;path:string;status:number;body:any;data:any};
const session=`ossie-content-lifecycle184-${crypto.randomUUID().slice(0,8)}`;
let storage:string,evidence:string,profile:string,started=false,identities:BrowserProcessIdentity[]=[];
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let owner:Awaited<ReturnType<typeof fixture.signup>>,org:string,project:string;
type Connection={doc:Y.Doc;ready():Promise<void>;readonly closeCode:number|null;closeEvents:{code:number;reason:string;at:string}[];close():void};
const traffic:Traffic[]=[],connections:Connection[]=[];
const sha=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
async function browser(...args:string[]){
  started=true;
  const result=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:process.cwd(),env:{PATH:Bun.env.PATH!},deadlineMs:30_000,maxBytes:2*1024*1024});
  if(result.exit)throw Error(`Lifecycle184 ${args[0]}: ${result.stderr||result.stdout}`);return result.stdout;
}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function click(name:string,role='button'){await browser('snapshot','-i');await browser('find','role',role,'click','--name',name,'--exact');}
async function until(check:()=>boolean|Promise<boolean>,label:string){const deadline=Date.now()+10_000;while(!await check()){if(Date.now()>deadline)throw Error(`Timed out: ${label}`);await Bun.sleep(20);}}
async function request(path:string,body?:object){
  const response=await fetch(server.url.origin+path,{method:body?'POST':'GET',headers:{cookie:owner.client.cookie,...(body?{origin:server.url.origin,'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
}
beforeEach(async()=>{
  if(!enabled)return;
  storage=evidence=profile='';started=false;identities=[];traffic.length=0;connections.length=0;fixture=undefined as never;service=undefined as never;server=undefined as never;
  const target=new URL(Bun.env.DATABASE_URL??'');
  if(target.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(target.port)||!isDedicatedTestDatabasePath(target.pathname)||target.search||target.hash)throw Error('Use only the authorized local acceptance database.');
  storage=await mkdtemp('/tmp/ossie-content-lifecycle184-storage-');evidence=await mkdtemp('/tmp/ossie-content-lifecycle184-evidence-');
  fixture=createHttpFixture({storageRoot:storage},{schemaPrefix:'ossie_content_lifecycle184'});await fixture.setup();
  owner=await fixture.signup('lifecycle184-owner');org=await fixture.organization(owner.client,'lifecycle184-organization');
  project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Lifecycle184 Project',slug:'lifecycle184-project'})).data.project.id;
  let api:ReturnType<typeof createApi>;const dist=resolve('apps/portal/dist');
  server=Bun.serve({hostname:'127.0.0.1',port:0,websocket:{
    open:(...args:any[])=>(service.adapter.websocket.open as any)(...args),
    message:(...args:any[])=>(service.adapter.websocket.message as any)(...args),
    close:(...args:any[])=>(service.adapter.websocket.close as any)(...args),
  },async fetch(req,listener){
    const path=new URL(req.url).pathname;
    if(path==='/__auth')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});
    if(path.startsWith('/api/collaboration/'))return service.adapter.handleUpgrade(req,listener);
    if(path.startsWith('/api/')||path==='/.well-known/ossie'){
      const tracked=/\/lifecycle(?:-|$)/.test(path),body=tracked&&req.method==='POST'?await req.clone().json():null;
      const response=await api(req);if(tracked)traffic.push({method:req.method,path:path+new URL(req.url).search,status:response.status,body,data:await response.clone().json()});return response;
    }
    if(/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(dist+path));
    return new Response(Bun.file(join(dist,'index.html')),{headers:{'Content-Type':'text/html'}});
  }});
  service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:storage});api=createApi(fixture.db,server.url.origin,{storageRoot:storage},service);
});
afterEach(async()=>{
  if(!enabled)return;
  try {for(const connection of connections)connection.close();try {if(started)await browser('close');}
    finally {if(profile){await retireBrowserZoomProfile(profile,identities,evidence,'lifecycle184');await rm(profile,{recursive:true});}}}
  finally {try {await service?.close();}finally {server?.stop(true);try {await fixture?.teardown();}finally {if(storage)await rm(storage,{recursive:true,force:true});}}}
  console.info('Closed Lifecycle184 fixture',JSON.stringify({schema:fixture?.schema,storage,evidence,profile,session}));
});
async function seed(kind:Kind){
  // Credential exists only in memory and is never part of traffic/evidence pins.
  const credential=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url'),code=randomBytes(32).toString('base64url');
  const instanceId=(await request('/.well-known/ossie')).data.instance.id;
  expect((await request('/api/extension/authorizations',{instanceId,operationId:crypto.randomUUID(),code,codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:sha(credential)})).status).toBe(201);
  const extension=async(path:string,body:object)=>{
    const response=await fetch(server.url.origin+'/api/extension'+path,{method:'POST',headers:{authorization:`Bearer ${credential}`,'content-type':'application/json'},body:JSON.stringify(body)});return {status:response.status,data:await response.json()};
  };
  expect((await extension('/session/exchange',{instanceId,code,codeVerifier:verifier,credential})).status).toBe(201);
  const start=await extension(`/projects/${project}/capture-sessions`,{operationId:crypto.randomUUID(),kind});expect(start.status).toBe(201);
  const bytes=await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#6845e5"/><rect x="320" y="220" width="160" height="160" fill="#f7b735"/></svg>')).png().toBuffer();
  const form=new FormData();form.set('screenshot',new File([new Uint8Array(bytes)],'synthetic-lifecycle.png',{type:'image/png'}));
  form.set('metadata',JSON.stringify({instruction:'Retained lifecycle instructions',pageTitle:'Synthetic source',sourceUrl:'https://example.test/lifecycle-source',viewport:{width:800,height:600},click:{x:.5,y:.5},target:{tag:'button',role:'button'},capturedAt:new Date().toISOString()}));
  const upload=await fetch(`${server.url.origin}/api/extension/capture-sessions/${start.data.captureSession.id}/actions/${crypto.randomUUID()}`,{method:'POST',headers:{authorization:`Bearer ${credential}`},body:form});expect(upload.status).toBe(201);const captured=await upload.json();
  const title=`Lifecycle184 retained ${kind}`,finished=await extension(`/capture-sessions/${start.data.captureSession.id}/finish`,{operationId:crypto.randomUUID(),revision:2,destination:{type:'new',kind},title,summary:'Retained immutable copy and original pixels.',actions:[{actionId:captured.action.id,instruction:'Retained lifecycle instructions',altText:'Purple source with yellow center marker'}]});expect(finished.status).toBe(201);
  const id=finished.data.content.id as string,asset=captured.asset.id as string,detail=await request(`/api/contents/${id}`);expect(detail.status).toBe(200);const canonical=detail.data.draft as Draft;
  const published=await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,{generation:1,revision:1,draftDigest:sha(JSON.stringify(canonical))});expect(published.status).toBe(200);
  const publicationId=published.data.operation.publication.id as string;
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,{publicationId,name:'Lifecycle184 active Link',slug:'active',expiresAt:null})).status).toBe(200);
  const media=(await fixture.db`SELECT * FROM media_assets WHERE id=${asset}`)[0],original=join(storage,media.original_key),thumbnail=join(storage,media.thumbnail_key);
  return {id,asset,kind,title,canonical,publicationId,bytes,original,thumbnail,thumbnailBytes:await readFile(thumbnail),publicPath:'/api/public/links/lifecycle184-organization/lifecycle184-project/active'};
}
type Seed=Awaited<ReturnType<typeof seed>>;
async function pin(s:Seed){
  const tables=s.kind==='document'?{publications:'document_publications',publicationOperations:'document_publication_operations',links:'document_links',linkOperations:'document_link_operations',visits:'document_link_visits',events:'document_link_events'}:{publications:'demo_publications',publicationOperations:'demo_publication_operations',links:'demo_links',linkOperations:'demo_link_operations',visits:'demo_link_visits',events:'demo_link_events'};
  const result={
    content:await fixture.db`SELECT * FROM contents WHERE id=${s.id}`,draft:await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.id}`,
    project:await fixture.db`SELECT * FROM projects WHERE id=${project}`,history:await fixture.db`SELECT * FROM content_history WHERE content_id=${s.id} ORDER BY revision`,
    audit:await fixture.db`SELECT * FROM audit_events WHERE project_id=${project} ORDER BY id`,operations:await fixture.db`SELECT * FROM content_lifecycle_operations WHERE content_id=${s.id} ORDER BY id`,
    claims:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY reference_kind,reference_id,asset_id`,media:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    retained:{} as Record<keyof typeof tables,any>,original:await readFile(s.original),thumbnail:await readFile(s.thumbnail),
  };
  for(const [key,table] of Object.entries(tables))result.retained[key as keyof typeof tables]=await fixture.db.unsafe(`SELECT * FROM ${table} WHERE content_id=$1::ulid ORDER BY id`,[s.id]);
  return result;
}
type Pin=Awaited<ReturnType<typeof pin>>;
function peer(id:string):Connection{
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket {constructor(url:string){super(url,{headers:{cookie:owner.client.cookie,origin:server.url.origin}});}}
  const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1,delay:10,minDelay:10,jitter:false});
  // Use the App's local-only presence writer when a browser joins this real room.
  const doc=new Y.Doc(),provider=new LocalAwarenessProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});let closeCode:number|null=null,closed=false;const closeEvents:Connection['closeEvents']=[];
  websocket.on('close',({event}:{event:CloseEvent})=>{closeCode??=event.code;closeEvents.push({code:event.code,reason:event.reason,at:new Date().toISOString()});});provider.attach();
  const connection={doc,closeEvents,ready:()=>until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'real peer sync'),get closeCode(){return closeCode;},close(){if(closed)return;closed=true;provider.destroy();websocket.destroy();doc.destroy();}};connections.push(connection);return connection;
}
function nativeFingerprint(bytes:Uint8Array){
  const doc=new Y.Doc();
  try {Y.applyUpdate(doc,bytes);const visit=(node:Y.AbstractType<any>,path:string):any=>({path,id:node._item?.id??null,children:node instanceof Y.Map?[...node].filter(([,v])=>v instanceof Y.AbstractType).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>visit(value,`${path}/${key}`)):node instanceof Y.Array||node instanceof Y.XmlFragment?node.toArray().flatMap((value:any,index:number)=>value instanceof Y.AbstractType?[visit(value,`${path}/${index}`)]:[]):[]});return visit(doc.getMap('draft'),'draft');}
  finally {doc.destroy();}
}
const writes=()=>traffic.filter(row=>row.method==='POST');
async function unchanged(s:Seed,state:Pin){expect(await pin(s)).toEqual(state);expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);}
async function publicSnapshot(s:Seed){
  const result:Record<string,unknown>={};
  const suffixes=['',...(s.kind==='demo'?[`/media/${s.asset}`]:[]),`/media/${s.asset}/original`,`/media/${s.asset}/thumbnail`];
  for(const suffix of suffixes){
    const response=await fetch(server.url.origin+s.publicPath+suffix);expect(response.status).toBe(200);result[suffix]=suffix.endsWith('/original')||suffix.endsWith('/thumbnail')?sha(new Uint8Array(await response.arrayBuffer())):await response.json();
  }
  expect(result[`/media/${s.asset}/original`]).toBe(sha(s.bytes));expect(result[`/media/${s.asset}/thumbnail`]).toBe(sha(s.thumbnailBytes));return result;
}
async function publicDenied(s:Seed){for(const suffix of ['',`/media/${s.asset}`,`/media/${s.asset}/original`,`/media/${s.asset}/thumbnail`]){const response=await fetch(server.url.origin+s.publicPath+suffix);expect(response.status).toBe(404);expect(await response.json()).toEqual({error:'This Link is unavailable.'});}}
function assertTransition(s:Seed,before:Pin,after:Pin,row:Traffic,action:'delete'|'restore'){
  expect(row.status).toBe(200);expect(after.operations).toHaveLength(before.operations.length+1);expect(after.audit).toHaveLength(before.audit.length+1);expect(after.operations.slice(0,-1)).toEqual(before.operations);expect(after.audit.slice(0,before.audit.length)).toEqual(before.audit);
  const expectedProposal={kind:s.kind,expectedGeneration:1,expectedRevision:1,expectedLifecycleRevision:action==='delete'?1:2,...(action==='delete'?{confirmationTitle:s.title,dependencies:{links:1,activeLinks:1,expiredLinks:0,revokedLinks:0,publications:1,historyVersions:1,referencedMedia:1}}:{})};
  expect(row.body).toEqual(expectedProposal);
  const receipt=row.data.operation,operation=after.operations.at(-1)!,audit=after.audit.at(-1)!,text=JSON.stringify(receipt),proposalDigest=sha(JSON.stringify({contentId:s.id,action,proposal:expectedProposal}));
  expect(receipt).toMatchObject({actorId:owner.userId,action,review:{content:{id:s.id,projectId:project,organizationId:org,kind:s.kind,title:s.title,generation:1,revision:1,lifecycleRevision:action==='delete'?2:3}}});
  expect(operation).toMatchObject({actor_id:owner.userId,operation_id:receipt.operationId,project_id:project,content_id:s.id,kind:s.kind,action,proposal_digest:proposalDigest,receipt_text:text,receipt_digest:sha(text),audit_event_id:audit.id});
  expect(receipt.operationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);expect(row.path).toBe(`/api/contents/${s.id}/lifecycle-${action}-operations/${receipt.operationId}`);
  expect(audit).toMatchObject({actor_id:owner.userId,organization_id:org,project_id:project,target_id:s.id,operation:`content.${s.kind}.${action==='delete'?'deleted':'restored'}`,summary:{operationId:receipt.operationId,kind:s.kind,previousLifecycleRevision:action==='delete'?1:2,previousLifecycleAuditId:action==='delete'?null:before.content[0].lifecycle_audit_id,proposalDigest,receiptDigest:sha(text)}});
  const {lifecycle_revision:oldFence,lifecycle_audit_id:oldAudit,deleted_at:oldDeleted,recovery_deadline:oldDeadline,...oldContent}=before.content[0],{lifecycle_revision:newFence,lifecycle_audit_id:newAudit,deleted_at:newDeleted,recovery_deadline:newDeadline,...newContent}=after.content[0];
  expect(newContent).toEqual(oldContent);expect(newFence).toBe(oldFence+1);expect(newAudit).toBe(audit.id);
  if(action==='delete'){expect(newDeleted.toISOString()).toBe(receipt.review.asOf);expect(newDeadline.toISOString()).toBe(new Date(Date.parse(receipt.review.asOf)+30*86400000).toISOString());expect(receipt.review.content.deletedAt).toBe(newDeleted.toISOString());expect(receipt.review.content.recoveryDeadline).toBe(newDeadline.toISOString());}
  else {expect(newDeleted).toBeNull();expect(newDeadline).toBeNull();expect(receipt.review.content.deletedAt).toBeNull();expect(receipt.review.content.recoveryDeadline).toBeNull();}
  const {revision:oldProjectRevision,updated_at:oldProjectUpdated,...oldProject}=before.project[0],{revision:newProjectRevision,updated_at:newProjectUpdated,...newProject}=after.project[0];expect(newProjectRevision).toBe(oldProjectRevision+1);expect(newProject).toEqual(oldProject);
  for(const key of ['draft','history','claims','media','retained','original','thumbnail'] as const)expect(after[key]).toEqual(before[key]);
  expect(nativeFingerprint(after.draft[0].encoded_state)).toEqual(nativeFingerprint(before.draft[0].encoded_state));expect(decodeDraft(after.draft[0].encoded_state)).toEqual(s.canonical);return {receipt,operation,audit};
}
async function openApp(s:Seed){
  profile=await mkdtemp('/tmp/ossie-content-lifecycle184-profile-');await browser('--profile',profile,'open',server.url.origin+'/__auth');identities=await observeBrowserZoomProfile(profile,evidence,'lifecycle184');
  await browser('set','viewport','1280','800');await browser('open',`${server.url.origin}/projects/${project}?view=${s.kind==='document'?'documents':'demos'}&contentId=${s.id}&contentEdit=1`);await browser('wait','--text','All changes saved');
}
async function settleSurface(){
  await evaluate('document.fonts.ready.then(()=>true)');
  return evaluate(`new Promise(resolve=>{const deadline=performance.now()+10000;let last=null,stable=0;function tick(){const dialog=document.querySelector('.content-lifecycle-dialog'),surface=dialog||document.querySelector('.content-editor-lifecycle,.content-recovery,.content-library')||document.body,rect=surface.getBoundingClientRect().toJSON(),next=[rect.left,rect.top,rect.width,rect.height,document.documentElement.scrollWidth,document.documentElement.scrollHeight],animated=document.getAnimations().some(a=>a.effect?.getComputedTiming().iterations!==Infinity&&(a.playState==='running'||a.pending));stable=!animated&&last&&next.every((value,index)=>Math.abs(value-last[index])<=1/64)?stable+1:0;last=next;if(stable>=3||performance.now()>deadline){resolve({settled:stable>=3,surface:surface.className,bounds:rect,dialog:dialog?rect:null,viewport:{width:innerWidth,height:innerHeight}});return;}requestAnimationFrame(tick);}requestAnimationFrame(tick);})`);
}
async function focusAction(name:string){
  const settled=await settleSurface();expect(settled.settled).toBe(true);
  const ref=(await browser('snapshot','-i')).split('\n').find(line=>line.includes(`button "${name}"`))?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error(`Native ${name} action unavailable`);
  await browser('scrollintoview','@'+ref);await browser('focus','@'+ref);
  const focused=await settleSurface();expect(focused.settled).toBe(true);
  return evaluate(`(()=>{const node=document.activeElement;return {name:node.textContent,rect:node.getBoundingClientRect().toJSON(),disabled:node.disabled,dialog:node.closest('.content-lifecycle-dialog').getBoundingClientRect().toJSON(),viewport:{width:innerWidth,height:innerHeight}}})()`);
}
function assertVisibleTarget(value:any){expect(value.disabled).toBe(false);expect(value.rect.width).toBeGreaterThanOrEqual(44);expect(value.rect.height).toBeGreaterThanOrEqual(44);for(const clip of [value.dialog,{left:0,top:0,right:value.viewport.width,bottom:value.viewport.height}]){expect(value.rect.left).toBeGreaterThanOrEqual(clip.left);expect(value.rect.top).toBeGreaterThanOrEqual(clip.top);expect(value.rect.right).toBeLessThanOrEqual(clip.right);expect(value.rect.bottom).toBeLessThanOrEqual(clip.bottom);}}
async function capture(label:string){
  const layout=await settleSurface();
  const value=await evaluate(`(()=>{const dialog=document.querySelector('.content-lifecycle-dialog'),input=dialog?.querySelector('input'),active=document.activeElement;return {input:input?{label:input.labels?.[0]?.textContent,rect:input.getBoundingClientRect().toJSON(),value:input.value,focused:active===input}:null,active:{tag:active.tagName,text:active.textContent,rect:active.getBoundingClientRect().toJSON()},text:dialog?.textContent,overflow:document.documentElement.scrollWidth>innerWidth}})()`),frame={...layout,...value};
  await Bun.write(join(evidence,label+'.json'),JSON.stringify(frame,null,2));await browser('screenshot',join(evidence,label+'.png'));expect(frame.overflow).toBe(false);expect(frame.settled).toBe(true);if(frame.dialog){expect(frame.dialog.left).toBeGreaterThanOrEqual(-1/64);expect(frame.dialog.right).toBeLessThanOrEqual(frame.viewport.width+1/64);}return frame;
}
async function reviews(s:Seed,action:'delete'|'restore',state:Pin){
  const noun=s.kind==='document'?'Document':'Demo',proof=[];
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),width===390?'844':'800');await evaluate('document.fonts.ready.then(()=>true)');
    if(action==='delete'){
      const confirmationLabel = `Type “${s.title}” to confirm`;
      await browser('find','label',confirmationLabel,'fill','');
      expect(await evaluate(`document.querySelector('.content-lifecycle-dialog input').labels[0].textContent`)).toBe(confirmationLabel);
      expect(await evaluate(`!!document.querySelector('.content-lifecycle-dialog [data-slot="dialog-close"]')`)).toBe(true);
      await browser('find','label',confirmationLabel,'fill',s.title);
      const ref=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('textbox "'+confirmationLabel+'"'))?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error('Native title confirmation unavailable');await browser('scrollintoview','@'+ref);await browser('focus','@'+ref);
      const field=await capture(`${s.kind}-delete-${width}-title`);expect(field.input.focused).toBe(true);expect(field.input.value).toBe(s.title);for(const clip of [field.dialog,{left:0,top:0,right:width,bottom:width===390?844:800}]){expect(field.input.rect.left).toBeGreaterThanOrEqual(clip.left);expect(field.input.rect.top).toBeGreaterThanOrEqual(clip.top);expect(field.input.rect.right).toBeLessThanOrEqual(clip.right);expect(field.input.rect.bottom).toBeLessThanOrEqual(clip.bottom);}
    }
    const actionState=await focusAction(`${action==='delete'?'Delete':'Restore'} ${noun}`);await capture(`${s.kind}-${action}-${width}-action`);assertVisibleTarget(actionState);proof.push({width,actionState});await unchanged(s,state);
  }
  return proof;
}
for(const kind of ['document','demo'] as const)native(`actual App ${kind} Delete title confirmation Deleted collection Restore and reopening preserve immutable source`,async()=>{
  const s=await seed(kind),before=await pin(s),oldPeer=peer(s.id);await oldPeer.ready();expect(decodeDraft(Y.encodeStateAsUpdate(oldPeer.doc))).toEqual(s.canonical);expect(nativeFingerprint(Y.encodeStateAsUpdate(oldPeer.doc))).toEqual(nativeFingerprint(before.draft[0].encoded_state));
  try {
    expect(before.content[0].lifecycle_revision).toBe(1);expect(before.operations).toHaveLength(0);expect(before.claims).toHaveLength(3);const initialPublic=await publicSnapshot(s);await unchanged(s,before);
    await openApp(s);const noun=kind==='document'?'Document':'Demo';
    if(kind==='document'){
      // Document lifecycle actions live in the library, outside the working editor.
      await click('Back to saved Draft');await click('Back to Documents');
      await browser('wait','--fn',`!!document.querySelector('.content-library .content-row')`);
      await click(`Delete Document “${s.title}”`);
    }else{
      // Open with native keyboard input and observe the menu before choosing an
      // item; a completed driver click alone does not establish that it opened.
      const snapshot=await browser('snapshot','-i');
      const ref=snapshot.split('\n').find(line=>line.includes('button "More Demo actions"'))?.match(/ref=(\w+)/)?.[1];
      expect(ref).toBeDefined();await browser('focus','@'+ref);await browser('press','Enter');
      await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=menuitem]')).some(e=>e.textContent.trim()==='Delete Demo'&&e.checkVisibility())`);
      await click('Delete Demo','menuitem');
    }
    await browser('wait','--fn',`!!document.querySelector('.content-lifecycle-dialog input')`);
    const deleteReviews=await reviews(s,'delete',before);expect(writes()).toHaveLength(0);await browser('set','viewport',kind==='document'?'390':'1280',kind==='document'?'844':'800');await focusAction(`Delete ${noun}`);expect(oldPeer.closeCode).toBeNull();await browser('press','Enter');await browser('wait','--text',`${noun} deletion confirmed`);
    expect(writes()).toHaveLength(1);const deleted=await pin(s),deletion=assertTransition(s,before,deleted,writes()[0]!,'delete');await until(()=>oldPeer.closeCode!==null,'old collaboration room retired');expect(oldPeer.closeCode).toBe(4004);expect(oldPeer.closeEvents[0]).toMatchObject({code:4004,reason:'This Content was deleted. Reopen its saved state after restoration.'});const retirementEvents=oldPeer.closeEvents.map(event=>({...event}));oldPeer.close();
    await publicDenied(s);expect((await request(`/api/contents/${s.id}`)).status).toBe(404);await unchanged(s,deleted);await capture(`${kind}-delete-confirmed`);
    await click('Done');await browser('wait','--fn',`!document.querySelector('.content-lifecycle-dialog')&&!new URLSearchParams(location.search).has('contentId')`);await click('Status','combobox');await click('Deleted','option');await browser('wait','--fn',`!!document.querySelector('.content-recovery')&&Array.from(document.querySelectorAll('.content-recovery button')).some(button=>(button.getAttribute('aria-label')||button.textContent)==='Restore ${noun}'&&!button.disabled)`);await capture(`${kind}-deleted-collection`);await unchanged(s,deleted);
    await click(`Restore ${noun}`);await browser('wait','--fn',`Array.from(document.querySelectorAll('.content-lifecycle-dialog button')).some(button=>(button.getAttribute('aria-label')||button.textContent)==='Restore ${noun}'&&!button.disabled)`);const restoreReviews=await reviews(s,'restore',deleted);expect(writes()).toHaveLength(1);
    await browser('set','viewport',kind==='document'?'1280':'390',kind==='document'?'800':'844');await focusAction(`Restore ${noun}`);await browser('press','Enter');await browser('wait','--text',`${noun} restoration confirmed`);
    expect(writes()).toHaveLength(2);const restored=await pin(s),restoration=assertTransition(s,deleted,restored,writes()[1]!,'restore');expect(restored.project[0].revision).toBe(before.project[0].revision+2);expect(await publicSnapshot(s)).toEqual(initialPublic);await unchanged(s,restored);await capture(`${kind}-restore-confirmed`);
    const freshPeer=peer(s.id);await freshPeer.ready();expect(decodeDraft(Y.encodeStateAsUpdate(freshPeer.doc))).toEqual(s.canonical);expect(nativeFingerprint(Y.encodeStateAsUpdate(freshPeer.doc))).toEqual(nativeFingerprint(before.draft[0].encoded_state));
    await click('Done');await browser('wait','--fn',`!document.querySelector('.content-lifecycle-dialog')`);await click('Status','combobox');await click('Active','option');await browser('wait','--fn',`Array.from(document.querySelectorAll('.content-row strong')).some(node=>node.textContent===${JSON.stringify(s.title)})`);
    const rowRef=(await browser('snapshot','-i')).split('\n').find(line=>line.includes('button "'+s.title))?.match(/ref=(e\d+)/)?.[1];if(!rowRef)throw Error('Native restored collection row unavailable');await browser('click','@'+rowRef);await click(`Edit ${noun}`);await browser('wait','--fn',`!!document.querySelector('.content-editor-lifecycle .${kind}-draft-editor')`);await browser('wait','--text','All changes saved');expect(await evaluate(`new URLSearchParams(location.search).get('contentId')`)).toBe(s.id);
    const editor=await evaluate(`(()=>{const root=document.querySelector('.content-editor-lifecycle .${kind}-draft-editor'),back=Array.from(root.querySelectorAll('button')).find(button=>button.getAttribute('aria-label')==='Back to saved Draft'),label=Array.from(root.querySelectorAll('label')).find(label=>label.textContent==='Draft title'),title=label?document.getElementById(label.htmlFor):null;return {heading:root.querySelector('h1')?.textContent,backEnabled:!!back&&!back.disabled,draftTitle:title?{value:title.value,disabled:title.disabled,readOnly:title.readOnly}:null};})()`);expect(editor.heading).toBe(s.title);expect(editor.backEnabled).toBe(true);if(kind==='document')expect(editor.draftTitle).toEqual({value:s.title,disabled:false,readOnly:false});await capture(`${kind}-restored-editor`);await unchanged(s,restored);expect(writes()).toHaveLength(2);
    await Bun.write(join(evidence,`proof184-${kind}.json`),JSON.stringify({kind,declaredLifecycleActions:2,sourceGeneration:1,sourceRevision:1,lifecycleRevisions:[1,2,3],projectRevisionDelta:2,deletion,restoration,deleteReviews,restoreReviews,oldPeerCloseCode:4004,retirementEvents,freshPeerCanonical:s.canonical,traffic,publicSnapshot:initialPublic,publicVariants:kind==='document'?['Link JSON','original','thumbnail']:['Link JSON','media metadata','original','thumbnail'],scope:'Real built App native Delete/title/Done/Deleted/Restore/Done/Active/reopened editor; anonymous HTTP/media pause and exact same snapshot resume. Peer retirement uses its first close; automatic reconnect may be denied while Content is deleted. Synthetic capture/Publication/Link APIs are setup; no installed extension/public collector/expiry/purge/race acceptance.'},null,2));
  }catch(reason){
    const diagnostics:any={error:reason instanceof Error?reason.message:String(reason),traffic,sql:await pin(s),oldPeerCloseCode:oldPeer.closeCode,oldPeerCloseEvents:oldPeer.closeEvents};try {if(started){diagnostics.snapshot=await browser('snapshot','-i');diagnostics.frame=await capture('failure-current');}}catch(error){diagnostics.captureError=String(error);}await Bun.write(join(evidence,`failure184-${kind}.json`),JSON.stringify(diagnostics,null,2));throw reason;
  }
},120_000);
