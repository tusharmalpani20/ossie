import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';
import { annotationDigest } from '../src/annotation-receipt';
import type { DocumentAnnotationProposal } from '@ossie/shared';

// Actual screenshot toolbar, inline redaction, and legacy Library-copy path with a synthetic image.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-screenshot-actions-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const redactionRequests: Array<{method: string; path: string; body?: unknown}> = [];
const edited = { draft: '01M3XCHYABZKBWQS08VDFWX741', step: '01M3XCHYABZKBWQS08VDFWX742', image: '01M3XCHYABZKBWQS08VDFWX743' };
const saved: DocumentAnnotationProposal[] = [];
const sampleRows: DocumentAnnotationProposal['annotations'] = ['First quantity', 'Second quantity', 'Third quantity']
  .map((label, i) => ({ id: '01M3XCHYABZKBWQS08VDFWX74' + (4 + i), type: 'box', label,
    x: .05, width: .9, height: .03, y: .25 + i * .03 }));
let reviewAnnotations: DocumentAnnotationProposal['annotations'] = [];
let reviewAlt = "Example guide";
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
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState} from'react';import{createRoot}from'react-dom/client';
import{DocumentScreenshotActions}from'${resolve('apps/portal/src/DocumentScreenshotActions.tsx')}';
import{DocumentScreenshotToolbar}from'${resolve('apps/portal/src/DocumentScreenshotToolbar.tsx')}';
import{DocumentReaderScreenshot}from'${resolve('apps/portal/src/DocumentReaderMedia.tsx')}';
import'${resolve('apps/portal/src/document-editor-canvas.css')}';
import'${resolve('apps/portal/src/document-reader.css')}';
import{DocumentRedactionDialog}from'${resolve('apps/portal/src/DocumentRedactionDialog.tsx')}';
import{useDraftScreenshotFlow}from'${resolve('apps/portal/src/useDraftScreenshotFlow.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const p=new URL(location.href).searchParams;window.actions=[];window.opens=0;
const ids=p.has('editing')?${JSON.stringify(edited)}:{draft:'draft',step:'step',image:'image'};
const receipt={content:{id:ids.draft,projectId:'project',kind:'document',generation:1}};
const group={id:ids.step,title:'Step 1',assetId:ids.image,fields:[]};
const collaboration={connected:true,synced:true,pending:0,prepareAnnotations:async()=>{},focus:()=>{},retry:()=>{},acceptRedactionState:async()=>{},acceptAnnotationState:async()=>{}};
function Fixture(){
 const editorHeading=useRef(null), flow=useDraftScreenshotFlow({receipt,collaboration,editorHeading,onAccessLost:()=>{},onNotice:()=>{},onSelect:()=>{}});
 const [library,setLibrary]=useState(false);
 const menu=<DocumentScreenshotActions name="Step 1" hasImage={p.has('image')} disabled={p.has('disabled')}
   captureDisabled={p.has('captureDisabled')} onOpen={()=>window.opens++} onAction={action=>window.actions.push(action)}/>;
 return flow.view??<main className={p.has('rows')?'document-editor-canvas':undefined} style={{padding:24}}><h1 ref={editorHeading}>Screenshot actions fixture</h1>
 <section className={p.has('rows')?'document-editor-screenshot':undefined} id={'document-screenshot-'+ids.step}>
   {flow.inlineStep && p.has('editing') ? null : p.has('image') ? <DocumentScreenshotToolbar disabled={p.has('disabled')||p.has('failed')||!!flow.inlineStep}
     selected={flow.redacting?'redact':undefined} onTool={tool=>{
       window.actions.push(tool);
       if(tool==='redact' && p.has('library'))setLibrary(true);
       else if(tool==='redact' && p.has('redaction'))void flow.openInline(group,false,tool);
       else if(p.has('editing'))void flow.openInline(group,false,tool);
     }}>{!flow.inlineStep && menu}</DocumentScreenshotToolbar> : menu}
   {p.has('rows') && !flow.inlineStep && <DocumentReaderScreenshot editor initialMarkId={flow.returnMark?.id}
     step={{...group,type:'step',annotations:${JSON.stringify(sampleRows)},altText:'Example guide',decorative:false}}
     mediaUrl={()=>'/api/projects/project/media/'+ids.image+'/original'} onMediaFailure={async()=>false}
     onAnnotationSelect={id=>void flow.openInline(group,false,'select',id)}/>}
   {flow.inlineView}
 </section>
 {library && <DocumentRedactionDialog contentId="draft" projectId="project" generation={1} stepId="step" connected stale={false}
   authority={async()=>"allowed"} onDenied={()=>{}} onAccepted={async()=>{}} onClose={()=>setLibrary(false)}
   onDone={()=>setLibrary(false)} onReconnect={()=>{}}/>}
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`);
  await Bun.write(`${root}/index.html`, '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: {
    react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss'),
  } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    const operationId = /^\/api\/projects\/project\/media\/image\/redact\/([a-f0-9-]+)$/.exec(path)?.[1];
    if (operationId && request.method === 'POST') {
      redactionRequests.push({method: request.method, path, body: await request.json()});
      return Response.json({error: 'The copy was saved, but the response was lost.'}, {status: 503});
    }
    if (operationId && request.method === 'GET') {
      redactionRequests.push({method: request.method, path});
      return Response.json({operationId, asset: {id: '01M3XCHYABZKBWQS08VDFWX74R', projectId: 'project', sourceAssetId: 'image', sourceType: 'derivative'}});
    }
    const content = { id: edited.draft, projectId: 'project', kind: 'document', generation: 1, revision: 2 };
    const step = { id: edited.step, assetId: edited.image, title: 'Step 1', type: 'step', annotations: reviewAnnotations, altText: reviewAlt };
    if (path.startsWith(`/api/contents/${edited.draft}/annotation-operations/`) && request.method === 'POST') {
      const proposal = await request.json() as DocumentAnnotationProposal;
      saved.push(proposal);
      const { annotations, crop } = proposal;
      const state = { ...step, annotations, altText: proposal.altText, ...(crop && { crop }) };
      const stateDigest = await annotationDigest({ annotations, altText: state.altText, decorative: false, ...(crop && { crop }) });
      return Response.json({ content, draft: { kind: 'document', sections: [{ blocks: [state] }] },
        operation: { operationId: path.split('/').at(-1), generation: 1, stepId: step.id, assetId: step.assetId, revision: 2, changed: true, stateDigest } });
    }
    if (request.method !== 'GET') return new Response('Read-only fixture', { status: 405 });
    if (path === `/api/contents/${edited.draft}/steps/${edited.step}/annotation-review`) return Response.json({
      content: { ...content, revision: 1 }, step: { ...step, decorative: false },
      source: { width: 800, height: 600 }, baselineDigest: 'a'.repeat(64),
    });
    if (path === '/api/contents/draft') return Response.json({ content: { id: 'draft', projectId: 'project', kind: 'document', generation: 1 } });
    if (path === '/api/contents/draft/steps/step/redaction-review') return Response.json({
      content: { id: 'draft', projectId: 'project', kind: 'document', generation: 1, revision: 1 },
      step: { id: 'step', assetId: 'image', title: 'Step 1', annotations: [], altText: 'Example guide', decorative: false },
      source: { width: 800, height: 600, pages: 1 }, baselineDigest: 'a'.repeat(64),
    });
    if (path === '/api/projects/project/media/image/original' || path === `/api/projects/project/media/${edited.image}/original`) return new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#ece8ff"/><rect x="130" y="115" width="540" height="370" rx="20" fill="white"/><text x="180" y="190" font-size="36">Example screenshot</text><rect x="180" y="230" width="385" height="24" rx="6" fill="#947aff"/><rect x="180" y="285" width="280" height="18" rx="6" fill="#eee"/></svg>',
      {headers: { 'Content-Type': 'image/svg+xml' }},
    );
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
native('the screenshot toolbar and secondary menu expose distinct actions at desktop and narrow widths', async () => {
  for (const width of [1280,390]) {
    for (const [query,labels,actions] of [
      ['', ['Select from Library','Capture'],['attach','capture']],
      ['?image',['Replace screenshot','Remove screenshot'],['replace','remove']],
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
      if(query) {
        expect(await evaluate('Array.from(document.querySelectorAll("[data-screenshot-tool]")).map(e=>[e.getAttribute("aria-label"),e.textContent])')).toEqual([
          ['Highlight',''],['Arrow',''],['Box',''],['Blur',''],['Redact screenshot',''],['Crop screenshot',''],
        ]);
        await click('button','Box');
        await click('button','Redact screenshot');
        expect(await evaluate('window.actions')).toEqual([...actions,'box','redact']);
        expect(await evaluate('window.opens')).toBe(labels.length);
      }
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
    await open(width,'?image&failed');
    expect(await evaluate('[...document.querySelectorAll("[data-screenshot-tool]")].every(button=>button.disabled)')).toBe(true);
    expect(await evaluate('window.actions')).toEqual([]);
    await menu();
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

native('Document Screenshot opens inline redaction directly with a black preview and ordered actions', async () => {
  for (const width of [1280, 390]) {
    await open(width, '?image&redaction');
    await click('button', 'Redact screenshot');
    await wait(`!!document.querySelector('.document-inline-redaction button[aria-label="Add redaction area"]')`);
    expect(await evaluate('!!document.querySelector(".annotation-workbench,[role=dialog],[role=menu]")')).toBe(false);
    const bounds = await evaluate('document.querySelector(".crop-stage").getBoundingClientRect().toJSON()');
    const move = (x: number, y: number) => browser('mouse', 'move', String(Math.round(bounds.left + bounds.width * x)), String(Math.round(bounds.top + bounds.height * y)));
    await move(.17, .24); await browser('mouse', 'down');
    await move(.76, .61); await browser('mouse', 'up');
    expect(await evaluate('getComputedStyle(document.querySelector(".crop-redaction-fill")).backgroundColor')).toBe('rgb(0, 0, 0)');
    const preview = await evaluate(`(() => { const source = document.querySelector('.crop-stage').getBoundingClientRect(); const mask = document.querySelector('.crop-redaction-fill').getBoundingClientRect(); return [(mask.left - source.left) / source.width, (mask.top - source.top) / source.height]; })()`);
    expect(preview[0]).toBeCloseTo(.17, 2);
    expect(preview[1]).toBeCloseTo(.24, 2);
    expect(await evaluate('document.querySelector(".document-inline-redaction-status").textContent')).toContain('The original stays in the Media Library');
    await browser('scrollintoview','button[aria-label="Save redaction"]');
    expect(await evaluate(`(() => {
      const [cancel, create] = document.querySelectorAll('.document-inline-redaction-actions button');
      const left = cancel.getBoundingClientRect(), right = create.getBoundingClientRect();
      return [cancel.getAttribute('aria-label'), create.getAttribute('aria-label'), left.right <= right.left, right.bottom <= innerHeight, !create.disabled];
    })()`)).toEqual(['Cancel redaction','Save redaction',true,true,true]);
    expect(await evaluate(`Array.from(document.querySelectorAll('.document-inline-redaction-actions button')).every(button => !button.textContent.trim() && !!button.querySelector('svg[aria-hidden="true"]') && button.getBoundingClientRect().width >= 44)`)).toBe(true);
    await browser('focus',await ref('button','Save redaction'));
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('Save redaction');
    await click('button', 'Cancel redaction'); await wait('!document.querySelector(".document-inline-redaction")');
    expect(await evaluate('document.activeElement?.closest("#document-screenshot-step")?.id')).toBe('document-screenshot-step');
  }
},60_000);

native('Library-only redaction checks the original operation and never sends a Step replacement', async () => {
  redactionRequests.length = 0;
  await open(390, '?image&library');
  await click('button','Redact screenshot');
  await wait('document.querySelector(".document-redaction-dialog .crop-controls button")?.disabled===false');
  await click('radio','Save to Media Library');
  expect(await evaluate('!!document.querySelector("#redaction-alt")')).toBe(false);
  await click('button','Add area');
  await click('button','Save to Media Library');
  await wait('document.querySelector("[data-slot=dialog-title]")?.textContent.includes("Check if redaction was saved")');
  await click('button','Check if saved');
  await wait('document.querySelector("[data-slot=dialog-description]")?.textContent.includes("in the Project Media Library")');
  expect(redactionRequests.map(request => request.method)).toEqual(['POST','GET']);
  expect(redactionRequests[0]?.path).toBe(redactionRequests[1]?.path);
  expect(redactionRequests[0]?.body).toEqual({ region: { x: .1, y: .1, width: .8, height: .8 } });
  await click('button','Done');
  await wait('!document.querySelector(".document-redaction-dialog")');
},60_000);

native('crop edits directly on the screenshot and saves once, with keyboard controls and cancellation', async () => {
  for (const width of [1280, 320]) {
    await open(width, '?image&editing');
    const before = saved.length;
    const start = async () => {
      await click('button', 'Crop screenshot');
      await wait(`document.querySelector('[aria-label="Choose central crop"]')?.disabled === false`);
      expect(await evaluate('!!document.querySelector("[role=dialog]")')).toBe(false);
      expect(await evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
      expect(await evaluate('document.activeElement.classList.contains("crop-stage")')).toBe(true);
    };
    await start();
    await browser('press', 'Enter');
    await wait('document.querySelectorAll(".crop-resize").length === 4');
    await browser('press', 'ArrowRight');
    expect(await evaluate('parseFloat(document.querySelector(".crop-selection").style.left)')).toBeCloseTo(10.125);
    await browser('press', 'Control+z');
    expect(await evaluate('parseFloat(document.querySelector(".crop-selection").style.left)')).toBe(10);
    await click('button', 'Remove crop');
    expect(await evaluate('!!document.querySelector(".crop-selection")')).toBe(false);
    await click('button', 'Undo crop adjustment');
    expect(await evaluate('!!document.querySelector(".crop-selection")')).toBe(true);
    await click('button', 'Cancel crop');
    await wait('!document.querySelector(".crop-stage")');
    expect(saved.length).toBe(before);
    await start();
    const bounds = await evaluate('document.querySelector(".crop-stage").getBoundingClientRect().toJSON()');
    const move = (x: number, y: number) => browser('mouse', 'move', String(Math.round(bounds.left + bounds.width * x)), String(Math.round(bounds.top + bounds.height * y)));
    await move(.15, .2); await browser('mouse', 'down');
    await move(.85, .7); await browser('mouse', 'up');
    await click('button', 'Save crop');
    await wait('!document.querySelector(".annotation-workbench")');
    expect(saved.length).toBe(before + 1);
    expect(saved.at(-1)?.crop?.x).toBeCloseTo(.15, 2);
    expect(saved.at(-1)?.crop?.height).toBeCloseTo(.5, 2);
  }
}, 90_000);

native('editing a crowded row keeps the selection within the row and returns focus to its note', async () => {
  reviewAnnotations = sampleRows;
  try {
    for (const width of [1280, 320]) {
      await open(width, '?image&editing&rows');
      await click('button', 'Next annotation');
      await click('button', 'Edit annotation');
      await wait('document.activeElement?.id === "annotation-label"');
      expect(await evaluate('document.activeElement.value')).toBe('Second quantity');
      expect(await evaluate(`!!document.querySelector('.document-callout-caption-list, .document-image-note, [aria-label^="Callout placement"]')`)).toBe(false);
      expect(await evaluate(`(() => {
        const mark = document.querySelector('.annotation-mark-selected');
        const row = mark.getBoundingClientRect();
        const hit = mark.querySelector('.annotation-mark-hit').getBoundingClientRect();
        const move = mark.querySelector('.annotation-mark-move-indicator').getBoundingClientRect();
        const handle = getComputedStyle(mark.querySelector('.annotation-resize-handle'), '::after');
        return Math.abs(hit.height - row.height) < 1 && parseFloat(handle.height) <= row.height + 1 &&
          (!move.height || (move.top >= row.top - 1 && move.bottom <= row.bottom + 1));
      })()`)).toBe(true);
      expect(await evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
      await click('button', 'Close annotation tools');
      await wait('document.activeElement?.hasAttribute("data-edit-annotation")');
      expect(await evaluate('document.querySelector(".document-editor-note-text").textContent')).toContain('Second quantity');
    }
  } finally { reviewAnnotations = []; }
}, 60_000);

native('an inline crop stays one undoable edit alongside label, color and placement changes', async () => {
  for (const width of [1280, 320]) {
    await open(width, '?image&editing');
    const before = saved.length;
    await click('button', 'Box');
    await wait('document.activeElement?.classList.contains("annotation-stage")');
    await browser('press', 'Enter');
    await wait('document.activeElement?.id === "annotation-label"');
    await browser('fill', '#annotation-label', 'Account menu');
    await click('button', 'Use primary color');
    await click('button', 'Callout placement · Place callout automatically');
    await wait("!!document.querySelector('[role=menu]')");
    await fits();
    await click('menuitem', 'Place callout below');
    await wait("!document.querySelector('[role=menu]')");
    expect(await evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true);
    expect(await evaluate(`document.querySelector('.document-image-callouts .document-image-note, .document-callout-caption-list li')?.textContent`)).toBe('Account menu');
    expect(await evaluate(`!!document.querySelector('button[aria-label="Callout placement · Place callout below"]')`)).toBe(true);
    await click('button', 'Crop screenshot');
    await wait('document.activeElement?.classList.contains("crop-stage")');
    await browser('press', 'Enter');
    await browser('press', 'ArrowRight');
    await click('button', 'Apply crop');
    const cropped = '!!document.querySelector(".annotation-stage")?.style.left';
    await wait(cropped);
    expect(saved.length).toBe(before);
    await click('button', 'Undo annotation edit');
    expect(await evaluate(cropped)).toBe(false);
    await click('button', 'Redo annotation edit');
    expect(await evaluate(cropped)).toBe(true);
    await click('button', 'Edit crop');
    await click('button', 'Remove crop');
    await browser('press', 'Escape');
    await wait(cropped);
    await click('button', 'Save annotations');
    await wait('!document.querySelector(".annotation-workbench")');
    expect(saved.length).toBe(before + 1);
    expect(saved.at(-1)?.crop?.x).toBeCloseTo(.10125, 5);
    expect(saved.at(-1)?.annotations[0]).toMatchObject({ type: 'box', label: 'Account menu', color: 'primary', placement: 'bottom' });
  }
}, 90_000);

native('a crop cannot strand unlabeled marks outside the viewport or discard them on Save', async () => {
  const before = saved.length;
  await open(390, '?image&editing');
  for (const kind of ['Box', 'Arrow']) {
    await click('button', kind);
    await wait('document.activeElement?.classList.contains("annotation-stage")');
    await browser('press', 'Enter');
    await wait('document.activeElement?.id === "annotation-label"');
  }
  await click('button', 'Crop screenshot');
  await wait('document.activeElement?.classList.contains("crop-stage")');
  const bounds = await evaluate('document.querySelector(".crop-stage").getBoundingClientRect().toJSON()');
  const move = (x: number, y: number) => browser('mouse', 'move', String(Math.round(bounds.left + bounds.width * x)), String(Math.round(bounds.top + bounds.height * y)));
  await move(.75, .7); await browser('mouse', 'down');
  await move(.98, .95); await browser('mouse', 'up');
  await click('button', 'Apply crop');
  for (const kind of ['Box', 'Arrow']) {
    await click('button', 'Save annotations');
    await wait('document.activeElement?.id === "annotation-label"');
    expect(await evaluate('document.activeElement.ariaLabel')).toBe(kind + ' label');
    expect(await evaluate('document.activeElement.ariaInvalid')).toBe('true');
    expect(await evaluate('document.querySelector(".annotation-inspector")?.innerText')).toContain('Outside crop');
    expect(await evaluate('document.querySelectorAll(".annotation-inspector button").length')).toBe(0);
    expect(saved.length).toBe(before);
    await browser('fill', '#annotation-label', 'Describe ' + kind);
  }
  await click('button', 'Save annotations');
  await wait('!document.querySelector(".annotation-workbench")');
  expect(saved.length).toBe(before + 1);
  expect(saved.at(-1)?.annotations.map(mark => mark.label)).toEqual(['Describe Box', 'Describe Arrow']);
  expect(saved.at(-1)?.crop?.x).toBeCloseTo(.75, 2);
}, 60_000);

native('an incomplete informative review can be repaired inline without losing the crop', async () => {
  const before = saved.length;
  reviewAlt = '';
  try {
    await open(320, '?image&editing');
    await click('button', 'Crop screenshot');
    await wait('document.activeElement?.classList.contains("crop-stage")');
    await browser('press', 'Enter');
    await click('button', 'Save crop');
    await wait('document.activeElement?.id === "annotation-alt"');
    expect(await evaluate('document.activeElement.ariaInvalid')).toBe('true');
    expect(saved.length).toBe(before);
    await browser('fill', '#annotation-alt', 'A sample screenshot');
    await click('button', 'Save annotations');
    await wait('!document.querySelector(".annotation-workbench")');
    expect(saved.at(-1)?.altText).toBe('A sample screenshot');
    expect(saved.at(-1)?.crop?.width).toBeCloseTo(.8);
  } finally {
    reviewAlt = 'Example guide';
  }
}, 60_000);

native('another pointer on a mark cannot replace, move, finish or cancel the active drag', async () => {
  const before = saved.length;
  await open(390, '?image&editing');
  await click('button', 'Box');
  await wait('document.activeElement?.classList.contains("annotation-stage")');
  const bounds = await evaluate('document.querySelector(".annotation-stage").getBoundingClientRect().toJSON()');
  const move = (x: number, y: number) => browser('mouse', 'move', String(Math.round(bounds.left + bounds.width * x)), String(Math.round(bounds.top + bounds.height * y)));
  await move(.1, .2); await browser('mouse', 'down');
  try {
    await move(.35, .45);
    await wait('!!document.querySelector(".annotation-mark-hit")');
    // A real captured mouse drag stays active as a second pointer hits the new mark.
    const unchanged = await evaluate(`(() => {
      const mark = document.querySelector('.annotation-mark');
      const button = mark.querySelector('.annotation-mark-hit');
      const original = mark.style.cssText;
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
        button.dispatchEvent(new PointerEvent(type, {
          pointerId: 47, pointerType: 'touch', bubbles: true, cancelable: true, clientX: 240, clientY: 280
        }));
      }
      return mark.isConnected && mark.style.cssText === original;
    })()`);
    expect(unchanged).toBe(true);
    await move(.8, .7);
  } finally {
    await browser('mouse', 'up');
  }
  await wait('document.activeElement?.id === "annotation-label"');
  await browser('fill', '#annotation-label', 'Account menu');
  await click('button', 'Save annotations');
  await wait('!document.querySelector(".annotation-workbench")');
  expect(saved.length).toBe(before + 1);
  const [mark] = saved.at(-1)!.annotations;
  expect(saved.at(-1)?.annotations).toHaveLength(1);
  if (mark?.type !== 'box') throw new Error('Expected a single box');
  expect(mark.width).toBeCloseTo(.7, 2);
  expect(mark.height).toBeCloseTo(.5, 2);
}, 60_000);
