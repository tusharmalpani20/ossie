import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as Y from 'yjs';
import {buildBlankDraft,createId,decodeDraft,initialDemoCard,createDemoCardNative,type DemoDraft,type DemoGuideDestination} from '@ossie/shared';
import {createHttpFixture} from './http-test-fixture';
import {createContent} from './content-store';
import {createApi} from './api';
import {createCollaboration} from './collaboration';
import {portalShellHeaders} from './portal-shell-headers';
import {runFreshSourceProcess} from './fresh-source-process';
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
const sessions={owner:`ossie-demo-empty-${crypto.randomUUID().slice(0,8)}`,peer:`ossie-demo-peer-${crypto.randomUUID().slice(0,8)}`};let active:'owner'|'peer'='owner';
let root:string,fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>,owner:any,member:any,project:any;
const contents:any[]=[],started=new Set<string>(),operations:string[]=[];let failedReview=false;
async function browser(...args:string[]){started.add(sessions[active]);const r=await runFreshSourceProcess({command:['agent-browser','--session',sessions[active],...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30000,maxBytes:1024*1024});if(r.exit)throw Error(args.join(' ')+' '+(r.stderr||r.stdout));return r.stdout.trim();}
async function ev(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function activate(name:string){const snapshot=await browser('snapshot','-i'),ref=snapshot.split('\n').find(line=>line.includes(`button "${name}`)&&!line.includes('[disabled'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await browser('focus','@'+ref);await browser('press','Enter');}
async function openEditor(c:any){await browser('open',`${server.url.origin}/projects/${project.id}?view=demos&contentId=${c.id}&contentEdit=1`);await browser('wait','--fn',"[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Publish'&&!b.disabled) && document.body.innerText.includes('All changes saved')");}
async function review(c:any){await openEditor(c);await activate('Publish');await browser('wait','button[aria-label="Preview reviewed copy"]');}
async function issues(){return ev("(()=>{const dialog=document.querySelector('[role=dialog]');return{items:[...dialog.querySelectorAll('.document-publication-issues li')].map(e=>e.textContent),actions:[...dialog.querySelectorAll('button')].map(b=>(b.ariaLabel||b.textContent.trim()).split(':')[0]),focusInside:dialog.contains(document.activeElement),publish:[...dialog.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Publish Demo'&&!b.disabled)}})()");}
const repairFocusResults: {focusInSelection:boolean;active:string}[]=[];
// Repairs now use an on-demand settings sheet; card Screens retain inline editing.
async function repairedSelection(c:any){
 const expected=c.kind==='empty'?'Workflow':`Start ${c.kind}`;
 await browser('wait','--fn',`document.querySelector('#demo-selected-heading')?.textContent===${JSON.stringify(expected)}&&!document.querySelector('.document-publication-dialog')`);
 if(c.kind==='empty'){
  await browser('wait','.document-editor-inspector-sheet[role=dialog]');
  const id=`demo-label-chapter-${c.draft.chapters[0].id}-title`;
  const state=await ev(`(()=>{const field=document.getElementById(${JSON.stringify(id)}),dialog=field?.closest('[role=dialog]');return{value:field?.value,enabled:field&&!field.disabled,focusInside:dialog?.contains(document.activeElement)}})()`);
  expect(state).toEqual({value:expected,enabled:true,focusInside:true});
  await browser('press','Escape');await browser('wait','--fn',"!document.querySelector('[role=dialog]')");
 }else{
  const state=await ev("(()=>{const target=document.activeElement,stage=document.querySelector('.demo-card-stage'),r=target.getBoundingClientRect();return{focusInSelection:!!stage?.contains(target)&&r.width>1&&r.height>1&&r.top>=0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&target.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),active:target.outerHTML}})()");
  await Bun.write(`/tmp/${sessions[active]}-finish-repair-focus.json`,JSON.stringify(state,null,2));repairFocusResults.push(state);
 }
}
beforeAll(async()=>{
 if(!enabled)return;root=await mkdtemp('/tmp/ossie-demo-empty-publication-');await mkdir(root+'/media',{mode:0o700});fixture=createHttpFixture({storageRoot:root+'/media'},{schemaPrefix:'ossie_demo_empty_publication'});await fixture.setup();owner=await fixture.signup('demo-empty-owner');member=await fixture.signup('demo-empty-member');const org=await fixture.organization(owner.client,'demo-empty-org');await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${member.userId},'member')`;project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Publication blockers fixture',slug:'publication-blockers'})).data.project;await fixture.request(`/api/projects/${project.id}/members`,owner.client,{userId:member.userId});const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId}`)[0];
 for(const kind of ['empty','missing','unreachable','reachable','independent']){const seed=buildBlankDraft('demo',`Review ${kind}`,'Private source retained'),doc=new Y.Doc();Y.applyUpdate(doc,seed.state);const r=doc.getMap('draft'),chapter=[...(r.get('chapters') as Y.Map<Y.Map<unknown>>).values()][0]!,startId=createId();function card(id:string,title:string,destination:DemoGuideDestination,finish=false){const value=initialDemoCard(id,createId(),{cardKind:finish?'finish':'welcome',title,body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Private synthetic card instructions.'}]}]},action:{title:finish?'Finish':'Continue',accessibleText:finish?'Finish this Demo':'Continue this Demo',style:'primary',destination}}),native=createDemoCardNative(value);(r.get('screens') as Y.Map<unknown>).set(id,native.screen);(r.get('overlays') as Y.Map<unknown>).set(value.overlays[0].id,native.action);(chapter.get('screenOrder') as Y.Array<string>).push([id]);}
 if(kind==='missing')card(startId,'Start missing',{type:'next'});if(kind==='unreachable'){card(startId,'Start unreachable',{type:'screen',screenId:startId});card(createId(),'Unreachable Finish',{type:'finish'},true);}if(kind==='reachable'){card(startId,'Start reachable',{type:'next'});card(createId(),'Reachable Finish',{type:'finish'},true);}if(kind==='independent'){card(startId,'Start independent',{type:'finish'});card(createId(),'Broken independent route',{type:'screen',screenId:createId()});}seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);doc.destroy();const c=await fixture.db.begin(tx=>createContent(tx,auth,{id:project.id,organizationId:org},seed,'blank'));contents.push({kind,id:c.content.id,draft:seed.canonical as DemoDraft});}
 const dist=resolve('apps/portal/dist');server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:60,websocket:{open(ws:any){service.adapter.websocket.open?.(ws);},message(ws:any,msg){service.adapter.websocket.message?.(ws,msg);},close(ws:any,code,reason){service.adapter.websocket.close?.(ws,code,reason);}},async fetch(req,listener){const u=new URL(req.url);if(u.pathname==='/__auth'||u.pathname==='/__member')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${(u.pathname==='/__member'?member:owner).client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});if(req.headers.get('upgrade'))return service.adapter.handleUpgrade(req,listener);if(u.pathname.startsWith('/api/')){if(req.method==='GET'&&u.pathname.endsWith('/publication-review')&&failedReview)return Response.json({error:'Synthetic review unavailable.'},{status:503});if(req.method==='POST'&&u.pathname.includes('/publication-operations/'))operations.push(u.pathname);return api(req);}if(u.pathname.startsWith('/assets/')||u.pathname.startsWith('/brand/'))return new Response(Bun.file(dist+u.pathname));return new Response(Bun.file(dist+'/index.html'),{headers:portalShellHeaders(u.pathname)});}});service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:root+'/media'});const api=createApi(fixture.db,server.url.origin,{storageRoot:root+'/media'},service);await browser('open',server.url.origin+'/__auth');
},60000);
afterAll(async()=>{if(!enabled)return;try{for(const name of started){active=name===sessions.peer?'peer':'owner';await browser('close');}}finally{await service?.close();server?.stop(true);await fixture?.teardown();if(root)await rm(root,{recursive:true,force:true});}},30000);

