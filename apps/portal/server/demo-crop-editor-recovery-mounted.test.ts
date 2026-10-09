import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { decodeDraft, editDraftLabel, editDraftGuidePoint, demoPublicationReadiness, type DemoDraft, type DemoScreenshotScreen, type DocumentCrop } from '@ossie/shared';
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
import { croppedGuideRepairJourney } from './cropped-guide-repair-native';

// Actual built App with independently selected recovery cases and real HTTP/SQL/WS.
// Response gates simulate lost transport only; original failure is real missing bytes.
// Initial Publication/Link and optional API Crop are setup, never native authoring proof.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1', native=enabled?test:test.skip;
const session=`ossie-demo-crop183-recovery-${crypto.randomUUID().slice(0,8)}`;
const literalCrop={x:.25,y:.25,width:.5,height:.4};
let storage:string,evidence:string,profile:string,started=false,identities:BrowserProcessIdentity[]=[];
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let owner:Awaited<ReturnType<typeof fixture.signup>>,org:string,project:string;
const cropRequests:Array<{method:string;path:string;status:number;body:any;apiStatus:number|null;gate:string;operation:any}>=[];
const publicationRequests:Array<{method:string;path:string;status:number;body:any;data:any}>=[];
const mediaRequests:Array<{path:string;status:number;cache:string|null;sequence:number}>=[],contentRequests:Array<{path:string;status:number;sequence:number}>=[];
type OriginalReadHold={path:string;release:()=>void;wait:Promise<void>;response:{path:string;status:number;cache:string|null}|null};
let originalReadHold:OriginalReadHold|null=null;
let traffic=0,gate:'pass'|'before'|'after'='pass',heldOriginal:{original:string;backup:string}|null=null;
const sha=(value:Buffer|Uint8Array|string)=>createHash('sha256').update(value).digest('hex');
async function browser(...args:string[]){
  started=true;
  const result=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:process.cwd(),env:{PATH:Bun.env.PATH!},deadlineMs:30_000,maxBytes:2*1024*1024});
  if(result.exit)throw Error(`Crop183 recovery ${args[0]}: ${result.stderr||result.stdout}`);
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
beforeEach(async()=>{
  if(!enabled)return;
  storage=evidence=profile='';started=false;identities=[];fixture=undefined as never;service=undefined as never;server=undefined as never;cropRequests.length=0;publicationRequests.length=0;mediaRequests.length=0;contentRequests.length=0;traffic=0;gate='pass';heldOriginal=null;originalReadHold=null;
  const target=new URL(Bun.env.DATABASE_URL??'');
  if(target.hostname!=='127.0.0.1'||target.port!=='5432'||target.pathname!=='/ossie_rebuild'||target.search||target.hash)throw Error('Use only the authorized local acceptance database.');
  storage=await mkdtemp('/tmp/ossie-demo-crop183-recovery-storage-');evidence=await mkdtemp('/tmp/ossie-demo-crop183-recovery-evidence-');
  fixture=createHttpFixture({storageRoot:storage},{schemaPrefix:'ossie_demo_crop183'});await fixture.setup();
  owner=await fixture.signup('crop183-recovery-author');org=await fixture.organization(owner.client,'crop183-recovery-organization');
  project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Crop183 recovery Project',slug:'crop183-recovery-project'})).data.project.id;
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
      const crop=path.includes('/demo-screen-crop-operations/'),publication=/\/(publication-review|publication-operations|publications)(\/|$)/.test(path),body=(crop||publication)&&req.method==='POST'?await req.clone().json():null;
      const mode=crop&&req.method==='POST'?gate:'pass';if(mode!=='pass')gate='pass';
      const response=mode==='before'?null:await api(req),actual=crop&&response?await response.clone().json():null;
      const transport=mode==='pass'?response!:Response.json({error:'Injected uncertain transport response'},{status:503});
      if(publication)publicationRequests.push({method:req.method,path:path+new URL(req.url).search,status:transport.status,body,data:await transport.clone().json()});
      if(crop)cropRequests.push({method:req.method,path:path+new URL(req.url).search,status:transport.status,body,apiStatus:response?.status??null,gate:mode,operation:actual?.operation??null});
      if(path.includes('/media/'))mediaRequests.push({path:path+new URL(req.url).search,status:transport.status,cache:transport.headers.get('cache-control'),sequence:++traffic});
      if(req.method==='GET'&&/^\/api\/contents\/[^/]+$/.test(path))contentRequests.push({path,status:transport.status,sequence:++traffic});
      const hold=originalReadHold;
      if(hold&&req.method==='GET'&&path+new URL(req.url).search===hold.path){
        // The protected API has already read real bytes and returned 200. Only
        // delivery is held, to exercise retirement of an obsolete image read.
        hold.response??={path:hold.path,status:transport.status,cache:transport.headers.get('cache-control')};await hold.wait;
      }
      return transport;
    }
    if(/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(dist+path));
    return new Response(Bun.file(join(dist,'index.html')),{headers:{'Content-Type':'text/html'}});
  }});
  service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:storage});api=createApi(fixture.db,server.url.origin,{storageRoot:storage},service);
});
afterEach(async()=>{
  if(!enabled)return;
  originalReadHold?.release();
  try {
    try {try {if(heldOriginal){await rename(heldOriginal.backup,heldOriginal.original);heldOriginal=null;}}
      finally {if(started)await browser('close');}}
    finally {if(profile){await retireBrowserZoomProfile(profile,identities,evidence,'cropRecovery183');await rm(profile,{recursive:true});}}
  } finally {
    try {await service?.close();}
    finally {server?.stop(true);try {await fixture?.teardown();}finally {if(storage)await rm(storage,{recursive:true,force:true});}}
  }
  console.info('Closed Crop183 recovery fixture',JSON.stringify({schema:fixture?.schema,storage,evidence,profile,session}));
});
async function seed(firstGuidePoint?:{x:number;y:number}){
  const bytes=await sharp(Buffer.from(cropStagePattern(800,600))).png().toBuffer();
  const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=crop183-recovery.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'content-type':'image/png'},body:new Uint8Array(bytes)});
  expect(upload.status).toBe(201);const asset=(await upload.json()).asset.id as string;
  // Seed authored mixed Overlays, then remove the initial crop before Content creation.
  const initial=croppedStageSeed(asset,800,600),doc=new Y.Doc();let state:Uint8Array,canonical:DemoDraft;
  try {Y.applyUpdate(doc,initial.state);if(firstGuidePoint)editDraftGuidePoint(doc,initial.excludedGuide,firstGuidePoint,{});(doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>).get(initial.screenId)!.delete('crop');state=Y.encodeStateAsUpdate(doc);canonical=decodeDraft(state) as DemoDraft;}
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
  publicationOperations:await fixture.db`SELECT * FROM demo_publication_operations WHERE content_id=${id} ORDER BY id`,
  visits:await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${id} ORDER BY id`,
  events:await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${id} ORDER BY id`,
  operations:await fixture.db`SELECT * FROM demo_screen_crop_operations WHERE content_id=${id} ORDER BY revision`,
  claims:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY reference_kind,reference_id,asset_id`,
  media:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
  publications:await fixture.db`SELECT * FROM demo_publications WHERE content_id=${id} ORDER BY id`,
  links:await fixture.db`SELECT * FROM demo_links WHERE content_id=${id} ORDER BY id`,
  watermarks:await fixture.db`SELECT * FROM demo_screen_watermarks WHERE content_id=${id} ORDER BY screen_id,actor_id`,
};}
function peer(id:string,client=owner.client){
  const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
  class AuthSocket extends Socket {constructor(url:string){super(url,{headers:{cookie:client.cookie,origin:server.url.origin}});}}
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
async function openCrop(clear=false,expectFailure=false,holdLoading=false){
  const action=clear?'Clear crop':'Crop screenshot';await click('Screen actions');
  try {await browser('wait','--fn',`Array.from(document.querySelectorAll('[role="menuitem"]')).some(node=>node.textContent.trim()===${JSON.stringify(action)}&&node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0)`);}
  catch(reason){
    const state=await evaluate(`(()=>{const trigger=document.querySelector('[aria-label="Screen actions"]');return {trigger:{disabled:trigger?.disabled,expanded:trigger?.getAttribute('aria-expanded')},items:Array.from(document.querySelectorAll('[role="menuitem"]')).map(node=>({text:node.textContent,rect:node.getBoundingClientRect().toJSON()}))}})()`);
    await Bun.write(join(evidence,`menu-${cropRequests.filter(row=>row.method==='POST').length}-failure.json`),JSON.stringify({action,state,snapshot:await browser('snapshot','-i')},null,2));throw reason;
  }
  await click(action,'menuitem');await browser('wait','--text',expectFailure?'Screenshot could not load':'Preview this Screen crop');
  if(!expectFailure&&!holdLoading)await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
}
async function capture(label:string,savedScope=""){
  await settleDialog(label);
  const geometry=await evaluate(`(()=>{const rect=node=>node?.getBoundingClientRect().toJSON();const dialog=document.querySelector('.demo-crop-dialog');const source=dialog?.querySelector('.demo-crop-source .crop-stage img'),fit=dialog?.querySelector('.demo-crop-result-fit'),plane=fit?.querySelector('.demo-crop-original-plane');const proposal=document.querySelector('.demo-crop-proposal-viewport');const saved=document.querySelector(${JSON.stringify(savedScope+' .demo-screen-image')});return {pageOverflow:document.documentElement.scrollWidth>innerWidth,source:rect(source),sourcePlane:rect(dialog?.querySelector('.demo-crop-source .demo-crop-overlay-layer')),candidate:rect(fit),candidatePlane:rect(plane),candidateImage:rect(plane?.querySelector('img')),candidateHighlight:rect(plane?.querySelector('.demo-highlight-rectangle')),proposal:rect(proposal),proposalImage:rect(proposal?.querySelector('img')),saved:rect(saved),savedImage:rect(saved?.querySelector('img')),readerGuide:rect(saved?.querySelector('[aria-label^="Follow Guide 1:"] .demo-guide-point')),inert:Array.from(document.querySelectorAll('.demo-crop-overlay-layer')).every(node=>node.inert&&node.getAttribute('aria-hidden')==='true'),active:{tag:document.activeElement?.tagName,text:document.activeElement?.textContent,label:document.activeElement?.getAttribute('aria-label')},labels:dialog?.textContent||document.querySelector('.demo-crop-proposal')?.textContent}})()`);
  await Bun.write(join(evidence,`${label}.json`),JSON.stringify(geometry,null,2));await browser('screenshot',join(evidence,`${label}.png`));return geometry;
}
async function settleDialog(label:string){
  const state=await evaluate(`new Promise(resolve=>{const deadline=performance.now()+10000;let last=null,stable=0;function measure(){const dialog=document.querySelector('.demo-crop-dialog'),body=dialog?.querySelector('.demo-crop-scroll');if(!dialog||!body){resolve({present:false});return;}const d=dialog.getBoundingClientRect().toJSON(),b=body.getBoundingClientRect().toJSON(),next=[d.left,d.top,d.width,d.height,b.left,b.top,b.width,b.height],contained=d.left>=-1/64&&b.left>=-1/64&&d.right<=innerWidth+1/64&&b.right<=innerWidth+1/64;stable=contained&&last&&next.every((value,index)=>Math.abs(value-last[index])<=1/64)?stable+1:0;last=next;if(stable>=3||performance.now()>deadline){resolve({present:true,settled:stable>=3,stable,viewport:{width:innerWidth,height:innerHeight},dialog:d,body:b});return;}requestAnimationFrame(measure);}requestAnimationFrame(measure);})`);
  await Bun.write(join(evidence,`${label}-settled-viewport.json`),JSON.stringify(state,null,2));
  if(state.present){expect(state.settled).toBe(true);for(const rect of [state.dialog,state.body]){expect(rect.left).toBeGreaterThanOrEqual(-1/64);expect(rect.right).toBeLessThanOrEqual(state.viewport.width+1/64);}}
}
async function comparisonCapture(label:string){
  await browser('scroll','up','10000','--selector','.demo-crop-scroll');
  await settleDialog(label);
  const bounds=await evaluate(`(()=>{const body=document.querySelector('.demo-crop-scroll'),source=body.querySelector('.demo-crop-source .crop-stage img'),candidate=body.querySelector('.demo-crop-result-fit'),rect=selector=>body.querySelector(selector).getBoundingClientRect().toJSON();return {scrollTop:body.scrollTop,viewport:{width:innerWidth,height:innerHeight},dialog:document.querySelector('.demo-crop-dialog').getBoundingClientRect().toJSON(),body:body.getBoundingClientRect().toJSON(),source:source.getBoundingClientRect().toJSON(),canvas:rect('.demo-crop-source'),stage:rect('.crop-stage'),overlay:rect('.demo-crop-source .demo-crop-overlay-layer'),candidate:candidate.getBoundingClientRect().toJSON(),natural:{width:source.naturalWidth,height:source.naturalHeight}}})()`);
  // Save the actual bounds before asserting, so a real narrow comparison failure
  // retains useful evidence rather than treating offscreen cards as visible.
  await Bun.write(join(evidence,`${label}-visible-bounds.json`),JSON.stringify(bounds,null,2));
  const frame=await capture(label);
  expect(bounds.scrollTop).toBe(0);expect(bounds.source.top).toBeGreaterThanOrEqual(bounds.body.top);expect(bounds.source.bottom).toBeLessThanOrEqual(bounds.body.bottom);
  expect(bounds.candidate.top).toBeGreaterThanOrEqual(bounds.body.top);expect(bounds.candidate.bottom).toBeLessThanOrEqual(bounds.body.bottom);
  for(const rect of [bounds.dialog,bounds.body]){expect(rect.left).toBeGreaterThanOrEqual(-1/64);expect(rect.right).toBeLessThanOrEqual(bounds.viewport.width+1/64);}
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
type Seed=Awaited<ReturnType<typeof seed>>;
type Pin=Awaited<ReturnType<typeof pin>>;
type Peer=ReturnType<typeof peer>;
const posts=()=>cropRequests.filter(row=>row.method==='POST'),checks=()=>cropRequests.filter(row=>row.method==='GET');
async function openApp(s:Seed){
  profile=await mkdtemp('/tmp/ossie-demo-crop183-recovery-profile-');
  await browser('--profile',profile,'open',server.url.origin+'/__auth');identities=await observeBrowserZoomProfile(profile,evidence,'cropRecovery183');
  await browser('set','viewport','1280','800');await browser('open',`${server.url.origin}/projects/${project}?view=demos&contentId=${s.id}&contentEdit=1`);
  await browser('wait','--text','All changes saved');await browser('wait','--fn','document.querySelector(".demo-screen-image img")?.naturalWidth===800');await evaluate('document.fonts.ready.then(()=>true)');
}
async function observed(s:Seed,live:Peer,run:()=>Promise<void>){
  try {await live.ready();await run();}
  catch(reason){
    const diagnostics:any={error:reason instanceof Error?reason.message:String(reason),cropRequests,publicationRequests,mediaRequests,contentRequests,peer:live.diagnostics()};
    try {diagnostics.sql=await pin(s.id);diagnostics.peerDraft=decodeDraft(Y.encodeStateAsUpdate(live.doc));}catch(failure){diagnostics.sqlFailure=String(failure);}
    try {if(started){diagnostics.snapshot=await browser('snapshot','-i');diagnostics.frame=await capture('failure-current');}}catch(failure){diagnostics.frameFailure=String(failure);}
    await Bun.write(join(evidence,'failure183-recovery.json'),JSON.stringify(diagnostics,null,2));throw reason;
  }finally{live.close();}
}
async function originalBytes(s:Seed){expect(await readFile(s.original)).toEqual(s.bytes);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);}
async function unchanged(s:Seed,state:Pin,live:Peer,postCount:number){
  expect(await pin(s.id)).toEqual(state);expect(decodeDraft(Y.encodeStateAsUpdate(live.doc))).toEqual(state.draft[0].projection);
  expect(nativeFingerprint(Y.encodeStateAsUpdate(live.doc))).toEqual(nativeFingerprint(state.draft[0].encoded_state));
  expect(live.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(posts()).toHaveLength(postCount);await originalBytes(s);
}
async function oneChange(s:Seed,before:Pin,after:Pin,expected:DemoDraft,actor:string,cropActions:number){
  const revision=before.draft[0].revision+1;
  expect(after.content[0]).toMatchObject({revision,generation:1,editor_id:actor});expect(after.draft[0]).toMatchObject({revision,generation:1,projection:expected});
  expect(after.project[0].revision).toBe(before.project[0].revision+1);expect(decodeDraft(after.draft[0].encoded_state)).toEqual(expected);
  expect(nativeFingerprint(after.draft[0].encoded_state)).toEqual(nativeFingerprint(before.draft[0].encoded_state));
  expect(after.operations).toHaveLength(before.operations.length+cropActions);expect(after.history).toHaveLength(before.history.length+1);expect(after.audit).toHaveLength(before.audit.length+1);
  expect(after.history.slice(0,-1)).toEqual(before.history);expect(after.operations.slice(0,before.operations.length)).toEqual(before.operations);
  for(const row of before.audit)expect(after.audit.find((candidate:any)=>candidate.id===row.id)).toEqual(row);
  for(const key of ['media','publications','publicationOperations','links','visits','events'] as const)expect(after[key]).toEqual(before[key]);
  const stable=(row:any,keys:string[])=>Object.fromEntries(Object.entries(row).filter(([key])=>!keys.includes(key)));
  expect(stable(after.content[0],['revision','updated_at','editor_id'])).toEqual(stable(before.content[0],['revision','updated_at','editor_id']));
  expect(stable(after.draft[0],['revision','encoded_state','projection'])).toEqual(stable(before.draft[0],['revision','encoded_state','projection']));expect(stable(after.project[0],['revision','updated_at'])).toEqual(stable(before.project[0],['revision','updated_at']));
  const history=after.history.at(-1)!,audit=after.audit.find((row:any)=>row.id===history.audit_event_id);
  expect(history).toMatchObject({actor_id:actor,generation:1,revision,projection:expected});expect(decodeDraft(history.encoded_state)).toEqual(expected);expect(nativeFingerprint(history.encoded_state)).toEqual(nativeFingerprint(before.draft[0].encoded_state));
  const expectedClaims=[`draft:${s.id}:${s.asset}`,`publication:${s.publicationId}:${s.asset}`,...after.history.map((row:any)=>`history:${row.id}:${s.asset}`)].sort();
  expect(after.claims.map((row:any)=>`${row.reference_kind}:${row.reference_id}:${row.asset_id}`).sort()).toEqual(expectedClaims);
  expect(after.claims).toHaveLength(before.claims.length+1);for(const row of before.claims)expect(after.claims.find((candidate:any)=>candidate.reference_kind===row.reference_kind&&candidate.reference_id===row.reference_id&&candidate.asset_id===row.asset_id)).toEqual(row);
  await originalBytes(s);return {history,audit};
}
async function frames(label:string){
  for(const width of [1280,390]){await browser('set','viewport',String(width),width===390?'844':'800');await browser('scroll','up','10000','--selector','.demo-crop-scroll');const frame=await capture(`${label}-${width}`);expect(frame.pageOverflow).toBe(false);}
}
async function localProposal(s:Seed){
  await openApp(s);await browser('set','viewport','390','844');await openCrop();await fields();await click('Apply crop');
  await browser('wait','--text','Unsaved crop proposal');await assertReturnFocus(true);
  await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
}
async function proposalButtons(){return evaluate(`Object.fromEntries(Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).map(button=>[button.textContent,button.disabled]))`);}
async function savedCrop(s:Seed,before:Pin,after:Pin,post:typeof cropRequests[number]){
  const expected=expectedDraft(s.canonical,literalCrop),beforeScreen=s.canonical.chapters[0]!.screens[0]!,afterScreen=expected.chapters[0]!.screens[0]!;
  const rows=await oneChange(s,before,after,expected,owner.userId,1),operation=after.operations[0];
  const proposal={generation:1,action:'save',screenId:s.screenId,expectedScreenDigest:sha(JSON.stringify(beforeScreen)),crop:literalCrop,expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
  expect(post.body).toEqual(proposal);expect(post.apiStatus).toBe(200);
  expect(operation).toMatchObject({actor_id:owner.userId,project_id:project,content_id:s.id,generation:1,screen_id:s.screenId,action:'save',revision:2,before_digest:proposal.expectedScreenDigest,after_digest:sha(JSON.stringify(afterScreen)),source_operation_id:null,before_screen:beforeScreen,after_screen:afterScreen,proposal_digest:sha(JSON.stringify({contentId:s.id,...proposal}))});
  expect(operation.operation_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);expect(Number(operation.causal_anchor)).toBeGreaterThan(0);
  expect(post.path).toBe(`/api/contents/${s.id}/demo-screen-crop-operations/${operation.operation_id}`);
  expect(post.operation).toMatchObject({operationId:operation.operation_id,action:'save',screenId:s.screenId,beforeDigest:operation.before_digest,afterDigest:operation.after_digest,sourceOperationId:null,generation:1,revision:2,history:{before:beforeScreen,after:afterScreen}});
  expect(rows.audit).toMatchObject({actor_id:owner.userId,target_id:s.id,operation:'content.draft.demo_screen_crop_saved',summary:{kind:'demo',generation:1,revision:2,changes:{screenId:s.screenId,assetId:s.asset,beforeCrop:null,afterCrop:literalCrop}}});
  return {...rows,operation};
}
native('actual App Crop stale peer source retains candidate and fields until explicit current review',async()=>{
  const s=await seed(),member=await fixture.signup('crop183-recovery-member'),invitation=await fixture.invite(owner.client,org);
  expect((await fixture.request(`/api/invitations/${invitation.token}/accept`,member.client,{})).status).toBe(200);
  expect((await request(`/api/projects/${project}/members`,{userId:member.userId})).status).toBe(200);
  expect((await fixture.request('/api/organizations/select',member.client,{organizationId:org})).status).toBe(200);
  const before=await pin(s.id),live=peer(s.id,member.client),expected=structuredClone(s.canonical),title='Source title from distinct Member';expected.chapters[0]!.screens[0]!.title=title;
  await observed(s,live,async()=>{
    await openApp(s);await openCrop();await fields();await browser('find','label','Left (%)','fill','25.0');
    const frozen=await evaluate(`({selection:document.querySelector('.crop-selection').getAttribute('style'),left:document.getElementById('demo-crop-x').value})`);
    live.doc.transact(()=>editDraftLabel(live.doc,{type:'screen',id:s.screenId,field:'title'},title,{}),'distinct-member-title');
    await until(async()=>(await pin(s.id)).draft[0].revision===2,'one Member ordinary revision');await live.ready();await browser('wait','--text','Screen changed during review');
    const changed=await pin(s.id),{history,audit}=await oneChange(s,before,changed,expected,member.userId,0);
    expect(audit).toMatchObject({actor_id:member.userId,target_id:s.id,operation:'content.draft.edited',summary:{kind:'demo',generation:1,revision:2,changes:{title:false,summary:false,sectionLabels:0,headerLabels:0,stepLabels:0,chapterLabels:0,screenLabels:1,guideLabels:0,guidePositions:0,bodies:0,addedText:[],removedText:[]}}});
    expect(await evaluate(`({selection:document.querySelector('.crop-selection').getAttribute('style'),left:document.getElementById('demo-crop-x').value})`)).toEqual(frozen);
    expect(await evaluate(`Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Apply crop')`)).toBe(false);await frames('stale-retained');await unchanged(s,changed,live,0);
    await click('Review current Screen');await browser('wait','--text',title);await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
    expect(await evaluate(`document.getElementById('demo-crop-x').value`)).toBe('25.0');expect(await evaluate(`document.querySelector('.crop-selection').getAttribute('style')`)).toBe(frozen.selection);
    expect(await evaluate(`Array.from(document.querySelectorAll('.demo-crop-footer button')).find(button=>button.textContent==='Apply crop').disabled`)).toBe(true);
    await click('Update candidate');for(const width of [1280,390]){await browser('set','viewport',String(width),width===390?'844':'800');const frame=await comparisonCapture(`fresh-review-${width}`);assertViewport(frame.candidate,frame.candidateImage,literalCrop);}
    await click('Apply crop');await browser('wait','--text','Unsaved crop proposal');await assertReturnFocus(true);await unchanged(s,changed,live,0);
    await click('Discard proposal');await assertReturnFocus();await unchanged(s,changed,live,0);
    await Bun.write(join(evidence,'proof183-stale-peer.json'),JSON.stringify({declaredOrdinaryActions:1,cropActions:0,actor:member.userId,revision:2,history,audit,frozen,cropRequests,peer:live.diagnostics(),scope:'Actual distinct Member WS title change, retained private candidate/numeric fields, explicit fresh review and local Apply/Discard; no native Crop Save or public reading'},null,2));
  });
},120_000);
native('actual App Crop lost response after real Save recovers by same UUID GET without resending',async()=>{
  const s=await seed(),before=await pin(s.id),live=peer(s.id);
  await observed(s,live,async()=>{
    await localProposal(s);await unchanged(s,before,live,0);gate='after';await click('Save crop');
    await browser('wait','--text','Screenshot Crop unverified');await browser('wait','--text','Check Crop outcome');
    expect(posts()).toHaveLength(1);expect(checks()).toHaveLength(0);
    const post=posts()[0]!;expect(post).toMatchObject({status:503,apiStatus:200,gate:'after'});
    expect(await proposalButtons()).toEqual({'Save crop':true,'Edit proposal':true,'Discard proposal':true});
    const committed=await pin(s.id),saved=await savedCrop(s,before,committed,post);await live.ready();await unchanged(s,committed,live,1);
    const unknown=await capture('committed-unconfirmed-390');expect(unknown.pageOverflow).toBe(false);
    await click('Check Crop outcome');await browser('wait','--fn',`!document.querySelector('.demo-crop-proposal')`);
    expect(checks()).toHaveLength(1);expect(checks()[0]).toMatchObject({method:'GET',path:post.path+'?generation=1',status:200,apiStatus:200,gate:'pass',body:null,operation:post.operation});
    await unchanged(s,committed,live,1);const recovered=await capture('committed-confirmed-390');assertViewport(recovered.saved,recovered.savedImage,literalCrop);expect(recovered.pageOverflow).toBe(false);
    await Bun.write(join(evidence,'proof183-lost-response-committed.json'),JSON.stringify({actualCropActions:1,transport:'Injected503 after realAPI200/SQLcommit, not an actual network outage',saved,cropRequests,peer:live.diagnostics(),immutablePublicationUnchanged:true},null,2));
  });
},120_000);
native('actual App Crop confirmed absence retains candidate and requires fresh review before new UUID Save',async()=>{
  const s=await seed(),before=await pin(s.id),live=peer(s.id);
  await observed(s,live,async()=>{
    await localProposal(s);await unchanged(s,before,live,0);gate='before';await click('Save crop');
    await browser('wait','--text','Screenshot Crop unverified');await browser('wait','--text','Check Crop outcome');
    expect(posts()).toHaveLength(1);expect(checks()).toHaveLength(0);const absent=posts()[0]!;
    expect(absent).toMatchObject({status:503,apiStatus:null,gate:'before',operation:null});await unchanged(s,before,live,1);
    expect(await proposalButtons()).toEqual({'Save crop':true,'Edit proposal':true,'Discard proposal':true});
    await click('Check Crop outcome');await browser('wait','--text','A fresh Screen review is required before another explicit crop.');
    expect(checks()).toHaveLength(1);expect(checks()[0]).toMatchObject({method:'GET',path:absent.path+'?generation=1',status:200,apiStatus:200,gate:'pass',body:null,operation:null});
    expect(await proposalButtons()).toEqual({'Save crop':true,'Review current Screen':false,'Edit proposal':false,'Discard proposal':false});await unchanged(s,before,live,1);
    const retained=await capture('confirmed-absence-retained-390');assertViewport(retained.proposal,retained.proposalImage,literalCrop);expect(retained.pageOverflow).toBe(false);
    await click('Review current Screen');await browser('wait','--text','Preview this Screen crop');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
    expect(await evaluate(`['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value)`)).toEqual(['25','25','50','40']);
    expect(await evaluate(`document.querySelector('.crop-selection').getAttribute('style')`)).toBe('left: 25%; top: 25%; width: 50%; height: 40%;');
    expect(await evaluate(`Array.from(document.querySelectorAll('.demo-crop-footer button')).find(button=>button.textContent==='Apply crop').disabled`)).toBe(false);
    expect(await evaluate(`!document.querySelector('.demo-crop-proposal')&&!Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Save crop')`)).toBe(true);
    await unchanged(s,before,live,1);await click('Apply crop');await browser('wait','--text','Unsaved crop proposal');await assertReturnFocus(true);
    await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
    await unchanged(s,before,live,1);await click('Save crop');await browser('wait','--fn',`!document.querySelector('.demo-crop-proposal')`);
    expect(posts()).toHaveLength(2);expect(checks()).toHaveLength(1);const savedPost=posts()[1]!;
    expect(savedPost).toMatchObject({status:200,apiStatus:200,gate:'pass'});expect(savedPost.path).not.toBe(absent.path);
    const committed=await pin(s.id),saved=await savedCrop(s,before,committed,savedPost);await live.ready();await unchanged(s,committed,live,2);
    const old=await request(absent.path+'?generation=1');expect(old.status).toBe(200);expect(old.data.operation).toBeNull();expect(checks()).toHaveLength(2);
    await unchanged(s,committed,live,2);
    await Bun.write(join(evidence,'proof183-lost-response-absent.json'),JSON.stringify({actualCropActions:1,transport:'Injected503 before API handler, followed by realGETabsence and new explicitSave',absentUuid:absent.path.split('/').at(-1),saved,cropRequests,peer:live.diagnostics(),immutablePublicationUnchanged:true},null,2));
  });
},120_000);
native('actual App Crop real protected original failure retains nonempty candidate and Retry recovers without saving',async()=>{
  const s=await seed(),initial=await pin(s.id),operationId=crypto.randomUUID(),screen=s.canonical.chapters[0]!.screens[0]!;
  const live=peer(s.id);
  await observed(s,live,async()=>{
  // API setup creates an existing saved crop after the earlier uncropped immutable
  // Publication. This is not native authoring evidence for this failure case.
  const proposal={generation:1,action:'save',screenId:s.screenId,expectedScreenDigest:sha(JSON.stringify(screen)),crop:literalCrop,expectedRevision:1,sourceOperationId:null,expectedOperationId:null};
  const response=await request(`/api/contents/${s.id}/demo-screen-crop-operations/${operationId}`,proposal);
  await Bun.write(join(evidence,'api-setup-crop.json'),JSON.stringify({response,pins:await pin(s.id),peer:live.diagnostics()},null,2));expect(response.status).toBe(200);
  const baseline=await pin(s.id),expected=expectedDraft(s.canonical,literalCrop),setup=await oneChange(s,initial,baseline,expected,owner.userId,1);
  expect(baseline.operations[0]).toMatchObject({operation_id:operationId,action:'save',actor_id:owner.userId,revision:2,before_digest:proposal.expectedScreenDigest,after_digest:sha(JSON.stringify(expected.chapters[0]!.screens[0]!)),source_operation_id:null,proposal_digest:sha(JSON.stringify({contentId:s.id,...proposal}))});
  expect(posts()).toHaveLength(1);expect(baseline.claims).toHaveLength(4);
    await openApp(s);const firstMedia=mediaRequests.length;
    await rename(s.original,`${s.original}.held-crop183`);heldOriginal={original:s.original,backup:`${s.original}.held-crop183`};
    try {
      await openCrop(false,true);
      await until(()=>mediaRequests.slice(firstMedia).some(row=>row.path.startsWith(`/api/projects/${project}/media/${s.asset}/original`)&&row.status===503),'real original 503');
      const failed=mediaRequests.slice(firstMedia).find(row=>row.path.startsWith(`/api/projects/${project}/media/${s.asset}/original`)&&row.status===503)!;
      expect(failed.cache).toBe('no-store');await until(()=>contentRequests.some(row=>row.path===`/api/contents/${s.id}`&&row.status===200&&row.sequence>failed.sequence),'current authority survives original failure');
      const retained=await evaluate(`({fields:['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value),selection:document.querySelector('.crop-selection').getAttribute('style'),src:document.querySelector('.demo-crop-source img').getAttribute('src'),natural:document.querySelector('.demo-crop-source img').naturalWidth,apply:Array.from(document.querySelectorAll('.demo-crop-footer button')).find(button=>button.textContent==='Apply crop').disabled,ready:Array.from(document.querySelectorAll('.demo-crop-local-actions button')).find(button=>button.textContent==='Choose central crop').disabled})`);
      expect(retained.fields).toEqual(['25','25','50','40']);expect(retained.natural).toBe(0);expect(retained.apply).toBe(true);expect(retained.ready).toBe(true);
      expect(retained.src).toBe(`/api/projects/${project}/media/${s.asset}/original?cropRetry=0`);
      for(const width of [1280,390]){
        await browser('set','viewport',String(width),width===390?'844':'800');await browser('scroll','up','10000','--selector','.demo-crop-scroll');await settleDialog(`failed-original-${width}`);
        const retry=await evaluate(`(()=>{const button=document.querySelector('.demo-crop-source-frame .demo-crop-image-status button'),rect=selector=>document.querySelector(selector).getBoundingClientRect().toJSON();return {button:button.getBoundingClientRect().toJSON(),disabled:button.disabled,status:rect('.demo-crop-source-frame .demo-crop-image-status'),frame:rect('.demo-crop-source-frame'),body:rect('.demo-crop-scroll')}})()`);
        await Bun.write(join(evidence,`failed-original-${width}-retry.json`),JSON.stringify({retained,retry,failed,mediaRequests,contentRequests},null,2));await capture(`failed-original-${width}`);
        expect(retry.disabled).toBe(false);expect(retry.button.width).toBeGreaterThanOrEqual(44);expect(retry.button.height).toBeGreaterThanOrEqual(44);
        for(const clip of [retry.status,retry.frame,retry.body]){expect(retry.button.left).toBeGreaterThanOrEqual(clip.left);expect(retry.button.right).toBeLessThanOrEqual(clip.right);expect(retry.button.top).toBeGreaterThanOrEqual(clip.top);expect(retry.button.bottom).toBeLessThanOrEqual(clip.bottom);}
        expect(await pin(s.id)).toEqual(baseline);expect(posts()).toHaveLength(1);expect(await readFile(s.thumbnail)).toEqual(s.thumbnailBytes);
      }
      await rename(heldOriginal.backup,heldOriginal.original);heldOriginal=null;await originalBytes(s);
      const retryStart=mediaRequests.length;await click('Retry image');await browser('wait','--text','Preview this Screen crop');
      await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
      const loaded=await evaluate(`({fields:['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value),selection:document.querySelector('.crop-selection').getAttribute('style'),images:Array.from(document.querySelectorAll('.demo-crop-dialog img')).map(image=>({src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight}))})`);
      expect(loaded.fields).toEqual(retained.fields);expect(loaded.selection).toBe(retained.selection);expect(loaded.images).toEqual([{src:retained.src,width:800,height:600},{src:retained.src,width:800,height:600}]);
      expect(mediaRequests.slice(retryStart).some(row=>row.path===retained.src&&row.status===200&&row.cache==='no-store')).toBe(true);await unchanged(s,baseline,live,1);
      for(const width of [1280,390]){await browser('set','viewport',String(width),width===390?'844':'800');const frame=await comparisonCapture(`retry-recovered-${width}`);assertViewport(frame.candidate,frame.candidateImage,literalCrop);}
      await browser('find','label','Left (%)','fill','20');await click('Update candidate');await click('Apply crop');await browser('wait','--text','Unsaved crop proposal');await assertReturnFocus(true);await unchanged(s,baseline,live,1);
      await click('Discard proposal');await assertReturnFocus();await unchanged(s,baseline,live,1);
      await Bun.write(join(evidence,'proof183-original-retry.json'),JSON.stringify({setupApiCropActions:1,nativeCropActions:0,baselineRevision:2,setup,retained,loaded,failed,mediaRequests,contentRequests,cropRequests,peer:live.diagnostics(),scope:'Actual protected original missing-file503 then exactbytes restored, native Retry sameoriginal800x600, nonemptycandidate/fields retained and localApplyDiscard; no release/public reading'},null,2));
    } finally {if(heldOriginal){await rename(heldOriginal.backup,heldOriginal.original);heldOriginal=null;}await originalBytes(s);}
  });
},120_000);

