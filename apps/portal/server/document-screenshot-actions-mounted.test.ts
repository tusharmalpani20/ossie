import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Actual screenshot action Menu and IconButton; callbacks record synthetic actions only.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-screenshot-actions-${crypto.randomUUID().slice(0, 8)}`;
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
  if (!found) throw Error(`Missing ${role}: ${name}`); return '@' + found;
}
async function click(role: string, name: string) { await browser('click', await ref(role, name)); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-screenshot-actions-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React from'react';import{createRoot}from'react-dom/client';
import{DocumentScreenshotActions}from'${resolve('apps/portal/src/DocumentScreenshotActions.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const p=new URL(location.href).searchParams;window.actions=[];window.opens=0;
createRoot(document.getElementById('root')).render(<main style={{padding:24,display:'flex',justifyContent:'flex-end'}}><h1 style={{marginRight:'auto'}}>Screenshot actions fixture</h1><DocumentScreenshotActions name="Step 1" hasImage={p.has('image')} disabled={p.has('disabled')} captureDisabled={p.has('captureDisabled')} imageFailed={p.has('failed')} onOpen={()=>window.opens++} onAction={action=>window.actions.push(action)}/></main>);`);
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

async function open(width: number, query = '') {
  await browser('set', 'viewport', String(width), '844'); await browser('open', server.url.href + query);
  await wait('!!document.querySelector("button")');
}
async function menu() { await click('button','Screenshot for Step 1'); await wait('!!document.querySelector("[role=menu]")'); }
async function fits() {
  expect(await evaluate('(()=>{const r=document.querySelector("[role=menu]").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()')).toBe(true);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
}
native('screenshot menu exposes the right actions exactly once at desktop and narrow widths', async () => {
  for (const width of [1280,390]) {
    for (const [query,labels,actions] of [
      ['', ['Select from Library','Capture'],['attach','capture']],
      ['?image',['Annotate','Replace screenshot','Remove screenshot'],['annotate','replace','remove']],
    ] as const) {
      await open(width,query);
      for (let index=0;index<labels.length;index++) {
        await menu(); await fits();
        expect(await evaluate('Array.from(document.querySelectorAll("[role=menuitem]")).map(e=>e.textContent)')).toEqual([...labels]);
        await click('menuitem',labels[index]!);
        await wait('!document.querySelector("[role=menu]")');
        expect(await evaluate('window.actions')).toEqual(actions.slice(0,index+1));
      }
      expect(await evaluate('window.opens')).toBe(labels.length);
    }
  }
},90_000);

native('screenshot guard states block capture, failed-image annotation and the disabled trigger', async () => {
  for (const width of [1280,390]) {
    await open(width,'?captureDisabled'); await menu();
    expect(await evaluate('Array.from(document.querySelectorAll("[role=menuitem]")).map(e=>[e.textContent,e.getAttribute("aria-disabled")])')).toEqual([['Select from Library',null],['Capture','true']]);
    await browser('press','End'); await browser('press','Enter');
    expect(await evaluate('window.actions')).toEqual([]);
    await click('menuitem','Select from Library'); expect(await evaluate('window.actions')).toEqual(['attach']);
    await open(width,'?image&failed'); await menu();
    expect(await evaluate('document.querySelector("[role=menuitem]").getAttribute("aria-disabled")')).toBe('true');
    await browser('press','Home'); await browser('press','Enter');
    expect(await evaluate('window.actions')).toEqual([]);
    await click('menuitem','Replace screenshot'); expect(await evaluate('window.actions')).toEqual(['replace']);
    await open(width,'?disabled');
    expect(await evaluate('document.querySelector("button").disabled')).toBe(true);
    await browser('hover','button'); await browser('press','Tab'); await browser('press','Enter');
    expect(await evaluate('window.opens')).toBe(0); expect(await evaluate('window.actions')).toEqual([]);
  }
},60_000);

native('screenshot trigger keeps hover and keyboard labels and Escape returns focus', async () => {
  for (const width of [1280,390]) {
    await open(width); await browser('hover','button[aria-label="Screenshot for Step 1"]');
    await browser('wait','600');
    expect(await evaluate(`(e=>e?.checkVisibility()?e.textContent:null)(document.querySelector('[data-slot="tooltip-content"]'))`), await browser('snapshot','-i')).toBe('Screenshot for Step 1');
    expect(await evaluate('document.querySelector("button").textContent')).toBe('');
    expect(await evaluate('!!document.querySelector("button svg")')).toBe(true);
    expect(await evaluate('window.opens')).toBe(0);
    await browser('mouse','move','1','1'); await browser('focus',await ref('button','Screenshot for Step 1'));
    await browser('wait','600');
    expect(await evaluate(`(e=>e?.checkVisibility()?e.textContent:null)(document.querySelector('[data-slot="tooltip-content"]'))`), await browser('snapshot','-i')).toBe('Screenshot for Step 1');
    await browser('press','ArrowDown'); await wait('!!document.querySelector("[role=menu]")');
    await browser('press','Escape'); await wait('!document.querySelector("[role=menu]")');
    expect(await evaluate('document.activeElement?.getAttribute("aria-label")')).toBe('Screenshot for Step 1');
    expect(await evaluate('window.actions')).toEqual([]);
  }
},60_000);
