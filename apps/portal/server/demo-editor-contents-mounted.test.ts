import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Real Contents and outline controls with synthetic local content; no API or DB.
const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
const session = `ossie-demo-contents-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args],
    cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(result.stderr || result.stdout);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string) {
  await browser('snapshot', '-i');
  await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
beforeAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  root = await mkdtemp('/tmp/ossie-demo-contents-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import{DemoEditorContents}from'${resolve('apps/portal/src/DemoEditorContents.tsx')}';
import{DemoOutline}from'${resolve('apps/portal/src/DemoOutline.tsx')}';import{groups}from'${resolve('apps/portal/src/draft-editor-fields.ts')}';
import{buildBlankDraft}from'@ossie/shared';import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/workspace.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';import'${resolve('apps/portal/src/demo-draft-editor.css')}';
const draft=buildBlankDraft('demo','Contents fixture','').canonical;draft.chapters[0].title='Workflow';window.actions=[];
function App(){const[open,setOpen]=useState(false),trigger=useRef(null);const disabled=new URL(location.href).searchParams.has('disabled');
return <main className="demo-draft-editor" style={{padding:24}}><h1>Contents fixture</h1><DemoEditorContents open={open} onOpenChange={setOpen} triggerRef={trigger} disabled={disabled} insertionDisabled={disabled} onAddScreen={()=>window.actions.push('screen')} onAddChapter={()=>window.actions.push('chapter')}>
<DemoOutline draft={draft} groups={groups(draft)} editorScope="fixture" projectId="fixture" selectionDisabled={false} insertionDisabled={disabled} onMediaFailure={async()=>false} onInsert={()=>window.actions.push('gap')} onSelect={id=>{window.actions.push(id);setOpen(false);}}/>
</DemoEditorContents><p>Selected content remains in the main editor.</p></main>};createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native('Demo Contents is an icon-triggered modal with keyboard return, real outline selection and insertion actions', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', server.url.href);
    await browser('wait', 'button[aria-label="Contents"]');
    expect(await evaluate("document.querySelector('.demo-outline')===null&&document.querySelector('[role=dialog]')===null")).toBe(true);
    expect(await evaluate("(()=>{const b=document.querySelector('button[aria-label=\"Contents\"]');return b.textContent===''&&!!b.querySelector('svg')})()")).toBe(true);
    await browser('focus', 'button[aria-label="Contents"]'); await browser('press', 'Enter');
    await browser('wait', '[role=dialog]');
    expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain('Chapters & Screens');
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement.getAttribute('aria-label')==='Contents'");
    await click('Contents'); await browser('wait', '[role=dialog]');
    await click('Chapter: Workflow');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
    expect(await evaluate('window.actions.length')).toBe(1);
    await click('Contents'); await browser('wait', '[role=dialog]');
    for (const label of ['Add Screen at Demo end', 'Add Chapter']) {
      expect(await evaluate(`(()=>{const b=document.querySelector('button[aria-label="${label}"]');return !!b&&b.textContent===''&&!!b.querySelector('svg')})()`)).toBe(true);
      await click(label);
    }
    expect(await evaluate('window.actions.slice(1)')).toEqual(['screen', 'chapter']);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot', `/tmp/${session}-${width}.png`);
  }
}, 60_000);
