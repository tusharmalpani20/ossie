import {afterAll,beforeAll,expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {lstat,mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import {HocuspocusProviderWebsocket} from '@hocuspocus/provider';
import {buildCaptureDraft,createDemoCta,createDemoHighlight,createDemoTextNote,createId,decodeDraft} from '@ossie/shared';
import {LocalAwarenessProvider} from '../src/local-awareness-provider';
import {createContent} from './content-store';
import {createHttpFixture} from './http-test-fixture';
import {createCollaboration} from './collaboration';
import {createApi} from './api';
import type {Session} from './core';
import {runFreshSourceProcess} from './fresh-source-process';
import {observeBrowserZoomProfile,retireBrowserZoomProfile,type BrowserProcessIdentity} from './browser-zoom-fixture';
import {demoCropReviewHarness} from './demo-crop-review-harness';

// Production hook/controller/Dialog and authenticated original delivery in a
// controlled host. No App Crop entry, save, player or generation mutation.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
const session=`ossie-demo-crop181-${crypto.randomUUID().slice(0,8)}`;
let root:string,evidence:string,profile:string,started=false,identities:BrowserProcessIdentity[]=[];
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let owner:Awaited<ReturnType<typeof fixture.signup>>,org:string,project:string,contentId:string,screenId:string,asset:string;
let receipt:unknown,bundle:string,css:string,originalPath:string,thumbnailPath:string,bytes:Buffer<ArrayBuffer>,thumbnailBytes:Buffer<ArrayBuffer>;
let failOriginal=0,held:{entered:boolean;release:()=>void;promise:Promise<void>}|null=null;
const requests:Array<{path:string;method:string;status:number;controlled?:string}>=[];
async function browser(...args:string[]){started=true;const result=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:process.cwd(),env:{PATH:Bun.env.PATH!},deadlineMs:30_000,maxBytes:2*1024*1024});if(result.exit)throw Error(`Crop181 ${args[0]}: ${result.stderr||result.stdout}`);return result.stdout;}
async function evaluate(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function request(path:string,body?:object){const response=await fetch(server.url.origin+path,{method:body?'POST':'GET',headers:{cookie:owner.client.cookie,...(body?{origin:server.url.origin,'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,data:await response.json()};}
async function until(check:()=>boolean|Promise<boolean>,label:string){const deadline=Date.now()+7000;while(!await check()){if(Date.now()>deadline)throw Error(`Timed out: ${label}`);await Bun.sleep(15);}}
async function outcomes(){return evaluate(`JSON.parse(document.getElementById('review-outcomes').textContent)`);}
async function pin(){return {
 content:await fixture.db`SELECT * FROM contents WHERE id=${contentId}`,draft:await fixture.db`SELECT * FROM content_drafts WHERE content_id=${contentId}`,
 project:await fixture.db`SELECT * FROM projects WHERE id=${project}`,history:await fixture.db`SELECT * FROM content_history WHERE content_id=${contentId} ORDER BY revision`,
 audit:await fixture.db`SELECT * FROM audit_events WHERE target_id IN (${contentId},${project}) ORDER BY id`,
 media:await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,references:await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
 crops:await fixture.db`SELECT * FROM demo_screen_crop_operations WHERE content_id=${contentId} ORDER BY operation_id`,
 publications:await fixture.db`SELECT * FROM demo_publications WHERE content_id=${contentId} ORDER BY id`,links:await fixture.db`SELECT * FROM demo_links WHERE content_id=${contentId} ORDER BY id`,
 visits:await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${contentId} ORDER BY id`,events:await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${contentId} ORDER BY id`
};}
beforeAll(async()=>{
 if(!enabled)return;const database=new URL(Bun.env.DATABASE_URL??'');if(database.hostname!=='127.0.0.1'||database.port!=='5432'||database.pathname!=='/ossie_rebuild'||database.search||database.hash)throw Error('Use only authorized local acceptance database');
 root=await mkdtemp('/tmp/ossie-demo-crop181-storage-');evidence=await mkdtemp('/tmp/ossie-demo-crop181-evidence-');profile=await mkdtemp('/tmp/ossie-demo-crop181-profile-');
 fixture=createHttpFixture({storageRoot:root},{schemaPrefix:'ossie_demo_crop181'});await fixture.setup();owner=await fixture.signup('crop181-author');org=await fixture.organization(owner.client,'crop181-organization');
 project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Crop181 Project',slug:'crop181-project'})).data.project.id;
 const repo=resolve('.'),entry=join(root,'crop-review.ts');await Bun.write(entry,demoCropReviewHarness(repo));
 const built=await Bun.build({entrypoints:[entry],target:'browser',define:{'process.env.NODE_ENV':'"development"'}});if(!built.success)throw new AggregateError(built.logs,'Crop review harness build failed');
 bundle=await built.outputs.find(output=>output.path.endsWith('.js'))!.text();
 const portalCss=[...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0];if(!portalCss)throw Error('Build Portal before Crop acceptance');
 css=await readFile(portalCss,'utf8');for(const output of built.outputs.filter(output=>output.path.endsWith('.css')))css+='\n'+await output.text();
 let api:ReturnType<typeof createApi>;const websocket={open:(...args:any[])=>(service.adapter.websocket.open as any)(...args),message:(...args:any[])=>(service.adapter.websocket.message as any)(...args),close:(...args:any[])=>(service.adapter.websocket.close as any)(...args)};
 server=Bun.serve({hostname:'127.0.0.1',port:0,websocket,async fetch(req,listener){const path=new URL(req.url).pathname;
  if(path==='/__auth')return new Response('Owned fixture session installed',{headers:{'Set-Cookie':`${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});
  if(path==='/mount')return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/mount.css"><body><main id="root" style="padding:24px"></main><script>globalThis.crop181StartupErrors=[];addEventListener("error",event=>crop181StartupErrors.push({message:event.message,stack:event.error?.stack??null}));addEventListener("unhandledrejection",event=>crop181StartupErrors.push({message:String(event.reason),stack:event.reason?.stack??null}));</script><script type="module" src="/mount.js"></script>',{headers:{'content-type':'text/html'}});
  if(path==='/bootstrap')return Response.json({receipt,actorId:owner.userId,screenId});if(path==='/mount.js')return new Response(bundle,{headers:{'content-type':'text/javascript'}});if(path==='/mount.css')return new Response(css,{headers:{'content-type':'text/css'}});
  if(/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path))return new Response(Bun.file(resolve('apps/portal/dist')+path));
  if(path.startsWith('/api/collaboration/'))return service.adapter.handleUpgrade(req,listener);
  if(path.startsWith('/api/')){
   if(req.method==='GET'&&path===`/api/projects/${project}/media/${asset}/original`&&failOriginal){failOriginal--;requests.push({path,method:req.method,status:503,controlled:'one original delivery refusal'});return new Response('Controlled original delivery refusal',{status:503,headers:{'cache-control':'no-store'}});}
   const response=await api(req);const hold=held;if(hold&&req.method==='GET'&&path===`/api/contents/${contentId}`){hold.entered=true;await hold.promise;}
   requests.push({path,method:req.method,status:response.status});return response;
  }return new Response('Not found',{status:404});
 }});service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:root});api=createApi(fixture.db,server.url.origin,{storageRoot:root},service);
 // Visible quadrants prove both comparisons use the same nonuniform source.
 bytes=Buffer.from(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#6845e5"/><rect x="400" width="400" height="300" fill="#f7b735"/><rect y="300" width="400" height="300" fill="#38a080"/><rect x="400" y="300" width="400" height="300" fill="#ea6686"/><text x="30" y="70" font-size="40" fill="white">Source181</text></svg>')).png().toBuffer());
 const upload=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=source181.png`,{method:'POST',headers:{cookie:owner.client.cookie,origin:server.url.origin,'content-type':'image/png'},body:new Uint8Array(bytes)});expect(upload.status).toBe(201);asset=(await upload.json()).asset.id;
 const capture=buildCaptureDraft('demo','Protected Crop181','Immutable source and mixed Overlays',[{assetId:asset,width:800,height:600,instruction:'Crop181 captured Screen',altText:'Four distinguishable source quadrants',sourceUrl:null,click:{x:.2,y:.3}}]);
 const doc=new Y.Doc();Y.applyUpdate(doc,capture.state);const draft=decodeDraft(capture.state);if(draft.kind!=='demo')throw Error('Expected Demo');screenId=draft.chapters[0]!.screens[0]!.id;
 const cta=createId(),highlight=createId(),note=createId();createDemoCta(doc,cta,{title:'Crop181 CTA',accessibleText:'Finish example',rect:{x:.05,y:.65,width:.25,height:.2},destination:{type:'finish'},style:'primary'},{screenId,previousOverlayId:draft.chapters[0]!.screens[0]!.overlays[0]!.id,nextOverlayId:null},{});
 createDemoHighlight(doc,highlight,{title:'Crop181 Highlight',tooltip:'Retained rectangle',rect:{x:.6,y:.1,width:.3,height:.25},style:'outline',intensity:'medium',color:'primary'},{screenId,previousOverlayId:cta,nextOverlayId:null},{});
 createDemoTextNote(doc,note,{title:'Crop181 Note',rect:{x:.6,y:.65,width:.3,height:.25}},{screenId,previousOverlayId:highlight,nextOverlayId:null},{});
 const state=Y.encodeStateAsUpdate(doc),canonical=decodeDraft(state);doc.destroy();const actor=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
 const created=(await fixture.db.begin(tx=>createContent(tx,actor,{id:project,organizationId:org},{state,canonical},'capture',[asset]))).content.id;if(typeof created!=='string')throw Error('Created Content id unavailable');contentId=created;
 const saved=await pin(),publication=await request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`,{generation:saved.draft[0].generation,revision:saved.draft[0].revision,draftDigest:createHash('sha256').update(JSON.stringify(canonical)).digest('hex')});expect(publication.status).toBe(200);
 expect((await request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`,{publicationId:publication.data.operation.publication.id,name:'Original Crop181',slug:'original-crop181',expiresAt:null})).status).toBe(200);
 receipt=(await request(`/api/contents/${contentId}`)).data;const media=(await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];originalPath=join(root,media.original_key);thumbnailPath=join(root,media.thumbnail_key);thumbnailBytes=await readFile(thumbnailPath);
});
afterAll(async()=>{
 if(!enabled)return;held?.release();held=null;
 try{
  if(started){
   await browser('close');
   // A failed launch without positive ownership cannot certify retirement.
   if(!identities.length)throw Error('Owned browser identity unproven; profile retained');
   await retireBrowserZoomProfile(profile,identities,evidence,'crop181');
  }
  if(profile){await rm(profile,{recursive:true});await expect(lstat(profile)).rejects.toMatchObject({code:'ENOENT'});}
 }finally{
  try{await service?.close();}finally{server?.stop(true);try{await fixture?.teardown();}finally{if(root)await rm(root,{recursive:true,force:true});}}
 }
 console.info('Closed Crop181 fixture',JSON.stringify({schema:fixture?.schema,root,profile,evidence,session}));
});

async function nativeAction(name:string,label:string){
 await browser('snapshot','-i');const snapshot=await browser('snapshot','-i'),row=snapshot.split('\n').find(row=>row.includes(`button "${name}"`)&&!row.includes('[disabled'));
 const ref=row?.match(/ref=(e\d+)/)?.[1];if(!ref)throw Error(`Actual enabled action unavailable: ${name}`);await browser('focus',`@${ref}`);
 const geometry=await evaluate(`(()=>{const node=document.activeElement,r=node.getBoundingClientRect(),modal=node.closest('[role=dialog]'),at=(x,y)=>document.elementFromPoint(x,y)?.closest('button')===node;return {name:node.textContent.trim(),disabled:node.disabled,rect:r.toJSON(),viewport:{width:innerWidth,height:innerHeight},modal:modal?.getBoundingClientRect().toJSON(),hits:[at(r.left+r.width/2,r.top+r.height/2),at(r.left+r.width/2,r.top+1),at(r.left+r.width/2,r.bottom-1),at(r.left+1,r.top+r.height/2),at(r.right-1,r.top+r.height/2)],overflow:document.documentElement.scrollWidth>innerWidth}})()`);
 await Bun.write(join(evidence,`${label}-action.json`),JSON.stringify(geometry,null,2));expect(geometry.name).toBe(name);expect(geometry.disabled).toBe(false);expect(geometry.overflow).toBe(false);
 expect(geometry.rect.width).toBeGreaterThanOrEqual(44);expect(geometry.rect.height).toBeGreaterThanOrEqual(44);expect(geometry.rect.left).toBeGreaterThanOrEqual(0);expect(geometry.rect.right).toBeLessThanOrEqual(geometry.viewport.width);expect(geometry.rect.top).toBeGreaterThanOrEqual(Math.max(0,geometry.modal?.top??0));expect(geometry.rect.bottom).toBeLessThanOrEqual(Math.min(geometry.viewport.height,geometry.modal?.bottom??geometry.viewport.height));expect(geometry.hits).toEqual([true,true,true,true,true]);await browser('press','Enter');
}
async function fieldValues(){return evaluate(`Object.fromEntries(['x','y','width','height'].map(key=>[key,document.getElementById('demo-crop-'+key).value]))`);}
async function fill(values:{x:string;y:string;width:string;height:string}){for(const [key,label] of [['x','Left (%)'],['y','Top (%)'],['width','Width (%)'],['height','Height (%)']] as const)await browser('find','label',label,'fill',values[key]);}
async function ready(){await browser('wait','--fn',`globalThis.crop181StartupErrors?.length>0||Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Review Screen crop'&&!button.disabled)`);const errors=await evaluate('globalThis.crop181StartupErrors??[]');if(errors.length){await Bun.write(join(evidence,'startup-errors.json'),JSON.stringify(errors,null,2));throw Error('Actual controlled-host startup failed; see startup-errors.json');}}
async function loaded(){await browser('wait','--fn',`(()=>{const images=Array.from(document.querySelectorAll('.demo-crop-source .crop-stage>img,.demo-crop-result img'));return images.length===2&&images.every(image=>image.complete&&image.naturalWidth===800&&image.naturalHeight===600)&&!document.querySelector('.demo-crop-source-failed')&&document.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')})()`);}
async function sourcePeer(){
 const generation=(await pin()).draft[0].generation;
 const Socket=WebSocket as unknown as new(url:string,options:{headers:Record<string,string>})=>WebSocket;
 class AuthSocket extends Socket{constructor(url:string){super(url,{headers:{cookie:owner.client.cookie,origin:server.url.origin}})}}
 const websocket=new HocuspocusProviderWebsocket({url:`${server.url.origin.replace('http:','ws:')}/api/collaboration/${contentId}/${generation}`,WebSocketPolyfill:AuthSocket,maxAttempts:1}),doc=new Y.Doc();let status='initial';
 const provider=new LocalAwarenessProvider({websocketProvider:websocket,name:`draft:${contentId}:${generation}`,document:doc,token:'',flushDelay:false,onStatus:value=>status=value.status});provider.attach();
 await until(()=>provider.isSynced&&!provider.hasUnsyncedChanges,'protected Crop peer sync');return {doc,diagnostics:()=>({status,synced:provider.isSynced,unsynced:provider.hasUnsyncedChanges}),close(){provider.destroy();websocket.destroy();doc.destroy()}};
}
native('protected Demo Crop preparation retains local candidates and rejects disposed real-hook review without saving',async()=>{
 let peer:Awaited<ReturnType<typeof sourcePeer>>|undefined;
 try{
  peer=await sourcePeer();const before=await pin(),canonical=decodeDraft(new Uint8Array(before.draft[0].encoded_state)),nativeScreens=peer.doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>,nativeScreen=nativeScreens.get(screenId)!;
  const nativeOverlays=peer.doc.getMap('draft').get('overlays'),nativeOrder=nativeScreen.get('overlayOrder');expect(nativeScreen).toBeInstanceOf(Y.Map);expect(nativeOverlays).toBeInstanceOf(Y.Map);expect(nativeOrder).toBeInstanceOf(Y.Array);
  const unchanged=async(label:string)=>{expect(await pin()).toEqual(before);expect(decodeDraft(Y.encodeStateAsUpdate(peer!.doc))).toEqual(canonical);expect(peer!.diagnostics()).toEqual({status:'connected',synced:true,unsynced:false});expect(nativeScreens.get(screenId)).toBe(nativeScreen);expect(peer!.doc.getMap('draft').get('overlays')).toBe(nativeOverlays);expect(nativeScreen.get('overlayOrder')).toBe(nativeOrder);expect(await readFile(originalPath)).toEqual(bytes);expect(await readFile(thumbnailPath)).toEqual(thumbnailBytes);expect(requests.filter(row=>row.method==='POST'&&row.path.includes('/demo-screen-crop-operations/'))).toEqual([]);expect((await outcomes()).filter((row:any)=>row.type==='unexpected-apply')).toEqual([]);await Bun.write(join(evidence,`${label}-conservation.json`),JSON.stringify({unchanged:true,peer:peer!.diagnostics(),cropPosts:0,unexpectedApply:0},null,2));};
  const original=await fetch(`${server.url.origin}/api/projects/${project}/media/${asset}/original`,{headers:{cookie:owner.client.cookie}});expect(original.status).toBe(200);expect(Buffer.from(await original.arrayBuffer())).toEqual(bytes);
  expect(original.headers.get('cache-control')).toBe('no-store');expect(original.headers.get('x-content-type-options')).toBe('nosniff');
  await browser('--profile',profile,'open',server.url.origin+'/__auth');identities=await observeBrowserZoomProfile(profile,evidence,'crop181');await browser('open',server.url.origin+'/mount');await ready();
  // Initial load failure retains the full-image candidate; it is not an
  // already-edited candidate outage, nor real membership revocation.
  failOriginal=1;const requestStart=requests.length;await ready();await nativeAction('Review Screen crop','crop181-failure-review');await browser('wait','--text','Screenshot could not load');
  expect(await fieldValues()).toEqual({x:'0',y:'0',width:'100',height:'100'});expect(await evaluate(`Array.from(document.querySelectorAll('.demo-crop-footer button')).find(button=>button.textContent==='Apply full screenshot').disabled`)).toBe(true);await unchanged('crop181-failure');await browser('screenshot',join(evidence,'crop181-failure.png'));
  await browser('wait','--fn',`Array.from(document.querySelectorAll('button')).some(button=>button.textContent==='Retry image'&&!button.disabled)`);await nativeAction('Retry image','crop181-retry');await loaded();expect(await fieldValues()).toEqual({x:'0',y:'0',width:'100',height:'100'});
  expect(requests.slice(requestStart).filter(row=>row.controlled)).toHaveLength(1);expect(requests.slice(requestStart).some(row=>row.path===`/api/projects/${project}/media/${asset}/original`&&row.status===200)).toBe(true);await unchanged('crop181-retry');await browser('screenshot',join(evidence,'crop181-retry.png'));await nativeAction('Cancel','crop181-retry-cancel');await browser('wait','--fn',`!document.querySelector('.demo-crop-dialog')`);

  for(const width of [1280,390]){
   await browser('set','viewport',String(width),width===1280?'800':'844');await ready();await nativeAction('Review Screen crop',`crop181-${width}-review`);await loaded();
   const preparation=(await outcomes()).filter((row:any)=>row.type==='resolved').at(-1);expect(preparation.screen.id).toBe(screenId);expect(preparation.screen.assetId).toBe(asset);expect(preparation.revision).toBe(before.draft[0].revision);await unchanged(`crop181-${width}-prepared`);
   await nativeAction('Choose central crop',`crop181-${width}-central`);expect(await fieldValues()).toEqual({x:'10',y:'10',width:'80',height:'80'});await unchanged(`crop181-${width}-central`);
   await nativeAction('Undo (1)',`crop181-${width}-local-undo`);expect(await fieldValues()).toEqual({x:'0',y:'0',width:'100',height:'100'});
   await nativeAction('Redo (1)',`crop181-${width}-local-redo`);expect(await fieldValues()).toEqual({x:'10',y:'10',width:'80',height:'80'});await unchanged(`crop181-${width}-local-history`);
   const candidate={x:'30',y:'10',width:'60',height:'75'};await fill(candidate);await nativeAction('Update candidate',`crop181-${width}-update`);expect(await fieldValues()).toEqual(candidate);
   const comparison=await evaluate(`(()=>{const source=document.querySelector('.demo-crop-source .crop-stage>img'),result=document.querySelector('.demo-crop-result img'),selection=document.querySelector('.crop-selection');return {natural:[source,result].map(image=>({width:image.naturalWidth,height:image.naturalHeight,src:image.getAttribute('src')})),selection:{left:selection.style.left,top:selection.style.top,width:selection.style.width,height:selection.style.height},result:{left:result.style.left,top:result.style.top,width:result.style.width,height:result.style.height},warning:document.querySelector('.demo-crop-warning')?.textContent,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
   await Bun.write(join(evidence,`crop181-${width}-comparison.json`),JSON.stringify(comparison,null,2));await browser('screenshot',join(evidence,`crop181-${width}-comparison.png`));
   expect(comparison.natural).toEqual(Array.from({length:2},()=>({width:800,height:600,src:`/api/projects/${project}/media/${asset}/original`})));expect(comparison.selection).toEqual({left:'30%',top:'10%',width:'60%',height:'75%'});expect(comparison.overflow).toBe(false);
   expect(parseFloat(comparison.result.width)).toBeCloseTo(100/.6,3);expect(parseFloat(comparison.result.height)).toBeCloseTo(100/.75,3);expect(parseFloat(comparison.result.left)).toBeCloseTo(-.3/.6*100,3);expect(parseFloat(comparison.result.top)).toBeCloseTo(-.1/.75*100,3);
   expect(comparison.warning).toContain('A Guide is outside this crop');expect(comparison.warning).toContain('X 20%, Y 30%');await unchanged(`crop181-${width}-candidate`);
   // Supported native container scrolling exposes the source/comparison, without changing the candidate.
   await browser('scroll','up','2000','--selector','.demo-crop-scroll');await browser('wait','--fn',`document.querySelector('.demo-crop-scroll').scrollTop===0`);await browser('screenshot',join(evidence,`crop181-${width}-comparison-top.png`));expect(await fieldValues()).toEqual(candidate);await unchanged(`crop181-${width}-comparison-top`);
   await fill({...candidate,x:'101'});await nativeAction('Update candidate',`crop181-${width}-invalid`);await unchanged(`crop181-${width}-invalid`);
   const invalid=await evaluate(`(()=>{const input=document.getElementById('demo-crop-x'),group=input.closest('.ossie-field'),scroll=document.querySelector('.demo-crop-scroll'),r=scroll.getBoundingClientRect(),bounds={left:Math.max(0,r.left+scroll.clientLeft),right:Math.min(innerWidth,r.left+scroll.clientLeft+scroll.clientWidth),top:Math.max(0,r.top+scroll.clientTop),bottom:Math.min(innerHeight,r.top+scroll.clientTop+scroll.clientHeight)},nodes={label:group.querySelector('label'),input,error:group.querySelector('.field-error')};return {active:document.activeElement.id,value:input.value,associated:input.getAttribute('aria-describedby'),invalid:input.getAttribute('aria-invalid'),bounds,fields:Object.fromEntries(Object.entries(nodes).map(([key,node])=>{const rect=node.getBoundingClientRect(),at=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);return [key,{rect:rect.toJSON(),text:node.textContent,hit:at===node||node.contains(at)}]}))}})()`);
   await Bun.write(join(evidence,`crop181-${width}-invalid.json`),JSON.stringify(invalid,null,2));await browser('screenshot',join(evidence,`crop181-${width}-invalid.png`));expect(invalid.active).toBe('demo-crop-x');expect(invalid.value).toBe('101');expect(invalid.invalid).toBe('true');expect(invalid.associated).toContain('demo-crop-x-error');expect(invalid.fields.label.text).toBe('Left (%)');expect(invalid.fields.error.text).toBe('Error: Use a percentage from 0 up to, but below, 100.');
   expect(invalid.fields.input.rect.width).toBeGreaterThanOrEqual(44);expect(invalid.fields.input.rect.height).toBeGreaterThanOrEqual(44);for(const field of Object.values(invalid.fields) as any[]){expect(field.hit).toBe(true);expect(field.rect.left).toBeGreaterThanOrEqual(invalid.bounds.left);expect(field.rect.right).toBeLessThanOrEqual(invalid.bounds.right);expect(field.rect.top).toBeGreaterThanOrEqual(invalid.bounds.top);expect(field.rect.bottom).toBeLessThanOrEqual(invalid.bounds.bottom);}
   await nativeAction('Cancel',`crop181-${width}-cancel`);await browser('wait','--fn',`!document.querySelector('.demo-crop-dialog')`);await unchanged(`crop181-${width}-cancel`);
  }
  await ready();let release!:()=>void;const promise=new Promise<void>(resolve=>release=resolve);held={entered:false,release,promise};const prior=(await outcomes()).length;
  await nativeAction('Review Screen crop','crop181-held-review');await until(()=>held!.entered,'actual authoritative GET held');await nativeAction('Leave controlled review','crop181-dispose');
  await browser('wait','--fn',`JSON.parse(document.getElementById('review-outcomes').textContent).slice(${prior}).some(outcome=>outcome.type==='rejected')`);
  const rejected=(await outcomes()).slice(prior);expect(rejected).toEqual([{type:'rejected',message:'The Draft room closed.'}]);held.release();held=null;
  await Bun.write(join(evidence,'crop181-disposed-outcome.json'),JSON.stringify(rejected,null,2));expect(await evaluate(`!!document.querySelector('.demo-crop-dialog')`)).toBe(false);await unchanged('crop181-disposed');
  await nativeAction('Reopen controlled review','crop181-reopen');await ready();await nativeAction('Review Screen crop','crop181-fresh-review');await loaded();expect(await fieldValues()).toEqual({x:'0',y:'0',width:'100',height:'100'});await unchanged('crop181-fresh');await nativeAction('Cancel','crop181-fresh-cancel');
  const old=await request('/api/public/links/crop181-organization/crop181-project/original-crop181');expect(old.status).toBe(200);expect(old.data.draft).toEqual(canonical);await unchanged('crop181-final');
  await Bun.write(join(evidence,'proof181.json'),JSON.stringify({contentId,screenId,asset,requests,outcomes:await outcomes(),sourceSha256:createHash('sha256').update(bytes).digest('hex'),peer:peer.diagnostics(),scope:'Production hook/controller/Dialog with real HTTP/SQL/protected originals; synthetic visible PNG; controlled host disposal, no App Crop entry/auth-removal/generation mutation/Save/player/rectangle policy/touch/200% claim; live leases/presence may change, durable pins do not'},null,2));
 }catch(error){await Bun.write(join(evidence,'failure181-state.json'),JSON.stringify({pin:await pin(),requests,peer:peer?.diagnostics(),outcomes:started?await outcomes().catch(()=>[]):[]},null,2));if(started){await Bun.write(join(evidence,'failure181-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Unavailable'));await browser('screenshot',join(evidence,'failure181.png'),'--full').catch(()=>{});}throw error;
 }finally{held?.release();held=null;peer?.close();}
},240000);
