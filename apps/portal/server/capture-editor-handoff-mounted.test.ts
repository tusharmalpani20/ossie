import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
/// <reference path="../../extension/node_modules/@types/chrome/index.d.ts" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildCaptureDraft, decodeDraft, createId, createDocumentSection, parseCaptureEditorHint, type CaptureEditorHint } from '@ossie/shared';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { symlink } from 'node:fs/promises';
import { CaptureController } from '../../extension/src/capture-controller';
import type { StepScreenshotCaptureView } from '../../extension/src/step-screenshot-capture-controller';
import { CaptureStorage } from '../../extension/src/capture-storage';
import { CaptureError, type CaptureTransport } from '../../extension/src/capture-transport';
import { CaptureEditorBroker, captureEditorCommand } from '../../extension/src/capture-editor-broker';
import { CaptureEditorPreparation } from '../../extension/src/capture-editor-preparation';
import { readCaptureEditorPage } from '../../extension/src/capture-editor-page';
import type { CaptureScope, PageBinding } from '../../extension/src/capture-types';
import type { CaptureFinishProposal } from '../../extension/src/capture-ui-types';

// Actual full App and Popup with real broker/controller/HTTP/SQL insertion.
// Native Chrome grants, worker sender APIs, storage.session and pixel acquisition
// are explicitly controlled adapters; this never invokes installed permissions.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-document-handoff157-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const commands: Array<{action:string;destination?:unknown}> = [];
let harness: string;
let local: CaptureStorage, controller: CaptureController, broker: CaptureEditorBroker;
let preparation: CaptureEditorPreparation, storedPreparation: Record<string,unknown> = {};
let credential: string, instanceId: string, selectedProject: string;
let observed: {href:string;text:string}|null = null, hintReads = 0;
let target = {id:7,windowId:4,url:'',title:'Editor'};
let binding: PageBinding | null = null;
const extensionId = 'a'.repeat(32);
let expiresAt = 0;
let scope: CaptureScope;
const reads: Array<{path:string;status:number}> = [];


