import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Real canvas, menus, tooltips and screenshot presentation; callbacks only record
// synthetic targets. No collaboration room, SQL or mutation endpoint is involved.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-canvas-actions-${crypto.randomUUID().slice(0, 8)}`;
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
async function event(action: string, id: string) { expect(await evaluate('window.canvasEvents.at(-1)')).toEqual([action, id]); }
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-canvas-actions-'); await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';import{buildBlankDraft}from'@ossie/shared';
import{DocumentEditorCanvas}from'${resolve('apps/portal/src/DocumentEditorCanvas.tsx')}';
import{DocumentBlockActions,DocumentSectionActions}from'${resolve('apps/portal/src/DocumentBlockActions.tsx')}';
import{DraftScreenshotPanel}from'${resolve('apps/portal/src/DraftScreenshotPanel.tsx')}';
import{documentReaderItemName}from'${resolve('apps/portal/src/document-reader-navigation.ts')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const body=text=>({type:'doc',content:[{type:'paragraph',content:[{type:'text',text}]}]}),draft=buildBlankDraft('document','Synthetic guide','').canonical;
const step=(id,title)=>({id,type:'step',title,body:body('Body of '+title),assetId:null,altText:'',annotations:[],sourceUrl:''});
draft.sections=[{id:'section-a',title:'Workflow',blocks:[step('step-a','First action'),{id:'text-a',type:'text',body:body('Plain text body')},{id:'tip-a',type:'tip',body:body('Useful tip')},{id:'alert-a',type:'alert',body:body('Important alert')},{id:'header-a',type:'header',title:'Next part'},{id:'divider-a',type:'divider'},{id:'gif-a',type:'gif',assetId:'synthetic',altText:'Synthetic GIF',decorative:false},step('step-b','Second action')]}];
if(!new URL(location.href).searchParams.has('single'))draft.sections.push({id:'section-b',title:'Finish',blocks:[]});
window.canvasEvents=[];const log=(action,id)=>window.canvasEvents.push([action,id]);
function App(){const[selected,setSelected]=useState('draft'),r=useRef(null);const select=id=>{log('select',id);setSelected(id)};
return <main className="document-draft-editor" style={{padding:20,maxWidth:1100,margin:'auto'}}><div id="compact-screenshot"><DraftScreenshotPanel compact group={{id:'step-a',title:'First action',assetId:null,fields:[]}} projectId="synthetic" document disabled={false} imageFailed={false} imageRetry={0} onImageError={()=>{}} onRetryImage={()=>{}} onAnnotate={()=>{}} onReplace={()=>{}} onRemove={()=>{}} onAttach={()=>log('attach','step-a')} onCapture={()=>log('capture','step-a')} captureDisabled={false} captureTrigger={r} annotationTrigger={r} replacementTrigger={r} removalTrigger={r} attachmentTrigger={r} heading={r}/></div>
<DocumentEditorCanvas draft={draft} selectedId={selected} projectId="synthetic" activeContent={<p data-active-body="true">Selected body</p>} emptyContent={null} onSelect={select} renderInsertion={()=>null} onMediaFailure={async()=>false} resetKey="fixture"
renderActions={item=><DocumentBlockActions block={item.block} name={documentReaderItemName(item)} disabled={false} moveDisabled={false} onEdit={()=>select(item.id)} onImage={()=>log('image',item.id)} onDelete={()=>log('delete',item.id)} onDuplicate={()=>log('duplicate',item.id)} onMove={()=>log('move',item.id)}/>}
renderSectionActions={section=><DocumentSectionActions name={section.title} disabled={false} lastSection={draft.sections.length===1} moveDisabled={false} onEdit={()=>log('edit-section',section.id)} onMove={()=>log('move-section',section.id)} onDelete={()=>log('delete-section',section.id)}/>}/></main>}
createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') return new Response('Read-only fixture', { status: 405 });
    if (path.startsWith('/api/')) return new Response(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64'), { headers: { 'content-type': 'image/png' } });
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60_000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});
native('canvas badges, direct edit and contextual actions keep correct synthetic block targets at both widths', async () => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await browser('set', 'viewport', String(width), String(height)); await browser('open', server.url.href);
    await wait("document.querySelectorAll('[data-document-block-id]').length===8");
    expect(await evaluate("document.body.textContent.includes('This Section has no blocks yet.')")).toBe(false);
    expect(await evaluate("(()=>{const section=document.querySelector('.document-editor-section-topline').getBoundingClientRect(),card=document.querySelector('[data-document-block-id]').getBoundingClientRect();return Math.abs(section.left+(innerWidth>700?48:0)-card.left)<2})()")).toBe(true);
    const badges = await evaluate("[...document.querySelectorAll('.document-editor-canvas-step-number')].map(b=>({label:b.getAttribute('aria-label'),text:b.textContent,icon:!!b.querySelector('svg')}))");
    expect(badges).toEqual([{label:'Step 1',text:'1',icon:false},...['text','tip','alert','header','divider','gif'].map(label=>({label,text:'',icon:true})),{label:'Step 2',text:'2',icon:false}]);
    for (const [name, id] of [['Step 1: First action','step-a'],['Text','text-a'],['Tip','tip-a'],['Alert','alert-a'],['Next part','header-a'],['Divider','divider-a'],['GIF','gif-a'],['Step 2: Second action','step-b']]) {
      await click('button', `Edit text of ${name}`); await event('select', id!);
      expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(0);
    }
    await browser('snapshot','-i'); await browser('click','[data-document-block-id="text-a"] .document-editor-block-reading'); await event('select','text-a');
    for (const [name,id] of [['Step 1: First action','step-a'],['Text','text-a'],['GIF','gif-a']]) {
      await browser('hover',await ref('button',`Edit ${name}`));
      await wait(`!![...document.querySelectorAll('[data-slot=tooltip-content]')].find(t=>t.textContent.trim()===${JSON.stringify(`Edit ${name}`)})`);
      await browser('hover','h2');
      await browser('focus',await ref('button',`Delete ${name}`));
      await browser('press','Shift+Tab'); await browser('press','Tab');
      await wait(`!![...document.querySelectorAll('[data-slot=tooltip-content]')].find(t=>t.textContent.trim()===${JSON.stringify(`Delete ${name}`)})`);
      expect(await evaluate(`document.activeElement.classList.contains('bg-error')`)).toBe(true);
      await browser('press','Enter'); await event('delete',id!);
      for(const action of ['Duplicate','Move']) {
        await click('button',`More actions for ${name}`); await click('menuitem',action); await event(action.toLowerCase(),id!);
      }
    }
    await click('button','Add screenshot for Step 1: First action'); await event('image','step-a');
    for(const [label,action] of [['Edit','edit-section'],['Move','move-section'],['Delete','delete-section']]) {
      await click('button',`${label} Section Workflow`); await event(action!,'section-a');
    }
    await click('button','Add screenshot');await event('attach','step-a');
    await click('button','Capture screenshot');await event('capture','step-a');
    expect(await evaluate("(()=>{const p=document.querySelector('#compact-screenshot');return !p.querySelector('img,.empty-state-illustration')&&p.getBoundingClientRect().height<140&&!p.textContent.includes('This Step has no screenshot')})()")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('scrollintoview','[data-document-block-id="step-a"]'); await browser('screenshot',`/tmp/${session}-${width}.png`);
  }
}, 180_000);
native('last Section retains visible disabled deletion and movement controls',async()=>{
  await browser('open',server.url.href+'?single=1');await wait("!!document.querySelector('[aria-label=\"Cannot delete the last Section\"]')");
  expect(await evaluate("document.querySelector('[aria-label=\"Cannot delete the last Section\"]').disabled")).toBe(true);
  expect(await evaluate("document.querySelector('[aria-label=\"Move Section Workflow\"]').disabled")).toBe(true);
  expect(await evaluate('window.canvasEvents')).toEqual([]);
},30_000);
