import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
/// <reference path="../../extension/node_modules/@types/chrome/index.d.ts" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { buildCaptureDraft, decodeDraft, getDocumentBody, parseStepScreenshotCaptureHint, parseStepScreenshotCaptureReturn,
  canonicalAttachmentProposal, type DocumentDraft } from '@ossie/shared';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { createContent } from './content-store';
import type { Session } from './core';
import { CaptureStorage } from '../../extension/src/capture-storage';
import { CaptureAdmission } from '../../extension/src/capture-admission';
import { StepScreenshotCaptureController } from '../../extension/src/step-screenshot-capture-controller';
import { StepScreenshotCaptureStorage, type StepScreenshotCaptureRecoveryScope } from '../../extension/src/step-screenshot-capture-storage';
import { StepScreenshotCapturePreparation } from '../../extension/src/step-screenshot-capture-preparation';
import { StepScreenshotCaptureTransport } from '../../extension/src/step-screenshot-capture-transport';
import { readStepScreenshotCapturePage } from '../../extension/src/step-screenshot-capture-page';
import { takeStepScreenshot } from '../../extension/src/step-screenshot-page';
import { stepScreenshotCaptureCommand } from '../../extension/src/step-screenshot-capture-protocol';

// Actual App/Popup, production one-shot controller/adapters, HTTP, room and SQL.
// Native grants/Chrome identity, pixels, local/session adapters and tabs.create are
// controlled ports. This is not installed permissions, restart or worker-sender proof.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const dark = Bun.env.OSSIE_STEP_SCREENSHOT_DARK_ACCEPTANCE === '1';
let appearanceProof: unknown;
const screenshotPaths:string[]=[];
const session = `ossie-step-screenshot160-${crypto.randomUUID().slice(0,8)}`;
let fixture: ReturnType<typeof createHttpFixture>, service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>, api: ReturnType<typeof createApi>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string, storage: string, evidence: string, harness: string;
let credential: string, expiresAt: number, scope: StepScreenshotCaptureRecoveryScope;
let controller: StepScreenshotCaptureController, local: StepScreenshotCaptureStorage, preparation: StepScreenshotCapturePreparation;
let observer: {doc:Y.Doc;provider:HocuspocusProvider;websocket:HocuspocusProviderWebsocket} | undefined;
let browserStarted=false, pixelCalls=0, mediaPosts=0, hintReads=0, loseFirstPost=true;
let target={id:7,windowId:4,url:'',title:'Controlled target'};
let observed: {href:string;text:string}|null=null, returned='';
const commands: Array<{action:string;operationId?:string}>=[], reads:Array<{path:string;status:number}>=[];
const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
async function browser(...args:string[]) {
  browserStarted=true;
  const child=Bun.spawn(['agent-browser','--session',session,...args],{stdout:'pipe',stderr:'pipe'});
  const [out,err,code]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited]);
  if(code)throw Error(`Step screenshot160 ${args[0]}: ${err||out}`);return out;
}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function activate(name:string){
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length)`);
  // Resolve a fresh accessible control and use native keyboard activation;
  // pointer coordinates can become stale while Popup sections finish rendering.
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(line=>line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error(`Missing enabled ${name}: ${snapshot}`);
  await browser('focus','@'+ref);
  // Focusing the popup can reconcile its saved target. Activate only the current
  // enabled control after that read, rather than a pre-focus readiness snapshot.
  await readyButton(name);
  await Bun.write(join(evidence,'activation-'+name.replace(/[^a-z0-9]+/gi,'-')+'.json'),JSON.stringify(await evaluate(`(()=>{const b=document.activeElement;return {name:b?.getAttribute('aria-label')||b?.textContent?.trim(),tag:b?.tagName,disabled:b?.disabled,visible:b?.checkVisibility(),checking:document.body.textContent.includes('Checking the original screenshot…')}})()`)));
  await browser('press','Enter');
}
async function readyButton(name:string){
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getAttribute('aria-disabled')!=='true'&&b.checkVisibility())`);
}
async function until(check:()=>boolean|Promise<boolean>,label:string){
  const end=Date.now()+10000;while(!await check()){if(Date.now()>end)throw Error(`Timed out: ${label}`);await Bun.sleep(20);}
}
async function request(path:string,body?:object){
  const r=await fetch(server.url.origin+path,{method:body?'POST':'GET',headers:{cookie:owner.client.cookie,
    ...(body?{origin:server.url.origin,'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:await r.json()};
}
async function extension(path:string,body?:object){
  const r=await fetch(server.url.origin+path,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${credential}`,
    ...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await r.json();if(!r.ok)throw Object.assign(Error('Original extension request failed'),{status:r.status});return data;
}
async function authority(){await extension('/api/extension/session');return {scope:structuredClone(scope),credential,expiresAt};}
async function connection(){const organization=(await extension(`/api/extension/organizations/${org}`)).organization;
  expect(organization).toMatchObject({id:org,internalTheme:dark?'midnight-signal':'ossie-pop',internalFontPair:dark?'midnight-signal':'ossie-pop'});return {instance:{id:scope.instanceId,origin:scope.origin,label:'Owned local160',protocolMajor:1,capture:true},
  user:{id:owner.userId,name:'screenshot160-author',email:'screenshot160-author@example.test'},
  organization,
  project:{id:project,organizationId:org,name:'Screenshot Project160',slug:'screenshot160',role:'owner'},
  sessionExpiresAt:new Date(expiresAt).toISOString(),pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};}
async function authorize(){
  credential=randomBytes(32).toString('base64url');const code=randomBytes(32).toString('base64url'),verifier=randomBytes(32).toString('base64url');
  const instanceId=(await request('/.well-known/ossie')).data.instance.id;
  expect((await request('/api/extension/authorizations',{instanceId,operationId:crypto.randomUUID(),code,
    codeChallenge:createHash('sha256').update(verifier).digest('base64url'),credentialDigest:digest(credential)})).status).toBe(201);
  const exchanged=await extension('/api/extension/session/exchange',{instanceId,code,codeVerifier:verifier,credential});
  expect(exchanged.user.id).toBe(owner.userId);expiresAt=Date.parse(exchanged.session.expiresAt);
  scope={instanceId,origin:server.url.origin,actorId:owner.userId,organizationId:org,projectId:project};
}
beforeAll(async()=>{
  if(!enabled)return;
  const url=new URL(Bun.env.DATABASE_URL??'');
  if(url.hostname!=='127.0.0.1'||!isDedicatedTestDatabasePort(url.port)||!isDedicatedTestDatabasePath(url.pathname)||url.search)throw Error('Use only the authorized local fixture database.');
  storage=await mkdtemp('/tmp/ossie-step-screenshot160-storage-');evidence=await mkdtemp('/tmp/ossie-step-screenshot160-evidence-');
  fixture=createHttpFixture({storageRoot:storage},{schemaPrefix:'ossie_step_screenshot160_mounted'});await fixture.setup();
  owner=await fixture.signup('screenshot160-author');org=await fixture.organization(owner.client,'screenshot160');
  project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Screenshot Project160',slug:'screenshot160'})).data.project.id;
  const dist=resolve('apps/portal/dist');
  const websocket={open:(...args:any[])=>(service.adapter.websocket.open as any)(...args),message:(...args:any[])=>(service.adapter.websocket.message as any)(...args),close:(...args:any[])=>(service.adapter.websocket.close as any)(...args)};
  server=Bun.serve({hostname:'127.0.0.1',port:0,websocket,async fetch(req,listener){
    const path=new URL(req.url).pathname;
    if(path==='/__auth')return new Response('Owned synthetic cookie installed',{headers:{'Set-Cookie':`${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});
    if(path.startsWith('/api/collaboration/'))return service.adapter.handleUpgrade(req,listener);
    if(path==='/popup.html'||path==='/sidepanel.html')return new Response(Bun.file(join(harness,'dist/index.html')),{headers:{'Content-Type':'text/html'}});
    if(path.startsWith('/harness-assets/'))return new Response(Bun.file(join(harness,'dist',path)));
    if(path==='/icons/ossie-48.png')return new Response(Bun.file(resolve('apps/extension/public/icons/ossie-48.png')));
    if(path==='/__broker'&&req.method==='POST')return command(await req.json());
    if(path==='/__target')return new Response('<!doctype html><h1>Controlled screenshot target160</h1><p>Native acquisition is synthetic.</p>',{headers:{'Content-Type':'text/html'}});
    if(path.startsWith('/api/')||path==='/.well-known/ossie')return api(req);
    if(/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(dist+path));
    return new Response(Bun.file(join(dist,'index.html')),{headers:{'Content-Type':'text/html'}});
  }});
  service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:storage});api=createApi(fixture.db,server.url.origin,{storageRoot:storage},service);
  await authorize();
  if(dark){
    const current=await request(`/api/organizations/${org}/appearance`);expect(current.status).toBe(200);
    const publication={preset:current.data.publication.preset,fontPair:current.data.publication.fontPair};
    expect(publication).toEqual({preset:'ossie-pop',fontPair:'ossie-pop'});
    const changed=await request(`/api/organizations/${org}/appearance-operations/${crypto.randomUUID()}`,{
      expectedRevision:current.data.revision,internal:{preset:'midnight-signal',fontPair:'midnight-signal'},publication});
    expect(changed.status).toBe(200);expect(changed.data.receipt.changed).toBe(true);
    const saved=await request(`/api/organizations/${org}/appearance`);expect(saved.data.revision).toBe(current.data.revision+1);
    expect(saved.data.publication).toEqual(current.data.publication);
    expect(saved.data.internal).toMatchObject({preset:'midnight-signal',fontPair:'midnight-signal'});
    expect((await fixture.db`SELECT count(*)::int AS count FROM organization_appearance_operations WHERE organization_id=${org}`)[0].count).toBe(1);
    expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE organization_id=${org} AND operation='organization.appearance.changed'`)[0].count).toBe(1);
    appearanceProof={before:current.data,after:saved.data,operation:changed.data.receipt};
  }
});
async function runtime(bytes:Uint8Array){
  let stored:Record<string,unknown>={},temporary:Record<string,unknown>={};
  const adapter={get:async()=>structuredClone(stored),set:async(value:Record<string,unknown>)=>{stored={...stored,...structuredClone(value)};},remove:async(key:string)=>{delete stored[key];}};
  local=new StepScreenshotCaptureStorage(adapter);const workflow=new CaptureStorage(adapter);
  preparation=new StepScreenshotCapturePreparation({get:async()=>structuredClone(temporary),set:async(value)=>{temporary={...temporary,...structuredClone(value)};},remove:async(key)=>{delete temporary[key];}});
  const transportFetch:typeof fetch=Object.assign(async(input:Parameters<typeof fetch>[0],init?:Parameters<typeof fetch>[1])=>{
    const response=await fetch(input,init),path=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url).pathname;
    reads.push({path,status:response.status});
    if(init?.method==='POST'&&path.includes('/step-screenshot-capture-operations/')){
      mediaPosts++;if(loseFirstPost&&response.status===201){loseFirstPost=false;await response.json();throw Error('Synthetic lost acknowledgement after actual commit');}
    }
    return response;
  },{preconnect:fetch.preconnect});
  const network=new StepScreenshotCaptureTransport(authority,{hasPermission:async()=>true,fetch:transportFetch});
  controller=new StepScreenshotCaptureController({storage:local,preparation,
    admission:new CaptureAdmission({workflowRecord:()=>workflow.read(),stepScreenshotRecord:()=>local.read()}),authority,transport:network,
    readHint:privateScope=>readStepScreenshotCapturePage({origin:privateScope.origin,projectId:privateScope.projectId,actorUserId:privateScope.actorId,organizationId:privateScope.organizationId},{
      currentTab:async()=>({...target}),executeScript:async injection=>{
        hintReads++;expect(injection.world).toBe('ISOLATED');expect(injection.target.tabId).toBe(target.id);
        if(injection.target.documentIds)expect(injection.target.documentIds).toEqual(['observed-portal160']);else expect(injection.target.frameIds).toEqual([0]);
        expect(observed).not.toBeNull();return [{frameId:0,documentId:'observed-portal160',result:structuredClone(observed)}];
      }}),
    take:isCurrent=>takeStepScreenshot(isCurrent,{currentTab:async()=>({...target}),focusedTarget:async()=>({id:target.id,windowId:target.windowId,url:target.url}),
      executeScript:async injection=>{
        expect(injection.world).toBe('ISOLATED');expect(injection.target.tabId).toBe(target.id);
        if(injection.target.documentIds)expect(injection.target.documentIds).toEqual(['controlled-target160']);else expect(injection.target.frameIds).toEqual([0]);
        return [{frameId:0,documentId:'controlled-target160',result:{href:target.url,viewport:{width:240,height:180},scroll:{x:0,y:0}}}];
      },captureVisibleTab:async(windowId,options)=>{expect(windowId).toBe(target.windowId);expect(options).toEqual({format:'png'});pixelCalls++;return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;}})});
  harness=await mkdtemp('/tmp/ossie-step-screenshot160-harness-');await symlink(resolve('apps/extension/node_modules'),join(harness,'node_modules'));
  await Bun.write(join(harness,'fixture.tsx'),`window.chrome={runtime:{sendMessage:async message=>(await fetch('/__broker',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)})).json()},extension:{getViews:()=>[window]}};await import('${resolve('apps/extension/src/main.tsx')}');`);
  await Bun.write(join(harness,'index.html'),'<!doctype html><html data-ossie-theme="ossie-pop"><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root:harness,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/extension/node_modules/react'),'react-dom':resolve('apps/extension/node_modules/react-dom')}},build:{target:'esnext',outDir:join(harness,'dist'),assetsDir:'harness-assets'}});
}
async function command(value:any):Promise<Response>{
  try{
    commands.push(structuredClone(value));let data:unknown;
    if(value.action==='refresh'){await authority();data=await connection();}
    else if(value.action==='captureState')data=null; // Controlled absence of workflow recovery; SQL proves no Session/action.
    else {const parsed=stepScreenshotCaptureCommand(value);
      switch(parsed.action){
        case 'captureStepScreenshotState':data=await controller.state();break;
        case 'captureStepScreenshotPrepare':data=await controller.prepare();break;
        case 'captureStepScreenshotTake':data=await controller.take(parsed.operationId);break;
        case 'captureStepScreenshotCheck':data=await controller.check(parsed.operationId);break;
        case 'captureStepScreenshotRetry':data=await controller.retry(parsed.operationId);break;
        case 'captureStepScreenshotClear':data=await controller.clear(parsed.operationId);break;
        case 'captureStepScreenshotDiscard':data=await controller.discard(parsed.operationId);break;
        case 'captureStepScreenshotReturn':data=await controller.returnToPortal(parsed.operationId,async operation=>{
          returned=`${operation.origin}/projects/${operation.projectId}?view=documents&contentId=${operation.target.contentId}&stepId=${operation.target.stepId}&captureOperationId=${operation.operationId}`;
          expect(parseStepScreenshotCaptureReturn(returned,{origin:scope.origin,projectId:project,contentId:operation.target.contentId,stepId:operation.target.stepId})).not.toBeNull();
        });break;
      }
    }
    return Response.json({ok:true,data});
  }catch(error){return Response.json({ok:false,status:(error as {status?:number})?.status??0,error:'The original screenshot command could not be confirmed. Check its outcome.'});}
}
async function seed(){
  const bytes=await sharp({create:{width:240,height:180,channels:4,background:'#6846ea'}}).png().toBuffer();
  const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=original160.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'Content-Type':'image/png'},body:new Uint8Array(bytes)});
  expect(upload.status).toBe(201);const assetId=(await upload.json()).asset.id as string;
  const bootstrap=buildCaptureDraft('document','One screenshot160','Preserved published Document', [{assetId,width:240,height:180,instruction:'Stable existing Step160',altText:'Original screenshot160',sourceUrl:'https://example.test/original160',click:{x:.2,y:.3}}]);
  if(bootstrap.canonical.kind!=='document')throw Error('Expected Document seed');const stepId=bootstrap.canonical.sections[0]!.blocks[0]!.id;
  const doc=new Y.Doc();try{Y.applyUpdate(doc,bootstrap.state);const paragraph=getDocumentBody(doc,stepId).get(0) as Y.XmlElement,text=new Y.XmlText();text.insert(0,'Literal native body160 survives attachment and Undo.');paragraph.insert(0,[text]);bootstrap.state=Y.encodeStateAsUpdate(doc);bootstrap.canonical=decodeDraft(bootstrap.state);}finally{doc.destroy();}
  const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created=await fixture.db.begin(tx=>createContent(tx,auth,{id:project,organizationId:org},bootstrap,'capture',[assetId]));const id=created.content.id as string;
  const publication=await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,{generation:1,revision:created.content.revision,draftDigest:digest(JSON.stringify(bootstrap.canonical))});expect(publication.status).toBe(200);
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,{publicationId:publication.data.operation.publication.id,name:'Original160',slug:'original160',expiresAt:null})).status).toBe(200);
  // Semantic removal uses the real loaded room, then the same observer follows subsequent Attach/Undo.
  await observe(id);
  const removal=await request(`/api/contents/${id}/steps/${stepId}/removal-review?generation=1`);expect(removal.status).toBe(200);
  expect((await request(`/api/contents/${id}/removal-operations/${crypto.randomUUID()}`,{generation:1,stepId,assetId,baselineDigest:removal.data.baselineDigest,confirmation:true})).status).toBe(200);
  await until(()=>nativeStep(stepId).get('assetId')===null,'seed semantic removal applied');
  const media=(await fixture.db`SELECT * FROM media_assets WHERE id=${assetId}`)[0]!;
  return {id,stepId,assetId,bytes,original:join(storage,media.original_key),thumbnail:join(storage,media.thumbnail_key),thumbnailBytes:await readFile(join(storage,media.thumbnail_key))};
}
async function observe(id:string){
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket{constructor(url:string){super(url,{headers:{cookie:owner.client.cookie,origin:server.url.origin}});}}
  const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1,delay:10,minDelay:10,jitter:false});
  const doc=new Y.Doc(),provider=new HocuspocusProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false});provider.attach();observer={doc,provider,websocket};await until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'observer synced');
}
async function pin(id:string){return {
  content:(await fixture.db`SELECT * FROM contents WHERE id=${id}`)[0],draft:(await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0],
  project:(await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],history:await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
  audit:await fixture.db`SELECT * FROM audit_events WHERE project_id=${project} ORDER BY id`,assets:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
  references:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
  publications:await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,links:await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`,
  visits:await fixture.db`SELECT * FROM document_link_visits WHERE project_id=${project} ORDER BY id`,events:await fixture.db`SELECT * FROM document_link_events WHERE project_id=${project} ORDER BY id`,
  sessions:await fixture.db`SELECT * FROM capture_sessions WHERE project_id=${project} ORDER BY id`,actions:await fixture.db`SELECT a.* FROM capture_actions a JOIN capture_sessions s ON s.id=a.session_id WHERE s.project_id=${project} ORDER BY a.id`,
  captureOperations:await fixture.db`SELECT * FROM step_screenshot_capture_operations WHERE project_id=${project} ORDER BY id`,
  attachments:await fixture.db`SELECT * FROM document_attachment_operations WHERE content_id=${id} ORDER BY created_at,id`,
  inverses:await fixture.db`SELECT * FROM document_attachment_history_operations WHERE content_id=${id} ORDER BY revision`,cleanup:await fixture.db`SELECT * FROM media_file_cleanup ORDER BY storage_key`};}