native('actual App Crop Cancel retires held original read and proposal guard requires Discard before accepted route',async()=>{
  const s=await seed(),before=await pin(s.id),live=peer(s.id);
  await observed(s,live,async()=>{
    await openApp(s);const accepted=await evaluate('location.href');
    let release!:()=>void;
    const hold:OriginalReadHold={path:`/api/projects/${project}/media/${s.asset}/original?cropRetry=0`,wait:new Promise<void>(resolve=>{release=resolve;}),release:()=>release(),response:null};
    originalReadHold=hold;
    try {
      await openCrop(false,false,true);await until(()=>hold.response!==null,'protected original response held');
      expect(hold.response).toEqual({path:hold.path,status:200,cache:'no-store'});
      const pending=await evaluate(`(()=>{window.__retiredCropDialog=document.querySelector('.demo-crop-dialog');return {fields:['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value),ready:Array.from(document.querySelectorAll('.demo-crop-local-actions button')).find(button=>button.textContent==='Choose central crop').disabled,src:document.querySelector('.demo-crop-source img').getAttribute('src'),natural:document.querySelector('.demo-crop-source img').naturalWidth}})()`);
      expect(pending.fields).toEqual(['0','0','100','100']);expect(pending.ready).toBe(true);expect(pending.src).toBe(hold.path);expect(pending.natural).toBe(0);
      await capture('retired-original-pending-1280');await unchanged(s,before,live,0);
      await click('Cancel');await browser('wait','--fn',`!document.querySelector('.demo-crop-dialog')`);const cancelFocus=await assertReturnFocus();
      await openCrop(false,false,true);
      expect(await evaluate(`!window.__retiredCropDialog.isConnected&&window.__retiredCropDialog!==document.querySelector('.demo-crop-dialog')`)).toBe(true);
      hold.release();await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-local-actions button')).some(button=>button.textContent==='Choose central crop'&&!button.disabled)`);
      const reopened=await evaluate(`({fields:['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value),images:Array.from(document.querySelectorAll('.demo-crop-dialog img')).map(image=>({src:image.getAttribute('src'),width:image.naturalWidth,height:image.naturalHeight})),failure:document.body.textContent.includes('Screenshot could not load')})`);
      expect(reopened.fields).toEqual(pending.fields);expect(reopened.images).toEqual([{src:hold.path,width:800,height:600},{src:hold.path,width:800,height:600}]);expect(reopened.failure).toBe(false);
      await comparisonCapture('retired-original-new-owner-1280');await unchanged(s,before,live,0);
      await browser('set','viewport','390','844');await fields();await click('Apply crop');await browser('wait','--text','Unsaved crop proposal');await assertReturnFocus(true);
      await browser('wait','--fn',`Array.from(document.querySelectorAll('.demo-crop-proposal-actions button')).some(button=>button.textContent==='Save crop'&&!button.disabled)`);
      const proposal=await capture('route-guard-proposal-390');assertViewport(proposal.proposal,proposal.proposalImage,literalCrop);await unchanged(s,before,live,0);
      await click('Overview');await browser('wait','--text','Your changes are not confirmed. Correct incomplete labels and reconnect before leaving.');
      expect(await evaluate('location.href')).toBe(accepted);expect(await proposalButtons()).toEqual({'Save crop':false,'Edit proposal':false,'Discard proposal':false});
      const guarded=await capture('route-guard-denied-390');assertViewport(guarded.proposal,guarded.proposalImage,literalCrop);await unchanged(s,before,live,0);
      const discardRef=(await browser('snapshot','-i')).split('\n').find(row=>row.includes('button "Discard proposal"'))?.match(/ref=(e\d+)/)?.[1];
      if(!discardRef)throw Error('Native Discard proposal absent');await browser('focus','@'+discardRef);
      const discardAction=await evaluate(`(()=>{const node=document.activeElement,footer=document.querySelector('.workspace-compact-bottom');return {text:node.textContent,rect:node.getBoundingClientRect().toJSON(),bottom:footer&&getComputedStyle(footer).position==='fixed'?Math.min(innerHeight,footer.getBoundingClientRect().top):innerHeight}})()`);
      await Bun.write(join(evidence,'route-discard-action-390.json'),JSON.stringify(discardAction,null,2));
      expect(discardAction.text).toBe('Discard proposal');expect(discardAction.rect.width).toBeGreaterThanOrEqual(44);expect(discardAction.rect.height).toBeGreaterThanOrEqual(44);expect(discardAction.rect.left).toBeGreaterThanOrEqual(0);expect(discardAction.rect.right).toBeLessThanOrEqual(390);expect(discardAction.rect.top).toBeGreaterThanOrEqual(0);expect(discardAction.rect.bottom).toBeLessThanOrEqual(discardAction.bottom);
      await browser('press','Enter');await browser('wait','--fn',`!document.querySelector('.demo-crop-proposal')`);const discardFocus=await assertReturnFocus();
      await click('Overview');await browser('wait','--fn',`location.pathname==='/'&&new URLSearchParams(location.search).get('tab')==='home'&&!document.querySelector('.demo-crop-proposal')&&!document.querySelector('.demo-draft-editor')`);
      const overview=await evaluate('location.href');await unchanged(s,before,live,0);
      await browser('back');await browser('wait','--fn',`location.href===${JSON.stringify(accepted)}&&!!document.querySelector('.demo-screen-image img')&&document.querySelector('.demo-screen-image img').naturalWidth===800`);await browser('wait','--text','All changes saved');
      await openCrop();const returned=await evaluate(`({fields:['x','y','width','height'].map(key=>document.getElementById('demo-crop-'+key).value),proposal:!!document.querySelector('.demo-crop-proposal'),retiredDisconnected:!window.__retiredCropDialog.isConnected})`);
      expect(returned).toEqual({fields:['0','0','100','100'],proposal:false,retiredDisconnected:true});await comparisonCapture('accepted-route-new-owner-390');await unchanged(s,before,live,0);
      await click('Cancel');await browser('wait','--fn',`!document.querySelector('.demo-crop-dialog')`);await assertReturnFocus();await unchanged(s,before,live,0);
      await Bun.write(join(evidence,'proof183-owner-retirement.json'),JSON.stringify({actualCropActions:0,declaredOrdinaryActions:0,transport:'Real protected original API200/no-store held until after native Cancel and reopening; not an outage',heldResponse:hold.response,pending,reopened,cancelFocus,discardAction,discardFocus,accepted,overview,returned,cropRequests,mediaRequests,peer:live.diagnostics(),scope:'Actual Cancel disposes old read owner; local proposal blocks native Overview; explicit Discard permits accepted Overview and native Back opens a fresh owner. No forced navigation, actor or generation replacement.'},null,2));
    }finally{hold.release();originalReadHold=null;}
  });
},120_000);

