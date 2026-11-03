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
import{Dialog,DialogContent,DialogTitle,DialogDescription}from'${resolve('packages/ui/src/components/ui/dialog.tsx')}';import{MarkdownTextField}from'${resolve('apps/portal/src/MarkdownTextField.tsx')}';import{DocumentBodyEditor}from'${resolve('apps/portal/src/DocumentBodyEditor.tsx')}';import{materializeDraftBody,draftBodyToMarkdown}from'${resolve('packages/shared/src/index.ts')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';import'${resolve('apps/portal/src/document-editor-canvas.css')}';
const doc=new Y.Doc(),fragment=doc.getXmlFragment('body'),source=new Y.XmlElement('markdown'),text=new Y.XmlText();text.insert(0,'alpha middle omega\\n\\nsecond paragraph');source.insert(0,[text]);fragment.insert(0,[source]);
const manager=new Y.UndoManager(fragment,{trackedOrigins:new Set([ySyncPluginKey])}),noop=()=>{};window.bodyXML=()=>fragment.toString();window.bodyText=()=>draftBodyToMarkdown(materializeDraftBody(fragment));window.bodyInteractions=[];const guide=new URL(location.href).searchParams.has('guide'),modal=new URL(location.href).searchParams.has('modal')||guide;function GuideFixture(){const[value,setValue]=React.useState('Guide instructions');window.guideText=()=>value;return <MarkdownTextField aria-label="Guide body source" value={value} onValueChange={setValue}/>;}
const fixture=<main className="document-draft-editor" style={{padding:20,paddingTop:modal?20:80,maxWidth:760}}><button id="outside">Outside editor</button>{guide?<GuideFixture/>:<DocumentBodyEditor fragment={fragment} awareness={null} blockId="fixture-body" caretsEnabled={false} manager={manager} disabled={false} focusInitially={!modal} onBoundary={()=>manager.stopCapturing()} onFocus={noop} onUndo={()=>manager.undo()} onRedo={()=>manager.redo()} onViewInteractionChange={value=>window.bodyInteractions.push(value)}/>}</main>;createRoot(document.getElementById('root')).render(modal?<Dialog open><DialogContent><DialogTitle>Markdown dialog</DialogTitle><DialogDescription>Edit a body without leaving the dialog.</DialogDescription><input aria-label="Other modal field"/>{fixture}</DialogContent></Dialog>:fixture);`);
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
const initial = 'alpha middle omega\n\nsecond paragraph';
async function source() { return evaluate('window.bodyText()'); }
async function focusBody() {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes('textbox "Document block body"'))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined(); await browser('focus', `@${ref}`);
}
async function selectMiddle() {
  await focusBody(); await browser('press', 'Control+Home');
  for (let i=0;i<6;i++) await browser('press', 'ArrowRight');
  for (let i=0;i<6;i++) await browser('press', 'Shift+ArrowRight');
  expect(await evaluate('getSelection().toString()')).toBe('middle');
}
async function open(width:number) {
  await browser('set','viewport',String(width),'844'); await browser('open',server.url.href);
  await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='source'");
  expect(await source()).toBe(initial);
}
async function preview() {
  await click('Outside editor');
  await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='preview'");
}
async function reopen() {
  await browser('snapshot','-i');
  await browser('find','role','group','click','--name','Edit Document block body','--exact');
  await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='source'");
}
native('Markdown toolbar inserts source around selected words; preview, reopening and actor Undo/Redo retain prose', async () => {
  for (const width of [1280,390]) {
    await open(width); await selectMiddle(); await click('Bold');
    const bold='alpha **middle** omega\n\nsecond paragraph';
    expect(await source()).toBe(bold);
    await click('Bold'); expect(await source()).toBe(initial);
    await click('Bold'); expect(await source()).toBe(bold);
    expect(await evaluate("document.querySelector('.document-markdown-source').querySelector('strong')===null")).toBe(true);
    await browser('press','Control+z'); expect(await source()).toBe(initial);
    await browser('press','Control+Shift+z'); expect(await source()).toBe(bold);
    await preview();
    expect(await evaluate("[...document.querySelectorAll('.markdown-body-preview strong')].map(n=>n.textContent)")).toEqual(['middle']);
    expect(await evaluate("[...document.querySelectorAll('.markdown-body-preview p')].map(n=>n.textContent)")).toEqual(['alpha middle omega','second paragraph']);
    await reopen(); expect(await source()).toBe(bold);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    expect(await evaluate("document.querySelector('[data-body-style]')===null")).toBe(true);
    await browser('screenshot',`/tmp/${session}-source-${width}.png`,'--full');
  }
},120_000);

native('heading buttons affect only the current Markdown line and are reachable by keyboard', async () => {
  for (const width of [1280,390]) {
    await open(width); await focusBody(); await browser('press','Control+Home');
    await click('Heading 2'); expect(await source()).toBe('## alpha middle omega\n\nsecond paragraph');
    await preview();
    expect(await evaluate("document.querySelector('.markdown-body-preview h2').textContent")).toBe('alpha middle omega');
    expect(await evaluate("document.querySelector('.markdown-body-preview p').textContent")).toBe('second paragraph');
    await reopen(); await focusBody(); await browser('press','Control+Home');
    await browser('focus','button[aria-label="Heading 3"]'); await browser('press','Enter');
    expect(await source()).toBe('### alpha middle omega\n\nsecond paragraph');
    await click('Paragraph'); expect(await source()).toBe(initial);
    await focusBody(); await browser('press','Control+End'); await browser('press','Enter');
    await browser('keyboard','inserttext','new line');
    expect(await source()).toBe(initial+'\nnew line');
    expect(await evaluate("document.querySelectorAll('.document-markdown-source [data-markdown-source]').length")).toBe(1);
    await browser('press','Control+a'); await browser('press','Backspace'); await browser('keyboard','inserttext','## Fresh source');
    expect(await source()).toBe('## Fresh source');
    await preview(); expect(await evaluate("document.querySelector('.markdown-body-preview h2').textContent")).toBe('Fresh source');
  }
},120_000);

native('pasted Markdown stays literal while editing and renders mixed headings, table, lists, code and links on blur', async () => {
  const markdown = '# Main heading\n\nNormal **bold** and *italic*.\n\n## Second heading\n\n### Third heading\n\n- first\n- second\n\n1. numbered\n2. next\n\n| Name | Value |\n| --- | --- |\n| Alpha | One |\n\n```js\nconst value = 1;\n```\n\n[Read more](https://example.test/guide)';
  for (const width of [1280,390]) {
    await open(width); await focusBody(); await browser('press','Control+a');
    await browser('clipboard','write',markdown); await focusBody(); await browser('press','Control+a'); await browser('press','Control+v');
    await wait(`window.bodyText()===${JSON.stringify(markdown)}`);
    expect(await source()).toBe(markdown);
    await preview();
    const rendered=await evaluate(`(()=>{const p=document.querySelector('.markdown-body-preview');return{h1:p.querySelector('h1')?.textContent,h2:p.querySelector('h2')?.textContent,h3:p.querySelector('h3')?.textContent,strong:p.querySelector('strong')?.textContent,em:p.querySelector('em')?.textContent,table:p.querySelector('td')?.textContent,code:p.querySelector('pre code')?.textContent,link:p.querySelector('a')?.getAttribute('href'),ul:p.querySelectorAll('ul li').length,ol:p.querySelectorAll('ol li').length}})()`);
    expect(rendered).toEqual({h1:'Main heading',h2:'Second heading',h3:'Third heading',strong:'bold',em:'italic',table:'Alpha',code:'const value = 1;\n',link:'https://example.test/guide',ul:2,ol:2});
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',`/tmp/${session}-preview-${width}.png`,'--full');
    await reopen(); expect(await source()).toBe(markdown);
    await browser('press','Control+z'); expect(await source()).toBe(initial);
    await browser('press','Control+Shift+z'); expect(await source()).toBe(markdown);
  }
},120_000);

native('a reading body opens and keeps source focus inside the shared dialog, then previews and reopens by keyboard', async () => {
  for (const width of [1280,390]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href+'?modal');
    await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='preview'");
    await reopen();
    await wait("document.activeElement?.getAttribute('aria-label')==='Document block body'");
    await browser('press','Control+Home'); await browser('keyboard','inserttext','## ');
    const markdown='## '+initial;
    expect(await source()).toBe(markdown);
    await browser('snapshot','-i');
    await browser('find','role','textbox','click','--name','Other modal field','--exact');
    await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='preview'");
    expect(await evaluate("document.querySelector('.markdown-body-preview h2')?.textContent")).toBe('alpha middle omega');
    expect(await evaluate("document.querySelector('.markdown-body-preview p')?.textContent")).toBe('second paragraph');
    await browser('focus','[role="group"][aria-label="Edit Document block body"]'); await browser('press','Enter');
    await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='source'&&document.activeElement?.getAttribute('aria-label')==='Document block body'");
    expect(await source()).toBe(markdown);
    await browser('press','Control+End'); await browser('press','Enter'); await browser('keyboard','inserttext','more text');
    expect(await source()).toBe(markdown+'\nmore text');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',`/tmp/${session}-modal-${width}.png`,'--full');
  }
},120_000);

native('Guide Markdown field opens inside a dialog, formats selected text and renders on blur at narrow width', async () => {
  await browser('set','viewport','390','844'); await browser('open',server.url.href+'?guide');
  await wait("document.querySelector('.document-markdown-editor')?.dataset.mode==='preview'");
  await browser('snapshot','-i'); await browser('find','role','group','click','--name','Edit Guide body','--exact');
  await wait("document.activeElement?.getAttribute('aria-label')==='Guide body source'");
  const markdown='## Guide heading\n\nalpha middle omega';
  await browser('press','Control+a'); await browser('keyboard','inserttext',markdown);
  expect(await evaluate('window.guideText()')).toBe(markdown);
  await browser('press','Control+End');
  for(let i=0;i<6;i++)await browser('press','ArrowLeft');
  for(let i=0;i<6;i++)await browser('press','Shift+ArrowLeft');
  await click('Bold');
  const formatted='## Guide heading\n\nalpha **middle** omega';
  expect(await evaluate('window.guideText()')).toBe(formatted);
  await preview();
  expect(await evaluate("document.querySelector('.markdown-body-preview h2')?.textContent")).toBe('Guide heading');
  expect(await evaluate("document.querySelector('.markdown-body-preview strong')?.textContent")).toBe('middle');
  await browser('focus','[role="group"][aria-label="Edit Guide body"]'); await browser('press','Enter');
  await wait("document.activeElement?.getAttribute('aria-label')==='Guide body source'");
  expect(await evaluate("document.querySelector('textarea').value")).toBe(formatted);
  expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  await browser('screenshot',`/tmp/${session}-guide-390.png`,'--full');
},120_000);
