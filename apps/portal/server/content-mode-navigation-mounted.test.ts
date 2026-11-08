import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as Y from 'yjs';
import {buildBlankDraft,createId,decodeDraft} from '@ossie/shared';
import {createDocumentStep} from '../../../packages/shared/src/document-step-lifecycle';
import {createHttpFixture} from './http-test-fixture';
import {createContent} from './content-store';
import {createApi} from './api';
import {createCollaboration} from './collaboration';
import {portalShellHeaders} from './portal-shell-headers';
import {runFreshSourceProcess} from './fresh-source-process';

// Built full App + native SQL/HTTP/collaboration. Run after bun run check.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
const session=`ossie-content-mode-${crypto.randomUUID().slice(0,8)}`;
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let root:string,owner:any,member:any,project:any,started=false,stepId:string;
const contents:any[]=[],sockets=new Set<any>();let disconnected=false,holdMessages=false;const heldMessages:{ws:any;msg:any}[]=[];
function releaseMessages(){holdMessages=false;for(const {ws,msg} of heldMessages.splice(0))service.adapter.websocket.message?.(ws,msg);}
async function browser(...args:string[]){started=true;const r=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30000,maxBytes:1024*1024});if(r.exit)throw Error(args.join(' ')+' '+(r.stderr||r.stdout));return r.stdout.trim();}
async function ev(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function click(name:string){await browser('wait','--fn',`[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent.trim())===${JSON.stringify(name)}&&!b.disabled)`);await browser('snapshot','-i');await browser('find','role','button','click','--name',name,'--exact');}
const noun=(c:any)=>c.kind==='document'?'Document':'Demo';
const saved=(c:any)=>`/projects/${project.id}?view=${c.kind==='document'?'documents':'demos'}&${c.kind==='document'?'documents':'demos'}Q=keep%20query&${c.kind==='document'?'documents':'demos'}Page=2&contentId=${c.id}`;
async function open(path:string){await browser('open',server.url.origin+path);}
async function ready(c:any){await browser('wait',`header[aria-label="${noun(c)} editor header"]`);await browser('wait','--fn',"[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Back to saved Draft'&&!b.disabled) && document.body.innerText.includes('All changes saved')");}
// Observe the real navigation cancellation, not incidental warning copy.
async function blockedBack(){
 await ev("window.modeNavigationRefused=false;window.addEventListener('ossie:before-navigate',event=>queueMicrotask(()=>{window.modeNavigationRefused=event.defaultPrevented}),{once:true});history.back();true");
 await browser('wait','--fn',"window.modeNavigationRefused===true&&new URL(location.href).searchParams.get('contentEdit')==='1'");
}
async function mode(editing:boolean){await browser('wait','--fn',`!!document.querySelector('.draft-editor-header')===${editing} && (new URL(location.href).searchParams.get('contentEdit')==='1')===${editing}`);}
async function retained(c:any){const data=await ev(`fetch('/api/contents/${c.id}').then(r=>r.json())`);expect(data.draft).toEqual(c.draft);}
beforeAll(async()=>{
 if(!enabled)return;
 root=await mkdtemp('/tmp/ossie-content-mode-');await mkdir(root+'/media',{mode:0o700});fixture=createHttpFixture({storageRoot:root+'/media'},{schemaPrefix:'ossie_content_mode'});await fixture.setup();
 owner=await fixture.signup('content-mode-owner');member=await fixture.signup('content-mode-member');const org=await fixture.organization(owner.client,'content-mode-org');
 await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)VALUES(${org},${member.userId},'member')`;
 project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Mode navigation fixture',slug:'mode-navigation'})).data.project;
 await fixture.request(`/api/projects/${project.id}/members`,owner.client,{userId:member.userId});
 const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId}`)[0];
 for(const kind of ['document','demo'] as const){const seed=buildBlankDraft(kind,`Mode ${kind}`,'Private native navigation fixture');if(kind==='document'){const doc=new Y.Doc();Y.applyUpdate(doc,seed.state);stepId=createId();createDocumentStep(doc,stepId,'Original Step',{sectionId:seed.canonical.kind==='document'?seed.canonical.sections[0]!.id:'',previousBlockId:null,nextBlockId:null},{});seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);doc.destroy();}const result=await fixture.db.begin(tx=>createContent(tx,auth,{id:project.id,organizationId:org},seed,'blank'));contents.push({id:result.content.id,kind,draft:seed.canonical});}
 const dist=resolve('apps/portal/dist');server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:60,websocket:{open(ws:any){sockets.add(ws);service.adapter.websocket.open?.(ws);},message(ws:any,msg){if(holdMessages)heldMessages.push({ws,msg:typeof msg==='string'?msg:Buffer.from(msg)});else service.adapter.websocket.message?.(ws,msg);},close(ws:any,code,reason){sockets.delete(ws);service.adapter.websocket.close?.(ws,code,reason);}},async fetch(req,listener){const u=new URL(req.url);if(u.pathname==='/__auth'||u.pathname==='/__member')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${(u.pathname==='/__member'?member:owner).client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});if(req.headers.get('upgrade'))return disconnected?new Response('Synthetic disconnect',{status:503}):service.adapter.handleUpgrade(req,listener);if(u.pathname.startsWith('/api/'))return api(req);if(u.pathname.startsWith('/assets/')||u.pathname.startsWith('/brand/'))return new Response(Bun.file(dist+u.pathname));return new Response(Bun.file(dist+'/index.html'),{headers:portalShellHeaders(u.pathname)});}});
 service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:root+'/media'});const api=createApi(fixture.db,server.url.origin,{storageRoot:root+'/media'},service);
 await open('/__auth');
},60000);
afterAll(async()=>{if(!enabled)return;try{if(started)await browser('close');}finally{releaseMessages();await service?.close();server?.stop(true);await fixture?.teardown();if(root)await rm(root,{recursive:true,force:true});}},30000);

