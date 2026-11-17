import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Actual compact destination dialogs with synthetic callbacks; no collaboration or SQL.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-compact-move-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function wait(code: string) { await browser('wait', '--fn', code); }
async function ref(role: string, name: string) {
  const snapshot = await browser('snapshot', '-i');
  const found = snapshot.split('\n').find(line => line.includes(`${role} ${JSON.stringify(name)}`))?.match(/ref=(\w+)/)?.[1];
  if (!found) throw Error(`Missing ${role}: ${name}\n${snapshot}`); return '@' + found;
}
async function click(role: string, name: string) { await browser('click', await ref(role, name)); }
beforeAll(async()=>{
 if(!enabled)return;
 root=await mkdtemp('/tmp/ossie-compact-move-');await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
 await Bun.write(`${root}/fixture.tsx`, `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{buildBlankDraft}from'@ossie/shared';
import{DocumentMoveDialog}from'${resolve('apps/portal/src/DocumentMoveDialog.tsx')}';import{DocumentSectionMoveDialog}from'${resolve('apps/portal/src/DocumentSectionMoveDialog.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const id=n=>'000000000000000000000000'+n,section=(n,title,blocks)=>({id:id(n),title,blocks:blocks.map(n=>({id:id(n),type:'divider'}))}),initial={...buildBlankDraft('document','Synthetic move','').canonical,sections:[section('01','First',['0A','0B']),section('02','Second',['0C']),section('03','Empty',[])]};window.moves=[];window.closeCount=0;window.checks=0;
function App(){const params=new URL(location.href).searchParams,[draft,setDraft]=useState(initial),state={pending:params.has('pending'),unknown:params.has('unknown'),conflict:params.has('conflict'),error:''},callbacks={draft,state,onMove:async move=>{window.moves.push(move)},onClose:()=>window.closeCount++,onReview:()=>{},onCheck:()=>window.checks++};window.remote=()=>setDraft({...draft,sections:params.has('section')?[draft.sections[1],draft.sections[0],draft.sections[2]]:draft.sections.map((s,i)=>i?s:{...s,blocks:[...s.blocks].reverse()})});return params.has('section')?<DocumentSectionMoveDialog {...callbacks} sectionId={id('01')}/>:<DocumentMoveDialog {...callbacks} blockId={id('0A')} name="Divider"/>}createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') return new Response('Read-only fixture', { status: 405 });
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

async function open(width:number,query=''){
 await browser('set','viewport',String(width),'844');await browser('open',server.url.href+query);
 await wait('!!document.querySelector("[role=dialog]")');
}
async function choose(index:number,label:string){await browser('focus',`.document-move-review > label:nth-of-type(${index}) [data-slot=select-trigger]`);await browser('press','ArrowDown');await wait('!!document.querySelector("[aria-expanded=true]")');await click('option',label)}
async function stable(){expect(await evaluate('document.querySelectorAll("[data-ordering-handle], [role=list]").length')).toBe(0);expect(await evaluate('[...document.querySelectorAll(".document-move-actions button")].map(e=>e.getAttribute("aria-label")||e.textContent)')).toEqual(['Cancel','Move']);expect(await evaluate("document.querySelector('.document-move-actions button[aria-label=\"Move\"]').disabled")).toBe(true);expect(await evaluate('(()=>{const r=document.querySelector("[role=dialog]").getBoundingClientRect();return r.width<=440&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()')).toBe(true)}
const id=(n:string)=>'000000000000000000000000'+n;
native('compact block and Section dialogs keep exact neighbor proposals with no-op guards at both widths',async()=>{
 for(const width of [1280,390]){
  await open(width);await stable();await choose(1,'Second');await click('button','Move');
  expect(await evaluate('window.moves')).toEqual([{blockId:id('0A'),source:{sectionId:id('01'),previousBlockId:null,nextBlockId:id('0B')},destination:{sectionId:id('02'),previousBlockId:null,nextBlockId:id('0C')}}]);
  expect(await evaluate('window.closeCount')).toBe(1);
  await open(width,'?section');await stable();await choose(1,'3 · At the end');await click('button','Move');
  expect(await evaluate('window.moves')).toEqual([{sectionId:id('01'),source:{previousSectionId:null,nextSectionId:id('02')},destination:{previousSectionId:id('03'),nextSectionId:null}}]);
  expect(await evaluate('window.closeCount')).toBe(1);
 }
},60_000);
native('compact move dialogs retain stale review, unknown status checks and pending dismissal locks',async()=>{
 for(const section of [false,true]){
  const query=section?'?section':'?block';await open(390,query);await evaluate('window.remote();true');
  await wait('!!document.querySelector("[role=alert]")');expect(await evaluate('[...document.querySelectorAll("[data-slot=select-trigger]")].every(e=>e.disabled)')).toBe(true);
  expect(await evaluate("document.querySelector('.document-move-actions button[aria-label=\"Move\"]').disabled")).toBe(true);
  await click('button',section?'Review current Section order':'Review current position');await wait('!document.querySelector("[role=alert]")');
  expect(await evaluate('[...document.querySelectorAll("[data-slot=select-trigger]")].every(e=>!e.disabled)')).toBe(true);expect(await evaluate('window.moves.length')).toBe(0);
  await open(390,query+'&unknown');expect(await evaluate('document.querySelector(".document-move-actions button").disabled')).toBe(true);expect(await evaluate('document.querySelector("[data-slot=dialog-close]")===null')).toBe(true);
  await browser('press','Escape');expect(await evaluate('window.closeCount')).toBe(0);await click('button',section?'Check Section move status':'Check move status');expect(await evaluate('window.checks')).toBe(1);expect(await evaluate('window.moves.length')).toBe(0);
  await open(390,query+'&pending');await browser('press','Escape');expect(await evaluate('window.closeCount')).toBe(0);expect(await evaluate('[...document.querySelectorAll(".document-move-actions button")].every(e=>e.disabled)')).toBe(true);
 }
},60_000);

native('compact move selectors open by pointer after dialog entry at both widths',async()=>{
 for(const width of [1280,390])for(const section of [false,true]){
  await open(width,section?'?section':'');
  await wait('[...document.querySelector("[role=dialog]").getAnimations()].every(a=>a.playState!=="running")');
  await browser('screenshot',`/tmp/ossie-compact-move-${section?'section':'block'}-${width}.png`,'--full');
  await browser('click','.document-move-review > label:first-of-type [data-slot=select-trigger]');
  await wait('!!document.querySelector("[aria-expanded=true]")');
  expect(await evaluate('[...document.querySelectorAll("[role=option]")].filter(e=>e.checkVisibility()).length')).toBe(3);
  await browser('press','Escape');expect(await evaluate('window.moves.length')).toBe(0);
 }
},60_000);
