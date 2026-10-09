import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { decodeDraft, type DemoDraft, type DemoScreenshotScreen, type DocumentCrop } from '@ossie/shared';
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { LocalAwarenessProvider } from '../src/local-awareness-provider';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import type { Session } from './core';
import { runFreshSourceProcess } from './fresh-source-process';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, type BrowserProcessIdentity } from './browser-zoom-fixture';
import { croppedStageSeed, cropStagePattern } from './demo-crop-stage-fixture';

// Actual built App and real authenticated HTTP/SQL/Hocuspocus. Synthetic initial
// source/Publication only; six native Crop history actions. No public navigation,
// stale-peer/failure/unknown recovery, browser-page zoom, touch or extension claim.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1', native=enabled?test:test.skip;
const session=`ossie-demo-crop183-editor-${crypto.randomUUID().slice(0,8)}`;
const literalCrop={x:.25,y:.25,width:.5,height:.4};
let storage:string,evidence:string,profile:string,started=false,identities:BrowserProcessIdentity[]=[];
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let owner:Awaited<ReturnType<typeof fixture.signup>>,org:string,project:string;
const cropRequests:Array<{method:string;path:string;status:number;body:any}>=[];
const sha=(value:Buffer|Uint8Array|string)=>createHash('sha256').update(value).digest('hex');
async function browser(...args:string[]){
  started=true;
  const result=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:process.cwd(),env:{PATH:Bun.env.PATH!},deadlineMs:30_000,maxBytes:2*1024*1024});
  if(result.exit)throw Error(`Crop183 editor ${args[0]}: ${result.stderr||result.stdout}`);
  return result.stdout;
}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function click(name:string,role='button'){
  await browser('snapshot','-i');await browser('find','role',role,'click','--name',name,'--exact');
}
async function request(path:string,body?:object){
  const response=await fetch(server.url.origin+path,{method:body?'POST':'GET',headers:{cookie:owner.client.cookie,...(body?{origin:server.url.origin,'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
}
async function until(check:()=>boolean|Promise<boolean>,label:string){
  const deadline=Date.now()+10_000;
  while(!await check()){if(Date.now()>deadline)throw Error(`Timed out: ${label}`);await Bun.sleep(20);}
}
beforeAll(async()=>{
  if(!enabled)return;
  const target=new URL(Bun.env.DATABASE_URL??'');
  if(target.hostname!=='127.0.0.1'||target.port!=='5432'||target.pathname!=='/ossie_rebuild'||target.search)throw Error('Use only the authorized local acceptance database.');
  storage=await mkdtemp('/tmp/ossie-demo-crop183-editor-storage-');evidence=await mkdtemp('/tmp/ossie-demo-crop183-editor-evidence-');
  fixture=createHttpFixture({storageRoot:storage},{schemaPrefix:'ossie_demo_crop183'});await fixture.setup();
  owner=await fixture.signup('crop183-editor-author');org=await fixture.organization(owner.client,'crop183-editor-organization');
  project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Crop183 editor Project',slug:'crop183-editor-project'})).data.project.id;
  let api:ReturnType<typeof createApi>;
  const dist=resolve('apps/portal/dist');
  server=Bun.serve({hostname:'127.0.0.1',port:0,websocket:{
    open:(...args:any[])=>(service.adapter.websocket.open as any)(...args),
    message:(...args:any[])=>(service.adapter.websocket.message as any)(...args),
    close:(...args:any[])=>(service.adapter.websocket.close as any)(...args),
  },async fetch(req,listener){
    const path=new URL(req.url).pathname;
    if(path==='/__auth')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});
    if(path.startsWith('/api/collaboration/'))return service.adapter.handleUpgrade(req,listener);
    if(path.startsWith('/api/')){
      const crop=path.includes('/demo-screen-crop-operations/'),body=crop&&req.method==='POST'?await req.clone().json():null;
      const response=await api(req);
      if(crop)cropRequests.push({method:req.method,path,status:response.status,body});
      return response;
    }
    if(/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(dist+path));
    return new Response(Bun.file(join(dist,'index.html')),{headers:{'Content-Type':'text/html'}});
  }});
  service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:storage});api=createApi(fixture.db,server.url.origin,{storageRoot:storage},service);
});
afterAll(async()=>{
  if(!enabled)return;
  try {
    try {if(started)await browser('close');}
    finally {if(profile){await retireBrowserZoomProfile(profile,identities,evidence,'cropEditor183');await rm(profile,{recursive:true});}}
  } finally {
    try {await service?.close();}
    finally {server?.stop(true);try {await fixture?.teardown();}finally {if(storage)await rm(storage,{recursive:true,force:true});}}
  }
  console.info('Closed Crop183 editor fixture',JSON.stringify({schema:fixture?.schema,storage,evidence,profile,session}));
});
async function seed(){
  const bytes=await sharp(Buffer.from(cropStagePattern(800,600))).png().toBuffer();
  const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=crop183-editor.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'content-type':'image/png'},body:new Uint8Array(bytes)});
  expect(upload.status).toBe(201);const asset=(await upload.json()).asset.id as string;
  // Seed authored mixed Overlays, then remove the initial crop before Content creation.
  const initial=croppedStageSeed(asset,800,600),doc=new Y.Doc();let state:Uint8Array,canonical:DemoDraft;
  try {Y.applyUpdate(doc,initial.state);(doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(initial.screenId)!.delete('crop');state=Y.encodeStateAsUpdate(doc);canonical=decodeDraft(state) as DemoDraft;}
  finally {doc.destroy();}
  const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created=await fixture.db.begin(tx=>createContent(tx,auth,{id:project,organizationId:org},{state,canonical},'capture',[asset]));
  const id=created.content.id as string,media=(await fixture.db`SELECT * FROM media_assets WHERE id=${asset}`)[0];
  const original=join(storage,media.original_key),thumbnail=join(storage,media.thumbnail_key),thumbnailBytes=await readFile(thumbnail);
  const published=await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,{generation:1,revision:1,draftDigest:sha(JSON.stringify(canonical))});expect(published.status).toBe(200);
  const publicationId=published.data.operation.publication.id as string;
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`,{publicationId,name:'Initial uncropped Crop183 Link',slug:'initial-uncropped-crop183',expiresAt:null})).status).toBe(200);
  return {id,asset,screenId:initial.screenId,canonical,bytes,original,thumbnail,thumbnailBytes,publicationId};
}
async function pin(id:string){return {
  content:await fixture.db`SELECT * FROM contents WHERE id=${id}`,
  draft:await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
  project:await fixture.db`SELECT * FROM projects WHERE id=${project}`,
  history:await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
  audit:await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
  operations:await fixture.db`SELECT * FROM demo_screen_crop_operations WHERE content_id=${id} ORDER BY revision`,
  claims:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY reference_kind,reference_id,asset_id`,
  media:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
  publications:await fixture.db`SELECT * FROM demo_publications WHERE content_id=${id} ORDER BY id`,
  links:await fixture.db`SELECT * FROM demo_links WHERE content_id=${id} ORDER BY id`,
  watermarks:await fixture.db`SELECT * FROM demo_screen_watermarks WHERE content_id=${id} ORDER BY screen_id,actor_id`,
};}
function peer(id:string){
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket {constructor(url:string){super(url,{headers:{cookie:owner.client.cookie,origin:server.url.origin}});}}
  const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${id}/1`,WebSocketPolyfill:AuthSocket,maxAttempts:1});
  const doc=new Y.Doc();let status='initial';
  const provider=new LocalAwarenessProvider({websocketProvider:websocket,name:`draft:${id}:1`,document:doc,token:'',flushDelay:false,onStatus:value=>{status=value.status;}});provider.attach();
  return {doc,ready:()=>until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'peer sync'),diagnostics:()=>({status,synced:provider.isSynced,unsynced:provider.hasUnsyncedChanges}),close(){provider.destroy();websocket.destroy();doc.destroy();}};
}
function expectedDraft(source:DemoDraft,crop:DocumentCrop|null):DemoDraft {
  const result=structuredClone(source),screen=result.chapters[0]!.screens[0]! as DemoScreenshotScreen;
  if(crop)screen.crop={...crop};else delete screen.crop;return result;
}
// Native child identity, including rich-text/title and order containers, must
// survive semantic crop changes in both the stored update and the live peer.
function nativeFingerprint(bytes:Uint8Array){
  const doc=new Y.Doc();
  try {Y.applyUpdate(doc,bytes);const root=doc.getMap('draft'),identity=(value:any)=>value?value._item?.id??null:null;
    return Object.fromEntries(['chapters','screens','overlays'].map(key=>{
      const map=root.get(key) as Y.Map<Y.Map<unknown>>;
      return [key,{map:identity(map),records:[...map].sort(([a],[b])=>a.localeCompare(b)).map(([id,record])=>({id,map:identity(record),fields:[...record].filter(([,value])=>value instanceof Y.AbstractType).sort(([a],[b])=>a.localeCompare(b)).map(([name,value])=>({name,id:identity(value)}))}))}];
    }));
  }finally{doc.destroy();}
}
async function assertReturnFocus(proposal=false){
  const focused=await evaluate(`(()=>{const node=document.activeElement,rect=node.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom'),foot=footer?.getBoundingClientRect();return {matching:${proposal?"node===document.querySelector('.demo-crop-proposal h2')":"node.id==='demo-selected-heading'"},tag:node.tagName,text:node.textContent,rect:rect.toJSON(),visibleBottom:foot?.height&&getComputedStyle(footer).position==='fixed'?Math.min(innerHeight,foot.top):innerHeight}})()`);
  expect(focused.matching).toBe(true);expect(focused.rect.width).toBeGreaterThan(0);expect(focused.rect.height).toBeGreaterThan(0);
  expect(focused.rect.top).toBeGreaterThanOrEqual(0);expect(focused.rect.bottom).toBeLessThanOrEqual(focused.visibleBottom);
  return focused;
}
async function fields(){for(const [label,value] of [['Left (%)','25'],['Top (%)','25'],['Width (%)','50'],['Height (%)','40']])await browser('find','label',label!,'fill',value!);await click('Update candidate');}
async function openCrop(clear=false){
  const action=clear?'Clear crop':'Crop screenshot';await click('Screen actions');
  try {await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="menuitem"]')).some(node=>node.textContent.trim()===${JSON.stringify(action)}&&node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0)`);}
  catch(reason){
    const state=await evaluate(`(()=>{const trigger=document.querySelector('[aria-label="Screen actions"]');return {trigger:{disabled:trigger?.disabled,expanded:trigger?.getAttribute('aria-expanded')},items:Array.from(document.querySelectorAll('[role="menuitem"]')).map(node=>({text:node.textContent,rect:node.getBoundingClientRect().toJSON()}))}})()`);
    await Bun.write(join(evidence,`menu-${cropRequests.filter(row=>row.method==='POST').length}-failure.json`),JSON.stringify({action,state,snapshot:await browser('snapshot','-i')},null,2));throw reason;
  }
  await click(action,'menuitem');await browser('wait','--text','Preview this Screen crop');await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
}
async function capture(label:string){
  const geometry=await evaluate(`(()=>{const rect=node=>node?.getBoundingClientRect().toJSON();const dialog=document.querySelector('.demo-crop-dialog');const source=dialog?.querySelector('.demo-crop-source .crop-stage img'),fit=dialog?.querySelector('.demo-crop-result-fit'),plane=fit?.querySelector('.demo-crop-original-plane');const proposal=document.querySelector('.demo-crop-proposal-viewport');const saved=document.querySelector('.demo-screen-image');return {pageOverflow:document.documentElement.scrollWidth>innerWidth,source:rect(source),sourcePlane:rect(dialog?.querySelector('.demo-crop-source .demo-crop-overlay-layer')),candidate:rect(fit),candidatePlane:rect(plane),candidateImage:rect(plane?.querySelector('img')),candidateHighlight:rect(plane?.querySelector('.demo-highlight-rectangle')),proposal:rect(proposal),proposalImage:rect(proposal?.querySelector('img')),saved:rect(saved),savedImage:rect(saved?.querySelector('img')),inert:Array.from(document.querySelectorAll('.demo-crop-overlay-layer')).every(node=>node.inert&&node.getAttribute('aria-hidden')==='true'),active:{tag:document.activeElement?.tagName,text:document.activeElement?.textContent,label:document.activeElement?.getAttribute('aria-label')},labels:dialog?.textContent||document.querySelector('.demo-crop-proposal')?.textContent}})()`);
  await Bun.write(join(evidence,`${label}.json`),JSON.stringify(geometry,null,2));await browser('screenshot',join(evidence,`${label}.png`),'--full');return geometry;
}
async function comparisonCapture(label:string){
  await browser('scroll','up','10000','--selector','.demo-crop-scroll');
  const bounds=await evaluate(`(()=>{const body=document.querySelector('.demo-crop-scroll'),source=body.querySelector('.demo-crop-source .crop-stage img'),candidate=body.querySelector('.demo-crop-result-fit'),rect=selector=>body.querySelector(selector).getBoundingClientRect().toJSON();return {scrollTop:body.scrollTop,body:body.getBoundingClientRect().toJSON(),source:source.getBoundingClientRect().toJSON(),canvas:rect('.demo-crop-source'),stage:rect('.crop-stage'),overlay:rect('.demo-crop-source .demo-crop-overlay-layer'),candidate:candidate.getBoundingClientRect().toJSON(),natural:{width:source.naturalWidth,height:source.naturalHeight}}})()`);
  // Save the actual bounds before asserting, so a real narrow comparison failure
  // retains useful evidence rather than treating offscreen cards as visible.
  await Bun.write(join(evidence,`${label}-visible-bounds.json`),JSON.stringify(bounds,null,2));
  const frame=await capture(label);
  expect(bounds.scrollTop).toBe(0);expect(bounds.source.top).toBeGreaterThanOrEqual(bounds.body.top);expect(bounds.source.bottom).toBeLessThanOrEqual(bounds.body.bottom);
  expect(bounds.candidate.top).toBeGreaterThanOrEqual(bounds.body.top);expect(bounds.candidate.bottom).toBeLessThanOrEqual(bounds.body.bottom);
  expect(bounds.natural).toEqual({width:800,height:600});
  for(const component of ['canvas','stage','overlay'])for(const coordinate of ['left','top','width','height'])expect(Math.abs(bounds[component][coordinate]-bounds.source[coordinate])).toBeLessThanOrEqual(1/64);
  return frame;
}
function assertViewport(view:any,image:any,crop:DocumentCrop|null){
  expect(view.width).toBeGreaterThan(0);expect(image.width).toBeGreaterThan(0);
  const x=crop?.x??0,y=crop?.y??0,w=crop?.width??1,h=crop?.height??1;
  expect(Math.abs(view.height-view.width*600*h/(800*w))).toBeLessThanOrEqual(1/64);
  expect(Math.abs(image.width-view.width/w)).toBeLessThanOrEqual(1/32);expect(Math.abs(image.height-view.height/h)).toBeLessThanOrEqual(1/32);
  expect(Math.abs(image.left-(view.left-x*image.width))).toBeLessThanOrEqual(1/32);expect(Math.abs(image.top-(view.top-y*image.height))).toBeLessThanOrEqual(1/32);
}

native('actual App Crop Apply stays local and Save/Clear participate in six exact actor history transitions',async()=>{
  const s=await seed(),before=await pin(s.id),live=peer(s.id);
  const transitions:Array<{action:string;revision:number;operationId:string;crop:DocumentCrop|null}>=[];
  let previousState=before, savedCropState:Awaited<ReturnType<typeof pin>>;
  const originalNative=nativeFingerprint(before.draft[0].encoded_state);
  let nativeScreen:Y.Map<unknown>,nativeOverlays:unknown,nativeOrder:unknown;
  const conservation=async(label:string)=>{
    expect(await pin(s.id)).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(live.doc))).toEqual(s.canonical);
    expect(nativeFingerprint(Y.encodeStateAsUpdate(live.doc))).toEqual(originalNative);
    expect(live.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});
    expect((live.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.screenId)).toBe(nativeScreen);
    expect(live.doc.getMap('draft').get('overlays')).toBe(nativeOverlays);expect(nativeScreen.get('overlayOrder')).toBe(nativeOrder);
    expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    expect(cropRequests.filter(row=>row.method==='POST')).toHaveLength(0);
    await Bun.write(join(evidence,`${label}-conservation.json`),JSON.stringify({exactPinsUnchanged:true,peer:live.diagnostics(),cropPosts:0,originalSha256:sha(s.bytes),thumbnailSha256:sha(s.thumbnailBytes)},null,2));
  };
  const claimFootprint=async(state:Awaited<ReturnType<typeof pin>>)=>{
    const expected=[`draft:${s.id}:${s.asset}`,`publication:${s.publicationId}:${s.asset}`,...state.history.map((row:any)=>`history:${row.id}:${s.asset}`)].sort();
    expect(state.claims.map((row:any)=>`${row.reference_kind}:${row.reference_id}:${row.asset_id}`).sort()).toEqual(expected);
    expect(state.claims).toHaveLength(state.history.length+2);
    for(const original of before.claims)expect(state.claims.find((row:any)=>row.reference_kind===original.reference_kind&&row.reference_id===original.reference_id&&row.asset_id===original.asset_id)).toEqual(original);
  };
  const transition=async(action:'save'|'undo'|'redo',crop:DocumentCrop|null,count:number)=>{
    const expected=expectedDraft(s.canonical,crop);
    await browser('wait','--text','All changes saved');
    await until(async()=>(await pin(s.id)).draft[0].revision===1+count,'exact semantic revision');
    await until(()=>JSON.stringify(decodeDraft(Y.encodeStateAsUpdate(live.doc)))===JSON.stringify(expected),'same-room peer projection');
    const state=await pin(s.id),operation=state.operations.at(-1)!;
    expect(state.content[0].revision).toBe(1+count);expect(state.draft[0].revision).toBe(1+count);expect(state.draft[0].generation).toBe(1);
    expect(state.project[0].revision).toBe(before.project[0].revision+count);expect(state.history).toHaveLength(1+count);
    expect(state.audit).toHaveLength(before.audit.length+count);expect(state.operations).toHaveLength(count);
    expect(state.draft[0].projection).toEqual(expected);expect(decodeDraft(state.draft[0].encoded_state)).toEqual(expected);
    expect(nativeFingerprint(state.draft[0].encoded_state)).toEqual(originalNative);expect(nativeFingerprint(Y.encodeStateAsUpdate(live.doc))).toEqual(originalNative);
    expect(live.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});
    expect((live.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.screenId)).toBe(nativeScreen);
    expect(live.doc.getMap('draft').get('overlays')).toBe(nativeOverlays);expect(nativeScreen.get('overlayOrder')).toBe(nativeOrder);
    for(const key of ['media','publications','links'] as const)expect(state[key]).toEqual(before[key]);
    expect(state.history.slice(0,previousState.history.length)).toEqual(previousState.history);
    expect(state.operations.slice(0,previousState.operations.length)).toEqual(previousState.operations);
    for(const prior of previousState.audit)expect(state.audit.find((row:any)=>row.id===prior.id)).toEqual(prior);
    const stable=(row:any,keys:string[])=>Object.fromEntries(Object.entries(row).filter(([key])=>!keys.includes(key)));
    expect(stable(state.content[0],['revision','updated_at'])).toEqual(stable(before.content[0],['revision','updated_at']));
    expect(stable(state.draft[0],['revision','encoded_state','projection'])).toEqual(stable(before.draft[0],['revision','encoded_state','projection']));
    expect(stable(state.project[0],['revision','updated_at'])).toEqual(stable(before.project[0],['revision','updated_at']));expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    await claimFootprint(state);
    const previousCrop=count===1?null:transitions.at(-1)!.crop,previous=(expectedDraft(s.canonical,previousCrop).chapters[0]!.screens[0]!) as DemoScreenshotScreen,target=expected.chapters[0]!.screens[0]!;
    expect(operation).toMatchObject({actor_id:owner.userId,project_id:project,content_id:s.id,generation:1,screen_id:s.screenId,action,revision:1+count,before_digest:sha(JSON.stringify(previous)),after_digest:sha(JSON.stringify(target))});
    expect(operation.operation_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    if(action==='save'){expect(operation.source_operation_id).toBeNull();expect(Number(operation.causal_anchor)).toBeGreaterThan(0);expect(operation.before_screen).toEqual(previous);expect(operation.after_screen).toEqual(target);}
    else {expect(operation.source_operation_id).toBe(transitions[count===3||count===6?1:0]!.operationId);expect(operation.causal_anchor).toBeNull();expect(operation.before_screen).toBeNull();expect(operation.after_screen).toBeNull();}
    const history=state.history.at(-1)!,audit=state.audit.find((row:any)=>row.id===history.audit_event_id);
    expect(history).toMatchObject({actor_id:owner.userId,generation:1,revision:1+count});expect(history.projection).toEqual(expected);expect(decodeDraft(history.encoded_state)).toEqual(expected);
    expect(nativeFingerprint(history.encoded_state)).toEqual(originalNative);
    expect(audit).toMatchObject({actor_id:owner.userId,target_id:s.id,operation:`content.draft.demo_screen_crop_${action==='save'?'saved':action==='undo'?'undone':'redone'}`,summary:{kind:'demo',generation:1,revision:1+count,changes:{screenId:s.screenId,assetId:s.asset,beforeCrop:previousCrop,afterCrop:crop}}});
    const posts=cropRequests.filter(row=>row.method==='POST');expect(posts).toHaveLength(count);
    expect(posts.at(-1)).toMatchObject({method:'POST',path:`/api/contents/${s.id}/demo-screen-crop-operations/${operation.operation_id}`,status:200});
    const sourceOperationId=action==='save'?null:transitions[count===3||count===6?1:0]!.operationId;
    const expectedOperationId=action==='save'?null:transitions.at(-1)!.operationId;
    const proposal={generation:1,action,screenId:s.screenId,expectedScreenDigest:sha(JSON.stringify(previous)),crop:action==='save'?crop:null,expectedRevision:action==='save'?count:null,sourceOperationId,expectedOperationId};
    expect(posts.at(-1)!.body).toEqual(proposal);
    expect(operation.proposal_digest).toBe(sha(JSON.stringify({contentId:s.id,...proposal})));
    expect(new Set(state.operations.map((row:any)=>row.operation_id)).size).toBe(count);
    transitions.push({action,revision:1+count,operationId:operation.operation_id,crop});previousState=state;
    await Bun.write(join(evidence,`semantic-${count}.json`),JSON.stringify({transition:transitions.at(-1),operation,history,audit,claims:state.claims,peer:live.diagnostics(),originalSha256:sha(s.bytes),thumbnailSha256:sha(s.thumbnailBytes),immutablePublicationUnchanged:true},null,2));
    return state;
  };
  try {
    await live.ready();nativeScreen=(live.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(s.screenId)!;
    nativeOverlays=live.doc.getMap('draft').get('overlays');nativeOrder=nativeScreen.get('overlayOrder');
    expect(nativeFingerprint(Y.encodeStateAsUpdate(live.doc))).toEqual(originalNative);
    expect(before.draft[0].revision).toBe(1);expect(before.history).toHaveLength(1);expect(before.operations).toHaveLength(0);expect(before.publications).toHaveLength(1);expect(before.links).toHaveLength(1);await claimFootprint(before);
    profile=await mkdtemp('/tmp/ossie-demo-crop183-editor-profile-');
    await browser('--profile',profile,'open',server.url.origin+'/__auth');identities=await observeBrowserZoomProfile(profile,evidence,'cropEditor183');
    for(const width of [1280,390]){
      await browser('set','viewport',String(width),width===390?'844':'800');
      await browser('open',`${server.url.origin}/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);await browser('wait','--text','All changes saved');
      await browser('wait','--fn','document.querySelector(".demo-screen-image img")?.naturalWidth===800');
      await evaluate('document.fonts.ready.then(()=>true)');await conservation(`${width}-opened`);
      await openCrop();await fields();
      const comparison=await comparisonCapture(`${width}-source-candidate`);expect(comparison.pageOverflow).toBe(false);expect(comparison.inert).toBe(true);
      assertViewport(comparison.candidate,comparison.candidateImage,literalCrop);
      expect(Math.abs(comparison.source.height-comparison.source.width*600/800)).toBeLessThanOrEqual(1/64);
      expect(Math.abs(comparison.sourcePlane.width-comparison.source.width)).toBeLessThanOrEqual(1/64);expect(Math.abs(comparison.sourcePlane.left-comparison.source.left)).toBeLessThanOrEqual(1/64);
      expect(comparison.labels).toContain('Partly clipped by this viewport');expect(comparison.labels).toContain('Outside this viewport');expect(comparison.labels).toContain('Outside this crop');
      // Original right Highlight retains x=.6 and width=.3 even when clipped.
      expect(Math.abs(comparison.candidateHighlight.left-(comparison.candidatePlane.left+comparison.candidatePlane.width*.6))).toBeLessThanOrEqual(1/32);
      expect(Math.abs(comparison.candidateHighlight.width-comparison.candidatePlane.width*.3)).toBeLessThanOrEqual(1/32);
      expect(Math.abs(comparison.candidateHighlight.top-(comparison.candidatePlane.top+comparison.candidatePlane.height*.48))).toBeLessThanOrEqual(1/32);
      expect(Math.abs(comparison.candidateHighlight.height-comparison.candidatePlane.height*.12)).toBeLessThanOrEqual(1/32);
      const focusRef=(await browser('snapshot','-i')).split('\n').find(row=>row.includes('button "Choose central crop" ['))?.match(/ref=(e\d+)/)?.[1];
      if(!focusRef)throw Error('Current native Crop keyboard target unavailable');await browser('focus',`@${focusRef}`);
      for(let tab=0;tab<8;tab++){await browser('press','Tab');expect(await evaluate(`!!document.activeElement.closest('.demo-crop-dialog')&&!document.activeElement.closest('.demo-crop-overlay-layer')&&document.activeElement.tagName!=='A'`)).toBe(true);}
      await conservation(`${width}-candidate`);await click('Cancel');await browser('wait','--text','All changes saved');
      await Bun.write(join(evidence,`${width}-cancel-focus.json`),JSON.stringify(await assertReturnFocus(),null,2));await conservation(`${width}-cancelled`);
      await openCrop();await fields();await click('Apply crop');
      await browser('wait','--text','Unsaved crop proposal');await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
      await Bun.write(join(evidence,`${width}-apply-focus.json`),JSON.stringify(await assertReturnFocus(true),null,2));
      const proposal=await capture(`${width}-unsaved-proposal`);expect(proposal.pageOverflow).toBe(false);expect(proposal.inert).toBe(true);assertViewport(proposal.proposal,proposal.proposalImage,literalCrop);assertViewport(proposal.saved,proposal.savedImage,null);
      expect(proposal.labels).toContain('The saved Screen above keeps its saved crop');
      expect(await evaluate(`document.querySelector('[aria-label="Screen actions"]').disabled`)).toBe(true);
      expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Undo')?.disabled`)).toBe(true);
      expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Preview Demo')?.disabled`)).toBe(true);
      expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='Choose Chapter & Screen')?.disabled`)).toBe(true);
      await conservation(`${width}-apply-local`);await click('Discard proposal');
      await Bun.write(join(evidence,`${width}-discard-focus.json`),JSON.stringify(await assertReturnFocus(),null,2));await browser('wait','--text','All changes saved');await conservation(`${width}-discarded`);
    }
    // Keep the same App owner for semantic chronology; resizing does not reopen its history.
    await browser('set','viewport','1280','800');await openCrop();await fields();await click('Apply crop');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
    await conservation('before-explicit-save');await click('Save crop');savedCropState=await transition('save',literalCrop,1);
    const savedCrop=await capture('saved-crop');assertViewport(savedCrop.saved,savedCrop.savedImage,literalCrop);
    await openCrop(true);await assertClearStillLocal('clear-review');
    await click('Apply full screenshot');await browser('wait','--text','Unsaved full screenshot proposal');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
    const clearProposal=await capture('clear-unsaved-proposal');assertViewport(clearProposal.proposal,clearProposal.proposalImage,null);assertViewport(clearProposal.saved,clearProposal.savedImage,literalCrop);
    await assertClearStillLocal('clear-apply-local');await click('Save crop');await transition('save',null,2);
    for(const [button,action,crop,count] of [['Undo','undo',literalCrop,3],['Undo','undo',null,4],['Redo','redo',literalCrop,5],['Redo','redo',null,6]] as const){await click(button);await transition(action,crop,count);const frame=await capture(`history-${count}-${action}`);assertViewport(frame.saved,frame.savedImage,crop);}
    const final=await pin(s.id);
    expect(final.operations.map((row:any)=>[row.action,row.revision,row.source_operation_id])).toEqual([['save',2,null],['save',3,null],['undo',4,transitions[1]!.operationId],['undo',5,transitions[0]!.operationId],['redo',6,transitions[0]!.operationId],['redo',7,transitions[1]!.operationId]]);
    expect(final.history.map((row:any)=>row.revision)).toEqual([1,2,3,4,5,6,7]);
    await Bun.write(join(evidence,'proof183-editor.json'),JSON.stringify({contentId:s.id,assetId:s.asset,publicationId:s.publicationId,transitions,expectedSemanticActions:6,expectedFinalRevision:7,historyClaims:7,totalClaims:9,requests:cropRequests,peer:live.diagnostics(),scope:'Actual App native local Cancel/Apply/Discard conservation, Save Crop/Clear, Undo both/Redo both; two viewport widths; no public reading, resilience or release claim'},null,2));
  } catch(reason) {
    const diagnostics:any={error:reason instanceof Error?reason.message:String(reason),transitions,requests:cropRequests,peer:live.diagnostics()};
    try {diagnostics.sql=await pin(s.id);diagnostics.peerDraft=decodeDraft(Y.encodeStateAsUpdate(live.doc));}catch(failure){diagnostics.sqlFailure=String(failure);}
    try {diagnostics.frame=await capture('failure-current');}catch(failure){diagnostics.frameFailure=String(failure);}
    await Bun.write(join(evidence,'failure183-editor.json'),JSON.stringify(diagnostics,null,2));throw reason;
  } finally {live.close();}
  async function assertClearStillLocal(label:string){
    expect(await pin(s.id)).toEqual(savedCropState);expect(decodeDraft(Y.encodeStateAsUpdate(live.doc))).toEqual(expectedDraft(s.canonical,literalCrop));
    expect(nativeFingerprint(Y.encodeStateAsUpdate(live.doc))).toEqual(originalNative);
    expect(live.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
    expect(cropRequests.filter(row=>row.method==='POST')).toHaveLength(1);
    await Bun.write(join(evidence,`${label}-conservation.json`),JSON.stringify({exactSavedCropPinsUnchanged:true,peer:live.diagnostics(),cropPosts:1,originalSha256:sha(s.bytes),thumbnailSha256:sha(s.thumbnailBytes)},null,2));
  }
},180_000);