native('actual App cropped Guide Fix and actor Undo Redo lead to Publish and immutable private reading',async()=>{
  const s=await seed({x:.2,y:.3}),initial=await pin(s.id),live=peer(s.id),crop={x:.4,y:.4,width:.5,height:.5};
  await observed(s,live,async()=>{
    // Qualified API setup: the earlier Publication/Link retain the uncropped
    // source. Native authoring below changes only the Guide, then publishes.
    const setupProposal={generation:1,action:'save',screenId:s.screenId,expectedScreenDigest:sha(JSON.stringify(s.canonical.chapters[0]!.screens[0]!)),crop,expectedRevision:1,sourceOperationId:null,expectedOperationId:null},setupUuid=crypto.randomUUID();
    const setupResponse=await request(`/api/contents/${s.id}/demo-screen-crop-operations/${setupUuid}`,setupProposal);expect(setupResponse.status).toBe(200);
    const baseline=await pin(s.id),original=expectedDraft(s.canonical,crop);await oneChange(s,initial,baseline,original,owner.userId,1);
    expect(baseline.operations[0]).toMatchObject({operation_id:setupUuid,actor_id:owner.userId,revision:2,action:'save',before_screen:s.canonical.chapters[0]!.screens[0],after_screen:original.chapters[0]!.screens[0],source_operation_id:null,proposal_digest:sha(JSON.stringify({contentId:s.id,...setupProposal}))});
    const initialReadiness=demoPublicationReadiness(original),firstGuide=original.chapters[0]!.screens[0]!.overlays[0]!;
    expect(initialReadiness.issues).toEqual([{code:'guide-outside-crop',location:{field:'point',chapterId:original.chapters[0]!.id,screenId:s.screenId,overlayId:firstGuide.id}}]);
    const repaired=structuredClone(original),guide=repaired.chapters[0]!.screens[0]!.overlays[0]!;if(guide.type!=='guide')throw Error('Expected first Guide');guide.point={x:.6,y:.7};
    expect(demoPublicationReadiness(repaired).ready).toBe(true);expect(demoPublicationReadiness(repaired).issues).toEqual([]);
    await openApp(s);
    const repairPins=new Map<number,Pin>();
    const repairPin=async()=>{const value=await pin(s.id);repairPins.set(value.draft[0].revision,value);return {...value,references:value.claims,original:await readFile(s.original)};};
    const closeDetails=async()=>{
      if(await evaluate(`Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Done editing')`)){
        await browser('wait','--fn',`Array.from(document.querySelectorAll('[data-slot=dialog-content]')).every(dialog=>dialog.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running'))`);
        await click('Done editing');await browser('wait','--fn',`!document.querySelector('[role=dialog]')`);
      }
    };
    await croppedGuideRepairJourney({id:s.id,actorId:owner.userId,session,pin:repairPin,browser,evaluate,click,
      fill:(label,value)=>browser('find','label',label,'fill',value).then(()=>{}),closeDetails,
      waitRevision:async(id,revision)=>until(async()=>(await pin(id)).draft[0].revision===revision,'Guide revision'),request,
      openScreen:async(id,width)=>{
        await browser('set','viewport',String(width),width===1280?'800':'844');await browser('open',`${server.url.origin}/projects/${project}?view=demos&contentId=${id}&contentEdit=1`);await browser('wait','--text','All changes saved');
        if(width<700)await click('Choose Chapter & Screen');const scope=width<700?'[role=dialog]':'.demo-outline';
        const ref=(await browser('snapshot','-i','-s',scope)).split('\n').find(row=>row.includes('button "Screen '))?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error('Native captured Screen unavailable');
        await browser('click','@'+ref);await closeDetails();await browser('wait','--fn',`document.querySelector('.demo-screen-image img')?.naturalWidth===800`);
      },
    });
    for(const [revision,expected] of [[3,repaired],[4,original],[5,repaired]] as const){const previous=repairPins.get(revision-1)!,value=repairPins.get(revision)!;await oneChange(s,previous,value,expected,owner.userId,0);expect(value.operations).toEqual(baseline.operations);expect(baseline.watermarks).toHaveLength(1);expect(value.watermarks.map(({sequence,...scope}:any)=>scope)).toEqual(baseline.watermarks.map(({sequence,...scope}:any)=>scope));expect(BigInt(value.watermarks[0].sequence)).toBeGreaterThan(BigInt(previous.watermarks[0].sequence));}
    const redone=await pin(s.id);await live.ready();await unchanged(s,redone,live,1);expect(redone.draft[0].revision).toBe(5);
    await browser('scroll','up','10000');await click('Review & publish');await browser('wait','--text','Ready to publish your Demo');
    await browser('wait','--fn',`Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent==='Publish Demo'&&!button.disabled)`);
    const review=publicationRequests.filter(row=>row.path.endsWith('/publication-review')).at(-1)!;
    expect(review.status).toBe(200);expect(review.data).toMatchObject({draft:repaired,source:{generation:1,revision:5,draftDigest:sha(JSON.stringify(repaired))},readiness:{ready:true,issues:[]},canPublish:true});await unchanged(s,redone,live,1);
    const beforePublishPosts=publicationRequests.filter(row=>row.method==='POST').length;await click('Publish Demo');await browser('wait','--text','Demo published');
    const publishPosts=publicationRequests.filter(row=>row.method==='POST');expect(publishPosts).toHaveLength(beforePublishPosts+1);const post=publishPosts.at(-1)!;
    const proposal={generation:1,revision:5,draftDigest:sha(JSON.stringify(repaired))};expect(post.status).toBe(200);expect(post.body).toEqual(proposal);
    const confirmed=await pin(s.id),publication=confirmed.publications.find((row:any)=>!redone.publications.some((old:any)=>old.id===row.id))!,receipt=confirmed.publicationOperations.find((row:any)=>row.publication_id===publication.id)!;
    expect(confirmed.publications).toHaveLength(redone.publications.length+1);expect(confirmed.publicationOperations).toHaveLength(redone.publicationOperations.length+1);expect(confirmed.audit).toHaveLength(redone.audit.length+1);expect(confirmed.claims).toHaveLength(redone.claims.length+1);
    for(const key of ['content','draft','history','operations','watermarks','media','links','visits','events'] as const)expect(confirmed[key]).toEqual(redone[key]);
    for(const key of ['publications','publicationOperations','audit','claims'] as const)for(const row of redone[key])expect(confirmed[key]).toContainEqual(row);
    const {revision:oldProjectRevision,updated_at:oldProjectUpdated,...oldProject}=redone.project[0],{revision:newProjectRevision,updated_at:newProjectUpdated,...newProject}=confirmed.project[0];expect(newProjectRevision).toBe(oldProjectRevision+1);expect(newProject).toEqual(oldProject);
    const sourceHistory=redone.history.at(-1)!,counts={chapter_count:1,screen_count:1,overlay_count:11,media_count:1};
    expect(publication).toMatchObject({project_id:project,content_id:s.id,source_history_id:sourceHistory.id,source_generation:1,source_revision:5,draft_digest:proposal.draftDigest,canonical_text:JSON.stringify(repaired),publisher_id:owner.userId,...counts});
    expect(sha(publication.canonical_text)).toBe(publication.draft_digest);expect(receipt).toMatchObject({actor_id:owner.userId,content_id:s.id,project_id:project,publication_id:publication.id,operation_id:post.data.operation.operationId,proposal_digest:sha(JSON.stringify({contentId:s.id,...proposal}))});expect(receipt.operation_id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);expect(post.path).toBe(`/api/contents/${s.id}/publication-operations/${receipt.operation_id}`);
    expect(confirmed.audit.find((row:any)=>row.id===publication.audit_event_id)).toMatchObject({actor_id:owner.userId,target_id:s.id,operation:'content.demo.published',summary:{generation:1,revision:5,chapterCount:1,screenCount:1,overlayCount:11,mediaCount:1}});
    expect(confirmed.claims.filter((row:any)=>!redone.claims.some((old:any)=>old.reference_kind===row.reference_kind&&old.reference_id===row.reference_id&&old.asset_id===row.asset_id))).toEqual([expect.objectContaining({reference_kind:'publication',reference_id:publication.id,asset_id:s.asset,project_id:project})]);await originalBytes(s);await unchanged(s,confirmed,live,1);
    await click('Read published copy');await browser('wait','--text','Private published copy');await browser('wait','--fn',`document.querySelector('.private-demo-reader-player .demo-screen-image img')?.naturalWidth===800`);
    const detail=publicationRequests.filter(row=>row.path===`/api/contents/${s.id}/publications/${publication.id}`).at(-1)!;expect(detail.status).toBe(200);expect(detail.data).toEqual({publication:post.data.operation.publication,draft:repaired});
    for(const width of [1280,390]){await browser('set','viewport',String(width),width===390?'844':'800');await evaluate('document.fonts.ready.then(()=>true)');const settled=await evaluate(`new Promise(resolve=>{const deadline=performance.now()+10000;let last=null,stable=0;function tick(){const viewport=document.querySelector('.private-demo-reader-player .demo-screen-image'),image=viewport?.querySelector('img');if(!viewport||!image){resolve({settled:false});return;}const v=viewport.getBoundingClientRect(),i=image.getBoundingClientRect(),next=[v.left,v.top,v.width,v.height,i.left,i.top,i.width,i.height],animated=document.getAnimations().some(a=>a.effect?.getComputedTiming().iterations!==Infinity&&(a.playState==='running'||a.pending));stable=!animated&&last&&next.every((value,index)=>Math.abs(value-last[index])<=1/64)?stable+1:0;last=next;if(stable>=3||performance.now()>deadline){resolve({settled:stable>=3,viewport:v.toJSON(),image:i.toJSON()});return;}requestAnimationFrame(tick);}requestAnimationFrame(tick);})`);await Bun.write(join(evidence,`guide-repaired-published-${width}-settled.json`),JSON.stringify(settled,null,2));expect(settled.settled).toBe(true);const frame=await capture(`guide-repaired-published-${width}`,'.private-demo-reader-player');expect(frame.pageOverflow).toBe(false);assertViewport(frame.saved,frame.savedImage,crop);expect(frame.readerGuide).toBeTruthy();expect(Math.abs(frame.readerGuide.left+frame.readerGuide.width/2-(frame.saved.left+.4*frame.saved.width))).toBeLessThanOrEqual(1/32);expect(Math.abs(frame.readerGuide.top+frame.readerGuide.height/2-(frame.saved.top+.6*frame.saved.height))).toBeLessThanOrEqual(1/32);expect(confirmed.visits).toEqual(initial.visits);expect(confirmed.events).toEqual(initial.events);await unchanged(s,confirmed,live,1);}
    await Bun.write(join(evidence,'proof183-guide-publish.json'),JSON.stringify({setupApiCropActions:1,nativeGuideActions:3,nativePublicationActions:1,sourceRevision:5,setupResponse,review,publication,receipt,detail,publicationRequests,cropRequests,helperEvidencePrefix:`/tmp/${session}-publication165`,scope:'Actual App Fix Guide position60/70 with actor Undo/Redo, actual reviewed Publish and immutable private reading; initial Crop was qualified API setup, no public Link creation or public analytics'},null,2));
  });
},120_000);
