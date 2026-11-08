import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { buildBlankDraft } from "@ossie/shared";
import { runFreshSourceProcess } from "./fresh-source-process";

// Real collection → published-target chooser → Link form and Dialog restoration.
// Modeled API returns a duplicate conflict and holds the collection refresh;
// it never supplies the focus behavior under test or creates a public Link.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1", native = enabled ? test : test.skip;
const session = `ossie-link-return-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const writes: string[] = [];
let holdRefresh=false;const releases:Array<()=>void>=[];
const projectId="01K6M000000000000000000001",contentId="01K6M000000000000000000002",publicationId="01K6M000000000000000000003";
async function browser(...args: string[]) {
  started = true;
  const r = await runFreshSourceProcess({ command: ["agent-browser", "--session", session, ...args], cwd: resolve("."),
    env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (r.exit) throw Error(`${args[0]}: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser("eval", "-b", Buffer.from(code).toString("base64"))); }
async function wait(code: string) { await browser("wait", "--fn", code); }
async function focusWindow() {
  const socket = new WebSocket((await browser("get", "cdp-url")).trim());
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let sequence = 0;
  socket.addEventListener("message", event => {
    const message = JSON.parse(String(event.data)), request = pending.get(message.id);
    if (request) { pending.delete(message.id); clearTimeout(request.timer); message.error ? request.reject(Error("Window focus protocol failed")) : request.resolve(message.result); }
  });
  const send = (method: string, params = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`Window focus timed out: ${method}`)); }, 5000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  let connectionTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      connectionTimer = setTimeout(() => reject(Error("Window focus connection timed out")), 5000);
      socket.addEventListener("open", () => { clearTimeout(connectionTimer); resolve(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(connectionTimer); reject(Error("Window focus connection failed")); }, { once: true });
    });
    const page = (await send("Target.getTargets")).targetInfos.find((target: any) => target.type === "page" && target.url.startsWith(server.url.origin));
    expect(page).toBeDefined();
    const { sessionId } = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
    await send("Page.bringToFront", {}, sessionId);
  } finally {
    clearTimeout(connectionTimer);
    for (const request of pending.values()) { clearTimeout(request.timer); request.reject(Error("Window focus connection closed")); }
    socket.close();
  }
  await wait("document.hasFocus()");
}