native('saved/editor modes survive refresh, copied address and Back/Forward with collection query retained',async()=>{
 for(const[w,h]of[[1280,800],[768,1024],[1024,768]]){await browser('set','viewport',String(w),String(h));for(const c of contents){await open(saved(c));await click(`Edit ${noun(c)}`);await ready(c);const copied=await ev('location.pathname+location.search');expect(new URL(copied,'https://fixture.invalid').searchParams.get('contentEdit')).toBe('1');
 await browser('reload');await ready(c);await browser('back');await mode(false);await browser('forward');await ready(c);await click('Back to saved Draft');await mode(false);
 expect(await ev(`new URL(location.href).searchParams.get(${JSON.stringify(c.kind==='document'?'documentsQ':'demosQ')})`)).toBe('keep query');
 await browser('wait','--fn',"document.activeElement===document.querySelector('h1')");await browser('reload');await mode(false);await open(copied);await ready(c);expect(await ev('document.documentElement.scrollWidth<=innerWidth')).toBe(true);await retained(c);
 }}
},120000);

native('dirty local labels block history traversal and retain the accepted editor route and proposal',async()=>{
 await browser('set','viewport','1280','800');for(const c of contents){await open(saved(c));await click(`Edit ${noun(c)}`);await ready(c);if(c.kind==='demo')await click('Demo details');await browser('find','label',c.kind==='demo'?'Title':'Draft title','fill',' ');await browser('wait','--fn',"[...document.querySelectorAll('button')].some(b=>(b.ariaLabel||b.textContent.trim())==='Back to saved Draft'&&b.disabled)");await blockedBack();await browser('wait','--fn',"new URL(location.href).searchParams.get('contentEdit')==='1' && !!document.querySelector('.draft-editor-header')");
 expect(await ev("document.querySelector('#draft-label-draft--title, #demo-label-draft--title').value")).toBe(' ');expect(await ev("[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())==='Back to saved Draft').disabled")).toBe(true);await retained(c);
 await browser('find','label',c.kind==='demo'?'Title':'Draft title','fill',c.draft.title);await browser('press','Tab');if(c.kind==='demo'){await browser('press','Escape');await browser('wait','--fn',"!document.querySelector('[role=dialog]')");}await ready(c);await click('Back to saved Draft');await mode(false);
 }
},60000);