async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Handoff157 ${args.join(' ')}: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string) {
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length>0)`);
  await browser('snapshot', '-i');
  await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function request(path: string, body?: object) {
  const response = await fetch(server.url.origin + path, {
    method: body ? 'POST' : 'GET', headers: { cookie: owner.client.cookie,
      ...(body ? { origin: server.url.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, data: await response.json() };
}
async function open(path: string) {
  await browser('open', server.url.origin + '/__auth');
  await browser('open', server.url.origin + path);
}
beforeAll(async () => {
  if (!enabled) return;
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search)
    throw Error('Use only the authorized local acceptance database.');
  storage = await mkdtemp('/tmp/ossie-document-handoff157-storage-');
  evidence = await mkdtemp('/tmp/ossie-document-handoff157-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_document_handoff157' });
  await fixture.setup();
  owner = await fixture.signup('handoff157-author'); org = await fixture.organization(owner.client, 'handoff157-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Handoff157 Project', slug: 'handoff157-project' })).data.project.id;
  let api: ReturnType<typeof createApi>;
  const websocket = {
    open: (...args: any[]) => (service.adapter.websocket.open as any)(...args),
    message: (...args: any[]) => (service.adapter.websocket.message as any)(...args),
    close: (...args: any[]) => (service.adapter.websocket.close as any)(...args)
  };
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, async fetch(req, listener) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic session installed.',
      { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
    if (path === '/popup.html') return new Response(Bun.file(join(harness,'dist/index.html')), {headers:{'Content-Type':'text/html'}});
    if (path.startsWith('/harness-assets/')) return new Response(Bun.file(join(harness,'dist',path)));
    if (path === '/icons/ossie-48.png') return new Response(Bun.file(resolve('apps/extension/public/icons/ossie-48.png')));
    if (path === '/__broker' && req.method === 'POST') return command(await req.json());
    if (path === '/__recording') return new Response('<!doctype html><h1>Synthetic recording target157</h1><p>Installed acquisition is excluded.</p>', {headers:{'Content-Type':'text/html'}});
    if (path.startsWith('/api/') || path === '/.well-known/ossie') return api(req);
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: storage });
  api = createApi(fixture.db, server.url.origin, { storageRoot: storage }, service);
}, 30000); // Allow cold schema migration and signup to finish before teardown.

async function until(check: () => boolean | Promise<boolean>, label: string) {
  const deadline = Date.now() + 10000;
  while (!await check()) {
    if (Date.now() > deadline) throw Error(`Timed out: ${label}`);
    await Bun.sleep(20);
  }
}
async function extension<T = any>(path: string, body?: unknown | FormData): Promise<T> {
  const response = await fetch(server.url.origin + path, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${credential}`,
      ...(body === undefined || body instanceof FormData ? {} : {'Content-Type':'application/json'}) },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
  });
  reads.push({path,status:response.status});
  const data = await response.json();
  if (!response.ok) throw new CaptureError(data.error, response.status);
  return data;
}
async function authorize() {
  credential = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  instanceId = (await request('/.well-known/ossie')).data.instance.id;
  expect((await request('/api/extension/authorizations', { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge:createHash('sha256').update(verifier).digest('base64url'),
    credentialDigest:createHash('sha256').update(credential).digest('hex') })).status).toBe(201);
  const exchanged = await extension('/api/extension/session/exchange',{instanceId,code,codeVerifier:verifier,credential});
  expect(exchanged.user.id).toBe(owner.userId);
  expiresAt = Date.parse(exchanged.session.expiresAt);
  expect(Number.isFinite(expiresAt)).toBe(true);expect(expiresAt).toBeGreaterThan(Date.now());
  selectedProject = project;
  scope = {instanceId,origin:server.url.origin,actorId:owner.userId,organizationId:org,projectId:project,kind:'document',
    instanceLabel:'Owned local157',organizationName:'handoff157-organization',projectName:'Handoff157 Project'};
}
function safeConnection() {
  return {instance:{id:instanceId,origin:server.url.origin,label:scope.instanceLabel,protocolMajor:1,capture:true},
    user:{id:owner.userId,name:'handoff157-author',email:'handoff157-author@example.test'},
    organization:{id:org,name:scope.organizationName,slug:'handoff157-organization',role:'admin',internalTheme:'ossie-pop',internalFontPair:'ossie-pop'},
    project:{id:selectedProject,organizationId:org,name:scope.projectName,slug:'handoff157-project',role:'owner'},
    sessionExpiresAt:new Date(expiresAt).toISOString(),pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
}
async function authority() {
  await extension('/api/extension/session');
  return {scope:{instanceId,origin:server.url.origin,userId:owner.userId,organizationId:org,projectId:selectedProject},credential,expiresAt};
}
async function prepareRuntime(bytes: Uint8Array) {
  await authorize();
  let stored: Record<string,unknown> = {};
  local = new CaptureStorage({get:async()=>structuredClone(stored),set:async value=>{stored={...stored,...structuredClone(value)};},remove:async key=>{delete stored[key];}});
  preparation = new CaptureEditorPreparation({get:async()=>structuredClone(storedPreparation),
    set:async value=>{storedPreparation={...storedPreparation,...structuredClone(value)};},remove:async key=>{delete storedPreparation[key];}});
  const network = {json:async <T>(_current:CaptureScope,path:string,body?:unknown|FormData)=>extension<T>(path,body),
    preview:async (_current:CaptureScope,captureSessionId:string,actionId:string)=>{
      const response=await fetch(`${server.url.origin}/api/extension/capture-sessions/${captureSessionId}/actions/${actionId}/thumbnail`,{headers:{Authorization:`Bearer ${credential}`}});
      if(!response.ok)throw new CaptureError('The screenshot could not be checked.',response.status);
      expect(response.headers.get('content-type')).toBe('image/webp');
      return {dataUrl:`data:image/webp;base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`,
        source:{width:Number(response.headers.get('X-Ossie-Source-Width')),height:Number(response.headers.get('X-Ossie-Source-Height'))}};
    }} as unknown as CaptureTransport;
  // Acquisition is deliberately synthetic. This supplies no native permissions,
  // trusted source click, tab binding or worker-restart proof.
  controller = new CaptureController(local,network,async()=>{await authority();return {...scope,projectId:selectedProject};},{
    currentTab:async()=>({...target}),
    bindCapturePage:async(tabId,windowId,nonce)=>{
      binding={tabId,windowId,nonce,documentId:'synthetic-acquisition157',documentUrl:target.url};
      return {binding,snapshot:{href:target.url,title:target.title,viewport:{width:240,height:180},scroll:{x:0,y:0}}};
    },setCapturePageEnabled:async()=>{},capturePagePixels:async()=>`data:image/png;base64,${Buffer.from(bytes).toString('base64')}`
  });
  broker = new CaptureEditorBroker({preparation,authority,captureRecord:()=>local.read(),readHint:current=>readCaptureEditorPage(current,{
    currentTab:async()=>({...target}),executeScript:async request=>{
      hintReads++; expect(request.world).toBe('ISOLATED'); expect(request.target.tabId).toBe(target.id);
      if(request.target.documentIds)expect(request.target.documentIds).toEqual(['observed-editor-document157']);
      else expect(request.target.frameIds).toEqual([0]);
      // The payload was read from the actual App DOM. Native injection identity
      // is a controlled port here, separately covered by the adapter unit tests.
      return [{frameId:0,documentId:'observed-editor-document157',result:structuredClone(observed)}];
    }
  }),review:hint=>{
    const d=hint.destination;
    if(d.kind!=='document')throw new Error('Document-only fixture received a different kind');
    const p=d.placement;
    const query=new URLSearchParams({kind:d.kind,generation:String(d.expectedGeneration),revision:String(d.expectedRevision),
      parentId:p.sectionId,previousId:p.previousBlockId??'',nextId:p.nextBlockId??''});
    return extension(`/api/extension/projects/${project}/capture-destinations/${d.contentId}/review?${query}`);
  }});
  harness=await mkdtemp('/tmp/ossie-document-handoff157-harness-');
  await symlink(resolve('apps/extension/node_modules'),join(harness,'node_modules'));
  await Bun.write(join(harness,'fixture.tsx'),`window.chrome={runtime:{sendMessage:async message=>(await fetch('/__broker',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)})).json()},extension:{getViews:()=>[window]}};\nawait import('${resolve('apps/extension/src/main.tsx')}');`);
  await Bun.write(join(harness,'index.html'),'<!doctype html><html data-ossie-theme="ossie-pop"><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root:harness,logLevel:'warn',plugins:[react(),tailwindcss()],
    resolve:{alias:{react:resolve('apps/extension/node_modules/react'),'react-dom':resolve('apps/extension/node_modules/react-dom')}},
    build:{target:'esnext',outDir:join(harness,'dist'),assetsDir:'harness-assets'}});
}
async function command(value: any): Promise<Response> {
  try {
    if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.action!=='string')throw new CaptureError('Invalid synthetic command',422);
    commands.push(structuredClone(value));
    let data:unknown;
    if(value.action.startsWith('captureEditor')) {
      const action=captureEditorCommand(value);
      data=action==='captureEditorPrepare'?await broker.prepare():action==='captureEditorReview'?await broker.review():await broker.clear();
    } else switch(value.action) {
      case 'refresh': await authority(); data=safeConnection(); break;
      case 'captureState': data=await controller.state(); break;
      // This workflow fixture owns no screenshot-attachment record. Its idle
      // read must not masquerade as an uncertain competing screenshot write.
      case 'captureStepScreenshotState': data={phase:'empty'} satisfies StepScreenshotCaptureView; break;
      case 'captureStart': data=await controller.start(value.kind,value.destination); await broker.clear(); break;
      case 'capturePause': data=await controller.pause(); break;
      case 'captureReview': data=await controller.review(); break;
      case 'captureActions': data=await controller.actions(value.page); break;
      case 'capturePreview': data=await controller.preview(value.actionId); break;
      case 'captureFinishDestinationReview': {
        const record=await local.read();
        if(!record?.serverReceipt)throw new CaptureError('No Capture Session',409);
        data=await extension(`/api/extension/capture-sessions/${record.serverReceipt.id}/destination-review`);break;
      }
      case 'captureFinish': { const {action:_action,...proposal}=value; data=await controller.finish(proposal as CaptureFinishProposal);break; }
      default: throw new CaptureError('Unexpected synthetic command',422);
    }
    return Response.json({ok:true,data:data??null});
  } catch(error) {return Response.json({ok:false,status:typeof(error as {status?:number})?.status==='number'?(error as {status:number}).status:0,
    error:error instanceof Error?error.message:'Capture failed'});}
}

