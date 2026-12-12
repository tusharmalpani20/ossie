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
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import*as Y from'yjs';import{ySyncPluginKey}from'@tiptap/y-tiptap';import{createRoot}from'react-dom/client';import{buildBlankDraft}from'@ossie/shared';import{Input}from'@ossie/ui/components/input';
import{DocumentScreenshotActions}from'${resolve('apps/portal/src/DocumentScreenshotActions.tsx')}';
import{DocumentBlockMoveHandle}from'${resolve('apps/portal/src/DocumentBlockMoveHandle.tsx')}';
import{useDocumentCanvasDrag}from'${resolve('apps/portal/src/DocumentCanvasDrag.tsx')}';
import{DocumentEditorCanvas}from'${resolve('apps/portal/src/DocumentEditorCanvas.tsx')}';
import{DocumentBlockActions,DocumentSectionActions}from'${resolve('apps/portal/src/DocumentBlockActions.tsx')}';
import{DraftScreenshotPanel}from'${resolve('apps/portal/src/DraftScreenshotPanel.tsx')}';
import{DraftSelectedBodyEditor}from'${resolve('apps/portal/src/DraftSelectedBodyEditor.tsx')}';
import{DraftSelectedBlockPreview}from'${resolve('apps/portal/src/DraftSelectedBlockPreview.tsx')}';
import{DocumentCallout}from'${resolve('apps/portal/src/DocumentCallout.tsx')}';
import{documentReaderItemName}from'${resolve('apps/portal/src/document-reader-navigation.ts')}';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const body=text=>({type:'doc',content:[{type:'paragraph',content:[{type:'text',text}]}]}),draft=buildBlankDraft('document','Synthetic guide','').canonical;
const step=(id,title)=>({id,type:'step',title,body:body('Body of '+title),assetId:null,altText:'',annotations:[],sourceUrl:''});
draft.sections=[{id:'section-a',title:'Workflow',blocks:[step('step-a','First action'),{id:'text-a',type:'text',body:body('Plain text body')},{id:'tip-a',type:'tip',body:body('Useful tip')},{id:'alert-a',type:'alert',body:body('Important alert')},{id:'header-a',type:'header',title:'Next part'},{id:'divider-a',type:'divider'},{id:'gif-a',type:'gif',assetId:'synthetic',altText:'Synthetic GIF',decorative:false},step('step-b','Second action')]}];
if(!new URL(location.href).searchParams.has('single'))draft.sections.push({id:'section-b',title:'Finish',blocks:[]});
const bodies=Object.fromEntries(['tip','alert'].map(kind=>{const doc=new Y.Doc(),fragment=doc.getXmlFragment('body'),p=new Y.XmlElement('paragraph'),text=new Y.XmlText();text.insert(0,kind==='tip'?'Useful tip':'Important alert');p.insert(0,[text]);fragment.insert(0,[p]);return [kind,{fragment,awareness:null,manager:new Y.UndoManager(fragment,{trackedOrigins:new Set([ySyncPluginKey])})}]}));
window.canvasEvents=[];const log=(action,id)=>window.canvasEvents.push([action,id]);
function App(){const[selected,setSelected]=useState('draft'),[titles,setTitles]=useState({'section-a':'Workflow','section-b':'Finish','step-a':'First action','header-a':'Next part','step-b':'Second action'}),r=useRef(null);const select=id=>{log('select',id);setSelected(id)},title=(id,label)=><div className="document-editor-inline-fields"><div className="draft-label-field"><Input aria-label={label} value={titles[id]} onFocus={()=>select(id)} onChange={e=>{setTitles(current=>({...current,[id]:e.target.value}));log('title',id)}}/></div></div>,kind=selected==='tip-a'?'tip':selected==='alert-a'?'alert':null;
const drag=useDocumentCanvasDrag({draft,disabled:false,scopeKey:'fixture',onGestureStart:()=>true,onChoose:(id)=>log('drag',id)});
const active=kind?<DraftSelectedBodyEditor body={bodies[kind]} blockId={selected} calloutType={kind} caretsEnabled={false} disabled={false} focusInitially={false} onBoundary={()=>bodies[kind].manager.stopCapturing()} onFocus={()=>{}} onUndo={()=>bodies[kind].manager.undo()} onRedo={()=>bodies[kind].manager.redo()}/>:selected==='divider-a'?<DraftSelectedBlockPreview group={{id:selected,divider:true,fields:[]}} projectId="synthetic" disabled={false} gifResetKey="fixture" onImageFailure={()=>{}} onDeleteGif={()=>{}} onDeleteDivider={()=>log('delete',selected)} onDeleteHeader={()=>{}} showActions={false}/>:<p data-active-body="true">Selected body</p>;
return <main className="document-draft-editor" style={{padding:20,maxWidth:1100,margin:'auto'}}><div id="compact-screenshot"><DraftScreenshotPanel compact group={{id:'step-a',title:'First action',assetId:null,fields:[]}} projectId="synthetic" document disabled={false} imageFailed={false} imageRetry={0} onImageError={()=>{}} onRetryImage={()=>{}} onAnnotate={()=>{}} onReplace={()=>{}} onRemove={()=>{}} onAttach={()=>log('attach','step-a')} onCapture={()=>log('capture','step-a')} captureDisabled={false} captureTrigger={r} annotationTrigger={r} replacementTrigger={r} removalTrigger={r} attachmentTrigger={r} heading={r}/></div>
<DocumentEditorCanvas draft={draft} selectedId={selected} projectId="synthetic" activeContent={active} emptyContent={null} onSelect={select} renderInsertion={()=>null} renderScreenshot={()=>null} onMediaFailure={async()=>false} resetKey="fixture"
renderHandle={item=>{const index=draft.sections[0].blocks.findIndex(block=>block.id===item.id);return <DocumentBlockMoveHandle name={documentReaderItemName(item)} disabled={false} dragProps={drag.handleProps(item.id)} onMove={()=>log('move',item.id)} onMoveUp={index>0?()=>log('move-up',item.id):undefined} onMoveDown={index<draft.sections[0].blocks.length-1?()=>log('move-down',item.id):undefined}/>}}
renderTitle={item=>['step','header'].includes(item.block.type)?title(item.id,'Title of '+documentReaderItemName(item)):null} renderSectionTitle={section=>title(section.id,'Title of Section '+section.title)}
renderActions={item=>{const index=draft.sections[0].blocks.findIndex(block=>block.id===item.id);return <DocumentBlockActions block={item.block} name={documentReaderItemName(item)} disabled={false} moveDisabled={false} screenshotActions={item.block.type==='step'&&<DocumentScreenshotActions name={documentReaderItemName(item)} disabled={false} captureDisabled={false} hasImage={false} onOpen={()=>select(item.id)} onAction={action=>log(action,item.id)}/>} onDelete={()=>log('delete',item.id)} onDuplicate={()=>log('duplicate',item.id)} onMove={()=>log('move',item.id)}/>}}
renderSectionActions={section=>{const index=draft.sections.findIndex(item=>item.id===section.id);return <DocumentSectionActions name={section.title} disabled={false} lastSection={draft.sections.length===1} moveDisabled={false} onMove={()=>log('move-section',section.id)} onMoveUp={index>0?()=>log('move-section-up',section.id):undefined} onMoveDown={index<draft.sections.length-1?()=>log('move-section-down',section.id):undefined} onDelete={()=>log('delete-section',section.id)}/>}}/><div id="reader-callout"><DocumentCallout type="tip"><p>Reader body</p></DocumentCallout></div></main>}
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
native('canvas exposes stable inline titles, direct body editing and contextual actions at both widths', async () => {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    await browser('set', 'viewport', String(width), String(height)); await browser('open', server.url.href);
    await wait("document.querySelectorAll('[data-document-block-id]').length===8");
    expect(await evaluate("document.body.textContent.includes('This Section has no blocks yet.')")).toBe(false);
    const badges = await evaluate("[...document.querySelectorAll('.document-editor-canvas-step-number')].map(b=>({label:b.getAttribute('aria-label'),text:b.textContent,icon:!!b.querySelector('svg')}))");
    expect(badges).toEqual([{label:'Step 1',text:'1',icon:false},...['Text','Tip','Alert','header','divider','gif'].map(label=>({label,text:'',icon:true})),{label:'Step 2',text:'2',icon:false}]);
    expect(await evaluate("document.querySelector('#reader-callout .document-callout-label').textContent")).toBe('Tip');
    expect(await evaluate("[...document.querySelectorAll('.document-editor-canvas-block-heading button,.document-editor-canvas-section-heading button')].length")).toBe(0);
    expect(await evaluate("[...document.querySelectorAll('button[aria-label]')].some(b=>/^Edit (?:Section |Step |Text$|Tip$|Alert$|Next part$|Divider$|GIF$)/.test(b.getAttribute('aria-label')))")).toBe(false);
    for (const kind of ['tip','alert','divider','gif']) {
      expect(await evaluate(`(()=>{const heading=document.querySelector('[data-document-block-id="${kind}-a"] .document-editor-canvas-block-heading');return {text:heading.textContent.trim(),inputs:heading.querySelectorAll('input,button').length}})()`)).toEqual({text:kind==='gif'?'GIF':kind[0]!.toUpperCase()+kind.slice(1),inputs:0});
    }
    for (const [selector,label,initial,next,id] of [
      ['[data-document-block-id="step-a"] input','Title of Step 1: First action','First action','Edited first action','step-a'],
      ['[data-document-block-id="header-a"] input','Title of Next part','Next part','Edited heading','header-a'],
      ['[data-document-block-id="step-b"] input','Title of Step 2: Second action','Second action','Edited second action','step-b'],
      ['[data-canvas-section="section-a"] h3 input','Title of Section Workflow','Workflow','Edited workflow','section-a'],
      ['[data-canvas-section="section-b"] h3 input','Title of Section Finish','Finish','Edited finish','section-b'],
    ]) {
      expect(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return e&&e.tagName==='INPUT'&&!e.disabled&&e.value===${JSON.stringify(initial)}})()`)).toBe(true);
      await browser('scrollintoview',selector!); await browser('mouse','move','1','1');
      const before=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x,r.y]})()`);
      await browser('hover',selector!); await browser('wait','180');
      const after=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),r=e.getBoundingClientRect();return [r.x,r.y,getComputedStyle(e).transform]})()`);
      expect(Math.abs(after[0]-before[0])).toBeLessThan(0.5); expect(Math.abs(after[1]-before[1])).toBeLessThan(0.5); expect(after[2]).toBe('none');
      await browser('focus',await ref('textbox',label!)); await event('select',id!);
      await browser('fill',selector!,next!); await event('title',id!);
      expect(await evaluate(`document.querySelector(${JSON.stringify(selector)}).value`)).toBe(next);
    }
    for (const id of ['step-a','text-a','tip-a','alert-a','divider-a','step-b']) {
      await browser('scrollintoview',`[data-document-block-id="${id}"] .document-editor-block-reading`);
      await browser('click',`[data-document-block-id="${id}"] .document-editor-block-reading`); await event('select',id);
      expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(0);
      if(id==='tip-a'||id==='alert-a') {
        await browser('click',`[data-document-block-id="${id}"] .markdown-body-preview`);
        await wait(`document.querySelectorAll('[contenteditable=true]').length===1&&document.querySelector('[data-document-block-id="${id}"] [contenteditable=true]')?.textContent===${JSON.stringify(id==='tip-a'?'Useful tip':'Important alert')}`);
        expect(await evaluate("[...document.querySelectorAll('[aria-label=\"Body formatting\"] button')].map(button=>button.getAttribute('aria-label'))")).toEqual(['Paragraph','Heading 1','Heading 2','Heading 3','Bold','Italic','Bullet list','Numbered list','Link','Inline code','Insert table']);
        expect(await evaluate(`(()=>{const card=document.querySelector('[data-document-block-id="${id}"]');return {labels:card.querySelectorAll('.document-callout-label').length,count:card.innerText.split('${id==='tip-a'?'Tip':'Alert'}').length-1}})()`)).toEqual({labels:0,count:1});
        await browser('click','#reader-callout');
        await wait(`document.querySelector('[data-document-block-id="${id}"] .document-markdown-editor')?.dataset.mode==='preview'`);
      }
      if(id==='divider-a')expect(await evaluate("document.querySelector('[data-document-block-id=\"divider-a\"] hr')!==null&&document.querySelector('[id^=draft-divider-]')===null")).toBe(true);
    }
    for (const [name,id] of [['Step 1: First action','step-a'],['Text','text-a'],['GIF','gif-a']]) {
      // A keyboard-opened menu restores focus and a tooltip to its grip.
      // Move focus to the actual next action before hovering its card.
      await wait("!document.querySelector('[role=menu]')");
      await browser('focus',await ref('button',`Delete ${name}`));
      await browser('hover',`[data-document-block-id="${id}"] .document-editor-block-topline`);
      await browser('press','Shift+Tab'); await browser('press','Tab');
      await wait(`!![...document.querySelectorAll('[data-slot=tooltip-content]')].find(t=>t.textContent.trim()===${JSON.stringify(`Delete ${name}`)})`);
      expect(await evaluate("document.activeElement.classList.contains('bg-error')")).toBe(true);
      await browser('press','Enter'); await event('delete',id!);
      for(const [label,action] of [['Duplicate','duplicate'],['Move to Section…','move']]) {
        await click('button',`More actions for ${name}`); await click('menuitem',label!); await event(action!,id!);
      }
      await browser('focus',await ref('button',`Drag ${name} to move; press Enter for move controls`));await browser('press','Enter');
      await wait('!!document.querySelector("[role=menu]")');
      expect(await evaluate('[...document.querySelectorAll("[role=menuitem]")].map(e=>({text:e.textContent.trim(),icon:!!e.querySelector("svg")}))')).toEqual(['Move up','Move down','Move to Section…'].map(text=>({text,icon:true})));
      if(id==='step-a') {
        expect(await evaluate("(()=>{const item=[...document.querySelectorAll('[role=menuitem]')].find(e=>(e.ariaLabel||e.textContent.trim())==='Move up');return !!item&&(item.getAttribute('aria-disabled')==='true'||item.hasAttribute('data-disabled'))})()")).toBe(true);
      }
      await click('menuitem','Move down');await event('move-down',id!);
      await browser('focus',await ref('button',`Drag ${name} to move; press Enter for move controls`));await browser('press','Space');
      await click('menuitem','Move to Section…');await event('move',id!);
      if(id!=='step-a'){await browser('focus',await ref('button',`Drag ${name} to move; press Enter for move controls`));await browser('press','Enter');await click('menuitem','Move up');await event('move-up',id!);}
    }
    await browser('focus',await ref('button','Drag Step 2: Second action to move; press Enter for move controls'));await browser('press','Enter');
    expect(await evaluate("(()=>{const item=[...document.querySelectorAll('[role=menuitem]')].find(e=>(e.ariaLabel||e.textContent.trim())==='Move down');return !!item&&(item.getAttribute('aria-disabled')==='true'||item.hasAttribute('data-disabled'))})()")).toBe(true);
    await click('menuitem','Move up');await event('move-up','step-b');
    await click('button','More actions for Step 1: First action');
    expect(await evaluate('[...document.querySelectorAll("[role=menuitem]")].map(e=>e.textContent.trim())')).toEqual(['Duplicate','Move to Section…']);
    await browser('press','Escape');
    await click('button','Screenshot for Step 1: First action');
    await click('menuitem','Select from Library'); await event('attach','step-a');
    await click('button','Move Section Workflow');
    expect(await evaluate("(()=>{const item=[...document.querySelectorAll('[role=menuitem]')].find(e=>(e.ariaLabel||e.textContent.trim())==='Move up');return !!item&&(item.getAttribute('aria-disabled')==='true'||item.hasAttribute('data-disabled'))})()")).toBe(true);
    await click('menuitem','Move down');await event('move-section-down','section-a');
    await click('button','Move Section Workflow');await click('menuitem','Move to position…');await event('move-section','section-a');
    await click('button','Move Section Finish');
    expect(await evaluate("(()=>{const item=[...document.querySelectorAll('[role=menuitem]')].find(e=>(e.ariaLabel||e.textContent.trim())==='Move down');return !!item&&(item.getAttribute('aria-disabled')==='true'||item.hasAttribute('data-disabled'))})()")).toBe(true);
    await click('menuitem','Move up');await event('move-section-up','section-b');
    await click('button','Delete Section Workflow');await event('delete-section','section-a');
    await browser('click','[data-document-block-id="divider-a"] .document-editor-block-reading'); await click('button','Delete Divider');await event('delete','divider-a');
    expect(await evaluate("(()=>{const p=document.querySelector('#compact-screenshot');return !p.querySelector('button,img,.draft-screenshot-panel')&&p.getBoundingClientRect().height===0})()")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('scrollintoview','[data-document-block-id="step-a"]'); await browser('screenshot',`/tmp/${session}-${width}.png`);
  }
}, 240_000);

native('Section action rules include hover/focus reveal and the no-hover fallback is visible',async()=>{
  await browser('set','viewport','1280','800');await browser('open',server.url.href);
  await wait("!!document.querySelector('[data-canvas-section=\"section-a\"] .document-editor-section-actions')");
  // Headless Chromium reports hover:none even at desktop width, so native CSS
  // applies the no-hover fallback. Inspect base/reveal rules without changing them.
  const rules=await evaluate("(()=>{const out=[];for(const sheet of document.styleSheets)for(const rule of sheet.cssRules){if(rule.selectorText&&rule.selectorText.includes('document-editor-section-actions'))out.push({selector:rule.selectorText,opacity:rule.style.opacity});if(rule.media&&rule.conditionText.includes('hover: none'))for(const child of rule.cssRules)if(child.selectorText==='.document-editor-section-actions')out.push({selector:child.selectorText,opacity:child.style.opacity,media:rule.conditionText})}return out})()");
  expect(rules.some((r: {selector:string;opacity:string;media?:string})=>r.selector==='.document-editor-section-actions'&&r.opacity==='0'&&!r.media)).toBe(true);
  expect(rules.some((r: {selector:string;opacity:string})=>r.selector.includes(':hover')&&r.selector.includes(':focus-within')&&r.opacity==='1')).toBe(true);
  expect(rules.some((r: {selector:string;opacity:string;media?:string})=>r.media?.includes('pointer: coarse')&&r.opacity==='1')).toBe(true);
  expect(await evaluate("matchMedia('(hover: none)').matches")).toBe(true);
  const opacity="getComputedStyle(document.querySelector('[data-canvas-section=\"section-a\"] .document-editor-section-actions')).opacity";
  expect(await evaluate(opacity)).toBe('1');
  await browser('focus',await ref('textbox','Title of Section Workflow'));await browser('wait','200');expect(await evaluate(opacity)).toBe('1');
  // The browser device profile changes viewport but exposes no touch points in
  // this runtime; this verifies the native no-hover fallback, not physical touch.
  await browser('set','device','iPhone 15');await browser('open',server.url.href);await browser('wait','200');
  expect(await evaluate("matchMedia('(hover: none)').matches")).toBe(true);expect(await evaluate(opacity)).toBe('1');
},60_000);

native('last Section retains visible disabled deletion and movement controls',async()=>{
  await browser('open',server.url.href+'?single=1');await wait("!!document.querySelector('[aria-label=\"Cannot delete the last Section\"]')");
  expect(await evaluate("document.querySelector('[aria-label=\"Cannot delete the last Section\"]').disabled")).toBe(true);
  expect(await evaluate("document.querySelector('[aria-label=\"Move Section Workflow\"]').disabled")).toBe(true);
  expect(await evaluate('window.canvasEvents')).toEqual([]);
},30_000);
