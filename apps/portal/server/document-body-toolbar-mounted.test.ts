import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Isolated production body editor and actor Undo manager: no API, SQL or user Draft.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-body-toolbar-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function wait(code: string) { try { await browser('wait', '--fn', code); } catch (error) { throw new Error(`Waiting for ${code}`, { cause: error }); } }
async function click(label: string) {
  await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', label, '--exact');
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-body-toolbar-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';import*as Y from'yjs';import{ySyncPluginKey}from'@tiptap/y-tiptap';
import{DocumentBodyEditor}from'${resolve('apps/portal/src/DocumentBodyEditor.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';import'${resolve('apps/portal/src/document-editor-canvas.css')}';
const doc=new Y.Doc(),fragment=doc.getXmlFragment('body'),paragraph=new Y.XmlElement('paragraph'),text=new Y.XmlText();text.insert(0,'alpha middle omega');paragraph.insert(0,[text]);const params=new URL(location.href).searchParams;if(params.has('boundaries')){const extra=new Y.XmlText();extra.insert(0,'second visible line');if(params.has('soft')){paragraph.insert(1,[new Y.XmlElement('hardBreak'),extra]);fragment.insert(0,[paragraph])}else{const second=new Y.XmlElement('paragraph');second.insert(0,[extra]);fragment.insert(0,[paragraph,second])}}else fragment.insert(0,[paragraph]);
const manager=new Y.UndoManager(fragment,{trackedOrigins:new Set([ySyncPluginKey])}),noop=()=>{};window.bodyXML=()=>fragment.toString();window.bodyInteractions=[];
createRoot(document.getElementById('root')).render(<main className="document-draft-editor" style={{padding:20,paddingTop:160,maxWidth:760}}><DocumentBodyEditor fragment={fragment} awareness={null} blockId="fixture-body" caretsEnabled={false} manager={manager} disabled={false} focusInitially={false} onBoundary={()=>manager.stopCapturing()} onFocus={noop} onUndo={()=>manager.undo()} onRedo={()=>manager.redo()} onViewInteractionChange={value=>window.bodyInteractions.push(value)}/></main>);`);
  await Bun.write(`${root}/index.html`, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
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
async function selectMiddle() {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes('textbox "Document block body"'))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined(); await browser('focus', `@${ref}`); await browser('press', 'Control+Home');
  for (let i = 0; i < 6; i++) await browser('press', 'ArrowRight');
  for (let i = 0; i < 6; i++) await browser('press', 'Shift+ArrowRight');
  expect(await evaluate('getSelection().toString()')).toBe('middle');
}
async function marks() {
  return evaluate(`(()=>{const p=document.querySelector('.document-rich-body p');return{text:p.textContent,html:p.innerHTML,bold:[...p.querySelectorAll('strong')].map(n=>n.textContent),italic:[...p.querySelectorAll('em')].map(n=>n.textContent),xml:window.bodyXML()}})()`);
}
native('pointer toolbar formats only selected characters and actor Undo/Redo keeps adjacent prose', async () => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await browser('set', 'viewport', String(width), String(height)); await browser('open', server.url.href);
    await wait("document.querySelector('.document-rich-body')?.textContent==='alpha middle omega'");
    await selectMiddle(); await click('Bold');
    expect(await marks()).toMatchObject({ text: 'alpha middle omega', bold: ['middle'], italic: [] });
    await browser('press', 'Control+z'); expect(await marks()).toMatchObject({ bold: [], italic: [] });
    await browser('press', 'Control+Shift+z'); expect(await marks()).toMatchObject({ bold: ['middle'], italic: [] });
    await selectMiddle(); await click('Italic');
    expect(await marks()).toMatchObject({ text: 'alpha middle omega', bold: ['middle'], italic: ['middle'] });
    await browser('press', 'Control+z'); expect(await marks()).toMatchObject({ bold: ['middle'], italic: [] });
    await browser('press', 'Control+Shift+z'); expect(await marks()).toMatchObject({ bold: ['middle'], italic: ['middle'] });
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    const buttons = await evaluate("[...document.querySelectorAll('[aria-label=\"Body formatting\"] button:not([data-body-style])')].map(b=>({label:b.getAttribute('aria-label'),text:b.textContent.trim(),svg:!!b.querySelector('svg'),width:b.querySelector('svg')?.getBoundingClientRect().width,height:b.querySelector('svg')?.getBoundingClientRect().height}))");
    expect(buttons).toHaveLength(5); expect(buttons.every((b: any) => b.label && !b.text && b.svg && b.width===20 && b.height===20)).toBe(true);
    await browser('screenshot', `/tmp/${session}-${width}.png`, '--full');
  }
}, 120_000);

async function chooseStyle(label:string,keyboard=false){
 const selector='[data-body-style]';
 if(keyboard){await browser('focus',selector);await browser('press','ArrowDown')}
 else await browser('click',selector);
 await wait('!!document.querySelector("[aria-expanded=true]")');
 expect(await evaluate('window.bodyInteractions.at(-1)')).toBe(true);
 // Exercise production focus-hiding CSS while focus is inside the portaled listbox.
 const geometry=await evaluate(`(()=>{const t=document.querySelector('[data-body-style]').getBoundingClientRect(),p=document.querySelector('[role=listbox]').getBoundingClientRect();return{triggerWidth:t.width,popupWidth:p.width,dx:Math.abs(t.left-p.left),dy:Math.min(Math.abs(t.bottom-p.top),Math.abs(p.bottom-t.top)),inside:p.left>=0&&p.right<=innerWidth}})()`);
 expect(geometry.triggerWidth).toBeGreaterThan(0);
 expect(geometry.popupWidth).toBeGreaterThan(0);
 expect(geometry.dx).toBeLessThan(150);
 expect(geometry.dy).toBeLessThan(30);
 expect(geometry.inside).toBe(true);
 if(keyboard){
  await browser('press','Home');
  for(let i=0;i<['Paragraph','Heading 2','Heading 3'].indexOf(label);i++)await browser('press','ArrowDown');
  await browser('press','Enter');
 }else{await browser('snapshot','-i');await browser('find','role','option','click','--name',label,'--exact')}
 await wait('!document.querySelector("[aria-expanded=true]")');
}
native('text style Select retains selected words for later marks and preserves separate vs soft-break paragraph boundaries',async()=>{
 for(const width of [1280,390])for(const soft of [false,true]){
  await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?boundaries'+(soft?'&soft':''));
  await wait("document.querySelector('.document-rich-body')?.textContent==='alpha middle omegasecond visible line'");
  await selectMiddle();
  if(width===1280&&!soft){
   const original=await evaluate('window.bodyXML()');await browser('focus','[data-body-style]');await browser('press','ArrowDown');
   await wait('!!document.querySelector("[aria-expanded=true]")');await browser('press','Escape');
   expect(await evaluate('window.bodyXML()')).toBe(original);
  }
  await chooseStyle('Heading 2');
  const affected=soft?'alpha middle omegasecond visible line':'alpha middle omega';
  expect(await evaluate("document.querySelector('.document-rich-body h2').textContent")).toBe(affected);
  expect(await evaluate("[...document.querySelectorAll('.document-rich-body p')].map(e=>e.textContent)")).toEqual(soft?[]:['second visible line']);
  expect(await evaluate('getSelection().toString()')).toBe('middle');
  if(width===1280&&!soft){
   await browser('press','Control+z');expect(await evaluate("document.querySelectorAll('.document-rich-body h2').length")).toBe(0);
   await browser('press','Control+Shift+z');expect(await evaluate("document.querySelector('.document-rich-body h2').textContent")).toBe(affected);
   // Actor Undo restores content; begin the next formatting action with an explicit selection.
   await selectMiddle();
  }
  await click('Bold');expect(await evaluate("[...document.querySelectorAll('.document-rich-body strong')].map(e=>e.textContent)")).toEqual(['middle']);
  await chooseStyle('Heading 3',true);
  expect(await evaluate("document.querySelector('.document-rich-body h3').textContent")).toBe(affected);
  expect(await evaluate('getSelection().toString()')).toBe('middle');
  await click('Italic');expect(await evaluate("[...document.querySelectorAll('.document-rich-body em')].map(e=>e.textContent)")).toEqual(['middle']);
  await chooseStyle('Paragraph',true);
  expect(await evaluate("document.querySelectorAll('.document-rich-body h2,.document-rich-body h3').length")).toBe(0);
  expect(await evaluate("[...document.querySelectorAll('.document-rich-body p')].map(e=>e.textContent)")).toEqual(soft?[affected]:['alpha middle omega','second visible line']);
  expect(await evaluate('getSelection().toString()')).toBe('middle');
  if(width===390){await browser('focus','button[aria-label="Link"]');await browser('press','Enter')}else await click('Link');
  await browser('fill','#document-body-link','https://example.test/selected');await click('Apply link');
  expect(await evaluate("[...document.querySelectorAll('.document-rich-body a')].map(e=>[e.textContent,e.getAttribute('href')])")).toEqual([['middle','https://example.test/selected']]);
  await browser('press','Control+z');expect(await evaluate("document.querySelectorAll('.document-rich-body a').length")).toBe(0);
  await click('Bullet list');expect(await evaluate("document.querySelector('.document-rich-body ul>li').textContent")).toBe(affected);
  await click('Numbered list');expect(await evaluate("document.querySelector('.document-rich-body ol>li').textContent")).toBe(affected);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
 }
},120_000);