async function seed(color='#6C4DF6') {
  const bytes=await sharp({create:{width:240,height:180,channels:4,background:color}}).png().toBuffer();
  const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=original157.png`,{
    method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'content-type':'image/png'},body:new Uint8Array(bytes)});
  expect(upload.status).toBe(201); const asset=(await upload.json()).asset.id as string;
  const initial=buildCaptureDraft('document','Editor handoff157','Exact original gap acceptance',[
    {assetId:asset,width:240,height:180,instruction:'Before157',altText:'Original before157',sourceUrl:'https://example.test/before157',click:{x:.2,y:.3}},
    {assetId:asset,width:240,height:180,instruction:'After157',altText:'Original after157',sourceUrl:'https://example.test/after157',click:{x:.4,y:.5}}
  ]);
  if(initial.canonical.kind!=='document')throw Error('Expected Document seed');
  const doc=new Y.Doc();Y.applyUpdate(doc,initial.state);
  const empty=createId(), section=initial.canonical.sections[0]!;
  createDocumentSection(doc,empty,'Empty157',{previousSectionId:section.id,nextSectionId:null},{});
  const state=Y.encodeStateAsUpdate(doc),canonical=decodeDraft(state);doc.destroy();
  const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created=await fixture.db.begin(tx=>createContent(tx,auth,{id:project,organizationId:org},{state,canonical},'capture',[asset]));
  const id=created.content.id as string;
  const draft=(await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0];
  const published=await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,{
    generation:1,revision:draft.revision,draftDigest:createHash('sha256').update(JSON.stringify(canonical)).digest('hex')});
  expect(published.status).toBe(200);
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,{
    publicationId:published.data.operation.publication.id,name:'Original157',slug:`original157-${id.toLowerCase()}`,expiresAt:null})).status).toBe(200);
  const media=(await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  return {id,section:section.id,empty,previous:section.blocks[0]!.id,next:section.blocks[1]!.id,canonical,bytes,
    original:join(storage,media.original_key),thumbnail:join(storage,media.thumbnail_key),thumbnailBytes:await readFile(join(storage,media.thumbnail_key))};
}
async function pin(id:string) {
  return {content:(await fixture.db`SELECT * FROM contents WHERE id=${id}`)[0],
    draft:(await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0],
    project:(await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],
    history:await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    audit:await fixture.db`SELECT * FROM audit_events WHERE project_id=${project} ORDER BY id`,
    media:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    references:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications:await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,
    links:await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`,
    sessions:await fixture.db`SELECT * FROM capture_sessions WHERE project_id=${project} ORDER BY id`,
    actions:await fixture.db`SELECT * FROM capture_actions WHERE project_id=${project} ORDER BY id`};
}
async function observedHint(id:string) {
  await browser('wait','--fn',`document.querySelectorAll('script[type="application/json"][data-ossie-capture-editor-hint]').length===1`);
  observed=await evaluate(`(()=>{const n=document.querySelector('script[type="application/json"][data-ossie-capture-editor-hint]');return {href:location.href,text:n.textContent}})()`);
  const hint=parseCaptureEditorHint(observed!.text,{origin:server.url.origin,projectId:project,contentId:id});
  expect(hint).not.toBeNull();target={...target,url:observed!.href,title:'Actual Document editor157'};
  return hint!;
}
async function gap(name:string,id:string) {
  // A previous gap can leave this button behind the sticky Document title.
  await evaluate(`Array.from(document.querySelectorAll("button")).find(b=>b.getAttribute("aria-label")===${JSON.stringify(name)})?.scrollIntoView({block:"center",behavior:"instant"}) ?? true`);
  await click(name);
  await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=menuitem]')).some(n=>n.textContent.trim()==='Capture')`);
  await browser('snapshot','-i');await browser('find','role','menuitem','click','--name','Capture','--exact');
  await browser('wait','--text','Capture at this position');
  return observedHint(id);
}
async function focus(name:string,phase:string) {
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled&&b.getClientRects().length>0)`);
  await evaluate('document.fonts.ready.then(()=>true)');
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(line=>line.includes(`button "${name}"`))?.match(/\bref=(\w+)/)?.[1];
  if(!ref)throw Error(`Missing ${name}: ${snapshot}`);
  await browser('focus',`@${ref}`);
  const fonts=await evaluate(`({status:document.fonts.status,family:getComputedStyle(document.activeElement).fontFamily,
    usedReady:document.fonts.check('16px '+getComputedStyle(document.activeElement).fontFamily.split(',')[0]),
    loaded:Array.from(document.fonts).filter(face=>face.status==='loaded').map(face=>face.family)})`);
  expect(fonts.status).toBe('loaded');expect(fonts.usedReady).toBe(true);expect(fonts.loaded.length).toBeGreaterThan(0);
  await Bun.write(join(evidence,`${phase}-fonts.json`),JSON.stringify(fonts,null,2));
  const bounds=await evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),h=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:b.getAttribute('aria-label')||b.textContent.trim(),height:r.height,visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===h||b.contains(h),overflow:document.documentElement.scrollWidth>innerWidth,disabled:b.disabled,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right}}})()`);
  await Bun.write(join(evidence,`${phase}-focus.json`),JSON.stringify(bounds,null,2));
  expect(bounds).toMatchObject({name,visible:true,hit:true,overflow:false,disabled:false});expect(bounds.height).toBeGreaterThanOrEqual(44);
  await browser('screenshot',join(evidence,`${phase}.png`));
}
async function editor(id:string) {
  await open(`/projects/${project}?view=documents&contentId=${id}`);
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Edit Document'&&!b.disabled)`);
  await click('Edit Document');await browser('wait','--text','All changes saved');
}
async function popup() {
  await browser('open',`${server.url.origin}/popup.html`);
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Start Document capture'&&!b.disabled)`);
  await click('Start Document capture');
  await browser('snapshot','-i');await browser('find','role','radio','click','--name','Position from editor','--exact');
}
async function tabId() {
  const reply=JSON.parse(await browser('tab','list','--json'));
  const tabs=reply.data?.tabs??reply.data;
  if(!Array.isArray(tabs))throw Error('No native tab inventory');
  const current=tabs.find((tab:{active?:boolean;current?:boolean})=>tab.active||tab.current);
  const id=current?.tabId??current?.targetId??current?.id;
  if(typeof id!=='string'||!id)throw Error('No current native tab identity');
  return id;
}
async function acquiredAction() {
  if(!binding)throw Error('No controlled acquisition binding');
  const original=(globalThis as unknown as {chrome?:unknown}).chrome;
  (globalThis as unknown as {chrome:unknown}).chrome={runtime:{id:extensionId}};
  try {
    return await controller.event({action:'captureEvent',nonce:binding.nonce,event:'click',
      metadata:{instruction:'Inserted157',pageTitle:target.title,sourceUrl:target.url,viewport:{width:240,height:180},
        click:{x:.3,y:.4},target:{tag:'button',role:'button'},capturedAt:new Date().toISOString()},
      snapshot:{href:target.url,title:target.title,viewport:{width:240,height:180},scroll:{x:0,y:0}}},
      {id:extensionId,tab:{id:binding.tabId,windowId:binding.windowId} as chrome.tabs.Tab,frameId:0,documentId:binding.documentId});
  } finally {(globalThis as unknown as {chrome?:unknown}).chrome=original;}
}