function canonical():DocumentDraft{const draft=decodeDraft(Y.encodeStateAsUpdate(observer!.doc));if(draft.kind!=='document')throw Error('Expected Document');return draft;}
function nativeStep(id:string){return (observer!.doc.getMap('draft').get('blocks') as Y.Map<Y.Map<unknown>>).get(id)!;}
function immutable(before:Awaited<ReturnType<typeof pin>>,after:Awaited<ReturnType<typeof pin>>){
  for(const key of ['publications','links','visits','events','sessions','actions'] as const)expect(after[key]).toEqual(before[key]);
  expect(after.history.slice(0,before.history.length)).toEqual(before.history);
  expect(after.audit.slice(0,before.audit.length)).toEqual(before.audit);
  expect(after.assets.find((asset:any)=>asset.id===before.assets[0]!.id)).toEqual(before.assets[0]);
}
async function focus(name:string,phase:string){
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length)`);
  await evaluate('document.fonts.ready.then(()=>true)');
  // A newly resized Dialog must finish its responsive geometry transition before fresh native focus.
  await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=dialog]')).every(d=>{d.getBoundingClientRect();return !d.hasAttribute('data-starting-style')&&!d.getAnimations({subtree:true}).some(a=>a.playState==='running'||a.pending);})`);
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(line=>line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];if(!ref)throw Error(`Missing ${name}: ${snapshot}`);
  await browser('focus',`@${ref}`);
  const bounds=await evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:b.getAttribute('aria-label')||b.textContent.trim(),height:r.height,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},viewport:{width:innerWidth,height:innerHeight},dialog:(()=>{const d=b.closest('[role=dialog]');if(!d)return null;const x=d.getBoundingClientRect(),s=getComputedStyle(d);return {rect:{top:x.top,bottom:x.bottom,left:x.left,right:x.right},scrollTop:d.scrollTop,scrollHeight:d.scrollHeight,clientHeight:d.clientHeight,width:s.width,height:s.height,maxWidth:s.maxWidth,maxHeight:s.maxHeight,top:s.top,bottom:s.bottom,translate:s.translate,transform:s.transform,animations:d.getAnimations({subtree:true}).map(a=>({state:a.playState,pending:a.pending}))};})(),visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===h||b.contains(h),overflow:document.documentElement.scrollWidth>innerWidth,disabled:b.disabled,fontsReady:document.fonts.status==='loaded'}})()`);
  await Bun.write(join(evidence,`${phase}-focus.json`),JSON.stringify(bounds,null,2));expect(bounds).toMatchObject({name,visible:true,hit:true,overflow:false,disabled:false,fontsReady:true});expect(bounds.height).toBeGreaterThanOrEqual(44);
  await browser('screenshot',join(evidence,`${phase}.png`));screenshotPaths.push(join(evidence,`${phase}.png`));
  if(dark)await darkEvidence(phase);
}
async function darkEvidence(phase:string){
  const result=await evaluate(`(()=>{
    const root=document.querySelector('[role=dialog]')||document.querySelector('.step-screenshot-controls')||document.querySelector('.draft-editor');
    if(!root)throw Error('Missing actual dark evidence surface');
    const rgb=value=>{const v=value.match(/^rgba?\\(([^)]+)\\)$/);if(!v)return null;const n=v[1].split(',').map(Number);return n.length===3||n[3]===1?n.slice(0,3):null;};
    const transparent=value=>value==='transparent'||/^rgba\\([^)]*,\\s*0(?:\\.0+)?\\)$/.test(value);
    const lum=c=>c.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const pairs=Array.from(root.querySelectorAll('p,label,button,[role=alert],.step-screenshot-warning')).filter(e=>e.getClientRects().length&&e.textContent.trim()).map(e=>{
      const style=getComputedStyle(e),fg=rgb(style.color);let bg=null,reason=null;
      for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(Number(s.opacity)!==1||s.filter!=='none'||s.backdropFilter!=='none'){reason='Ancestor opacity/filter not evaluated';break;}}
      for(let n=e;n;n=n.parentElement){const s=getComputedStyle(n);if(Number(s.opacity)!==1||s.backgroundImage!=='none'||s.filter!=='none'||s.backdropFilter!=='none'){reason='Composited/opacity/filter background not evaluated';break;}const candidate=rgb(s.backgroundColor);if(candidate){bg=candidate;break;}if(!transparent(s.backgroundColor)){reason='Partial-alpha or unknown background not composited';break;}}
      if(e.matches(':disabled'))reason='Disabled control: recorded, not normal-text conformance';
      const ratio=!reason&&fg&&bg?(Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05):null;
      return {text:e.textContent.trim().slice(0,180),color:style.color,ratio,incomplete:reason||(!ratio?'Non-opaque/unresolved color':null)};
    });
    const a=document.activeElement,s=getComputedStyle(a),h=root.querySelector('h1,h2,h3');
    return {theme:document.documentElement.dataset.ossieTheme,bodyFont:getComputedStyle(document.body).fontFamily,headingFont:h?getComputedStyle(h).fontFamily:null,headingWeight:h?getComputedStyle(h).fontWeight:null,loadedFamilies:Array.from(document.fonts).filter(f=>f.status==='loaded').map(f=>f.family),studioFontReady:document.fonts.check('16px "Instrument Sans Variable"'),focus:{visible:a.matches(':focus-visible'),outline:s.outlineStyle,width:s.outlineWidth,shadow:s.boxShadow},borders:Array.from(root.querySelectorAll('[data-slot=button],textarea,[role=combobox]')).filter(e=>e.getClientRects().length).map(e=>({tag:e.tagName,role:e.getAttribute('role'),name:e.getAttribute('aria-label')||e.textContent.trim().slice(0,80),borderTopWidth:getComputedStyle(e).borderTopWidth})),pairs};
  })()`);
  await Bun.write(join(evidence,`${phase}-dark.json`),JSON.stringify(result,null,2));
  // Moonstone's retained font-pair ID now resolves to Studio typography.
  expect(result.theme).toBe('midnight-signal');expect(result.bodyFont).toContain('Instrument Sans');
  expect(result.studioFontReady).toBe(true);
  expect(result.loadedFamilies).toContain('Instrument Sans Variable');
  if(result.headingFont)expect(result.headingFont).toContain('Instrument Sans');
  if(phase==='portal-prepare390')expect(result.headingWeight).toBe('800');
  expect(result.pairs.some((pair:any)=>pair.ratio!==null)).toBe(true);
  for(const pair of result.pairs)if(pair.ratio!==null)expect(pair.ratio).toBeGreaterThanOrEqual(4.5);
  // Style evidence is not a focus contrast measurement; composited rings need visual review.
  // A decorative baseline shadow is not proof of keyboard focus; checked separately below.
}
async function invalidDarkComparison(id:string,saved:Awaited<ReturnType<typeof pin>>){
  await browser('snapshot','-i');await browser('find','role','combobox','click','--name','Screenshot purpose','--exact');
  await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=option]')).some(o=>o.textContent.trim()==='Informative screenshot'&&o.getClientRects().length)`);
  await browser('snapshot','-i');await browser('find','role','option','click','--name','Informative screenshot','--exact');
  const altSnapshot=await browser('snapshot','-i'),altRef=altSnapshot.split('\n').find(line=>line.includes('textbox "Resulting screenshot alt text (required)"'))?.match(/\bref=(\w+)/)?.[1];
  if(!altRef)throw Error('Missing actual required screenshot alt text');
  await browser('focus',`@${altRef}`);await browser('press','Control+a');await browser('press','Backspace');
  expect(await evaluate(`({id:document.activeElement.id,value:document.activeElement.value})`)).toEqual({id:'attachment-alt',value:''});
  expect(await pin(id)).toEqual(saved);
  await activate('Attach screenshot');await browser('wait','--text','Describe the chosen screenshot, or explicitly choose Decorative.');
  expect(await evaluate(`(()=>{const a=document.activeElement;return {tag:a.tagName,invalid:a.getAttribute('aria-invalid'),description:(a.getAttribute('aria-describedby')||'').split(/\\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' '),overflow:document.documentElement.scrollWidth>innerWidth}})()`)).toMatchObject({tag:'TEXTAREA',invalid:'true',description:expect.stringContaining('Describe the chosen screenshot, or explicitly choose Decorative.'),overflow:false});
  await darkEvidence('dark-portal-invalid390');await browser('screenshot',join(evidence,'dark-portal-invalid390.png'));screenshotPaths.push(join(evidence,'dark-portal-invalid390.png'));
  expect(await pin(id)).toEqual(saved);
  // Native keyboard opens and dismisses the actual themed option panel without changing purpose.
  const snapshot=await browser('snapshot','-i'),ref=snapshot.split('\n').find(line=>line.includes('combobox "Screenshot purpose"'))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error('Missing actual screenshot purpose control');await browser('focus',`@${ref}`);await browser('press','Enter');
  await browser('wait','--fn',`!!document.querySelector('[role=option]')`);await browser('press','Escape');
  await browser('wait','--fn',`!Array.from(document.querySelectorAll('[role=option]')).some(o=>o.getClientRects().length)`);
  expect(await evaluate(`document.activeElement.getAttribute('role')`)).toBe('combobox');
  await darkEvidence('dark-portal-purpose390');await browser('press','Tab');
  const keyboardFocus=()=>evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),s=getComputedStyle(b),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:b.getAttribute('aria-label')||b.textContent.trim(),tag:b.tagName,focusVisible:b.matches(':focus-visible'),height:r.height,width:r.width,visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===h||b.contains(h),dialog:!!b.closest('[role=dialog]'),outline:s.outline,shadow:s.boxShadow}})()`);
  const focused=await keyboardFocus();expect(focused).toMatchObject({name:'Cancel',tag:'BUTTON',focusVisible:true,visible:true,hit:true,dialog:true});
  expect(focused.height).toBeGreaterThanOrEqual(44);expect(focused.width).toBeGreaterThanOrEqual(44);
  await browser('press','Shift+Tab');
  const baseline=await evaluate(`(()=>{const b=document.querySelector('[role=dialog] button[aria-label="Cancel"]'),s=getComputedStyle(b);return {outline:s.outline,shadow:s.boxShadow}})()`);
  await browser('press','Tab');expect(await keyboardFocus()).toMatchObject({name:'Cancel',tag:'BUTTON',focusVisible:true,visible:true,hit:true,dialog:true});
  expect(focused.outline!==baseline.outline||focused.shadow!==baseline.shadow).toBe(true);
  await Bun.write(join(evidence,'dark-portal-keyboard390-focus.json'),JSON.stringify({focused,baseline,focusContrast:'Not measured; style and native focus visibility evidence only'},null,2));
  await darkEvidence('dark-portal-keyboard390');await browser('screenshot',join(evidence,'dark-portal-keyboard390.png'));screenshotPaths.push(join(evidence,'dark-portal-keyboard390.png'));
  expect(await pin(id)).toEqual(saved);
}
async function openExtension(surface:'popup'|'sidepanel'='popup'){
  await browser('open',`${server.url.origin}/${surface}.html`);
  await browser('wait','--fn',`!document.body.textContent.includes('Checking the original screenshot…')&&!!document.querySelector('[aria-label="Attach a screenshot"],.step-screenshot-controls')`);
  // The first visit exposes the attachment entry. Recovered records open their
  // controls directly. The scenario explicitly activates the entry when empty.
}
async function returnedReview(){
  returned=''; await activate('Review attachment in Ossie');
  await until(()=>returned!=='','original controller Return callback');expect(returned).not.toBe('');
  await browser('open',returned);
  // The fixed return route must mount the actual editor and captured031 comparison.
  await browser('wait','--text','Attach a screenshot to this Step?');
  await browser('wait','--fn',`Array.from(document.querySelectorAll('.screenshot-attachment-dialog .attachment-image img')).some(img=>img.complete&&img.naturalWidth===240&&img.naturalHeight===180)`);
}
native('empty Step Capture through actual Popup lost-response Check, explicit Return/Attach and native Undo/Redo',async()=>{
  const s=await seed(),capturedBytes=await sharp({create:{width:240,height:180,channels:4,background:'#19868c'}}).png().toBuffer();await runtime(capturedBytes);
  const before=await pin(s.id),empty=canonical(),block=nativeStep(s.stepId);
  const containers=[block,block.get('title'),block.get('altText'),block.get('annotations'),getDocumentBody(observer!.doc,s.stepId)];
  const assertNative=()=>[nativeStep(s.stepId),block.get('title'),block.get('altText'),block.get('annotations'),getDocumentBody(observer!.doc,s.stepId)].forEach((value,i)=>expect(value).toBe(containers[i]));
  try{
    await browser('set','viewport',dark?'390':'1280',dark?'844':'900');await browser('open',server.url.origin+'/__auth');await browser('open',`${server.url.origin}/projects/${project}?view=documents&contentId=${s.id}`);
    await activate('Edit Document');await browser('wait','--text','All changes saved');
    // Narrow authoring exposes the outline through the real Contents dialog.
    await activate('Contents');
    await activate('Step 1: Stable existing Step160');
    await browser('wait','--fn',`!document.querySelector('[role=dialog]')&&!document.getAnimations().some(a=>(a.playState==='running'||a.pending)&&Number.isFinite(a.effect?.getComputedTiming().endTime))`);
    const menuSnapshot=await browser('snapshot','-i');
    const menuRef=menuSnapshot.split('\n').find(line=>line.includes('button "Screenshot for Step 1"'))?.match(/ref=(\w+)/)?.[1];
    expect(menuRef).toBeDefined();await browser('focus','@'+menuRef);await browser('press','Enter');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=menuitem]')).some(e=>e.textContent.trim()==='Capture'&&e.checkVisibility())`);
    await browser('snapshot','-i');
    await browser('find','role','menuitem','click','--name','Capture','--exact');
    await browser('wait','--fn',`document.querySelectorAll('script[type="application/json"][data-ossie-step-screenshot-capture-hint]').length===1`);
    observed=await evaluate(`(()=>{const n=document.querySelector('script[type="application/json"][data-ossie-step-screenshot-capture-hint]');return {href:location.href,text:n.textContent}})()`);
    const hint=parseStepScreenshotCaptureHint(observed!.text,{origin:scope.origin,projectId:project,actorUserId:owner.userId,organizationId:org,contentId:s.id});expect(hint?.target.stepId).toBe(s.stepId);
    if(!dark)await focus('Refresh saved target','portal-prepare1280');await browser('set','viewport','390','844');await focus('Refresh saved target','portal-prepare390');
    expect(await pin(s.id)).toEqual(before);expect(pixelCalls).toBe(0);
    await browser('set','viewport',dark?'320':'380',dark?'568':'600');await openExtension();
    target={...target,url:server.url.origin+'/__target',title:'Wrong tab160'};
    await activate('Attach a screenshot');await browser('wait','--text','keep that dialog open');
    expect(hintReads).toBe(0);expect(pixelCalls).toBe(0);
    await readyButton('Start Document capture');
    if(!dark)await focus('Check screenshot target again','popup-target-unavailable380');
    await activate('Back to Capture');await readyButton('Attach a screenshot');
    await browser('wait','--fn',`document.activeElement?.getAttribute('aria-label')==='Attach a screenshot'`);
    target={...target,url:observed!.href,title:'Actual original editor160'};
    await activate('Attach a screenshot');await readyButton('Take screenshot');if(!dark)await focus('Take screenshot','popup-prepared380');
    const ready=await preparation.read();expect(ready?.attempted).toBe(false);const operationId=ready!.operationId;expect(hintReads).toBe(2);expect(pixelCalls).toBe(0);
    // Closing/reopening changes the controlled active native target; it does not auto-acquire.
    target={...target,url:server.url.origin+'/__target',title:'Controlled screenshot target160'};await browser('open',target.url);
    await browser('set','viewport','320','568');await openExtension('sidepanel');await focus('Take screenshot','side-panel-prepared320');expect(pixelCalls).toBe(0);await activate('Take screenshot');
    await browser('wait','--text','Check screenshot');await focus('Check screenshot outcome','side-panel-pending320');
    const pending=await local.read();expect(pending?.operationId).toBe(operationId);expect(pending?.recovery.type).toBe('pending');
    if(pending?.recovery.type!=='pending')throw Error('Expected durable pending PNG');expect(pending.recovery.pngDataUrl).toBe(`data:image/png;base64,${capturedBytes.toString('base64')}`);
    expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Retry same screenshot').disabled`)).toBe(true);
    expect(pixelCalls).toBe(1);expect(mediaPosts).toBe(1);expect((await preparation.read())?.attempted).toBe(true);
    await browser('open',target.url);await browser('set','viewport',dark?'320':'380',dark?'568':'600');await openExtension();if(!dark)await focus('Check screenshot outcome','popup-pending380');else await focus('Check screenshot outcome','dark-popup-reopened320');expect(pixelCalls).toBe(1);
    await activate('Check screenshot outcome');await readyButton('Review attachment in Ossie');if(!dark)await focus('Review attachment in Ossie','popup-confirmed380');
    const confirmed=await local.read();expect(confirmed?.operationId).toBe(operationId);expect(confirmed?.recovery.type).toBe('confirmed');expect(JSON.stringify(confirmed)).not.toContain('pngDataUrl');
    if(confirmed?.recovery.type!=='confirmed')throw Error('Expected checked receipt');const assetId=confirmed.recovery.operation.assetId;
    expect(pixelCalls).toBe(1);expect(mediaPosts).toBe(1);expect(commands.some(row=>row.action==='captureStepScreenshotRetry')).toBe(false);
    const saved=await pin(s.id);expect(saved.draft).toEqual(before.draft);expect(saved.history).toEqual(before.history);expect(saved.references).toEqual(before.references);immutable(before,saved);
    expect(saved.captureOperations).toHaveLength(1);expect(saved.audit.slice(before.audit.length).map((row:any)=>row.operation)).toEqual(['media.captured']);
    const asset=saved.assets.find((row:any)=>row.id===assetId)!;expect(asset.width).toBe(240);expect(asset.height).toBe(180);expect(await readFile(join(storage,asset.original_key))).toEqual(capturedBytes);
    await browser('set','viewport','320','568');await focus('Review attachment in Ossie','popup-confirmed320');
    await returnedReview();expect(new URL(returned).searchParams.get('captureOperationId')).toBe(operationId);await browser('set','viewport',dark?'390':'1280',dark?'844':'900');await focus('Cancel',dark?'dark-portal-cancel390':'portal-review1280');
    await activate('Cancel');await until(async()=>(await pin(s.id)).draft.revision===saved.draft.revision,'Cancel preserves draft');expect(await pin(s.id)).toEqual(saved);assertNative();
    await browser('set','viewport',dark?'320':'380',dark?'568':'600');await openExtension();await returnedReview();await browser('set','viewport','390','844');await focus('Cancel','portal-review390');
    if(dark)await invalidDarkComparison(s.id,saved);
    await browser('snapshot','-i');await browser('find','label','Resulting screenshot alt text (required)','fill','Reviewed teal screenshot160');
    await browser('snapshot','-i');await browser('find','role','combobox','click','--name','Screenshot purpose','--exact');
    // The selected value is already text in the trigger; wait for the option panel itself.
    await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=option]')).some(o=>o.textContent.trim()==='Informative screenshot'&&o.getBoundingClientRect().height>0&&o.getAttribute('aria-disabled')!=='true')`);
    await browser('snapshot','-i');await browser('find','role','option','click','--name','Informative screenshot','--exact');
    await focus('Attach screenshot','portal-attach390');await activate('Attach screenshot');await browser('wait','--text','Screenshot attachment confirmed');await activate('Done · Return to Step editor');
    await until(()=>nativeStep(s.stepId).get('assetId')===assetId,'observer attached');assertNative();
    const expected=structuredClone(empty),step=expected.sections[0]!.blocks[0]!;if(step.type!=='step')throw Error('Expected Step');step.assetId=assetId;step.altText='Reviewed teal screenshot160';delete step.decorative;expect(canonical()).toEqual(expected);
    const attached=await pin(s.id);expect(attached.draft.revision).toBe(saved.draft.revision+1);expect(attached.attachments).toHaveLength(1);expect(attached.attachments[0]!.proposal_digest).toBe(digest(canonicalAttachmentProposal({contentId:s.id,generation:1,stepId:s.stepId,assetId:null,attachmentAssetId:assetId,baselineDigest:hint!.target.baselineDigest,altText:'Reviewed teal screenshot160',decorative:false,confirmation:true,captureOperationId:operationId}))); 
    await focus('Undo','portal-undo390');await activate('Undo');await until(()=>nativeStep(s.stepId).get('assetId')===null,'observer Undo');assertNative();expect(canonical()).toEqual(empty);
    await focus('Redo','portal-redo390');await activate('Redo');await until(()=>nativeStep(s.stepId).get('assetId')===assetId,'observer Redo');assertNative();expect(canonical()).toEqual(expected);
    const final=await pin(s.id);immutable(saved,final);expect(final.draft.revision).toBe(saved.draft.revision+3);expect(final.history.length).toBe(saved.history.length+3);
    expect(final.audit.slice(saved.audit.length).map((row:any)=>row.operation)).toEqual(['content.draft.screenshot-attached','content.draft.screenshot-attachment-undone','content.draft.screenshot-attachment-redone']);
    expect(final.inverses.map((row:any)=>row.action)).toEqual(['undo','redo']);expect(final.sessions).toHaveLength(0);expect(final.actions).toHaveLength(0);
    expect(final.references).toEqual(expect.arrayContaining([expect.objectContaining({asset_id:assetId,reference_kind:'draft',reference_id:s.id}),expect.objectContaining({asset_id:assetId,reference_kind:'history',reference_id:final.history.at(-1)!.id})]));
    expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);expect(await readFile(join(storage,asset.original_key))).toEqual(capturedBytes);
    expect(pixelCalls).toBe(1);expect(mediaPosts).toBe(1);expect(final.captureOperations).toEqual(saved.captureOperations);expect(final.assets).toEqual(saved.assets);
    await Bun.write(join(evidence,'proof.json'),JSON.stringify({dark,appearanceProof,commands,reads,pixelCalls,mediaPosts,hintReads,operationId,syntheticNative:true,screenshots:screenshotPaths},null,2));
  }catch(error){await Bun.write(join(evidence,'failure.json'),JSON.stringify({commands,reads,pixelCalls,mediaPosts,hintReads},null,2));if(browserStarted){await browser('screenshot',join(evidence,'failure.png'),'--full');await Bun.write(join(evidence,'failure.snapshot.txt'),await browser('snapshot'));}throw error;}
},180000);
afterAll(async()=>{
  if(!enabled)return;
  try{if(browserStarted)await browser('close');}finally{
    try{observer?.provider.destroy();observer?.websocket.destroy();observer?.doc.destroy();await service?.close();}finally{
      server?.stop(true);try{await fixture?.teardown();}finally{if(storage)await rm(storage,{recursive:true,force:true});if(harness)await rm(harness,{recursive:true,force:true});}
    }
  }
  console.info('Closed one-shot screenshot160 fixture',JSON.stringify({schema:fixture?.schema,storage,harness,evidence,session}));
});
