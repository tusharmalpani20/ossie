import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

// Actual hook, real keyed disposal/navigation, synthetic authenticated reads.
// OSSIE_BROWSER_ACCEPTANCE=1 bun test apps/portal/server/demo-preview-lifetime-mounted.test.ts
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = enabled ? test : test.skip;
const session = `ossie-preview-lifetime-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const proc = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (code) throw Error(err || out);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-preview-lifetime-110-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const repo = resolve('.');
  await Bun.write(`${root}/fixture.tsx`, `import React from '${repo}/apps/portal/node_modules/react/index.js';
import {createRoot} from '${repo}/apps/portal/node_modules/react-dom/client.js';
import {flushSync} from '${repo}/apps/portal/node_modules/react-dom/index.js';
import {useDemoPreview} from '${repo}/apps/portal/src/useDemoPreview.ts';
import {navigate} from '${repo}/apps/portal/src/navigation.ts';
import {buildBlankDraft} from '${repo}/packages/shared/src/index.ts';
const receipt={content:{id:'original',projectId:'project',generation:1,kind:'demo',revision:1},draft:buildBlankDraft('demo','Private original title','').canonical};
const f=window.fixture={log:[],states:[],room:'original',mode:'ready'};
const response=status=>new Response(JSON.stringify(status===200?receipt:{error:'Denied'}),{status,headers:{'Content-Type':'application/json'}});
window.fetch=async url=>{f.log.push('GET:'+url+':'+f.room);return f.mode==='pending'?new Promise(resolve=>{f.resolve=status=>resolve(response(status))}):response(f.mode==='denied'?403:200)};
function Hook(){const preview=useDemoPreview({receipt,eligible:true,canEnter:()=>true,onDenied:()=>f.log.push('denied:'+f.room),onGenerationChanged:()=>f.log.push('stale:'+f.room),boundary:()=>f.log.push('boundary:'+f.room)});f.live=preview;f.states.push(preview.state.status);return <p>Original mounted editor · {preview.state.status}</p>}
const root=createRoot(document.getElementById('root'));
f.mount=(mode='ready')=>{flushSync(()=>root.render(null));navigate('/?contentId=original');f.log=[];f.states=[];f.room='original';f.mode=mode;flushSync(()=>root.render(<Hook key="original-actor"/>));f.held=f.live;};
f.retire=()=>{f.room='replacement';flushSync(()=>root.render(<p key="replacement-actor">Replacement editor</p>));navigate('/?contentId=replacement&demoPreview=1');};
f.start=()=>{f.read=f.live.reload();};f.mount();`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname, file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
  await browser('open', server.url.href);
  await browser('wait', '--text', 'Original mounted editor');
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
  console.info('Closed synthetic Preview hook browser, listener and temporary files.');
});
for (const action of ['open', 'close', 'reload']) nativeTest(`retired Preview ${action} cannot read old Content or change replacement navigation`, async () => {
  await evaluate("fixture.mount('denied');fixture.retire();fixture.before=location.href");
  await evaluate(`(async()=>{await fixture.held.${action}();return null})()`);
  expect(await evaluate('fixture.log')).toEqual([]);
  expect(await evaluate('location.href')).toBe(await evaluate('fixture.before'));
}, 30000);
for (const status of [200, 403]) nativeTest(`Preview read started before retirement ignores late ${status}`, async () => {
  await evaluate("fixture.mount('pending');fixture.start()");
  await browser('wait', '--fn', '!!fixture.resolve');
  await evaluate(`fixture.retire();fixture.statesAtRetirement=fixture.states.slice();fixture.resolve(${status})`);
  await evaluate('(async()=>{await fixture.read;return null})()');
  expect(await evaluate('fixture.log')).toEqual(['boundary:original', 'GET:/api/contents/original:original']);
  expect(await evaluate('fixture.states')).toEqual(await evaluate('fixture.statesAtRetirement'));
  expect(await evaluate('document.body.textContent')).toContain('Replacement editor');
  expect(await evaluate('document.body.textContent')).not.toContain('Private original title');
}, 30000);
nativeTest('current Preview open, reload and close remain usable', async () => {
  await evaluate("fixture.mount();fixture.live.open()");
  await browser('wait', '--text', 'ready');
  expect(await evaluate("new URL(location.href).searchParams.get('demoPreview')")).toBe('1');
  await evaluate('(async()=>{await fixture.live.reload();return null})()');
  expect(await evaluate("fixture.log.filter(entry=>entry.startsWith('GET:')).length")).toBe(2);
  await evaluate('fixture.live.close()');
  expect(await evaluate("new URL(location.href).searchParams.get('demoPreview')")).toBe(null);
}, 30000);