native('actual editor gap preparation survives popup closure and fresh explicit Start inserts the reviewed Step once',async()=>{
  try {
    const s=await seed();
    const acquired=await sharp({create:{width:240,height:180,channels:4,background:'#098A76'}}).png().toBuffer();
    await prepareRuntime(acquired);let before=await pin(s.id);
    await browser('set','viewport','1280','800');await editor(s.id);
    let hint:CaptureEditorHint|undefined;
    for(const width of [1280,390,320]) {
      await browser('set','viewport',String(width),width===1280?'800':'844');
      const empty=await gap('Add content at start of Empty157',s.id);
      expect(empty.destination.placement).toEqual({sectionId:s.empty,previousBlockId:null,nextBlockId:null});
      await focus('Close',`empty-${width}`);await click('Close');
      hint=await gap('Add content after Step 1: Before157',s.id);
      expect(hint.destination.placement).toEqual({sectionId:s.section,previousBlockId:s.previous,nextBlockId:s.next});
      await focus('Refresh saved position',`middle-${width}`);
      expect((await pin(s.id))).toEqual(before);expect(commands.some(row=>row.action==='captureStart')).toBe(false);
      if(width!==320)await click('Close');
    }
    // The actual App DOM is snapshotted above; the native page port does not
    // collect pixels or installed browser authority during preparation.
    const editorTab=await tabId();
    await browser('tab','new',server.url.origin+'/popup.html');const popupTab=await tabId();
    await browser('set','viewport','380','600');await popup();await click('Check editor position');
    await browser('wait','--text','Before157');
    expect(commands.filter(row=>row.action==='captureStart').length).toBe(0);expect(await local.read()).toBeNull();
    if(!hint)throw Error('No observed original gap');
    expect(await preparation.read((await authority()).scope)).toEqual(hint);
    await focus('Start capture','prepared-popup380');
    const beforeStaleReview=reads.length;
    // A confirmed remote label edit leaves the original exact gap unchanged.
    // A surviving proposal remains its original revision, never fresh authority.
    await browser('tab','new',server.url.origin+'/__auth');const peerTab=await tabId();
    await editor(s.id);
    await browser('snapshot','-i');await browser('find','label','Draft title','fill','Peer title157');await browser('press','Tab');
    await until(async()=>(await pin(s.id)).draft.revision===before.draft.revision+1,'native peer title save');
    await browser('tab',editorTab);
    const retained=await evaluate(`Array.from(document.querySelectorAll('script[data-ossie-capture-editor-hint]')).map(node=>JSON.parse(node.textContent))`);
    expect(retained.length).toBeLessThanOrEqual(1);
    if(retained.length)expect(retained[0]).toEqual(hint);
    await browser('tab',popupTab);
    // Restoring popup focus can revalidate the retained proposal automatically.
    // A real stale409 retires the checked controls before an explicit Review
    // click; otherwise review the surviving checked position natively.
    await browser('wait','--fn',`![...document.querySelectorAll('[role=status]')].some(node=>node.textContent.includes('Checking the editor position'))&&([...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Review saved position'&&!b.disabled)||(!!document.querySelector('[role=alert]')&&[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Check editor position'&&!b.disabled)))`);
    if(await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Review saved position'&&!b.disabled)`))await click('Review saved position');
    await until(()=>reads.slice(beforeStaleReview).some(row=>row.path.startsWith(`/api/extension/projects/${project}/capture-destinations/${s.id}/review?`)&&row.status===409),'real stale destination 409');
    await browser('wait','--fn',`!!document.querySelector('[role=alert]')&&Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Check editor position'&&!b.disabled)`);
    await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Start capture'&&b.disabled)`);
    expect(reads.slice(beforeStaleReview).some(row=>row.path.startsWith(`/api/extension/projects/${project}/capture-destinations/${s.id}/review?`)&&row.status===409)).toBe(true);
    expect(commands.filter(row=>row.action==='captureStart').length).toBe(0);
    await browser('tab',peerTab);await click('Undo');
    await until(async()=>(await pin(s.id)).draft.revision===before.draft.revision+2,'native peer Undo');
    const afterPeer=await pin(s.id);
    expect(afterPeer.history.length).toBe(before.history.length+2);
    expect(decodeDraft(new Uint8Array(afterPeer.draft.encoded_state))).toEqual(s.canonical);
    for(const key of ['media','publications','links','sessions','actions'] as const)expect(afterPeer[key]).toEqual(before[key]);
    for(const row of before.references)expect(afterPeer.references).toContainEqual(row);
    // Each declared title/Undo History snapshot protects the original asset.
    expect(afterPeer.references.length).toBe(before.references.length+2);
    const newHistoryIds=afterPeer.history.slice(before.history.length).map((row:{id:string})=>row.id);
    expect(afterPeer.references.filter((row:{reference_id:string})=>newHistoryIds.includes(row.reference_id)))
      .toEqual(newHistoryIds.map((id:string)=>({asset_id:before.media[0]!.id,project_id:project,reference_id:id,reference_kind:'history'})));
    before=afterPeer;
    await browser('tab',editorTab);
    const stillOriginal=await evaluate(`Array.from(document.querySelectorAll('script[data-ossie-capture-editor-hint]')).map(node=>JSON.parse(node.textContent))`);
    expect(stillOriginal.length).toBeLessThanOrEqual(1);
    if(stillOriginal.length)expect(stillOriginal[0]).toEqual(hint);
    await click(stillOriginal.length?'Refresh saved position':'Retry saved position check');hint=await observedHint(s.id);
    expect(hint.destination.expectedRevision).toBe(before.draft.revision);
    expect(hint.destination.placement).toEqual({sectionId:s.section,previousBlockId:s.previous,nextBlockId:s.next});
    await browser('tab',popupTab);await click('Check editor position');await browser('wait','--text','Before157');
    // Actual tab closure disposes the Popup root. The session proposal survives;
    // this models popup closure, not a worker/browser process restart.
    await browser('tab','close',popupTab);
    await browser('tab','new',server.url.origin+'/__recording');const recordingTab=await tabId();
    target={...target,url:server.url.origin+'/__recording',title:'Synthetic recording target157'};
    const originalHintReads=hintReads;
    await browser('tab','new',server.url.origin+'/popup.html');
    await browser('set','viewport','320','568');await popup();
    await browser('wait','--text','Before157');await focus('Review saved position','reopened-popup320');
    await click('Review saved position');await browser('wait','--text','Before157');
    expect(hintReads).toBe(originalHintReads);expect(commands.filter(row=>row.action==='captureStart').length).toBe(0);
    expect(await pin(s.id)).toEqual(before);
    await focus('Start capture','explicit-start320');await browser('press','Enter');
    await until(async()=>!!(await controller.state())?.session,'real Start receipt');
    expect(commands.filter(row=>row.action==='captureStart')).toHaveLength(1);
    expect(commands.find(row=>row.action==='captureStart')?.destination).toEqual(hint!.destination);
    expect((await local.read())?.scope.destination).toEqual(hint!.destination);
    expect(await preparation.read((await authority()).scope)).toBeNull();
    expect((await acquiredAction())?.session?.confirmedCount).toBe(1);
    await click('Finish & review');await browser('wait','--text','Capture details');
    await browser('focus','.capture-event-metadata > summary');
    await browser('press','Enter');
    await browser('wait','--fn',"document.querySelector('#capture-review-altText')?.getClientRects().length > 0");
    await browser('focus','#capture-review-altText');
    await browser('press','Control+a');
    await browser('keyboard','inserttext','Reviewed synthetic screenshot157');
    expect(await evaluate("document.activeElement.value")).toBe('Reviewed synthetic screenshot157');
    await browser('press','Tab');await click('Add 1 Step');await click('Add 1 reviewed Step');
    await until(async()=> (await controller.state())?.status==='saved','real capture Finish');
    const saved=await pin(s.id),canonical=decodeDraft(new Uint8Array(saved.draft.encoded_state));
    if(canonical.kind!=='document')throw Error('Expected saved Document');
    const blocks=canonical.sections.find(section=>section.id===s.section)!.blocks;
    expect(blocks.map(block=>block.type==='step'?block.title:block.type)).toEqual(['Before157','Inserted157','After157']);
    expect(canonical.sections.find(section=>section.id===s.empty)!.blocks).toEqual([]);
    expect(saved.content.id).toBe(s.id);expect(saved.history.length).toBe(before.history.length+1);
    expect(saved.history.slice(0,before.history.length)).toEqual(before.history);
    for(const row of before.media)expect(saved.media).toContainEqual(row);
    for(const row of before.references)expect(saved.references).toContainEqual(row);
    const insertedHistory=saved.history.at(-1)!;
    expect(insertedHistory.actor_id).toBe(owner.userId);
    expect(saved.audit.find((row:{id:string})=>row.id===insertedHistory.audit_event_id)).toMatchObject({
      target_id:s.id,actor_id:owner.userId,operation:'content.draft.capture_inserted'});
    expect(saved.sessions.length).toBe(1);expect(saved.actions.length).toBe(1);
    expect(blocks[1]).toMatchObject({assetId:saved.actions[0]!.asset_id,altText:'Reviewed synthetic screenshot157'});
    expect(saved.publications).toEqual(before.publications);expect(saved.links).toEqual(before.links);
    expect(saved.media.length).toBe(before.media.length+1);
    expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    await browser('screenshot',join(evidence,'saved-popup320.png'));
    await browser('tab',editorTab);await click('Close');
    // Step titles are editable values, which the browser's text search skips.
    await browser('wait','--fn',`Array.from(document.querySelectorAll('input,textarea')).some(field=>field.value==='Inserted157'&&field.getClientRects().length>0)`);
    const hasCheck=await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Check capture Undo availability')`);
    if(hasCheck)await click('Check capture Undo availability');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Undo'&&!b.disabled)`);
    // Closing the gap picker returns focus far below the editor toolbar on narrow screens.
    // Verify the actual hit target before clicking so a missed click cannot look like a failed save.
    await evaluate(`document.querySelector('button[aria-label="Undo"]')?.scrollIntoView({block:"center",behavior:"instant"}) ?? true`);
    await focus('Undo','capture-undo320');
    await click('Undo');
    await until(async()=>(await pin(s.id)).draft.revision===saved.draft.revision+1,'one guarded actor capture Undo');
    const undone=await pin(s.id);
    expect(decodeDraft(new Uint8Array(undone.draft.encoded_state))).toEqual(s.canonical);
    expect(undone.history.length).toBe(saved.history.length+1);
    expect(undone.history.slice(0,saved.history.length)).toEqual(saved.history);
    const inverseHistory=undone.history.at(-1)!;
    expect(inverseHistory.actor_id).toBe(owner.userId);
    expect(undone.audit.find((row:{id:string})=>row.id===inverseHistory.audit_event_id)).toMatchObject({
      target_id:s.id,actor_id:owner.userId,operation:'content.draft.capture_batch_undone'});
    for(const row of before.references)expect(undone.references).toContainEqual(row);
    expect(undone.media).toEqual(saved.media);expect(undone.publications).toEqual(before.publications);expect(undone.links).toEqual(before.links);
    await Bun.write(join(evidence,'accounting.json'),JSON.stringify({before,saved,undone,commands,reads,hintReads,recordingTab,
      scope:{nativeChrome:false,workerRestart:false,pixels:'synthetic',portal:'actual App',popup:'actual main entry'}},null,2));
  } catch(error) {
    await Bun.write(join(evidence,'failure-transport.json'),JSON.stringify({commands,reads},null,2));
    await browser('screenshot',join(evidence,'failure.png'),'--full');
    await Bun.write(join(evidence,'failure.snapshot.txt'),await browser('snapshot'));throw error;
  }
},180000);

native('fresh denied authority and changed selected Project never authorize Start from an old editor preparation',async()=>{
  try {
    commands.length=0;storedPreparation={};hintReads=0;
    const s=await seed('#7B3CDE');await prepareRuntime(s.bytes);
    await browser('set','viewport','1280','800');await editor(s.id);
    const hint=await gap('Add content after Step 1: Before157',s.id);
    const before=await pin(s.id);
    await browser('set','viewport','380','600');await popup();await click('Check editor position');
    await browser('wait','--text','Before157');
    expect(await preparation.read((await authority()).scope)).toEqual(hint);
    // This is real credential retirement, not a mocked authorization response.
    await extension('/api/extension/session/signout',{});
    await click('Review saved position');
    await browser('wait','--fn',`!Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Start capture'&&!b.disabled)`);
    await until(async()=>Object.keys(storedPreparation).length===0,'denied preparation cleared');
    expect(commands.some(row=>row.action==='captureStart')).toBe(false);expect(await local.read()).toBeNull();
    expect(await pin(s.id)).toEqual(before);
    await browser('screenshot',join(evidence,'denied-popup380.png'));
    await authorize();
    // Selected context is a controlled native connection adapter. The other
    // Project itself and all subsequent reads use actual authorized HTTP.
    const other=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Other157',slug:'other157'})).data.project.id;
    await preparation.prepare((await authority()).scope,hint);
    selectedProject=other;
    await browser('set','viewport','320','568');await popup();
    await browser('wait','button[aria-label="Check editor position"]');
    await until(async()=>Object.keys(storedPreparation).length===0,'changed-scope preparation cleared');
    await browser('wait','--fn',`!document.body.textContent.includes('Checking the editor position…')&&Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Check editor position'&&!b.disabled)`);
    expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>(b.ariaLabel||b.textContent.trim())==='Start capture')?.disabled`)).toBe(true);
    expect(commands.some(row=>row.action==='captureStart')).toBe(false);expect(await local.read()).toBeNull();
    expect(await pin(s.id)).toEqual(before);
    await focus('Check editor position','scope-changed320');
  } catch(error) {
    await Bun.write(join(evidence,'denial-failure-transport.json'),JSON.stringify({commands,reads},null,2));
    await browser('screenshot',join(evidence,'denial-failure.png'),'--full');
    await Bun.write(join(evidence,'denial-failure.snapshot.txt'),await browser('snapshot'));throw error;
  }
},120000);
afterAll(async () => {
  if (!enabled) return;
  try { if (browserStarted) await browser('close'); } finally {
    try { await service?.close(); } finally {
      server?.stop(true);
      try { await fixture?.teardown(); } finally {
        if (storage) await rm(storage, { recursive: true, force: true });
        if (harness) await rm(harness, { recursive: true, force: true });
      }
    }
  }
  console.info('Closed handoff157 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session }));
});