native('creation opens an editor URL and collection entry opens a saved URL for both kinds',async()=>{
 for(const c of contents){await open(`/projects/${project.id}?view=${c.kind==='document'?'documents':'demos'}`);await click(`Create ${noun(c)}`);await browser('find','label','Title','fill',`Created ${c.kind}`);await click(`Create ${noun(c)}`);await ready(c);const createdId=await ev("new URL(location.href).searchParams.get('contentId')");expect(await ev("new URL(location.href).searchParams.get('contentEdit')")).toBe('1');await browser('reload');await ready(c);await click('Back to saved Draft');await mode(false);await click(`Back to ${c.kind==='document'?'Documents':'Demos'}`);await browser('wait','--fn',"!new URL(location.href).searchParams.has('contentId')");await browser('wait',`[data-virtual-row="${createdId}"] button.content-row`);await browser('focus',`[data-virtual-row="${createdId}"] button.content-row`);await browser('press','Space');await mode(false);await browser('reload');await mode(false);}
},60000);

native('closing a Preview-only Demo deep link keeps its editor and records editor mode',async()=>{
 const c=contents[1];await open(saved(c)+'&demoPreview=1');await browser('wait','.demo-private-preview');await click('Back to editor');await ready(c);await mode(true);expect(await ev("new URL(location.href).searchParams.has('demoPreview')")).toBe(false);await browser('reload');await ready(c);
},45000);

native('strict screenshot return stays an editor deep link; accepted exit retires only its return context',async()=>{
 const c=contents[0],operation=crypto.randomUUID();const path=`/projects/${project.id}?view=documents&contentId=${c.id}&stepId=${stepId}&captureOperationId=${operation}`;await open(path);await browser('wait','--text','Review captured screenshot');expect(await ev("new URL(location.href).searchParams.has('contentEdit')")).toBe(false);
 await click('Close');await ready(c);await click('Back to saved Draft');await mode(false);expect(await ev("new URL(location.href).searchParams.has('stepId')||new URL(location.href).searchParams.has('captureOperationId')")).toBe(false);await browser('reload');await mode(false);await retained(c);await open(path+'#invalid');await mode(false);expect(await ev("document.body.innerText.includes('Review captured screenshot')")).toBe(false);
},45000);

native('saving remains in the editor until native collaboration confirms the pending update',async()=>{
 const c=contents[0];await open(saved(c));await click('Edit Document');await ready(c);holdMessages=true;
 try{await browser('find','label','Draft title','fill','Pending Document title');await browser('wait','--text','Saving…');await blockedBack();expect(await ev("new URL(location.href).searchParams.get('contentEdit')")).toBe('1');expect(await ev("document.querySelector('#draft-label-draft--title, #demo-label-draft--title').value")).toBe('Pending Document title');}
 finally{releaseMessages();}
 await ready(c);await click('Back to saved Draft');await mode(false);await browser('reload');await mode(false);expect(await ev("document.querySelector('h1').textContent")).toBe('Pending Document title');
},45000);

native('disconnected unconfirmed changes cannot leave; confirmed access loss retires both deep-link modes',async()=>{
 const c=contents[0];await open(saved(c));await click('Edit Document');await ready(c);disconnected=true;for(const socket of sockets)socket.close(1012,'Synthetic disconnection');await browser('wait','--fn',"document.body.innerText.includes('Sync unconfirmed') || document.body.innerText.includes('Disconnected')");await browser('find','label','Draft title','fill','Local offline title');await blockedBack();await browser('wait','--fn',"new URL(location.href).searchParams.get('contentEdit')==='1'");expect(await ev("document.querySelector('#draft-label-draft--title, #demo-label-draft--title').value")).toBe('Local offline title');
 disconnected=false;
 // Start a fresh Member page rather than crossing an Owner's unconfirmed guard.
 await open('/__member');expect(await ev(`fetch('/api/contents/${c.id}').then(r=>r.status)`)).toBe(200);await open(saved(c)+'&contentEdit=1');await ready(c);
 await fixture.db`DELETE FROM project_memberships WHERE project_id=${project.id} AND user_id=${member.userId}`;
 expect(await ev(`fetch('/api/contents/${c.id}').then(r=>r.status)`)).toBe(404);await ev("window.dispatchEvent(new Event('focus'))");await browser('wait','--text','This Project is unavailable');
 for(const target of [saved(c),saved(c)+'&contentEdit=1']){await open(target);await browser('wait','--text','This Project is unavailable');expect(await ev("document.body.innerText.includes('Original Step')||document.body.innerText.includes('Mode document')")).toBe(false);}
},45000);
