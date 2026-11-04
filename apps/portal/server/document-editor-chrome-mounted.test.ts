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
import{DocumentContents,DocumentContentsLabel}from'${resolve('apps/portal/src/DocumentContents.tsx')}';
import{VirtualList}from'@ossie/ui/components/virtual-list';
import{groups}from'${resolve('apps/portal/src/draft-editor-fields.ts')}';
import{DocumentEditorPresence,DocumentEditorPeople}from'${resolve('apps/portal/src/DocumentEditorPresence.tsx')}';
import{DraftMetadataEditor}from'${resolve('apps/portal/src/DraftMetadataEditor.tsx')}';
import{DraftIconEditor}from'${resolve('apps/portal/src/DraftIconEditor.tsx')}';
import{DraftCoverEditor}from'${resolve('apps/portal/src/DraftCoverEditor.tsx')}';
import{useDraftCover}from'${resolve('apps/portal/src/useDraftCover.ts')}';
import{useDraftIcon,sameIconReview}from'${resolve('apps/portal/src/useDraftIcon.ts')}';
import{useDraftMetadata,sameMetadataReview}from'${resolve('apps/portal/src/useDraftMetadata.ts')}';
import{Button}from'@ossie/ui/components/button';
import{DraftEditorInspector}from'${resolve('apps/portal/src/DraftEditorInspector.tsx')}';
import{DocumentInsertionActions}from'${resolve('apps/portal/src/DocumentInsertionActions.tsx')}';
import{DocumentEditorCanvas}from'${resolve('apps/portal/src/DocumentEditorCanvas.tsx')}';
import{DocumentInsertionMenu}from'${resolve('apps/portal/src/DocumentInsertionMenu.tsx')}';
import{useDocumentPublicationFlow}from'${resolve('apps/portal/src/useDocumentPublicationFlow.tsx')}';
import{IconButton}from'@ossie/ui/components/icon-button';
import{DocumentSettingsActionIcon}from'@ossie/ui/components/ossie-action-icons';
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/workspace.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';import'${resolve('apps/portal/src/content.css')}';
const draft=${JSON.stringify(draft)},noop=()=>{},anchor={sectionId:'section',previousBlockId:null,nextBlockId:null};window.chromeChoices=[];window.chromeHistory=[];window.metadataSaves=[];window.iconSaves=[];window.coverSaves=[];
function CoverFixture(){const saved={contentId:'cover',kind:'document',generation:1,roomIdentity:1,value:null,identity:{client:1,clock:1}},cover=useDraftCover({getCover:()=>saved,editCover:(_review,value)=>{window.coverSaves.push(value);return true}});return <main><DraftCoverEditor saved={saved} cover={cover} projectId="project" disabled compact readiness={{checking:true,otherBlocked:true}} onFailure={async()=>false}/></main>}
function IconFixture(){const initial={contentId:'icon',kind:'document',generation:1,roomIdentity:1,value:'🐙',identity:{client:1,clock:1}},[saved,setSaved]=useState(initial),[open,setOpen]=useState(true),current=useRef(saved),trigger=useRef(null);current.current=saved;
const icon=useDraftIcon({getIcon:()=>current.current,editIcon:(review,value)=>{if(!sameIconReview(review,current.current))return false;window.iconSaves.push(value);const next={...current.current,value};current.current=next;setSaved(next);return true}});window.iconProposal=icon.proposal;
return <main><Button ref={trigger} onClick={()=>setOpen(true)}>Open icon settings</Button><DraftEditorInspector title="Document settings" open={open} suspended={false} onOpenChange={setOpen} trigger={trigger}><DraftIconEditor saved={saved} icon={icon} disabled={false} compact/></DraftEditorInspector></main>}
function MetadataFixture(){const initial={contentId:'metadata',generation:1,roomIdentity:1,value:{locale:'en',tags:[]},identity:{locale:{client:1,clock:1},tagsField:{client:1,clock:2},tagsContainer:{client:1,clock:2},runs:[]}},[saved,setSaved]=useState(initial),[open,setOpen]=useState(true),current=useRef(saved),trigger=useRef(null);current.current=saved;
const metadata=useDraftMetadata({getMetadata:()=>current.current,editMetadata:(review,value)=>{if(!sameMetadataReview(review,current.current))return false;window.metadataSaves.push(value);const next={...current.current,value};current.current=next;setSaved(next);return true}});window.metadataProposal=metadata.proposal;window.metadataSaved=saved.value;
return <main><Button ref={trigger} onClick={()=>setOpen(true)}>Open metadata settings</Button><DraftEditorInspector title="Document settings" open={open} suspended={false} onOpenChange={setOpen} trigger={trigger}><DraftMetadataEditor saved={saved} metadata={metadata} disabled={false} compact/><Button id="model-peer-metadata" onClick={()=>{const next={...current.current,value:{locale:'en',tags:['Peer tag']}};current.current=next;setSaved(next)}}>Model peer metadata update</Button></DraftEditorInspector></main>}
function App(){const params=new URL(location.href).searchParams,locked=params.has('locked'),captureDisabled=params.has('captureDisabled'),populated=params.has('populated'),[open,setOpen]=useState(false),[contents,setContents]=useState(false),heading=useRef(null),trigger=useRef(null);
const canvasDraft=params.has('quiet')?{...draft,sections:draft.sections.map(section=>({...section,blocks:['text','tip','alert'].map((type,i)=>({id:'quiet-'+i,type,body:{type:'doc',content:[{type:'markdown',text:['# Getting started','## Helpful tip','## Before continuing'][i]}]}}))}))}:populated?{...draft,sections:draft.sections.map((section,index)=>({...section,blocks:index===0?[{id:'fixture-divider',type:'divider'}]:section.blocks}))}:draft;
const flow=useDocumentPublicationFlow({contentId:'content',projectId:'project',generation:1,draft,editorHeading:heading,connected:!locked,savedSafe:()=>!locked,currentDraft:()=>draft,onAccessLost:noop,onSelect:noop,boundary:noop});
const choose=type=>gap=>window.chromeChoices.push({type,anchor:gap}),props={anchor,first:!populated,disabled:locked,captureDisabled,onCapture:choose('Capture'),onStep:choose('Step'),onText:choose('Text'),onGif:choose('GIF'),onDivider:choose('Divider'),onHeader:choose('Header'),onCallout:(type,gap)=>choose(type)(gap),...(params.has('section')?{onSection:choose('Section')}:{})};
return <main className="draft-editor document-draft-editor"><DraftEditorHeader kind="document" title={draft.title} summary={draft.summary} heading={heading} status={<p role="status">All changes saved</p>} collaborators={<DocumentEditorPeople people={params.has('people')?[{id:'actor',name:'Tushar Malpani'},{id:'actor',name:'Tushar Malpani'},{id:'other',name:'Ada Lovelace',field:'body:test'}]:[]} connected={!locked}/>} presence={<DocumentEditorPresence undo={params.has('hasHistory')?1:0} redo={params.has('hasHistory')?1:0} blocked={locked} onUndo={()=>window.chromeHistory.push('undo')} onRedo={()=>window.chromeHistory.push('redo')}/>}>{flow.toolbar}<DocumentContents open={contents} onOpenChange={setContents} disabled={locked}>{(params.has('compactContents')||params.has('quiet'))?<VirtualList items={params.has('quiet')?groups(canvasDraft):[{id:'draft',title:'Draft details',fields:[]},...Array.from({length:30},(_,i)=>({id:'step-'+i,title:'Step '+(i+1)+': Synthetic Step',fields:[{path:{type:'step',id:'step-'+i,field:'title'},label:'Step title',value:'Synthetic Step',maximum:1000}]}))]} getKey={g=>g.id} resetKey="contents" label="Draft contents" rowGap={4} renderItem={g=><button className="content-outline-item" aria-label={g.id==='draft'?'Document details':g.title} onClick={()=>setContents(false)}><DocumentContentsLabel group={g}/></button>}/>:<button onClick={()=>setContents(false)}>Step 1: Synthetic Step</button>}</DocumentContents><IconButton ref={trigger} label="Document settings" onClick={()=>setOpen(true)}><DocumentSettingsActionIcon/></IconButton></DraftEditorHeader><section className="draft-editor-layout"><article><h2 id="draft-selected-heading" tabIndex={-1}>${'Synthetic editor canvas'}</h2>{params.has('canvas')?<DocumentEditorCanvas draft={canvasDraft} selectedId="draft" projectId="project" activeContent={null} emptyContent={<h2>Add your first Step</h2>} renderInsertion={()=>null} onSelect={noop} onMediaFailure={async()=>false} resetKey="fixture"/>:populated?<DocumentInsertionMenu {...props} name="after Step 1"/>:<DocumentInsertionActions {...props}/>}</article><DraftEditorInspector title="Document settings" open={open} suspended={false} onOpenChange={setOpen} trigger={trigger}><label>Document title<input defaultValue={draft.title}/></label></DraftEditorInspector></section>{flow.dialog}</main>}
function StickyFixture(){const[tall,setTall]=useState(false);return <div className="workspace-shell workspace-compact"><style>{'.workspace-shell .draft-editor { min-height:220vh; align-content:start; }'}</style><header className="workspace-header workspace-compact-header" style={{height:tall?96:64}}><button onClick={()=>setTall(!tall)}>Resize navigation</button></header><div style={{padding:30,minHeight:'240vh'}}><App/></div></div>}
createRoot(document.getElementById('root')).render(new URL(location.href).searchParams.has('sticky')?<StickyFixture/>:new URL(location.href).searchParams.has('metadata')?<MetadataFixture/>:new URL(location.href).searchParams.has('icon')?<IconFixture/>:new URL(location.href).searchParams.has('cover')?<CoverFixture/>:<App/>);`);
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
    expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-actions button')).map(e=>e.textContent)")).toEqual(['']);
    expect(await evaluate("document.querySelector('.document-insertion-actions button').getAttribute('aria-label')")).toBe('Add content to this Document');
    expect(await evaluate("!!document.querySelector('button[aria-label=\"More Document actions\"]')")).toBe(false);
    for (const label of ['Preview Document','Publish','Share Document','Document settings']) {
      const selector = `button[aria-label="${label}"]`;
      expect(await evaluate(`!!document.querySelector(${JSON.stringify(selector)})?.querySelector('svg')`)).toBe(true);
      expect(await evaluate(`document.querySelector(${JSON.stringify(selector)}).textContent`)).toBe('');
      if (width===1280) {
        await browser('snapshot','-i'); await browser('hover',selector);
        await wait(`Array.from(document.querySelectorAll('[data-slot=tooltip-content]')).some(e=>e.textContent===${JSON.stringify(label)}&&e.checkVisibility())`);
      }
    }
    await click('Document settings');
    await wait("!!document.querySelector('.document-editor-inspector input')&&document.querySelector('.document-editor-inspector').checkVisibility()");
    expect(await evaluate("document.querySelector('.document-editor-inspector input').value")).toBe('Synthetic Document');
    await browser('press', 'Escape');
    await wait("!document.querySelector('.document-editor-inspector')||!document.querySelector('.document-editor-inspector').checkVisibility()");
    await focus('Add content to this Document');
    await wait("Array.from(document.querySelectorAll('[data-slot=tooltip-content]')).some(e=>e.textContent==='Add content to this Document'&&e.checkVisibility())");
    await browser('press', 'Enter');
    await wait("!!document.querySelector('[role=menuitem]')");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(e=>e.textContent)")).toEqual(['Step','Text','Tip','Alert','Header','GIF','Capture']);
    expect(await evaluate("!!document.querySelector('.document-insertion-palette [data-slot=menu-label]')")).toBe(false);
    await wait("document.activeElement?.getAttribute('role')==='menuitem'&&document.activeElement.textContent==='Step'");
    await browser('press', 'ArrowRight');
    await wait("document.activeElement?.textContent==='Text'");
    await browser('press', 'ArrowLeft');
    await wait("document.activeElement?.textContent==='Step'");
    expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-palette [role=menuitem]')).every(e=>{const icon=e.querySelector('svg')?.getBoundingClientRect(),node=Array.from(e.childNodes).find(n=>n.nodeType===3&&n.textContent.trim()),r=document.createRange();if(!node||!icon)return false;r.selectNode(node);const text=r.getBoundingClientRect(),item=e.getBoundingClientRect();return icon.bottom<=text.top+1&&Math.abs(icon.x+icon.width/2-text.x-text.width/2)<2&&item.left>=0&&item.right<=innerWidth})")).toBe(true);
    expect(await evaluate("new Set(Array.from(document.querySelectorAll('.document-insertion-palette [role=menuitem]')).map(e=>Math.round(e.getBoundingClientRect().left))).size")).toBe(width===1280?7:4);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot', `/tmp/ossie-document-insertion-palette-${width}.png`);
    expect(await evaluate('window.chromeChoices')).toEqual([]);
    await browser('press', 'Escape');
    expect(await evaluate('window.chromeChoices')).toEqual([]);
    await browser('screenshot', `/tmp/ossie-document-editor-chrome-${width}.png`);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 90_000);

native('Document insertion menus preserve available types and disabled capture and connection guards', async () => {
  for (const query of ['?captureDisabled=1', '?populated=1', '?populated=1&captureDisabled=1', '?locked=1']) {
    await browser('open', server.url.href + query); await browser('wait', '--text', 'Synthetic editor canvas');
    if (query.includes('locked')) {
      expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-actions button')).every(e=>e.disabled)")).toBe(true);
      expect(await evaluate("document.querySelector('button[aria-label=\"Preview Document\"]').disabled")).toBe(true);
      continue;
    }
    await click(query.includes('populated') ? 'Add content after Step 1' : 'Add content to this Document'); await wait("!!document.querySelector('[role=menuitem]')");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(e=>e.textContent)")).toEqual(['Step','Text','Tip','Alert','Header','GIF','Capture']);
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


native('Document canvas keeps Section controls reachable in blank and populated content', async () => {
  for (const width of [1280,390]) for (const populated of [false,true]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('open', server.url.href + '?canvas=1' + (populated?'&populated=1':''));
    await browser('wait', '--text', 'Synthetic editor canvas');
    expect(await evaluate("!!document.querySelector('.document-editor-canvas-section-heading')")).toBe(true);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-editor-canvas button')).some(e=>e.textContent==='Edit Draft details')")).toBe(false);
    expect(await evaluate("document.querySelector('.document-editor-canvas').textContent.includes('Add your first Step')")).toBe(!populated);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot', `/tmp/ossie-document-canvas-${populated?'populated':'empty'}-${width}.png`);
  }
  expect(writes).toEqual([]);
}, 60_000);


native('Compact Document tags remain literal local proposals until explicit Save details', async () => {
  async function add(raw: string) {
    await browser('wait', 'input[aria-label="New tag"]');
    await browser('fill', 'input[aria-label="New tag"]', raw);
  }
  for (const width of [1280,390]) {
    await browser('set', 'viewport', String(width), '844'); await browser('open', server.url.href+'?metadata=1');
    await browser('wait', '--text', 'Language & tags');
    expect(await evaluate("Array.from(document.querySelectorAll('.draft-metadata-actions button')).map(e=>({label:e.getAttribute('aria-label'),text:e.textContent,icon:!!e.querySelector('svg')}))")).toEqual([{label:'Cancel details changes',text:'',icon:true},{label:'Save details',text:'',icon:true}]);
    expect(await evaluate("document.querySelector('input[aria-label=\"New tag\"]').placeholder")).toBe('+ Add tag');
    expect(await evaluate("!!document.querySelector('.draft-tags button[aria-label=\"Add tag\"]')")).toBe(false);
    expect(await evaluate("document.querySelector('button[aria-label=\"Save details\"]').disabled")).toBe(true);
    await add('Café 🌟');
    expect(await evaluate('window.metadataSaves')).toEqual([]);
    expect(await evaluate('window.metadataProposal.tagsText')).toBe('Café 🌟');
    await browser('press', 'Enter');
    await wait("!!document.querySelector('button[aria-label=\"Remove tag: Café 🌟\"]')");
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')==='New tag'&&document.activeElement.value===''")).toBe(true);
    expect(await evaluate('window.metadataSaves')).toEqual([]);
    await browser('screenshot', `/tmp/ossie-document-metadata-chips-${width}.png`);
    await browser('click', '.document-editor-inspector > button:not([data-slot="dialog-close"])');
    await wait("!document.querySelector('.document-editor-inspector')||!document.querySelector('.document-editor-inspector').checkVisibility()");
    await click('Open metadata settings'); await browser('wait', 'button[aria-label="Remove tag: Café 🌟"]');
    expect(await evaluate('window.metadataSaves')).toEqual([]);
    await click('Save details');
    await wait('window.metadataSaves.length===1');
    expect(await evaluate('window.metadataSaves')).toEqual([{locale:'en',tags:['Café 🌟']}]);
    await add('Temporary cleared'); await browser('focus','input[aria-label="New tag"]'); await browser('press','Control+a'); await browser('press','Backspace');
    await wait('window.metadataProposal===null');
    expect(await evaluate('window.metadataProposal')).toBeNull();
    expect(await evaluate('window.metadataSaves.length')).toBe(1);
    await add(' temporary '); await browser('press', 'Escape');
    await wait("document.querySelector('input[aria-label=\"New tag\"]').value===''");
    expect(await evaluate('window.metadataSaved')).toEqual({locale:'en',tags:['Café 🌟']});
    expect(await evaluate('window.metadataProposal')).toBeNull();
    await add(' spaced '); await browser('press', 'Enter');
    await browser('wait', '--text', 'Use a unique tag of 1–80 characters, without surrounding spaces.');
    expect(await evaluate('window.metadataSaves.length')).toBe(1);
    expect(await evaluate("document.querySelector('input[aria-label=\"New tag\"]').getAttribute('aria-invalid')")).toBe('true');
    await browser('click', '.document-editor-inspector > button:not([data-slot="dialog-close"])');
    await wait("!document.querySelector('.document-editor-inspector')||!document.querySelector('.document-editor-inspector').checkVisibility()");
    await click('Open metadata settings'); await browser('wait','input[aria-label="New tag"]');
    await click('Save details');
    await wait("document.activeElement?.getAttribute('aria-label')==='New tag'&&document.activeElement.getAttribute('aria-invalid')==='true'");
    expect(await evaluate("document.activeElement.getAttribute('aria-describedby').split(' ').some(id=>document.getElementById(id)?.textContent.includes('Remove blank lines, surrounding spaces'))")).toBe(true);
    expect(await evaluate('window.metadataSaves.length')).toBe(1);
    await click('Cancel details changes');
    await add('Temporary candidate');
    await click('Remove tag: Café 🌟');
    await browser('focus', 'input[aria-label="New tag"]'); await browser('press', 'Escape');
    await wait("document.querySelector('input[aria-label=\"New tag\"]').value===''");
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Remove tag: Café 🌟\"]')")).toBe(false);
    expect(await evaluate('window.metadataProposal.tagsText')).toBe('');
    expect(await evaluate('window.metadataSaved')).toEqual({locale:'en',tags:['Café 🌟']});
    expect(await evaluate('window.metadataSaves.length')).toBe(1);
    await click('Save details'); await wait('window.metadataSaves.length===2');
    expect(await evaluate('window.metadataSaves[1]')).toEqual({locale:'en',tags:[]});
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 90_000);

native('Compact Document tag proposals require explicit review after peer metadata changes', async () => {
  await browser('open', server.url.href+'?metadata=1'); await browser('wait', '--text', 'Language & tags');
  await browser('fill', 'input[aria-label="New tag"]', 'Local tag'); await browser('press', 'Enter');
  await click('Model peer metadata update'); await browser('wait', '--text', 'Current metadata changed');
  expect(await evaluate("document.querySelector('button[aria-label=\"Save details\"]').disabled")).toBe(true);
  expect(await evaluate('window.metadataSaves')).toEqual([]);
  expect(await evaluate('window.metadataProposal.tagsText')).toBe('Local tag');
  await click('Review current metadata');
  await click('Save details'); await wait('window.metadataSaves.length===1');
  expect(await evaluate('window.metadataSaves')).toEqual([{locale:'en',tags:['Local tag']}]);
  expect(writes).toEqual([]);
}, 45_000);


native('Document Section insertion stays in the palette and preserves its reviewed gap at responsive widths', async () => {
  for (const width of [1280,700,390]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href+'?section=1');
    await browser('wait','--text','Synthetic editor canvas'); await click('Add content to this Document');
    await wait("document.querySelectorAll('[role=menuitem]').length===8");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(e=>e.textContent)")).toEqual(['Section','Step','Text','Tip','Alert','Header','GIF','Capture']);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-insertion-palette [role=menuitem]')).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    expect(await evaluate('window.chromeChoices')).toEqual([]);
    await browser('screenshot',`/tmp/ossie-document-insertion-section-${width}.png`);
    await focus('Section','menuitem'); await browser('press','Enter');
    await wait('window.chromeChoices.length===1');
    expect(await evaluate('window.chromeChoices')).toEqual([{type:'Section',anchor:{sectionId:'section',previousBlockId:null,nextBlockId:null}}]);
  }
  expect(writes).toEqual([]);
}, 60_000);


native('Compact Document icon Save and Cancel remain explicit and empty input removes only after Save', async () => {
  for (const width of [1280,390]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href+'?icon=1');
    await browser('wait','input[data-icon-control="input"]');
    expect(await evaluate("Array.from(document.querySelectorAll('.draft-metadata-actions button')).map(e=>({label:e.getAttribute('aria-label'),text:e.textContent,icon:!!e.querySelector('svg')}))")).toEqual([{label:'Cancel icon changes',text:'',icon:true},{label:'Save icon',text:'',icon:true}]);
    expect(await evaluate("document.querySelector('input[data-icon-control=input]').value")).toBe('🐙');
    await browser('fill','input[data-icon-control="input"]','👩🏽‍💻');
    await wait("window.iconProposal?.value==='👩🏽‍💻'");
    expect(await evaluate('window.iconSaves')).toEqual([]);
    expect(await evaluate('window.iconProposal.value')).toBe('👩🏽‍💻');
    await click('Cancel icon changes');
    await wait("document.querySelector('input[data-icon-control=input]').value==='🐙'");
    expect(await evaluate('window.iconProposal')).toBeNull();
    await browser('fill','input[data-icon-control="input"]','👩🏽‍💻'); await wait("window.iconProposal?.value==='👩🏽‍💻'"); await click('Save icon');
    await wait('window.iconSaves.length===1');
    expect(await evaluate('window.iconSaves')).toEqual(['👩🏽‍💻']);
    await browser('focus','input[data-icon-control="input"]'); await browser('press','Control+a'); await browser('press','Backspace');
    await wait('window.iconProposal?.value===null');
    expect(await evaluate('window.iconProposal.value')).toBeNull();
    expect(await evaluate('window.iconSaves.length')).toBe(1);
    await click('Cancel icon changes');
    await wait("document.querySelector('input[data-icon-control=input]').value==='👩🏽‍💻'");
    await browser('focus','input[data-icon-control="input"]'); await browser('press','Control+a'); await browser('press','Backspace'); await click('Save icon');
    await wait('window.iconSaves.length===2');
    expect(await evaluate('window.iconSaves')).toEqual(['👩🏽‍💻',null]);
    expect(await evaluate("document.querySelectorAll('.draft-metadata-actions button').length")).toBe(2);
    await browser('screenshot',`/tmp/ossie-document-icon-actions-${width}.png`);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 90_000);


native('Compact Document cover keeps Cancel before Save icons without repetitive readiness text', async () => {
  for (const width of [1280,390]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href+'?cover=1');
    await browser('wait','--text','No cover selected.');
    expect(await evaluate("Array.from(Array.from(document.querySelectorAll('.draft-metadata-actions')).at(-1).querySelectorAll('button')).map(e=>({label:e.getAttribute('aria-label'),text:e.textContent,disabled:e.disabled,icon:!!e.querySelector('svg')}))")).toEqual([{label:'Cancel cover changes',text:'',disabled:true,icon:true},{label:'Save cover',text:'',disabled:true,icon:true}]);
    expect(await evaluate("document.body.textContent.includes('Wait until the Draft')||document.body.textContent.includes('Checking whether cover')")).toBe(false);
    expect(await evaluate("document.querySelector('button[data-cover-control=choose]').disabled")).toBe(true);
    expect(await evaluate('window.coverSaves')).toEqual([]);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 45_000);


native('Document Contents opens on demand and closes without occupying the canvas', async () => {
  for (const width of [1280,390]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href);
    await browser('wait','--text','Synthetic editor canvas');
    expect(await evaluate("!!document.querySelector('.draft-outline-desktop')||!!document.querySelector('[role=dialog]')")).toBe(false);
    await click('Contents'); await wait("!!document.querySelector('[role=dialog]')");
    await click('Step 1: Synthetic Step'); await wait("!document.querySelector('[role=dialog]')");
    await click('Contents'); await browser('press','Escape'); await wait("!document.querySelector('[role=dialog]')");
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
}, 45000);


native('editor header matches the page and stays below resized navigation when scrolling', async () => {
  for (const width of [1280,1126]) {
    await browser('set','viewport',String(width),'844'); await browser('open',server.url.href+'?sticky');
    await browser('wait','--text','Synthetic editor canvas');
    await browser('scroll','down','600');
    for (const height of [64,96]) {
      if (height===96) await click('Resize navigation');
      await wait(`Math.round(document.querySelector('.draft-editor-header').getBoundingClientRect().top)===${height}`);
      const layout=await evaluate("(()=>{const h=document.querySelector('.draft-editor-header'),n=document.querySelector('.workspace-header'),r=h.getBoundingClientRect();return {top:r.top,navBottom:n.getBoundingClientRect().bottom,color:getComputedStyle(h).backgroundColor,page:getComputedStyle(document.documentElement).backgroundColor,clearance:parseFloat(document.documentElement.style.getPropertyValue('--draft-editor-top-clearance')),bottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth}})()");
      expect(layout.top).toBeGreaterThanOrEqual(layout.navBottom);
      expect(layout.color).toBe(layout.page);
      expect(layout.clearance).toBeGreaterThan(layout.bottom);
      expect(layout.overflow).toBe(false);
    }
  }
  await browser('set','viewport','390','844'); await browser('open',server.url.href+'?sticky');
  await browser('wait','--text','Synthetic editor canvas');
  expect(await evaluate("getComputedStyle(document.querySelector('.draft-editor-header')).position")).not.toBe('sticky');
  expect(writes).toEqual([]);
},45000);


native('compact Contents keeps focus and final rows inside its scroll viewport at desktop and narrow widths',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?compactContents');
    await browser('wait','--text','Synthetic editor canvas');await click('Contents');
    await focus('Document details');
    const first=await evaluate("(()=>{const p=document.querySelector('.document-contents-dialog'),v=p.querySelector('[role=list]'),b=document.activeElement,r=b.getBoundingClientRect(),s=v.getBoundingClientRect();return{height:r.height,inset:r.left-s.left,right:s.right-r.right,icons:!!b.querySelector('svg'),overflow:p.scrollWidth>p.clientWidth}})()");
    expect(first.height).toBeLessThan(64);expect(first.inset).toBeGreaterThanOrEqual(4);expect(first.right).toBeGreaterThanOrEqual(4);expect(first.icons).toBe(true);expect(first.overflow).toBe(false);
    await browser('press','End');await wait("document.activeElement.getAttribute('aria-label')==='Step 30: Synthetic Step'");
    const last=await evaluate("(()=>{const v=document.querySelector('.document-contents-dialog [role=list]').getBoundingClientRect(),b=document.activeElement.getBoundingClientRect();return{top:b.top>=v.top,bottom:b.bottom<=v.bottom}})()");
    expect(last).toEqual({top:true,bottom:true});await browser('press','Enter');await wait("!document.querySelector('[role=dialog]')");
  }
  expect(writes).toEqual([]);
},45000);


native('connected editor initials stay in the action header and reveal names on keyboard focus',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?people');await browser('wait','--text','Synthetic editor canvas');
    expect(await evaluate("document.querySelectorAll('.draft-editor-person').length")).toBe(2);
    const badge=await evaluate("(()=>{const p=document.querySelector('.draft-editor-person');return{text:p.textContent,name:p.getAttribute('aria-label'),header:!!p.closest('.draft-editor-header-actions'),overflow:document.documentElement.scrollWidth>innerWidth}})()");
    expect(badge).toEqual({text:'TM',name:'Tushar Malpani · connected',header:true,overflow:false});
    await browser('focus','.draft-editor-person');await browser('press','Tab');await browser('press','Shift+Tab');await wait("document.querySelector('[data-slot=tooltip-content]')?.textContent==='Tushar Malpani · connected'");
    expect(await evaluate("document.querySelector('[data-slot=tooltip-content]')?.textContent")).toBe('Tushar Malpani · connected');
    await browser('press','Tab');
    expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe('Ada Lovelace · editing');
  }
  await browser('open',server.url.href+'?people&locked');await browser('wait','--text','Synthetic editor canvas');
  expect(await evaluate("document.querySelectorAll('.draft-editor-person').length")).toBe(0);expect(writes).toEqual([]);
},45000);


native('quiet body cards keep type badges at the top left without visible repeated headings and Contents uses authored labels',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?canvas&quiet');await browser('wait','--text','Getting started');
    const cards=await evaluate("[...document.querySelectorAll('.document-editor-canvas-block-quiet')].map(c=>{const r=c.getBoundingClientRect(),b=c.querySelector('.document-editor-type-badge'),s=b.getBoundingClientRect(),h=c.querySelector('[role=heading] .sr-only');return{type:b.getAttribute('aria-label'),topLeft:s.left>=r.left&&s.left<r.left+60&&s.top>=r.top&&s.top<r.top+60,hiddenHeading:h.getBoundingClientRect().width<=1&&h.getBoundingClientRect().height<=1,overflow:document.documentElement.scrollWidth>innerWidth}})");
    expect(cards).toEqual(['Text','Tip','Alert'].map(type=>({type,topLeft:true,hiddenHeading:true,overflow:false})));
    await click('Contents');await browser('wait','--text','Before continuing');
    expect(await evaluate("[...document.querySelectorAll('.document-contents-label')].map(e=>e.textContent)")).toEqual(['Document details','Workflow','Getting started','Helpful tip','Before continuing']);
    await browser('screenshot','/tmp/ossie-quiet-contents-'+width+'.png');await browser('press','Escape');
    await browser('screenshot','/tmp/ossie-quiet-cards-'+width+'.png');
  }expect(writes).toEqual([]);
},45000);
