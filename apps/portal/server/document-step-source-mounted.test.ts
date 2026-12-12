import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Manual source webpage editing was retired. Legacy sourceUrl compatibility is
// covered by the canonical/source tests; this fixture checks the replacement UI.
// Real production chrome and menus, synthetic callbacks, no SQL or API writes.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-image-description-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(role: string, name: string) {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`${role} ${JSON.stringify(name)}`))?.match(/ref=(\w+)/)?.[1];
  if (!ref) throw Error(`Missing ${role}: ${name}`);
  await browser('click', '@' + ref);
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-image-description-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React from'react';import{createRoot}from'react-dom/client';
import{DocumentBlockActions}from'${resolve('apps/portal/src/DocumentBlockActions.tsx')}';
import{DocumentScreenshotActions}from'${resolve('apps/portal/src/DocumentScreenshotActions.tsx')}';
import{DocumentScreenshotToolbar}from'${resolve('apps/portal/src/DocumentScreenshotToolbar.tsx')}';
import{DocumentStepSettings}from'${resolve('apps/portal/src/DocumentStepSettings.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';
window.imageEvents=[];
function App(){const [editing,setEditing]=React.useState(null);return <main style={{padding:24}}>{[false,true].map((hasImage,index)=>{
 const id='step-'+index,name='Step '+(index+1);
 const menu=<DocumentScreenshotActions name={name} hasImage={hasImage} disabled={false} captureDisabled={false}
   onOpen={()=>window.imageEvents.push(['open',id])} onAction={action=>window.imageEvents.push([action,id])}
   onDescribe={()=>{window.imageEvents.push(['describe',id]);setEditing(id)}}/>;
 return <section key={id} data-step={id} data-document-block-id={id} style={{marginBottom:32}}>
   <textarea className="document-title-field" aria-label="Step title" defaultValue={name}/>
   <DocumentBlockActions name={name} disabled={false} moveDisabled={false} onDelete={()=>{}} onDuplicate={()=>{}} onMove={()=>{}}
     screenshotActions={hasImage?undefined:menu}/>
   {hasImage && <DocumentScreenshotToolbar disabled={false} onTool={tool=>window.imageEvents.push([tool,id])}>{menu}</DocumentScreenshotToolbar>}
   {editing===id && <DocumentStepSettings onClose={()=>setEditing(null)}><textarea aria-label="Screenshot alt text"/></DocumentStepSettings>}
 </section>;
})}</main>}
createRoot(document.getElementById('root')).render(<App/>);`);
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
native('image description is an accessible screenshot action only for a Step with an image', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844'); await browser('open', server.url.href);
    await browser('wait', '--fn', "document.querySelectorAll('[data-step]').length===2");
    expect(await evaluate("[...document.querySelectorAll('button')].some(b=>b.getAttribute('aria-label')==='Step link and image description')")).toBe(false);
    await click('button', 'Screenshot for Step 1');
    await browser('wait', '--fn', "document.querySelectorAll('[role=menuitem]').length===2");
    expect(await evaluate("[...document.querySelectorAll('[role=menuitem]')].map(e=>e.textContent.trim())")).toEqual(['Select from Library', 'Capture']);
    expect(await evaluate("document.body.textContent.includes('Image description')")).toBe(false);
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=menu]')");
    expect(await evaluate("!!document.querySelector('[data-step=step-0] [aria-label=\"Screenshot tools\"]')")).toBe(false);
    expect(await evaluate("!!document.querySelector('[data-step=step-1] [aria-label=\"Screenshot tools\"]')")).toBe(true);
    await click('button', 'Screenshot for Step 2');
    await browser('wait', '--fn', "document.querySelectorAll('[role=menuitem]').length===3");
    expect(await evaluate("[...document.querySelectorAll('[role=menuitem]')].map(e=>e.textContent.trim())")).toEqual(['Replace screenshot', 'Image description', 'Remove screenshot']);
    await click('menuitem', 'Image description');
    expect(await evaluate('window.imageEvents')).toEqual([['open','step-0'],['open','step-1'],['describe','step-1']]);
    await browser('wait', '--fn', "!document.querySelector('[role=menu]')");
    expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe('Screenshot alt text');
    if (width === 1280) await browser('press', 'Escape');
    else await click('button', 'Close image description');
    expect(await evaluate("document.activeElement===document.querySelector('[data-step=step-1] .document-title-field')")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
}, 60_000);