native('Demo publishing keeps the route and the next action visible at desktop and phone widths', async () => {
 for (const width of [1280, 900, 320]) {
  await browser('set', 'viewport', String(width), '720');
  for (const kind of ['independent', 'reachable']) {
   await openEditor(contents.find(c => c.kind === kind));
   await browser('wait', '--fn', "document.querySelector('.draft-editor-header-summary')?.getBoundingClientRect().width > 0");
   await activate('Publish');
   await browser('wait', 'button[aria-label="Preview reviewed copy"]');
   await ev('Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))).then(() => true)');
   const state = await issues();
   expect(state.publish).toBe(kind === 'reachable');
   if (kind === 'independent') expect(state.items[0]).toContain('Screen 2 · Button 1 “Continue”');
   else expect(await ev("document.querySelector('.document-publication-passed').textContent")).toContain('All changes saved');
   expect(await ev(`(() => {
    const dialog = document.querySelector('.document-publication-dialog');
    const footer = dialog.querySelector('.document-publication-actions').getBoundingClientRect();
    return (innerWidth > 640 || dialog.clientHeight < innerHeight * .9) && dialog.scrollWidth <= dialog.clientWidth && footer.bottom <= innerHeight && footer.left >= 0 && footer.right <= innerWidth;
   })()`)).toBe(true);
   await browser('screenshot', `/tmp/${sessions[active]}-review-${kind}-${width}.png`);
   await activate('Back to editor');
  }
 }
}, 60000);

