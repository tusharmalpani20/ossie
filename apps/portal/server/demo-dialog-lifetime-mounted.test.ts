import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Synthetic component transport: exercises real React disposal and retained DOM
// handlers, independently of the authenticated card acceptance suite.
// OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/demo-dialog-lifetime-mounted.test.ts
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = enabled ? test : test.skip;
const session = `ossie-dialog-lifetime-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const proc = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (code) throw Error(err || out);
  return out;
}
async function evaluate(code: string) {
  return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64')));
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-dialog-lifetime-109-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const repo = resolve('.'), entry = `${root}/fixture.tsx`;
  await Bun.write(entry, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {flushSync} from '${repo}/apps/portal/node_modules/react-dom/index.js';
import {buildBlankDraft,initialDemoCard,createId} from '${repo}/packages/shared/src/index.ts';
import {DemoCardInsertDialog} from '${repo}/apps/portal/src/DemoCardInsertDialog.tsx';
import {DemoCtaSaveDialog} from '${repo}/apps/portal/src/DemoCtaSaveDialog.tsx';
import '${repo}/packages/ui/src/styles/globals.css';
import '${repo}/apps/portal/src/workspace.css';
import '${repo}/apps/portal/src/draft-editor.css';
import '${repo}/apps/portal/src/demo-draft-editor.css';
const blank=buildBlankDraft('demo','Lifetime audit','').canonical;
const card=initialDemoCard(createId(),createId(),{cardKind:'finish',title:'Private card',body:{type:'doc',content:[{type:'paragraph',content:[]}]},action:{title:'Finish',accessibleText:'Finish walkthrough',style:'primary',destination:{type:'finish'}}});
const populated=structuredClone(blank);populated.chapters[0].screens.push(card);
const root=createRoot(document.getElementById('root'));
const f=window.fixture={log:[],held:{},room:'original',draft:blank,open:false,kind:'card',unknown:false};
const placement={chapterId:blank.chapters[0].id,previousScreenId:null,nextScreenId:null};
function render(){flushSync(()=>root.render(<main><button id="lifetime-trigger">Open dialog</button><h1>Lifetime audit</h1>{f.open&&(f.kind==='card'?<DemoCardInsertDialog draft={f.draft} cardKind="finish" placement={placement} state={{pending:false,unknown:f.unknown,error:'',conflict:false}} stale={false} connected={true} onPrepare={async gap=>{f.log.push('prepare:'+f.room);return{draft:f.draft,placement:gap,revision:1}}} onCreate={async()=>{f.log.push('create:'+f.room)}} onCheck={()=>f.log.push('check:'+f.room)} onReview={()=>{}} onClose={()=>{f.log.push('close:'+f.room);f.open=false;queueMicrotask(render)}}/>:<DemoCtaSaveDialog draft={f.draft} ctaId={card.overlays[0].id} rect={card.overlays[0].rect} state={{pending:false,unknown:f.unknown,error:'',conflict:false}} stale={false} connected={true} onRect={()=>f.log.push('rect:'+f.room)} onPrepare={async()=>{f.log.push('prepare:'+f.room);return{draft:f.draft,cta:card.overlays[0],before:{rect:card.overlays[0].rect,style:'primary',destination:{type:'finish'}},revision:1}}} onSave={async()=>f.log.push('save:'+f.room)} onCheck={()=>f.log.push('check:'+f.room)} onReview={()=>{}} onClose={()=>{f.log.push('close:'+f.room);f.open=false;queueMicrotask(render)}}/> )}</main>));}
f.mount=(kind,unknown=false)=>{f.open=false;render();document.getElementById('lifetime-trigger').focus();f.kind=kind;f.room='original';f.draft=structuredClone(kind==='card'?blank:populated);f.unknown=unknown;f.held={};f.log=[];f.open=true;render();};
f.retire=()=>{f.room='replacement';f.open=false;render();};
f.peer=()=>{f.draft=structuredClone(f.draft);f.draft.chapters[0].title='Peer chapter';render();};
f.hold=(name,key=name)=>{const button=[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())===name);if(!button)throw Error('Missing '+name);const props=Object.keys(button).find(k=>k.startsWith('__reactProps$'));f.held[key]=button[props].onClick;};
f.fire=key=>f.held[key]();render();`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
  await browser('open', server.url.href);
  await browser('wait', '--text', 'Lifetime audit');
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
  console.info('Closed synthetic dialog lifetime browser, listener and temporary files.');
});
async function click(name: string) { await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
async function reviewedCard() {
  await evaluate("fixture.mount('card')");
  await click("Button settings");
  for (const [label, value] of [['Card title (required)', 'Private proposal'], ['Button label (required)', 'Finish'], ['Screen reader label', 'Complete walkthrough']])
    await browser('find', 'label', label!, 'fill', value!);
  await click('Review Finish card');
  await browser('wait', '[role=dialog] button[aria-label="Add Finish card"]');
}
async function changedAction() {
  await evaluate("fixture.mount('cta')");
  await browser('wait', '[aria-label="Save CTA"][disabled]');
  await browser('find', 'role', 'combobox', 'click', '--name', 'CTA button style');
  await browser('wait', '[role="option"]');
  const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('option "Neutral"'));
  const ref = line?.match(/\[ref=(\w+)\]/)?.[1];
  if (!ref) throw Error('Missing Neutral style option');
  await browser('click', `@${ref}`);
}
nativeTest('retired reviewed card cannot dispatch Add or close its replacement', async () => {
  await reviewedCard();
  await evaluate("fixture.hold('Add Finish card','add');fixture.hold('Back to fields','back');fixture.retire();fixture.fire('add');fixture.fire('back')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
}, 30000);
nativeTest('retained card Review and recovery Check cannot start after disposal', async () => {
  await reviewedCard();
  await click('Back to fields');
  await evaluate("fixture.hold('Review Finish card','review');fixture.hold('Cancel','cancel');fixture.retire();fixture.fire('review');fixture.fire('cancel')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
  await evaluate("fixture.mount('card',true);fixture.hold('Check card outcome','check');fixture.retire();fixture.fire('check')");
  expect(await evaluate('fixture.log')).toEqual([]);
}, 30000);
nativeTest('retired CTA Save cannot dispatch against a replacement', async () => {
  await changedAction();
  await evaluate("fixture.hold('Save CTA','save');fixture.retire();fixture.fire('save')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
}, 30000);
nativeTest('retained CTA Save is invalidated by a changed Draft; current review still works', async () => {
  await changedAction();
  await evaluate("fixture.hold('Save CTA','save');fixture.peer();fixture.fire('save')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
  await click('Refresh CTA');
  await browser('wait', '[aria-label="Save CTA"]');
  await click('Save CTA');
  await browser('wait', '--text', 'Lifetime audit');
  expect(await evaluate('fixture.log')).toEqual(['prepare:original', 'prepare:original', 'save:original', 'close:original']);
}, 30000);
nativeTest('current unknown CTA Check delegates recovery once', async () => {
  // Check delegates to the current-room controller; its disposal guards belong
  // to the controller/actions tests, not a retained React prop invoked by hand.
  await evaluate("fixture.mount('cta',true)");
  await click('Check CTA status');
  expect(await evaluate('fixture.log')).toEqual(['check:original']);
}, 30000);

nativeTest('current card Review after peer change can Add; current Cancel and unknown Check dispatch once', async () => {
  await reviewedCard();
  await evaluate("fixture.hold('Add Finish card','add');fixture.peer();fixture.fire('add')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
  await click('Review current position');
  await click('Add Finish card');
  await browser('wait', '--fn', "fixture.log.includes('close:original')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original', 'prepare:original', 'create:original', 'close:original']);
  await evaluate("fixture.mount('card')");
  await click('Cancel');
  expect(await evaluate('fixture.log')).toEqual(['close:original']);
  await evaluate("fixture.mount('card',true)");
  await click('Check card outcome');
  expect(await evaluate('fixture.log')).toEqual(['check:original']);
}, 30000);

nativeTest('retired CTA Review cannot dispatch; current card Cancel and Escape restore trigger focus', async () => {
  await changedAction();
  await evaluate("fixture.peer();fixture.hold('Refresh CTA','review');fixture.retire();fixture.fire('review')");
  expect(await evaluate('fixture.log')).toEqual(['prepare:original']);
  await evaluate("fixture.mount('card')");
  await click('Cancel');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement.id==='lifetime-trigger'");
  expect(await evaluate('fixture.log')).toEqual(['close:original']);
  await evaluate("fixture.mount('card')");
  await browser('press', 'Escape');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement.id==='lifetime-trigger'");
  expect(await evaluate('fixture.log')).toEqual(['close:original']);
}, 30000);

nativeTest('card text survives Escape and review dismissal until explicit discard', async () => {
  const title = 'Confirm that both the warehouse and receiving team have approved the stock transfer';
  await browser('set', 'viewport', '320', '640');
  await evaluate("fixture.mount('card')");
  await browser('wait', '--fn', 'document.activeElement.id==="demo-card-title" && !document.querySelector("[role=dialog][data-starting-style]")');
  await browser('fill', '#demo-card-title', title);
  expect(await evaluate("document.querySelector('#demo-card-title').scrollHeight<=document.querySelector('#demo-card-title').clientHeight+1")).toBe(true);
  await browser('press', 'Escape');
  await browser('wait', '--fn', 'document.querySelectorAll("[role=dialog]").length === 2');
  await click('Keep editing');
  await browser('wait', '--fn', 'document.querySelectorAll("[role=dialog]").length === 1');
  expect(await evaluate("document.querySelector('#demo-card-title').value")).toBe(title);
  await click('Review Finish card');
  await browser('wait', '.demo-card-local-preview');
  await browser('wait', '[role=dialog]:not([inert]) button[aria-label="Add Finish card"]:not(:disabled)');
  await browser('press', 'Escape');
  await click('Discard changes');
  await browser('wait', '--fn', '!document.querySelector("[role=dialog]")');
  expect(await evaluate('fixture.log')).toEqual(['prepare:original', 'close:original']);
}, 30000);
