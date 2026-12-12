import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBlankDraft } from '@ossie/shared';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { runFreshSourceProcess } from './fresh-source-process';

// Trusted pointer input exercises capture and exact gap resolution. The modeled
// peer update changes only fixture state; no server or collaborative writes occur.
const A='0000000000000000000000000A', B='0000000000000000000000000B', C='0000000000000000000000000C';
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-canvas-drag-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function point(selector: string) {
  return await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
}
async function move(position: { x: number; y: number }) { if(!Number.isFinite(position.x)||!Number.isFinite(position.y))throw Error('Invalid pointer coordinates: '+JSON.stringify(position)); await browser('mouse', 'move', String(Math.round(position.x)), String(Math.round(position.y))); }
async function start(id = 'a') { await move(await point(`[aria-label="Drag ${id} to move; press Enter for move controls"]`)); await browser('mouse', 'down', 'left'); }
async function drop(selector: string) { await move(await point(selector)); await browser('mouse', 'up', 'left'); }
async function open(width = 1280, query = '') {
  await browser('set', 'viewport', String(width), '844'); await browser('open', server.url.href + query); await browser('wait', '--text', 'Canvas drag fixture');
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-canvas-drag-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const draft = buildBlankDraft('document', 'Synthetic drag Document', '').canonical;
  await Bun.write(`${root}/fixture.tsx`, `import React,{useState}from'react';import{createRoot}from'react-dom/client';
import{DocumentBlockMoveHandle}from'${resolve('apps/portal/src/DocumentBlockMoveHandle.tsx')}';
import{useDocumentCanvasDrag}from'${resolve('apps/portal/src/DocumentCanvasDrag.tsx')}';
const A='0000000000000000000000000A',B='0000000000000000000000000B',C='0000000000000000000000000C';const initial={...${JSON.stringify(draft)},sections:[{id:'first',title:'First',blocks:[A,B,C].map(id=>({id,type:'divider'}))},{id:'second',title:'Second',blocks:[]}]};window.choices=[];window.starts=0;window.clicks=0;
function App(){const[draft,setDraft]=useState(new URL(location.href).searchParams.has('null')?null:initial),[disabled,setDisabled]=useState(new URL(location.href).searchParams.has('disabled')),[scope,setScope]=useState('one');
const drag=useDocumentCanvasDrag({draft,disabled,scopeKey:scope,onGestureStart:()=>{window.starts++;return !window.rejectGesture},onChoose:(id,snapshot,destination)=>window.choices.push({id,destination,frozen:Object.isFrozen(snapshot)&&Object.isFrozen(snapshot.sections)&&Object.isFrozen(snapshot.sections[0].blocks[0]),ids:snapshot.sections[0].blocks.map(b=>b.id)})});
window.retire=kind=>kind==='disabled'?setDisabled(true):kind==='scope'?setScope('two'):setDraft({...draft,sections:draft.sections.map((s,i)=>i? s:{...s,blocks:[...s.blocks].reverse()})});
return <main className={new URL(location.href).searchParams.has('long')?'long':''}><h1>Canvas drag fixture</h1><div className="document-editor-canvas">{(draft??initial).sections.map(section=><section key={section.id}><h2>{section.title}</h2><div className="gap" data-canvas-gap-section={section.id} data-canvas-gap-after=""/>{section.blocks.map(block=><React.Fragment key={block.id}><article data-document-block-id={block.id}><DocumentBlockMoveHandle name={block.id.slice(-1).toLowerCase()} disabled={disabled} dragProps={drag.handleProps(block.id)} onMove={()=>window.clicks++}/>{block.id}</article><div className="gap" data-canvas-gap-section={section.id} data-canvas-gap-after={block.id}/></React.Fragment>)}</section>)}<div style={{display:'none'}} data-canvas-gap-section="second" data-canvas-gap-after=""/></div><output data-dragging={drag.draggingId??''} data-target={JSON.stringify(drag.dropTarget)}>{drag.announcement}</output></main>}
createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><head><style>body{margin:0;font-family:sans-serif}main{margin:20px auto;width:min(700px,calc(100% - 40px))}h1{font-size:22px}h2{font-size:16px}.document-editor-canvas{border:1px solid;padding:12px}.long article{height:320px}.gap{height:20px}article{height:60px;background:#eee;display:flex;align-items:center;gap:20px}button{width:40px;height:40px;margin-left:10px}</style></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname, file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native('canvas drag chooses frozen exact gaps across and within Sections at desktop and narrow widths', async () => {
  for (const width of [1280, 390]) {
    await open(width); await start(); await move(await point('[data-canvas-gap-after$="B"]'));
    expect(await evaluate('document.querySelector("output").dataset.dragging')).toBe(A);
    expect(await evaluate('JSON.parse(document.querySelector("output").dataset.target)')).toEqual({ sectionId: 'first', previousBlockId: B, nextBlockId: C });
    await browser('mouse', 'up', 'left');
    expect(await evaluate('window.choices')).toEqual([{ id: A, destination: { sectionId: 'first', previousBlockId: B, nextBlockId: C }, frozen: true, ids: [A, B, C] }]);
    await start('b'); await drop('[data-canvas-gap-section="second"]');
    expect(await evaluate('window.clicks')).toBe(0);
    expect(await evaluate('!!document.querySelector("[role=menu]")')).toBe(false);
    expect(await evaluate('window.choices[1].destination')).toEqual({ sectionId: 'second', previousBlockId: null, nextBlockId: null });
    expect(await evaluate('Array.from(document.querySelectorAll("[data-document-block-id]")).map(e=>e.dataset.documentBlockId)')).toEqual([A, B, C]);
    expect(await evaluate('document.querySelector("output").dataset.dragging')).toBe('');
  }
}, 90_000);

native('canvas drag ignores short gestures, original neighboring gaps, cancellation and stale scopes or order', async () => {
  for (const query of ['?disabled','?null']) {
    await open(1280, query); await start(); await drop('[data-canvas-gap-after$="C"]');
    expect(await evaluate('window.starts')).toBe(0); expect(await evaluate('window.choices.length')).toBe(0);
  }
  await open();
  const origin = await point('[aria-label="Drag a to move; press Enter for move controls"]'); await start(); await move({ x: origin.x + 5, y: origin.y }); await browser('mouse', 'up', 'left');
  expect(await evaluate('window.starts')).toBe(0);
  await browser('wait', '--fn', 'document.querySelectorAll("[role=menuitem]").length===3');
  await browser('press', 'Escape');
  await browser('wait', '--fn', '!document.querySelector("[role=menu]")');
  for (const gap of ['[data-canvas-gap-section="first"][data-canvas-gap-after=""]', '[data-canvas-gap-after$="A"]']) { await start(); await drop(gap); }
  expect(await evaluate('window.choices.length')).toBe(0);
  await start(); await move(await point('[data-canvas-gap-after$="C"]')); await browser('press', 'Escape'); await browser('mouse', 'up', 'left');
  expect(await evaluate('window.choices.length')).toBe(0);
  for (const kind of ['scope', 'order', 'disabled']) {
    await open(); await start(); await move(await point('[data-canvas-gap-after$="C"]')); await evaluate(`window.retire(${JSON.stringify(kind)});true`);
    await browser('wait', '--fn', 'document.querySelector("output").dataset.dragging===""'); await browser('mouse', 'up', 'left');
    expect(await evaluate('window.choices.length')).toBe(0);
  }
  await open(); await start(); await move(await point('[data-canvas-gap-after$="C"]'));
  await evaluate('(()=>{const e=document.querySelector("button"); for(let i=0;i<5;i++)if(e.hasPointerCapture(i))e.releasePointerCapture(i);return true})()'); await browser('mouse', 'up', 'left');
  expect(await evaluate('window.choices.length')).toBe(0);
  await evaluate('window.rejectGesture=true'); await start(); await drop('[data-canvas-gap-after$="C"]');
  expect(await evaluate('window.choices.length')).toBe(0);
}, 120_000);


native('long canvas drag scrolls near the page edge and stops on cancellation or outside the canvas', async () => {
  await open(1280, '?long'); await start();
  const inside = await point('.document-editor-canvas'); await move({ x: inside.x, y: 834 });
  await browser('wait', '--fn', 'scrollY>60');
  expect(await evaluate('scrollY>60')).toBe(true);
  expect(await evaluate('JSON.parse(document.querySelector("output").dataset.target)!==null')).toBe(true);
  await move({ x: 10, y: 834 });
  await evaluate('window.stoppedAt=scrollY;window.stopTime=performance.now();true');
  await browser('wait', '--fn', 'performance.now()-window.stopTime>180');
  expect(await evaluate('scrollY')).toBe(await evaluate('window.stoppedAt'));
  await move({ x: inside.x, y: 834 }); await browser('wait', '--fn', 'scrollY>window.stoppedAt');
  await browser('press', 'Escape');
  await evaluate('window.stoppedAt=scrollY;window.stopTime=performance.now();true');
  await browser('wait', '--fn', 'performance.now()-window.stopTime>180');
  expect(await evaluate('scrollY')).toBe(await evaluate('window.stoppedAt'));
  await browser('mouse', 'up', 'left');
  expect(await evaluate('window.choices.length')).toBe(0);
}, 60_000);
