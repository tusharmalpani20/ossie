import { beforeAll, afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Actual component and loaded image geometry; synthetic Chrome broker responses.
// OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/capture-redaction-ui-mounted.test.ts
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = enabled ? test : test.skip;
const session = `ossie-redaction-ui-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const p = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  if (code) throw Error(err || out); return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function wait(name: string) { await browser('wait', '--fn', `document.body.textContent.includes(${JSON.stringify(name)}) || [...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')===${JSON.stringify(name)})`); }
async function click(name: string) { await browser('get', 'text', 'body'); await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-capture-redaction-ui-111-');
  await symlink(resolve('apps/extension/node_modules'), `${root}/node_modules`);
  const repo = resolve('.');
  await Bun.write(`${root}/fixture.tsx`, `import React,{useState} from '${repo}/apps/extension/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/extension/node_modules/react-dom/client.js';
import {flushSync} from '${repo}/apps/extension/node_modules/react-dom/index.js';
import {CaptureRedaction} from '${repo}/apps/extension/src/CaptureRedaction.tsx';
import {canonicalCaptureRedactionProposal} from '${repo}/packages/shared/src/index.ts';
import '${repo}/packages/ui/src/styles/globals.css';
const id=n=>'01K6M00000000000000000000'+n;
const op='abcdef01-2345-0000-0000-123456789abc';
const canvas=document.createElement('canvas');canvas.width=100;canvas.height=80;
const ctx=canvas.getContext('2d');ctx.fillStyle='#fafaff';ctx.fillRect(0,0,100,80);ctx.fillStyle='#1f0f4d';ctx.fillText('Source image',5,15);
let original={dataUrl:canvas.toDataURL(),source:{width:100,height:80},previewDimensions:{width:100,height:80}};
ctx.fillStyle='black';ctx.fillRect(20,16,30,16);const derived=canvas.toDataURL();const thumb=document.createElement('canvas');thumb.width=480;thumb.height=320;thumb.getContext('2d').fillRect(30,30,100,60);const thumbnail=thumb.toDataURL();
const baseline=()=>({scope:{instanceId:id(1),origin:'http://localhost:4301',instanceLabel:'Ossie local',actorId:id(2),organizationId:id(3),organizationName:'Fact Book',projectId:id(4),projectName:'Wikipedia guides',kind:'document'},session:{id:id(5),state:'paused',revision:4,confirmedCount:4,contentId:null},status:'reviewing',pending:false,finishUnknown:false,error:null,shortcut:null,saved:null,redaction:{pending:null,results:[]}});
const f=window.fixture={log:[],selected:[],cancelled:0,denied:[],mode:'ready',state:baseline(),binding:'original',disabled:false,source:{width:100,height:80}};
async function receipt(p){const bytes=new TextEncoder().encode(canonicalCaptureRedactionProposal({captureSessionId:id(5),...p}));const hash=await crypto.subtle.digest('SHA-256',bytes);return{operationId:op,captureSessionId:id(5),actionId:id(6),sourceAssetId:id(7),assetId:id(8),proposalDigest:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),width:f.source.width,height:f.source.height,createdAt:'2026-10-08T00:00:00.000Z'}}
window.chrome={runtime:{sendMessage:async m=>{f.log.push(m.action);if(m.action==='captureState'&&f.holdRecovery)return new Promise(r=>f.resolveRecovery=()=>r({ok:true,data:structuredClone(f.state)}));if(m.action==='captureState')return{ok:true,data:structuredClone(f.state)};
if(m.action==='captureCreateRedaction'){if(f.mode==='command401'||f.mode==='command403')return{ok:false,status:Number(f.mode.slice(7)),error:'Access lost'};f.proposal=structuredClone(m.proposal);if(f.mode==='reject')return{ok:false,error:'Rejected before POST'};if(f.mode==='held')return new Promise(r=>f.release=async(status=200)=>{if(status!==200){r({ok:false,status,error:'Access lost'});return;}const row=await receipt(m.proposal);f.state.redaction={pending:null,results:[row]};r({ok:true,data:structuredClone(f.state)})});if(f.mode==='unknown'){f.state.redaction.pending={operationId:op,proposal:m.proposal};return{ok:false,error:'Unconfirmed'}};const row=await receipt(m.proposal);f.state.redaction={pending:null,results:[row]};return{ok:true,data:structuredClone(f.state)}}
if(m.action==='captureCheckRedaction'){const p=f.state.redaction.pending.proposal;f.state.redaction={pending:null,results:f.mode==='absent'?[]:[await receipt(p)]};return{ok:true,data:structuredClone(f.state)}}
if(m.action==='capturePreview'&&f.mode==='preview403')return{ok:false,status:403,error:'Access lost'};if(m.action==='capturePreview'&&f.mode==='previewHeld')return new Promise(r=>f.denyPreview=()=>r({ok:false,status:403,error:'Access lost'}));if(m.action==='capturePreview')return{ok:true,data:{dataUrl:f.source.width===1001?thumbnail:derived,source:{width:f.mode==='mismatch'?99:f.source.width,height:f.source.height}}};throw Error('Unexpected command')}}};
const root=createRoot(document.getElementById('root'));
function App(){const[state,setState]=useState(f.state);f.setState=setState;return <><header>Ossie · synthetic broker fixture</header><p>Ossie local · Fact Book · Wikipedia guides</p><CaptureRedaction binding={f.binding} capture={state} action={{actionId:id(6),sourceAssetId:id(7),altText:'Captured source'}} original={f.mode==='restart'?null:original} disabled={f.disabled} onState={s=>{f.state=s;setState(s)}} onSelect={r=>f.selected.push(r)} onCancel={()=>f.cancelled++} onAccessLost={m=>f.denied.push(m)}/><button>Whole-capture Discard</button></>}
f.reset=(mode='ready')=>{flushSync(()=>root.render(null));f.log=[];f.selected=[];f.cancelled=0;f.denied=[];f.holdRecovery=false;f.mode=mode;f.state=baseline();f.source={width:mode==='thumbnail'||mode==='restart'?1001:100,height:mode==='thumbnail'||mode==='restart'?667:80};original={dataUrl:f.source.width===1001?thumbnail:canvas.toDataURL(),source:f.source,previewDimensions:f.source.width===1001?{width:480,height:320}:{width:100,height:80}};if(mode==='restart')f.state.redaction.pending={operationId:op,proposal:{actionId:id(6),sourceAssetId:id(7),region:{x:.2,y:.2,width:.3,height:.2},confirmation:true}};f.binding='original';f.disabled=false;flushSync(()=>root.render(<App/>));};
f.seedOld=async()=>{const old=await receipt({actionId:id(6),sourceAssetId:id(7),region:{x:.2,y:.2,width:.3,height:.2},confirmation:true});old.operationId='abcdef01-2345-0000-0000-123456789abd';f.state.redaction.results=[old];flushSync(()=>f.setState(structuredClone(f.state)));};
f.replace=()=>{f.binding='replacement';flushSync(()=>root.render(<App/>));};
f.hold=name=>{const b=[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())===name);return b[Object.keys(b).find(k=>k.startsWith('__reactProps$'))].onClick};
f.reset();`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html data-ossie-theme="ossie-pop"><head><style>body{margin:0;padding:12px;max-width:420px;font-family:var(--font-body);color:var(--foreground);background:var(--background)}header{font-weight:bold;margin-bottom:12px}body>p{margin:12px 0}</style></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/extension/node_modules/react'), 'react-dom': resolve('apps/extension/node_modules/react-dom'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname, file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
  console.info(`Synthetic CaptureRedaction fixture: ${server.url.href}`);
  await browser('open', server.url.href);
  await wait('True Redaction');
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); if (root && Bun.env.OSSIE_KEEP_UI_FIXTURE !== '1') await rm(root, { recursive: true, force: true }); }
  console.info(Bun.env.OSSIE_KEEP_UI_FIXTURE === '1' ? `Closed browser/listener; retained synthetic fixture at ${root}/dist` : 'Closed synthetic CaptureRedaction browser, listener and temporary files.');
});
async function review(mode = 'ready') {
  await evaluate(`fixture.reset('${mode}')`);
  await browser('wait', '--fn', "![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Add area').disabled");
  await click('Add area'); await click('Review redaction');
}
nativeTest('creating a copy never selects it; loaded geometry permits explicit selection at both widths', async () => {
  for (const width of [420, 320]) {
    await browser('set', 'viewport', String(width), '844'); await review();
    expect(await evaluate('fixture.log')).toEqual([]);
    expect(await evaluate("document.activeElement?.textContent")).toBe('Create a redacted copy?');
    await click('Create redacted copy');
    await browser('wait', '--fn', "!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy'&&!b.disabled)");
    expect(await evaluate('fixture.selected.length')).toBe(0);
    expect(await evaluate("document.activeElement?.textContent")).toBe('Redacted copy created');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await click('Use redacted copy');
    expect(await evaluate('fixture.selected.length')).toBe(1);
    expect(await evaluate('fixture.log')).toEqual(['captureCreateRedaction', 'capturePreview']);
  }
}, 30000);
nativeTest('real fit-inside thumbnail rounding permits explicit selection', async () => {
  await review('thumbnail'); await click('Create redacted copy');
  await browser('wait', '--fn', "!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy'&&!b.disabled)");
  expect(await evaluate("document.querySelector('.capture-redaction-preview').naturalWidth")).toBe(480);
  await click('Use redacted copy');
  expect(await evaluate('fixture.selected[0].width')).toBe(1001);
  expect(await evaluate('fixture.selected[0].height')).toBe(667);
}, 30000);
nativeTest('restart exact Check permits verified derivative selection without original preview', async () => {
  await evaluate("fixture.reset('restart')"); await click('Check exact attempt');
  await browser('wait', '--fn', "!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy'&&!b.disabled)");
  expect(await evaluate('fixture.selected.length')).toBe(0);
  await click('Use redacted copy');
  expect(await evaluate('fixture.selected.length')).toBe(1);
  expect(await evaluate('fixture.log')).toEqual(['captureCheckRedaction', 'capturePreview']);
}, 30000);
nativeTest('unknown creation freezes the area and uses exact Check without a second Create', async () => {
  await review('unknown'); await click('Create redacted copy');
  await wait('Check exact attempt');
  expect(await evaluate("document.querySelector('.crop-stage button').disabled")).toBe(true);
  expect(await evaluate("[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Whole-capture Discard'&&!b.disabled)")).toBe(true);
  await click('Check exact attempt');
  await wait('Use redacted copy');
  expect(await evaluate('fixture.log')).toEqual(['captureCreateRedaction', 'captureState', 'captureCheckRedaction', 'capturePreview']);
  expect(await evaluate('fixture.selected.length')).toBe(0);
}, 30000);
nativeTest('an older same-area receipt cannot resolve a newer lost-response attempt', async () => {
  await review('unknown'); await evaluate('(async()=>{await fixture.seedOld();return null})()');
  await click('Create redacted copy'); await wait('Check exact attempt');
  expect(await evaluate('document.body.textContent')).not.toContain('Redacted copy created');
  expect(await evaluate('fixture.log')).toEqual(['captureCreateRedaction', 'captureState']);
  await click('Check exact attempt');
  await browser('wait', '--fn', "!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy'&&!b.disabled)");
  await click('Use redacted copy');
  expect(await evaluate('fixture.selected[0].operationId')).toBe('abcdef01-2345-0000-0000-123456789abc');
}, 30000);
nativeTest('a rejected new Create cannot reinterpret a prior same-area receipt as success', async () => {
  await review('reject'); await evaluate('(async()=>{await fixture.seedOld();return null})()');
  await click('Create redacted copy'); await wait('Review retry');
  expect(await evaluate('document.body.textContent')).not.toContain('Redacted copy created');
  expect(await evaluate('fixture.log')).toEqual(['captureCreateRedaction', 'captureState']);
  expect(await evaluate('fixture.selected.length')).toBe(0);
}, 30000);
nativeTest('confirmed absence retains the area and requires another explicit review before retry', async () => {
  await review('unknown'); await click('Create redacted copy');
  await wait('Check exact attempt');
  await evaluate("fixture.mode='absent'"); await click('Check exact attempt');
  await wait('Review retry');
  expect(await evaluate("!!document.querySelector('.crop-selection')")).toBe(true);
  expect(await evaluate("[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Create redacted copy')")).toBe(false);
  expect(await evaluate("fixture.log.filter(s=>s==='captureCreateRedaction').length")).toBe(1);
  await click('Review retry');
  expect(await evaluate("fixture.log.filter(s=>s==='captureCreateRedaction').length")).toBe(1);
  await evaluate("fixture.mode='ready'"); await click('Create redacted copy');
  await wait('Use redacted copy');
  expect(await evaluate("fixture.log.filter(s=>s==='captureCreateRedaction').length")).toBe(2);
}, 30000);
nativeTest('an incompatible derivative cannot be selected', async () => {
  await review('mismatch'); await click('Create redacted copy');
  await wait('The redacted preview could not be confirmed.');
  expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy').disabled")).toBe(true);
  expect(await evaluate('fixture.selected.length')).toBe(0);
  await evaluate("fixture.mode='ready'"); await click('Retry copy preview');
  await browser('wait', '--fn', "!![...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.textContent)==='Use redacted copy'&&!b.disabled)");
  expect(await evaluate("fixture.log.filter(s=>s==='captureCreateRedaction').length")).toBe(1);
}, 30000);
nativeTest('retained Create callback and late bytes cannot affect a replacement capture', async () => {
  await review(); await evaluate("fixture.held=fixture.hold('Create redacted copy');fixture.replace();fixture.held()");
  expect(await evaluate('fixture.log')).toEqual([]);
  await review('held'); await click('Create redacted copy'); await browser('wait', '--fn', '!!fixture.release');
  await evaluate('(async()=>{fixture.replace();await fixture.release();return null})()');
  await wait('True Redaction');
  expect(await evaluate('fixture.log')).toEqual(['captureCreateRedaction']);
  expect(await evaluate('fixture.selected.length')).toBe(0);
  expect(await evaluate('document.body.textContent')).not.toContain('Redacted copy created');
}, 30000);

