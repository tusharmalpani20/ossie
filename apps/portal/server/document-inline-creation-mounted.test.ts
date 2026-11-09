import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Production creation surfaces with synthetic callbacks: no database or write API.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-inline-create-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(role: string, name: string) { await browser('find', 'role', role, 'click', '--name', name, '--exact'); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-inline-create-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{buildBlankDraft}from'@ossie/shared';
import{DocumentStepCreateDialog}from'${resolve('apps/portal/src/DocumentStepCreateDialog.tsx')}';
import{DocumentHeaderCreateDialog}from'${resolve('apps/portal/src/DocumentHeaderCreateDialog.tsx')}';
import{DocumentSectionCreateDialog}from'${resolve('apps/portal/src/DocumentSectionCreateDialog.tsx')}';
import{DocumentCalloutCreateDialog}from'${resolve('apps/portal/src/DocumentCalloutCreateDialog.tsx')}';
import{useDraftCalloutCreation}from'${resolve('apps/portal/src/useDraftCalloutCreation.tsx')}';
import{useDraftStepCreation}from'${resolve('apps/portal/src/useDraftStepCreation.tsx')}';
import{useDraftSectionCreation}from'${resolve('apps/portal/src/useDraftSectionCreation.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const draft=buildBlankDraft('document','Synthetic','').canonical,section=draft.sections[0],query=new URL(location.href).searchParams,kind=query.get('kind');if(query.has('drift')||kind?.startsWith('hook-step-'))section.blocks.push({id:'block-a',type:'divider'});const placement={sectionId:section.id,previousBlockId:null,nextBlockId:section.blocks[0]?.id??null};
window.createEvents=[];window.failedOnce=false;function App(){const[open,setOpen]=useState(true),[currentDraft,setDraft]=useState(draft),[conflict,setConflict]=useState(query.has('conflict'));const state={pending:query.has('pending'),unknown:query.has('unknown'),error:'',conflict},common={draft:currentDraft,state,...(query.has('modal')?{}:{inline:true}),onCheck:()=>window.createEvents.push(['check']),onReview:()=>{window.createEvents.push(['review']);setConflict(false)},onClose:()=>{window.createEvents.push(['close']);setOpen(false)}};
const onCreate=async(...args)=>{window.createEvents.push(['create',...args])};return <main style={{padding:20,maxWidth:600}}>{query.has('drift')&&<button onClick={()=>setDraft(old=>({...old,sections:old.sections.map((x,i)=>i===0?{...x,blocks:[{id:'block-b',type:'divider'},...x.blocks]}:x)}))}>Change order</button>}{open&&(kind==='step'?<DocumentStepCreateDialog {...common} placement={placement} onCreate={onCreate}/>:kind==='header'?<DocumentHeaderCreateDialog {...common} placement={placement} onCreate={onCreate}/>:kind==='section'?<DocumentSectionCreateDialog {...common} afterSectionId={null} onCreate={onCreate}/>:<DocumentCalloutCreateDialog {...common} type={kind} placement={placement} onCreate={onCreate}/>)}</main>};
function HookHarness(){const[active,setActive]=useState('draft'),[state,setState]=useState({pending:false,unknown:false,error:'',conflict:false});const flow=useDraftCalloutCreation({inline:true,draft,activeId:active,state,stale:false,create:(type,anchor)=>{window.createEvents.push(['create',type,anchor]);if(kind==='hook-error'&&!window.failedOnce){window.failedOnce=true;return Promise.reject(new Error('Synthetic failure'))}if(kind==='hook-pending')return new Promise(resolve=>{window.resolveCreate=()=>resolve('created-tip')});if(kind==='hook-unknown'){setState({pending:false,unknown:true,error:'Outcome unconfirmed',conflict:false});return new Promise(resolve=>{window.resolveCreate=()=>resolve('created-tip')})}return Promise.resolve('created-tip')},check:()=>{window.createEvents.push(['check']);setState({pending:false,unknown:false,error:'',conflict:false});window.resolveCreate?.()},review:()=>window.createEvents.push(['review']),onSelect:id=>{window.createEvents.push(['select',id]);setActive(id)},onFocus:id=>window.createEvents.push(['focus',id]),onNotice:()=>{}});return <main><button onClick={()=>{flow.open('tip',placement);flow.open('tip',placement)}}>Insert Tip twice</button>{flow.dialog}</main>}
function HookSection(){const[active,setActive]=useState('draft'),[state,setState]=useState({pending:false,unknown:false,error:'',conflict:false});const flow=useDraftSectionCreation({inline:true,draft,activeId:active,state,stale:false,create:(title,anchor)=>{window.createEvents.push(['create',title,anchor]);if(kind==='hook-section-error'&&!window.failedOnce){window.failedOnce=true;return Promise.reject(new Error('Section rejected'))}if(kind==='hook-section-pending')return new Promise(resolve=>{window.resolveCreate=()=>resolve('created-section')});if(kind==='hook-section-unknown'){setState({pending:false,unknown:true,error:'Outcome unconfirmed',conflict:false});return new Promise(resolve=>{window.resolveCreate=()=>resolve('created-section')})}return Promise.resolve('created-section')},check:()=>{window.createEvents.push(['check']);setState({pending:false,unknown:false,error:'',conflict:false});window.resolveCreate?.()},review:()=>window.createEvents.push(['review']),onSelect:id=>{window.createEvents.push(['select',id]);setActive(id)},onNotice:()=>{}});return <main><button onClick={()=>{flow.open(null);flow.open(null)}}>Insert Section twice</button>{active==='created-section'&&<input id="draft-label-section-created-section-title" defaultValue="Untitled Section"/>}{flow.dialog}</main>}
function HookStepRemount(){const[active,setActive]=useState('draft'),[currentDraft,setDraft]=useState(draft),[slot,setSlot]=useState(false),state={pending:false,unknown:false,error:'',conflict:false};const flow=useDraftStepCreation({inline:true,draft:currentDraft,activeId:active,state,stale:false,create:async(title,anchor)=>{window.createEvents.push(['create',title,anchor]);return 'created-step'},check:()=>{},review:()=>window.createEvents.push(['review']),onSelect:setActive,onNotice:()=>{}});return <main><button onClick={()=>flow.open(kind==='hook-step-missing'?{...placement,previousBlockId:'block-a',nextBlockId:null}:placement)}>Open Step</button><button onClick={()=>{setDraft(old=>({...old,sections:old.sections.map((x,i)=>i===0?{...x,blocks:kind==='hook-step-missing'?[]:[{id:'block-b',type:'divider'},...x.blocks]}:x)}));setSlot(v=>!v)}}>Relocate surface</button><div key={String(slot)}>{flow.dialog}</div></main>}
createRoot(document.getElementById('root')).render(<React.StrictMode>{kind?.startsWith('hook-section-')?<HookSection/>:kind?.startsWith('hook-step-')?<HookStepRemount/>:kind?.startsWith('hook-')?<HookHarness/>:<App/>}</React.StrictMode>);`);
  await Bun.write(`${root}/index.html`, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    if (request.method !== 'GET') return new Response('Read-only fixture', { status: 405 });
    const path = new URL(request.url).pathname, file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});
native('ordinary creation stays inline and submits the reviewed target only after explicit action', async () => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    for (const [kind, label, submit] of [['step','Step title','Add Step'],['header','Header title','Add Header'],['tip','','Add Tip'],['alert','','Add Alert']]) {
      await browser('set','viewport',String(width),String(height)); await browser('open',`${server.url.href}?kind=${kind}`);
      await browser('wait','200');
      expect(await evaluate("!!document.querySelector('.document-inline-creation')&&document.querySelector('[role=dialog]')===null&&window.createEvents.length===0")).toBe(true);
      expect(await evaluate("(()=>{const d=document.querySelector('.document-inline-creation > p'),n=document.querySelector('.document-inline-creation .content-note');return d.getBoundingClientRect().height<=1&&n.getBoundingClientRect().height<=1})()")).toBe(true);
      if (label) {
        expect(await evaluate("document.querySelector('.document-inline-creation small').getBoundingClientRect().height<=1")).toBe(true);
        expect(await evaluate("document.activeElement?.tagName")).toBe('INPUT');
        await browser('find','label',label!,'fill','  Synthetic title  ');
        expect(await evaluate('window.createEvents.length')).toBe(0);
      } else expect(await evaluate("document.activeElement?.tagName")).toBe('H3');
      await click('button',submit!); await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='create')");
      const calls = await evaluate('window.createEvents');
      expect(calls.filter((e: string[])=>e[0]==='create')).toHaveLength(1);
      if (label) expect(calls.find((e: string[])=>e[0]==='create')[1]).toBe('Synthetic title');
      expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    }
  }
}, 180_000);
native('Escape cancels an unlocked inline proposal but unknown results require status reconciliation', async () => {
  await browser('open',`${server.url.href}?kind=step`); await browser('wait','--fn',"!!document.querySelector('.document-inline-creation')");
  await browser('find','label','Step title','fill','Unsubmitted'); await browser('press','Escape');
  expect(await evaluate("window.createEvents.map(e=>e[0])")).toEqual(['close']);
  await browser('open',`${server.url.href}?kind=step&unknown=1`); await browser('wait','--fn',"!!document.querySelector('.document-inline-creation')");
  expect(await evaluate("document.querySelector('#new-step-title').disabled")).toBe(true);
  expect(await evaluate("(()=>{const p=document.querySelector('.document-inline-creation > p');return p.textContent.includes('not confirmed')&&p.getBoundingClientRect().height>1})()")).toBe(true);
  await browser('press','Escape'); expect(await evaluate("!!document.querySelector('.document-inline-creation')&&window.createEvents.length===0")).toBe(true);
  await click('button','Check Step insertion status'); expect(await evaluate("window.createEvents.map(e=>e[0])")).toEqual(['check']);
}, 45_000);

native('inline callout submits only once and unknown outcomes remain checkable', async () => {
  await browser('open',`${server.url.href}?kind=hook-success`); await click('button','Insert Tip twice');
  await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='focus')");
  let events=await evaluate('window.createEvents');
  expect(events.filter((e: string[])=>e[0]==='create')).toHaveLength(1);
  expect(events.filter((e: string[])=>e[0]==='select')).toEqual([['select','created-tip']]);
  expect(events.filter((e: string[])=>e[0]==='focus')).toEqual([['focus','created-tip']]);
  expect(await evaluate("document.querySelector('[role=dialog]')===null&&!document.querySelector('.document-inline-creation')")).toBe(true);
  await browser('open',`${server.url.href}?kind=hook-unknown`); await click('button','Insert Tip twice');
  await browser('wait','--fn',"!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Check Tip status')");
  expect(await evaluate("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Check Tip status');return !b.disabled})()")).toBe(true);
  await browser('press','Escape');expect(await evaluate("!!document.querySelector('.document-inline-creation')")).toBe(true);
  await click('button','Check Tip status'); await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='focus')");
  events=await evaluate('window.createEvents');
  expect(events.filter((e: string[])=>e[0]==='create')).toHaveLength(1);
  expect(events.filter((e: string[])=>e[0]==='check')).toHaveLength(1);
  expect(events.filter((e: string[])=>e[0]==='focus')).toEqual([['focus','created-tip']]);
}, 45_000);

native('modal default remains available and inline conflicts require position review', async () => {
  await browser('open',`${server.url.href}?kind=step&modal=1`);
  await browser('wait','--fn',"!!document.querySelector('[role=dialog]')");
  expect(await evaluate("document.querySelector('.document-inline-creation')===null&&document.activeElement?.id==='new-step-title'")).toBe(true);
  await browser('press','Escape');expect(await evaluate("window.createEvents.map(e=>e[0])")).toEqual(['close']);
  await browser('open',`${server.url.href}?kind=section&modal=1`);
  await browser('wait','--fn',"!!document.querySelector('[role=dialog]')");
  await browser('find','label','Section title','fill','Named section');
  expect(await evaluate('window.createEvents.length')).toBe(0);
  await click('button','Add Section');await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='create')");
  expect((await evaluate("window.createEvents.find(e=>e[0]==='create')"))[1]).toBe('Named section');
  await browser('open',`${server.url.href}?kind=step&conflict=1`);await browser('wait','--fn',"!!document.querySelector('.document-inline-creation')");
  await browser('find','label','Step title','fill','Review first');
  expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Add Step').disabled")).toBe(true);
  expect(await evaluate('window.createEvents.length')).toBe(0);
  await click('button','Review current position');
  await click('button','Add Step');await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='create')");
  const events=await evaluate('window.createEvents');
  expect(events.filter((e: string[])=>e[0]==='review')).toHaveLength(1);
  expect(events.filter((e: string[])=>e[0]==='create')).toHaveLength(1);
}, 45_000);

native('a definitely rejected inline callout retains its target for an explicit retry', async () => {
  await browser('open',`${server.url.href}?kind=hook-error`);await click('button','Insert Tip twice');
  await browser('wait','--fn',"document.querySelector('.document-inline-creation')?.textContent.includes('Synthetic failure')");
  expect(await evaluate("document.querySelector('[role=dialog]')===null&&window.createEvents.filter(e=>e[0]==='create').length===1")).toBe(true);
  await click('button','Add Tip');await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='focus')");
  const creates=await evaluate("window.createEvents.filter(e=>e[0]==='create')");
  expect(creates).toHaveLength(2);expect(creates[1]).toEqual(creates[0]);
}, 45_000);

native('an inline Step retains its title and requires reviewing a changed insertion gap', async () => {
  await browser('open',`${server.url.href}?kind=step&drift=1`);await browser('wait','--fn',"!!document.querySelector('.document-inline-creation')");
  await browser('find','label','Step title','fill','Retained title');await click('button','Change order');
  expect(await evaluate("document.querySelector('#new-step-title').value")).toBe('Retained title');
  expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Add Step').disabled")).toBe(true);
  expect(await evaluate('window.createEvents.length')).toBe(0);
  await click('button','Review current position');await click('button','Add Step');
  await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='create')");
  const create=await evaluate("window.createEvents.find(e=>e[0]==='create')");
  expect(create[1]).toBe('Retained title');expect(create[2].previousBlockId).toBeNull();expect(create[2].nextBlockId).toBe('block-b');
}, 45_000);

native('moving an inline Step surface preserves its proposal and original review snapshot', async () => {
  await browser('open',`${server.url.href}?kind=hook-step-remount`);await click('button','Open Step');
  await browser('find','label','Step title','fill','Preserve across move');await click('button','Relocate surface');
  expect(await evaluate("document.querySelector('#new-step-title').value")).toBe('Preserve across move');
  expect(await evaluate("document.querySelector('.document-inline-creation').textContent.includes('block order changed')")).toBe(true);
  expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Add Step').disabled")).toBe(true);
  expect(await evaluate("window.createEvents.filter(e=>e[0]==='create').length")).toBe(0);
  await click('button','Review current position');await click('button','Add Step');
  await browser('wait','--fn',"window.createEvents.some(e=>e[0]==='create')");
  const create=await evaluate("window.createEvents.find(e=>e[0]==='create')");
  expect(create[1]).toBe('Preserve across move');expect(create[2].nextBlockId).toBe('block-b');
}, 45_000);

native('a removed inline Step anchor retains the proposal and blocks submission', async () => {
  await browser('open',`${server.url.href}?kind=hook-step-missing`);await click('button','Open Step');
  await browser('find','label','Step title','fill','Keep this title');await click('button','Relocate surface');
  expect(await evaluate("document.querySelector('#new-step-title').value")).toBe('Keep this title');
  expect(await evaluate("document.querySelector('.document-inline-creation').textContent.includes('selected position is no longer available')")).toBe(true);
  expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Add Step').disabled")).toBe(true);
  expect(await evaluate("window.createEvents.filter(e=>e[0]==='create').length")).toBe(0);
  await click('button','Cancel');
  expect(await evaluate("document.querySelector('.document-inline-creation') === null")).toBe(true);
}, 45_000);

native('inline Section creates once immediately and focuses its title, with unknown and failure recovery', async () => {
  await browser('open',`${server.url.href}?kind=hook-section-success`);await click('button','Insert Section twice');
  await browser('wait','--fn',"document.activeElement?.id==='draft-label-section-created-section-title'");
  let events=await evaluate('window.createEvents');
  expect(events.filter((e: string[])=>e[0]==='create')).toHaveLength(1);
  expect(events.find((e: string[])=>e[0]==='create')[1]).toBe('Untitled Section');
  expect(events.find((e: string[])=>e[0]==='create')[2].nextSectionId).toBeNull();
  expect(await evaluate("!document.querySelector('.document-inline-creation')&&document.querySelector('[role=dialog]')===null")).toBe(true);
  await browser('open',`${server.url.href}?kind=hook-section-unknown`);await click('button','Insert Section twice');
  await browser('wait','--fn',"!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Check Section insertion status')");
  expect(await evaluate("document.querySelector('.document-inline-creation').textContent.includes('not confirmed')")).toBe(true);
  await click('button','Check Section insertion status');await browser('wait','--fn',"document.activeElement?.id==='draft-label-section-created-section-title'");
  events=await evaluate('window.createEvents');expect(events.filter((e: string[])=>e[0]==='create')).toHaveLength(1);expect(events.filter((e: string[])=>e[0]==='check')).toHaveLength(1);
  await browser('open',`${server.url.href}?kind=hook-section-error`);await click('button','Insert Section twice');
  await browser('wait','--fn',"document.querySelector('.document-inline-creation')?.textContent.includes('Section rejected')");
  expect(await evaluate("document.querySelector('#new-section-title').value")).toBe('Untitled Section');
  await click('button','Add Section');await browser('wait','--fn',"document.activeElement?.id==='draft-label-section-created-section-title'");
  events=await evaluate('window.createEvents');const creates=events.filter((e: string[])=>e[0]==='create');expect(creates).toHaveLength(2);expect(creates[1]).toEqual(creates[0]);
}, 45_000);

native('ordinary pending Section and Tip show status without a creation form', async () => {
  for (const [kind, button, label] of [['hook-section-pending','Insert Section twice','Adding Section…'],['hook-pending','Insert Tip twice','Adding Tip…']]) {
    await browser('open',`${server.url.href}?kind=${kind}`);await click('button',button!);
    await browser('wait','--fn',"!!document.querySelector('[role=status]')");
    expect(await evaluate("document.querySelector('[role=status]').textContent")).toBe(label);
    expect(await evaluate("!document.querySelector('.document-inline-creation form')&&!document.querySelector('.document-inline-creation button')")).toBe(true);
    expect(await evaluate("window.createEvents.filter(e=>e[0]==='create').length")).toBe(1);
    await evaluate('window.resolveCreate();true');
    await browser('wait','--fn',"!document.querySelector('.document-inline-creation')");
  }
}, 45_000);
