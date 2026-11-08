import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBlankDraft, createId, type DocumentDraft } from '@ossie/shared';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Real saved-reading components with authored fixture content; no SQL, live API,
// collaboration, publication or media mutations are used by this suite.
const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
const session = `ossie-saved-reading-${crypto.randomUUID().slice(0, 8)}`;
const contentId = createId(), projectId = createId(), firstSection = createId(), secondSection = createId(), finalStep = createId();
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const writes: string[] = [];
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30_000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(`${args[0]}: ${result.stderr || result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string) { await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
beforeAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  root = await mkdtemp('/tmp/ossie-saved-reading-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  const seed = buildBlankDraft('document', 'Saved reading fixture', '').canonical;
  if (seed.kind !== 'document') throw Error('Expected a Document');
  const body = (text: string) => ({ type: 'doc' as const, content: [{ type: 'markdown' as const, text }] });
  const draft: DocumentDraft = { ...seed, sections: [
    { id: firstSection, title: 'Getting started', blocks: [
      { id: createId(), type: 'text', body: body('## Read the introduction\n\nThis is **important** and stays normal otherwise.\n\n| Item | Status |\n| --- | --- |\n| Reader | Ready |') },
      { id: createId(), type: 'tip', body: body('Remember the first instruction.\n\n' + Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1} keeps the document in normal page flow.`).join('\n\n')) },
      { id: createId(), type: 'step', title: 'Open the project', body: body('Read the saved project.'), sourceUrl: null, assetId: null, altText: '', annotations: [] },
    ] },
    { id: secondSection, title: 'Finish the workflow', blocks: [
      { id: createId(), type: 'alert', body: body('Check the name before continuing.') },
      { id: finalStep, type: 'step', title: 'Confirm the result', body: body('All sections are available without Next Block.'), sourceUrl: null, assetId: null, altText: '', annotations: [] },
    ] },
  ] };
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import{createRoot}from'react-dom/client';
import{SavedDocumentReading,SavedDocumentContents}from'${resolve('apps/portal/src/SavedDocumentReading.tsx')}';
import{DocumentDraftPreview}from'${resolve('apps/portal/src/DocumentDraftPreview.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/content.css')}';
const draft=${JSON.stringify(draft)};function App(){if(new URLSearchParams(location.search).has('preview'))return <DocumentDraftPreview draft={draft} context="draft-preview" mediaUrl={(id,variant)=>'/fixture-media/'+id+'/'+variant} onMediaFailure={async()=>true} onBack={()=>document.documentElement.dataset.back='called'} onReview={()=>document.documentElement.dataset.review='called'}/>;return <main style={{padding:'24px',minWidth:0}}><header><h1>Saved reading fixture</h1><SavedDocumentContents draft={draft} contentId="${contentId}"/></header><SavedDocumentReading draft={draft} contentId="${contentId}" projectId="${projectId}" generation={1} onMediaFailure={async()=>true}/></main>};createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: { react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss') } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') { writes.push(path); return new Response('Read-only fixture', { status: 405 }); }
    if (path.startsWith('/api/')) return Response.json({ error: 'No live API in this fixture.' }, { status: 404 });
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1') return;
  try { if (started) await browser('close'); }
  finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native('saved Documents render all sections and Markdown together in the page scroll', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', server.url.href); await browser('wait', '.saved-document-reading');
    expect(await evaluate("document.querySelectorAll('.saved-document-section').length")).toBe(2);
    expect(await evaluate("document.querySelectorAll('.saved-document-block').length")).toBe(5);
    expect(await evaluate("document.querySelector('.saved-document-reading').innerText")).toContain('Confirm the result');
    expect(await evaluate("document.querySelector('.saved-document-reading strong').textContent")).toBe('important');
    expect(await evaluate("!!document.querySelector('.saved-document-reading table')")).toBe(true);
    expect(await evaluate("!!document.querySelector('.saved-document-reading [role=img][aria-label=Text]')")).toBe(false);
    expect(await evaluate("['Tip','Alert'].every(label=>!!document.querySelector('.saved-document-reading [role=img][aria-label='+label+']'))")).toBe(true);
    expect(await evaluate("[...document.querySelectorAll('.saved-document-block')].every(block=>block.checkVisibility())")).toBe(true);
    expect(await evaluate("!!document.querySelector('.content-outline,.content-step-nav')")).toBe(false);
    expect(await evaluate("[...document.querySelectorAll('button')].some(button=>/^(Previous|Next) Block$/.test(button.textContent.trim()))")).toBe(false);
    expect(await evaluate("getComputedStyle(document.querySelector('.saved-document-reading')).overflowY")).toBe('visible');
    expect(await evaluate("[...document.querySelectorAll('.saved-document-block')].every(block=>parseFloat(getComputedStyle(block).borderTopWidth)>0&&getComputedStyle(block).borderTopStyle==='solid')")).toBe(true);
    expect(await evaluate('document.documentElement.scrollHeight>innerHeight')).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot', `/tmp/ossie-saved-document-reading-${width}.png`);
  }
  expect(writes).toEqual([]);
}, 60_000);