for (const mode of ['command401', 'command403', 'preview403']) nativeTest(`definite ${mode} hides private pixels and signals access loss`, async () => {
  await review(mode); await click('Create redacted copy');
  await wait('Capture access lost');
  await browser('wait', '--fn', 'fixture.denied.length===1');
  expect(await evaluate("document.querySelectorAll('.capture-redaction img').length")).toBe(0);
  expect(await evaluate("document.querySelectorAll('.capture-redaction button').length")).toBe(0);
  expect(await evaluate('fixture.denied.length')).toBe(1);
  expect(await evaluate('fixture.selected.length')).toBe(0);
  expect(await evaluate("fixture.log.includes('captureState')")).toBe(true);
  expect(await evaluate("[...document.querySelectorAll('button')].some(b=>(b.getAttribute('aria-label')||b.textContent)==='Whole-capture Discard'&&!b.disabled)")).toBe(true);
}, 30000);
for (const kind of ['command', 'preview']) nativeTest(`retired ${kind} denial cannot hide replacement pixels or signal its access loss`, async () => {
  await review(kind==='command'?'held':'previewHeld'); await click('Create redacted copy');
  await browser('wait', '--fn', kind==='command'?'!!fixture.release':'!!fixture.denyPreview');
  await evaluate(kind==='command'?'(async()=>{fixture.replace();await fixture.release(403);return null})()':'fixture.replace();fixture.denyPreview()');
  await wait('True Redaction');
  expect(await evaluate('fixture.denied.length')).toBe(0);
  expect(await evaluate("document.querySelectorAll('.capture-redaction img').length")).toBe(1);
  expect(await evaluate('document.body.textContent')).not.toContain('Capture access lost');
}, 30000);

nativeTest('denial masks immediately while metadata recovery is held and suppresses a retired refresh callback', async () => {
  await review('command403'); await evaluate('fixture.holdRecovery=true'); await click('Create redacted copy');
  await browser('wait', '--fn', '!!fixture.resolveRecovery');
  expect(await evaluate("document.querySelectorAll('.capture-redaction img').length")).toBe(0);
  expect(await evaluate('fixture.denied.length')).toBe(0);
  await evaluate('fixture.replace();fixture.resolveRecovery()');
  await wait('True Redaction');
  expect(await evaluate('fixture.denied.length')).toBe(0);
  expect(await evaluate("document.querySelectorAll('.capture-redaction img').length")).toBe(1);
}, 30000);
