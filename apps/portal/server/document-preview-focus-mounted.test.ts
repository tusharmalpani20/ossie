import {afterAll,beforeAll,expect,test} from 'bun:test';
import {mkdtemp,mkdir,rm,symlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as Y from 'yjs';
import {buildBlankDraft,createId,createDocumentText,getDocumentBody,decodeDraft} from '@ossie/shared';
import {createHttpFixture} from './http-test-fixture';
import {createContent} from './content-store';
import {createApi} from './api';
import {createCollaboration} from './collaboration';
import {portalShellHeaders} from './portal-shell-headers';
import {runFreshSourceProcess} from './fresh-source-process';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Full portal/native authority for ordinary flows. Only fallback toolbar
// availability is controlled in a separate page mounting the real flow hook.
const enabled=Bun.env.OSSIE_BROWSER_ACCEPTANCE==='1',native=enabled?test:test.skip;
const session=`ossie-document-preview-focus-${crypto.randomUUID().slice(0,8)}`;
let fixture:ReturnType<typeof createHttpFixture>,service:Awaited<ReturnType<typeof createCollaboration>>,server:ReturnType<typeof Bun.serve>;
let root:string,owner:any,project:any,content:any,draft:any,started=false;
const mutations:string[]=[];
const lastBlock=createId();
async function browser(...args:string[]){started=true;const r=await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30000,maxBytes:1024*1024});if(r.exit)throw Error(args.join(' ')+' '+(r.stderr||r.stdout));return r.stdout.trim();}
async function ev(code:string){return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function focusButton(name:string){await browser('snapshot','-i');const snapshot=await browser('snapshot','-i');const ref=snapshot.split('\n').find(line=>line.includes(`button "${name}"`)&&!line.includes('[disabled'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await browser('focus','@'+ref);}
async function activate(name:string){await focusButton(name);await browser('press','Enter');}
async function openEditor(){await browser('open',`${server.url.origin}/projects/${project.id}?view=documents&contentId=${content.id}&contentEdit=1`);await browser('wait','--fn',"[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Preview Document'&&!b.disabled) && document.body.innerText.includes('All changes saved')");}
async function focused(name:string){await browser('wait','--fn',"!document.querySelector('.document-reader-frame') && document.getAnimations().every(a=>a.playState!=='running')");const state=await ev("(()=>{const e=document.activeElement,r=e.getBoundingClientRect(),p=[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Preview Document');return{focusedText:e.getAttribute('aria-label')||e.textContent,tag:e.tagName,visible:e.getClientRects().length>0,focusVisible:e.matches(':focus-visible'),unoccluded:e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)),outline:getComputedStyle(e).outlineStyle,top:r.top,bottom:r.bottom,height:innerHeight,previewDisabled:p?.disabled,previewRect:p?.getBoundingClientRect().toJSON(),status:document.querySelector('.document-save-status')?.textContent}})()");expect(state).toMatchObject({focusedText:name,visible:true,focusVisible:true,unoccluded:true});expect(state.top).toBeGreaterThanOrEqual(0);expect(state.bottom).toBeLessThanOrEqual(state.height);if(name==='Fallback editor')expect(state.outline).not.toBe('none');}

beforeAll(async()=>{
 if(!enabled)return;
 root=await mkdtemp('/tmp/ossie-document-preview-focus-');await mkdir(root+'/media',{mode:0o700});fixture=createHttpFixture({storageRoot:root+'/media'},{schemaPrefix:'ossie_preview_focus'});await fixture.setup();owner=await fixture.signup('preview-focus-owner');const org=await fixture.organization(owner.client,'preview-focus-org');project=(await fixture.request(`/api/organizations/${org}/projects`,owner.client,{name:'Preview focus fixture',slug:'preview-focus'})).data.project;
 const auth=(await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId}`)[0],seed=buildBlankDraft('document','Preview focus Document','Private synthetic focus verification'),doc=new Y.Doc();Y.applyUpdate(doc,seed.state);const id=createId();createDocumentText(doc,id,{sectionId:seed.canonical.kind==='document'?seed.canonical.sections[0]!.id:'',previousBlockId:null,nextBlockId:null},{});const paragraph=getDocumentBody(doc,id).get(0) as Y.XmlElement,text=new Y.XmlText();text.insert(0,'Synthetic instructions retained while inspecting a private Document. '.repeat(66));paragraph.insert(0,[text]);
 createDocumentText(doc,lastBlock,{sectionId:seed.canonical.kind==='document'?seed.canonical.sections[0]!.id:'',previousBlockId:id,nextBlockId:null},{});
 const end=new Y.XmlText();end.insert(0,'Short final note');(getDocumentBody(doc,lastBlock).get(0) as Y.XmlElement).insert(0,[end]);
 seed.state=Y.encodeStateAsUpdate(doc);seed.canonical=decodeDraft(seed.state);doc.destroy();draft=seed.canonical;content=(await fixture.db.begin(tx=>createContent(tx,auth,{id:project.id,organizationId:org},seed,'blank'))).content;
 const harness=root+'/harness';await mkdir(harness);await symlink(resolve('apps/portal/node_modules'),harness+'/node_modules');await Bun.write(harness+'/fixture.tsx',`import React,{useState,useRef}from'react';import{createRoot}from'react-dom/client';import{useDocumentPublicationFlow}from'${resolve('apps/portal/src/useDocumentPublicationFlow.tsx')}';import{DraftEditorHeader}from'${resolve('apps/portal/src/DraftEditorHeader.tsx')}';import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/entry.css')}';import'${resolve('apps/portal/src/document-reader.css')}';const draft=${JSON.stringify(draft)},noop=()=>{};function App(){const heading=useRef(null),[safe,setSafe]=useState(true),[show,setShow]=useState(true);window.fixtureSafe=setSafe;window.fixtureToolbar=setShow;const flow=useDocumentPublicationFlow({contentId:'${content.id}',projectId:'${project.id}',generation:1,draft,editorHeading:heading,connected:safe,savedSafe:()=>safe,currentDraft:()=>draft,onAccessLost:noop,onSelect:noop,boundary:noop});if(flow.reader)return flow.reader;return <main><DraftEditorHeader kind="document" title="Fallback editor" heading={heading} status={null} presence={null}>{show&&flow.toolbar}</DraftEditorHeader>{flow.dialog}</main>}createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);`);await Bun.write(harness+'/index.html','<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');await build({configFile:false,root:harness,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:harness+'/dist',assetsDir:'focus-assets'}});
 const dist=resolve('apps/portal/dist');server=Bun.serve({hostname:'127.0.0.1',port:0,idleTimeout:60,websocket:{open(ws:any){service.adapter.websocket.open?.(ws);},message(ws:any,msg){service.adapter.websocket.message?.(ws,msg);},close(ws:any,code,reason){service.adapter.websocket.close?.(ws,code,reason);}},async fetch(req,listener){const u=new URL(req.url);if(u.pathname==='/__auth')return new Response('Synthetic session installed.',{headers:{'Set-Cookie':`${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax`}});if(req.headers.get('upgrade'))return service.adapter.handleUpgrade(req,listener);if(u.pathname==='/focus-fixture')return new Response(Bun.file(harness+'/dist/index.html'));if(u.pathname.startsWith('/focus-assets/'))return new Response(Bun.file(harness+'/dist'+u.pathname));if(u.pathname.startsWith('/api/')){if(req.method==='POST'&&u.pathname.startsWith('/api/contents/'))mutations.push(u.pathname);return api(req);}if(u.pathname.startsWith('/assets/')||u.pathname.startsWith('/brand/'))return new Response(Bun.file(dist+u.pathname));return new Response(Bun.file(dist+'/index.html'),{headers:portalShellHeaders(u.pathname)});}});service=await createCollaboration(fixture.db,server.url.origin,{storageRoot:root+'/media'});const api=createApi(fixture.db,server.url.origin,{storageRoot:root+'/media'},service);await browser('open',server.url.origin+'/__auth');
},60000);
afterAll(async()=>{if(!enabled)return;try{if(started)await browser('close');}finally{await service?.close();server?.stop(true);await fixture?.teardown();if(root)await rm(root,{recursive:true,force:true});}},30000);

native('keyboard Preview Back and Escape repeatedly restore visible Preview focus across desktop/tablets',async()=>{
 for(const[w,h]of[[1280,800],[768,1024],[1024,768]]){await browser('set','viewport',String(w),String(h));await openEditor();for(let repeat=0;repeat<2;repeat++)for(const method of ['back','escape']){await activate('Preview Document');await browser('wait','.document-reader-frame');if(method==='escape')await browser('press','Escape');else await activate('Back to editor');await focused('Preview Document');expect(await ev("document.body.innerText.includes('Ready to publish this Document')")).toBe(false);}const value=await ev(`fetch('/api/contents/${content.id}').then(r=>r.json())`);expect(value.draft).toEqual(draft);}
 expect(mutations).toEqual([]);
},90000);

native('missing or disabled Preview uses the editor heading without activating another action',async()=>{
 for(const condition of ['missing','disabled']){await browser('open',server.url.origin+'/focus-fixture');await activate('Preview Document');await browser('wait','.document-reader-frame');await ev(condition==='missing'?'window.fixtureToolbar(false)':'window.fixtureSafe(false)');await browser('press','Escape');await focused('Fallback editor');expect(await ev("!!document.querySelector('.document-reader-frame')||document.body.innerText.includes('Ready to publish this Document')")).toBe(false);}
},45000);

native('reviewed reader returns to review; review and Share still return to their own triggers',async()=>{
 await browser('set','viewport','1280','800');await openEditor();await activate('Publish');await browser('wait','button[aria-label="Preview reviewed copy"]');await activate('Preview reviewed copy');await browser('wait','.document-reader-frame');await activate('Back to review');await browser('wait','button[aria-label="Preview reviewed copy"]');expect(await ev("!!document.activeElement.closest('[role=dialog]')")).toBe(true);await activate('Back to editor');await focused('Publish');await activate('Share Document');await browser('wait','--text','Share document');await browser('press','Escape');await focused('Share Document');expect(mutations).toEqual([]);
},45000);


native('Contents keeps the short final card through Preview, Back, saved reading and Edit',async()=>{
  await browser('set','viewport','1280','800');
  await openEditor();
  const checkPosition=async (surface:'reader'|'editor')=>{
    const attr=surface==='reader'?'data-reader-node':'data-document-block-id';
    const selected=`document.activeElement?.closest('[${attr}="${lastBlock}"]')`;
    await browser('wait','--fn',`!!${selected}`);
    const position=await ev(`(()=>{const card=${selected},rect=card.getBoundingClientRect();
      const bar=document.querySelector('.document-draft-preview-actions, .draft-editor-header, .saved-document-bar');
      return {visible:rect.top>=bar.getBoundingClientRect().bottom && rect.bottom<=innerHeight,
        content:card.innerText.includes('Short final note')};})()`);
    expect(position).toEqual({visible:true,content:true});
  };
  await activate('Contents');
  await browser('find','last','[data-contents-child]','click');
  await checkPosition('editor');
  await activate('Preview Document');
  await checkPosition('reader');
  await browser('press','Escape');
  await checkPosition('editor');
  await activate('Back to saved Draft');
  await checkPosition('reader');
  await activate('Edit Document');
  await checkPosition('editor');
  expect(mutations).toEqual([]);
},45000);