async function activate(selector: string) { await browser("focus",selector);await browser("press","Enter"); }
beforeAll(async()=>{
  if(!enabled)return;
  root=await mkdtemp('/tmp/ossie-link-return-');await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
  const draft=buildBlankDraft('document','Synthetic published copy','').canonical;
  if(draft.kind!=='document')throw Error('Document fixture');
  draft.sections[0]!.blocks=[{id:'01K6M000000000000000000005',type:'text',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Synthetic instruction'}]}]}}];
  const publication={id:publicationId,contentId,projectId,kind:'document',title:draft.title,summary:draft.summary,publishedAt:'2026-11-01T00:00:00.000Z',publishedBy:{id:'01K6M000000000000000000004',name:'Synthetic author'},source:{generation:1,revision:1,draftDigest:new Bun.CryptoHasher('sha256').update(JSON.stringify(draft)).digest('hex')},sectionCount:1,blockCount:1,stepCount:0,mediaCount:0};
  const query={q:'',kind:'all',status:'all',sort:'newest',page:1,pageSize:25};
  const project={id:projectId,organizationId:'01K6M000000000000000000006',name:'Synthetic Project',slug:'synthetic',description:'',revision:1,role:'owner',owner:publication.publishedBy,memberCount:1,updatedAt:publication.publishedAt};
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';import{ProjectSharedLinks}from'${resolve('apps/portal/src/ProjectSharedLinks.tsx')}';import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/workspace.css')}';const noop=()=>{};createRoot(document.getElementById('root')).render(<main><button id="shell-action">Shell action</button><ProjectSharedLinks project={${JSON.stringify(project)}} query={${JSON.stringify(query)}} onQuery={noop} onBack={noop} onContents={noop} onAccessLost={noop} onAnalytics={noop}/></main>);`);
  await Bun.write(`${root}/index.html`,'<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:`${root}/dist`}});
  server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(req){
    const path=new URL(req.url).pathname;
    if(path===`/api/projects/${projectId}/shared-links`){if(holdRefresh)await new Promise<void>(resolve=>releases.push(resolve));return Response.json({...query,projectId,canManage:true,publicBaseUrl:'https://synthetic.example',asOf:publication.publishedAt,total:0,counts:{total:0,active:0,expired:0,revoked:0},items:[]});}
    if(path===`/api/projects/${projectId}/link-targets`)return Response.json({projectId,canManage:true,kind:'all',q:'',page:1,pageSize:25,total:1,items:[{content:{id:contentId,projectId,kind:'document',title:draft.title},publication:{id:publicationId,publishedAt:publication.publishedAt}}]});
    if(path===`/api/contents/${contentId}/publications/${publicationId}`)return Response.json({publication,draft});
    if(path===`/api/contents/${contentId}/links`)return Response.json({canManage:true,publicBaseUrl:'https://synthetic.example',organizationSlug:'synthetic-org',projectSlug:'synthetic',publication,publications:[publication],links:[]});
    if(req.method==='POST'&&path.startsWith(`/api/contents/${contentId}/link-operations/`)){writes.push(path);return Response.json({error:'This public Link slug or URL has already been used.',fields:{slug:'Choose a new Link slug.'}},{status:409});}
    if(path.startsWith('/api/'))return new Response('Unexpected fixture API',{status:404});
    const file=Bun.file(`${root}/dist${path.startsWith('/assets/')?path:'/index.html'}`);return await file.exists()?new Response(file):new Response('Not found',{status:404});
  }});
},60_000);
afterAll(async()=>{if(!enabled)return;holdRefresh=false;for(const release of releases.splice(0))release();try{if(started)await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}});
async function form(width:number,height:number){
  holdRefresh=false;for(const release of releases.splice(0))release();
  await browser('set','viewport',String(width),String(height));await browser('open',server.url.origin);
  await wait("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Create Link'&&!b.disabled)");await focusWindow();
  await browser('find','role','button','click','--name','Create Link','--exact');
  await wait("!!document.querySelector('.project-link-create-dialog .document-share-row button')");
  await activate('.project-link-create-dialog .document-share-row button');
  await wait("!!document.querySelector('#document-share-slug')&&!document.querySelector('.project-link-create-dialog')&&!document.querySelector('.document-share-dialog [aria-busy=true]')");
  await browser('fill','#document-share-name','Synthetic duplicate');await browser('fill','#document-share-slug','existing-copy');
  const snapshot=await browser('snapshot','-i');const ref=snapshot.split('\n').find(line=>line.includes('button "Create Link')&&!line.includes('[disabled]'))?.match(/ref=(\w+)/)?.[1];expect(ref).toBeDefined();await activate('@'+ref);
  await wait("document.querySelector('#document-share-slug').getAttribute('aria-invalid')==='true'&&document.activeElement.id==='document-share-slug'");
  expect(await evaluate("document.getElementById('document-share-slug-error').textContent")).toContain('This public Link slug or URL has already been used.');
  await browser('find','role','combobox','click','--name','Expires','--exact');
  await browser('find','role','option','click','--name','Custom date','--exact');
  await browser('focus','#document-share-slug');
  for(let n=0;n<12;n++){await browser('press','Tab');if(await evaluate("document.activeElement.id==='document-share-expiry'"))break;}
  expect(await evaluate("document.activeElement.id")).toBe('document-share-expiry');
}
const focusState="(()=>{const e=document.activeElement,r=e.getBoundingClientRect();return{id:e.id,tag:e.tagName,text:e.textContent,label:e.getAttribute('aria-label'),visible:e.matches(':focus-visible'),hasFocus:document.hasFocus(),inViewport:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1}})()";
native('Escape from duplicate-error date focus returns visible collection context during authorization refresh',async()=>{
  for(const[width,height]of[[1440,1000],[1024,768],[768,1024]]){
    await form(width,height);holdRefresh=true;await browser('press','Escape');
    await wait("!document.querySelector('.document-share-dialog')&&[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Create Link'&&b.disabled)");
    for(const delay of[0,300,700,2000]){if(delay)await browser('wait',String(delay));expect(await evaluate(focusState)).toMatchObject({id:'project-shared-links-heading',tag:'H1',text:'Shared links',visible:true,hasFocus:true,inViewport:true});}
    await browser('press','Tab');const chosen=await evaluate('document.activeElement.id');expect(await evaluate("document.activeElement.type")).toBe('search');
    holdRefresh=false;for(const release of releases.splice(0))release();await wait("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Create Link'&&!b.disabled)");await browser('wait','300');expect(await evaluate('document.activeElement.id')).toBe(chosen);
  }
  expect(writes).toHaveLength(3);
},120_000);

native('dismissing the chooser keeps the original enabled Create Link return',async()=>{
  holdRefresh=false;await browser('open',server.url.origin);await wait("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Create Link'&&!b.disabled)");await focusWindow();
  await browser('find','role','button','click','--name','Create Link','--exact');await wait("!!document.querySelector('.project-link-create-dialog .document-share-row button')");await browser('press','Escape');await wait("!document.querySelector('.project-link-create-dialog')");await browser('wait','300');
  expect(await evaluate(focusState)).toMatchObject({tag:'BUTTON',label:'Create Link',visible:true,hasFocus:true,inViewport:true});
},30_000);