native('toolbar Contents lists readable child blocks and hands focus to each destination', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', server.url.href); await browser('wait', '.saved-document-reading');
    await click('Contents'); await browser('wait', '[role=dialog]');
    expect(await evaluate("[...document.querySelectorAll('[role=dialog] nav button')].map(button=>button.querySelector('.document-contents-label').textContent.trim())")).toEqual(['Getting started', 'Read the introduction', 'Remember the first instruction.', 'Open the project', 'Finish the workflow', 'Check the name before continuing.', 'Confirm the result']);
    await click('Finish the workflow');
    await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&document.activeElement?.id==='saved-document-${contentId}-section-${secondSection}'`);
    expect(await evaluate('scrollY>0')).toBe(true);
    expect(await evaluate('(document.activeElement.ariaLabel||document.activeElement.textContent)')).toContain('Finish the workflow');
    await click('Contents'); await browser('wait', '[role=dialog]');
    await click('Confirm the result');
    await browser('wait', '--fn', `!document.querySelector('[role=dialog]')&&document.activeElement?.id==='saved-document-${contentId}-block-${finalStep}'`);
    expect(await evaluate('(document.activeElement.ariaLabel||document.activeElement.textContent)')).toContain('Confirm the result');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 60_000);

native('Draft preview reads as a continuous document with contextual toolbar actions', async () => {
  for (const width of [1280, 390]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', `${server.url.href}?preview=1`); await browser('wait', '.saved-document-reading');
    expect(await evaluate("document.querySelectorAll('.saved-document-block').length")).toBe(5);
    expect(await evaluate("!!document.querySelector('.saved-document-reading table')")).toBe(true);
    expect(await evaluate("!!document.querySelector('.document-reader-contents,.document-reader-scroll,.document-reader-slide,progress,[aria-label=\"Reading mode\"]')")).toBe(false);
    expect(await evaluate('document.documentElement.scrollHeight>innerHeight')).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await click('Contents'); await browser('wait', '[role=dialog]');
    await click('Confirm the result');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.classList.contains('saved-document-block')");
    expect(await evaluate('(document.activeElement.ariaLabel||document.activeElement.textContent)')).toContain('Confirm the result');
    expect(await evaluate('scrollY>0')).toBe(true);
    await browser('eval', 'scrollTo(0,0)');
    await click('Back to editor');
    expect(await evaluate('document.documentElement.dataset.back')).toBe('called');
    await click('Review and publish');
    expect(await evaluate('document.documentElement.dataset.review')).toBe('called');
    await browser('screenshot', `/tmp/ossie-document-draft-preview-${width}.png`);
  }
  expect(writes).toEqual([]);
}, 60_000);
