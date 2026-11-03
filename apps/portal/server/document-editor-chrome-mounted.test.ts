import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBlankDraft } from '@ossie/shared';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Real editor chrome/menus with controlled eligibility. This exercises local
// presentation and proposal entry; authenticated collaboration is covered apart.
const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
const session = `ossie-editor-chrome-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const writes: string[] = [];
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'),
    env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function wait(code: string) { await browser('wait', '--fn', code); }
async function click(name: string) {
  await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function focus(name: string, role = 'button') {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`${role} ${JSON.stringify(name)}`))?.match(/ref=(\w+)/)?.[1];
  expect(ref).toBeDefined(); await browser('focus', '@' + ref);
}
beforeAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  root = await mkdtemp('/tmp/ossie-editor-chrome-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const draft = buildBlankDraft('document', 'Synthetic Document', 'A saved synthetic guide').canonical;
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import{DraftEditorHeader}from'${resolve('apps/portal/src/DraftEditorHeader.tsx')}';
import{DocumentEditorPresence}from'${resolve('apps/portal/src/DocumentEditorPresence.tsx')}';
import{DraftEditorInspector}from'${resolve('apps/portal/src/DraftEditorInspector.tsx')}';
import{DocumentInsertionActions}from'${resolve('apps/portal/src/DocumentInsertionActions.tsx')}';
import{DocumentInsertionMenu}from'${resolve('apps/portal/src/DocumentInsertionMenu.tsx')}';
import{DraftActionsMenu}from'${resolve('apps/portal/src/DraftActionsMenu.tsx')}';
import{useDocumentPublicationFlow}from'${resolve('apps/portal/src/useDocumentPublicationFlow.tsx')}';
import{Button}from'@ossie/ui/components/button';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/workspace.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const draft=${JSON.stringify(draft)},noop=()=>{},anchor={sectionId:'section',previousBlockId:null,nextBlockId:null};window.chromeChoices=[];window.chromeHistory=[];
function App(){const params=new URL(location.href).searchParams,locked=params.has('locked'),captureDisabled=params.has('captureDisabled'),populated=params.has('populated'),[open,setOpen]=useState(false),heading=useRef(null),trigger=useRef(null);
const flow=useDocumentPublicationFlow({contentId:'content',projectId:'project',generation:1,draft,editorHeading:heading,connected:!locked,savedSafe:()=>!locked,currentDraft:()=>draft,onAccessLost:noop,onSelect:noop,boundary:noop});
const choose=type=>gap=>window.chromeChoices.push({type,anchor:gap}),props={anchor,first:!populated,disabled:locked,captureDisabled,onCapture:choose('Capture'),onStep:choose('Step'),onText:choose('Text'),onGif:choose('GIF'),onDivider:choose('Divider'),onHeader:choose('Header'),onCallout:(type,gap)=>choose(type)(gap)};
return <main className="draft-editor document-draft-editor"><DraftEditorHeader kind="document" title={draft.title} summary={draft.summary} heading={heading} status={<p role="status">All changes saved</p>} presence={<DocumentEditorPresence people={[]} connected={!locked} undo={params.has('hasHistory')?1:0} redo={params.has('hasHistory')?1:0} blocked={locked} onUndo={()=>window.chromeHistory.push('undo')} onRedo={()=>window.chromeHistory.push('redo')}/>}>{flow.toolbar}<DraftActionsMenu kind="document" unavailable={locked} historyDisabled={locked} duplicateDisabled={locked} deleteDisabled={locked} onHistory={()=>true} onDuplicate={()=>true} onDelete={()=>true}/><Button ref={trigger} onClick={()=>setOpen(true)}>Document settings</Button></DraftEditorHeader><section className="draft-editor-layout"><article><h2 id="draft-selected-heading" tabIndex={-1}>${'Synthetic editor canvas'}</h2>{populated?<DocumentInsertionMenu {...props} name="after Step 1"/>:<DocumentInsertionActions {...props}/>}</article><DraftEditorInspector title="Document settings" open={open} suspended={false} onOpenChange={setOpen} trigger={trigger}><label>Document title<input defaultValue={draft.title}/></label></DraftEditorInspector></section>{flow.dialog}</main>}
createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') { writes.push(path); return new Response('Read-only fixture', { status: 405 }); }
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('No modeled operation', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native('Document editor local menus and settings stay compact, keyboard reachable and read-only', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844'); await browser('open', server.url.href);
    await browser('wait', '--text', 'Synthetic editor canvas');
    expect(await evaluate("document.body.textContent.split('All changes saved').length-1")).toBe(1);
    expect(await evaluate("Array.from(document.querySelectorAll('[data-history-direction]')).map(e=>({label:e.getAttribute('aria-label'),disabled:e.disabled,icon:!!e.querySelector('svg')}))")).toEqual([{label:'Undo',disabled:true,icon:true},{label:'Redo',disabled:true,icon:true}]);
    expect(await evaluate("!!document.querySelector('.document-editor-inspector')&&document.querySelector('.document-editor-inspector').checkVisibility()")).toBe(false);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-actions > button')).map(e=>e.textContent)")).toEqual(['Add first Step', 'Capture', 'Add content']);
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Preview Document\"] svg')")).toBe(true);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-publication-editor-actions button')).filter(e=>['Review & publish','Share Document'].includes(e.textContent)).length")).toBe(2);
    await click('Document settings');
    await wait("!!document.querySelector('.document-editor-inspector input')&&document.querySelector('.document-editor-inspector').checkVisibility()");
    expect(await evaluate("document.querySelector('.document-editor-inspector input').value")).toBe('Synthetic Document');
    await browser('press', 'Escape');
    await wait("!document.querySelector('.document-editor-inspector')||!document.querySelector('.document-editor-inspector').checkVisibility()");
    await focus('Add content to this Document'); await browser('press', 'Enter');
    await wait("!!document.querySelector('[role=menuitem]')");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(e=>e.textContent)")).toEqual(['Text','Tip','Alert','Header','GIF','Divider']);
    expect(await evaluate('window.chromeChoices')).toEqual([]);
    await browser('press', 'Escape');
    expect(await evaluate('window.chromeChoices')).toEqual([]);
    await browser('screenshot', `/tmp/ossie-document-editor-chrome-${width}.png`);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 90_000);

native('Document insertion menus preserve available types and disabled capture and connection guards', async () => {
  for (const query of ['?populated=1', '?populated=1&captureDisabled=1', '?locked=1']) {
    await browser('open', server.url.href + query); await browser('wait', '--text', 'Synthetic editor canvas');
    if (query.includes('locked')) {
      expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-actions button')).every(e=>e.disabled)")).toBe(true);
      expect(await evaluate("document.querySelector('button[aria-label=\"Preview Document\"]').disabled")).toBe(true);
      continue;
    }
    await click('Add content after Step 1'); await wait("!!document.querySelector('[role=menuitem]')");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(e=>e.textContent)")).toEqual(['Step','Text','Tip','Alert','Header','GIF','Divider','Capture']);
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).find(e=>e.textContent==='Capture').getAttribute('aria-disabled')")).toBe(query.includes('captureDisabled')?'true':null);
    await focus('Text', 'menuitem'); await browser('press', 'Enter');
    await wait('window.chromeChoices.length===1');
    expect(await evaluate('window.chromeChoices')).toEqual([{type:'Text',anchor:{sectionId:'section',previousBlockId:null,nextBlockId:null}}]);
  }
  expect(writes).toEqual([]);
}, 90_000);


native('Document Undo and Redo remain disabled without eligible history and invoke only their own callbacks', async () => {
  for (const query of ['', '?hasHistory=1', '?hasHistory=1&locked=1']) {
    await browser('open', server.url.href + query); await browser('wait', '--text', 'Synthetic editor canvas');
    const eligible = query === '?hasHistory=1';
    expect(await evaluate("Array.from(document.querySelectorAll('[data-history-direction]')).map(e=>e.disabled)")).toEqual([!eligible,!eligible]);
    expect(await evaluate('window.chromeHistory')).toEqual([]);
    if (eligible) {
      await click('Undo'); expect(await evaluate('window.chromeHistory')).toEqual(['undo']);
      await click('Redo'); expect(await evaluate('window.chromeHistory')).toEqual(['undo','redo']);
    }
  }
  expect(writes).toEqual([]);
}, 45_000);