native('empty and actual-start issues retain precise publication blockers and repair focus at desktop/tablets',async()=>{
 repairFocusResults.length=0;
 for(const[w,h]of[[1280,800],[768,1024],[1024,768]]){await browser('set','viewport',String(w),String(h));for(const c of contents){await review(c);const state=await issues();expect(state.focusInside).toBe(true);expect(state.publish).toBe(c.kind==='reachable');if(c.kind==='empty'){expect(state.items).toHaveLength(1);expect(state.items[0]).toContain('The Demo has no starting screen. Add a screen to the first chapter.');expect(state.actions).not.toContain('Review Finish navigation');await activate('Review first Chapter');await repairedSelection(c);}else if(c.kind==='missing'||c.kind==='unreachable'){expect(state.actions).toContain('Review Finish navigation');await activate('Review Finish navigation');await repairedSelection(c);}else{if(c.kind==='independent'){expect(state.items).toHaveLength(1);expect(state.actions).not.toContain('Review Finish navigation');expect(state.actions).toContain('Fix CTA destination');}await activate('Back to editor');}const value=await ev(`fetch('/api/contents/${c.id}').then(r=>r.json())`);expect(value.draft).toEqual(c.draft);}}
 // Editor overflow is owned by demo-cards/demo-initial-connection. Keep repair
 // focus failures visible after all readiness, source and permission checks.
 expect(operations).toEqual([]);for(const state of repairFocusResults)expect(state.focusInSelection).toBe(true);
},120000);

native('failed read retries safely and peer source changes make the ready review stale before fresh review',async()=>{
 const empty=contents[0];failedReview=true;await openEditor(empty);await activate('Publish');await browser('wait','--text','Synthetic review unavailable.');expect((await issues()).publish).toBe(false);failedReview=false;await activate('Review saved Demo');await browser('wait','--text','The Demo has no starting screen. Add a screen to the first chapter.');expect((await issues()).items).toHaveLength(1);await activate('Back to editor');const playable=contents.find(c=>c.kind==='reachable');await review(playable);expect((await issues()).publish).toBe(true);
 active='peer';await browser('open',server.url.origin+'/__auth');await openEditor(playable);await activate('Demo details');await browser('find','label','Description (optional)','fill','Peer-confirmed synthetic summary');await browser('wait','--text','All changes saved');active='owner';await browser('wait','--text','The saved content changed. Review it again before publishing.');expect((await issues()).publish).toBe(false);await activate('Review saved Demo');await browser('wait','--fn',"[...document.querySelectorAll('.document-publication-dialog button')].some(b=>b.ariaLabel==='Publish Demo'&&!b.disabled)");expect((await issues()).publish).toBe(true);expect(operations).toEqual([]);
},60000);

native('Members can inspect blockers but cannot Publish a ready Demo; review creates no Publication',async()=>{
 await browser('open',server.url.origin+'/__member');const empty=contents[0],playable=contents.find(c=>c.kind==='reachable');await review(empty);expect((await issues()).items).toHaveLength(1);expect((await issues()).publish).toBe(false);await activate('Back to editor');await review(playable);expect((await issues()).publish).toBe(false);await browser('wait','--text','A Project Owner, Project Admin or Organization Admin can publish.');const result=await ev(`(async()=>{const review=await fetch('/api/contents/${playable.id}/publication-review').then(r=>r.json());return fetch('/api/contents/${playable.id}/publication-operations/'+crypto.randomUUID(),{method:'POST',headers:{'Content-Type':'application/json',Origin:location.origin},body:JSON.stringify(review.source)}).then(r=>r.status)})()`);expect(result).toBe(403);expect((await fixture.db`SELECT count(*)::int AS n FROM demo_publications`)[0].n).toBe(0);
},45000);
