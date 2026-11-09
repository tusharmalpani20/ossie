import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Production confirmations with frozen synthetic reviews and callback receipts.
// No controller, SQL, mutation endpoint, media originals or user document is used.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-delete-dialogs-${crypto.randomUUID().slice(0, 8)}`;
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
async function click(name: string) { await browser('snapshot','-i'); await browser('find','role','button','click','--name',name,'--exact'); }
async function buttonRef(name:string) {
  const snapshot=await browser('snapshot','-i');
  const ref=snapshot.split('\n').find(line=>line.includes(`button ${JSON.stringify(name)}`))?.match(/ref=(\w+)/)?.[1];
  if(!ref)throw Error(`Missing current ${name} button`);return '@'+ref;
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-delete-dialogs-'); await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
  const imports = ['Step','Section','Callout','Text','Header','Divider','Gif'].map(kind=>`import{Document${kind}DeleteDialog}from'${resolve(`apps/portal/src/Document${kind}DeleteDialog.tsx`)}';`).join('\n');
  await Bun.write(`${root}/fixture.tsx`, `import React,{useState}from'react';import{createRoot}from'react-dom/client';import{buildBlankDraft}from'@ossie/shared';
${imports}
import'${resolve('packages/ui/src/styles/globals.css')}';import'${resolve('apps/portal/src/draft-editor.css')}';
const params=new URL(location.href).searchParams,kind=params.get('kind')||'Step',mode=params.get('mode')||'normal';
const body={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Frozen example body'}]}]},draft=buildBlankDraft('document','Example Document','').canonical;
const blocks={Step:{id:'01K6M000000000000000000001',type:'step',title:'Example Step',body,assetId:null,altText:'',annotations:[],sourceUrl:''},Text:{id:'01K6M000000000000000000001',type:'text',body},Callout:{id:'01K6M000000000000000000001',type:'tip',body},Header:{id:'01K6M000000000000000000001',type:'header',title:'Example Header'},Divider:{id:'01K6M000000000000000000001',type:'divider'},Gif:{id:'01K6M000000000000000000001',type:'gif',assetId:'fixture',altText:'Example GIF',decorative:false}};
const block=blocks[kind]||blocks.Text;draft.sections=[{id:'01K6M000000000000000000002',title:'Example Section',blocks:kind==='Section'?[blocks.Text,{...blocks.Text,id:'01K6M000000000000000000004'}]:[block]},{id:'01K6M000000000000000000003',title:'Other Section',blocks:[]}];
const placement=kind==='Section'?{previousSectionId:null,nextSectionId:'01K6M000000000000000000003'}:{sectionId:'01K6M000000000000000000002',previousBlockId:null,nextBlockId:null};
const reviewed={draft,revision:1,placement,...(kind==='Step'?{stepId:'01K6M000000000000000000001',step:block}:kind==='Section'?{sectionId:'01K6M000000000000000000002',section:draft.sections[0]}:kind==='Header'?{headerId:'01K6M000000000000000000001',header:block}:kind==='Divider'?{dividerId:'01K6M000000000000000000001'}:kind==='Gif'?{gifId:'01K6M000000000000000000001',gif:block}:{blockId:'01K6M000000000000000000001',block})};
window.frozenReview=JSON.stringify(reviewed);window.deleteEvents=[];const current=structuredClone(draft);if(mode==='last')current.sections.pop();
const state={pending:mode==='pending',unknown:mode==='unknown',conflict:mode==='stale',error:''};const Dialog={Step:DocumentStepDeleteDialog,Section:DocumentSectionDeleteDialog,Callout:DocumentCalloutDeleteDialog,Text:DocumentTextDeleteDialog,Header:DocumentHeaderDeleteDialog,Divider:DocumentDividerDeleteDialog,Gif:DocumentGifDeleteDialog}[kind];
function App(){const[open,setOpen]=useState(true);return <main><h1 id="draft-selected-heading" tabIndex={-1}>Synthetic target</h1>{open&&<Dialog projectId="fixture" draft={current} reviewed={reviewed} state={state} trigger={null} onDelete={async review=>{window.deleteEvents.push(['delete',JSON.stringify(review)])}} onRefresh={async()=>{window.deleteEvents.push(['refresh'])}} onCheck={()=>window.deleteEvents.push(['check'])} onClose={()=>{window.deleteEvents.push(['close']);setOpen(false)}}/>}</main>}
createRoot(document.getElementById('root'),{onUncaughtError:error=>{document.body.innerHTML='<pre>'+String(error.stack)+'</pre>';}}).render(<App/>);`);
  await Bun.write(`${root}/index.html`,'<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:`${root}/dist`}});
  server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){const path=new URL(request.url).pathname;if(request.method!=='GET')return new Response('Read-only fixture',{status:405});const file=Bun.file(`${root}/dist${path==='/'?'/index.html':path}`);return await file.exists()?new Response(file):new Response('No fixture media',{status:404});}});
},60_000);
afterAll(async()=>{if(!enabled)return;try{if(started)await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}});
const kinds=['Step','Section','Callout','Text','Header','Divider','Gif'] as const;
function label(kind:typeof kinds[number]){return kind==='Callout'?'Tip':kind==='Gif'?'GIF':kind;}
async function open(kind:string,mode='normal'){await browser('open',`${server.url.origin}/?kind=${kind}&mode=${mode}`);try{await wait("!!document.querySelector('[role=dialog] details')");}catch(error){console.info('Delete fixture failure',kind,mode,await browser('snapshot'),await browser('errors'),await browser('console'),await evaluate("({url:location.href,html:document.documentElement.outerHTML,resources:performance.getEntriesByType('resource').map(e=>({name:e.name,size:e.transferSize}))})"));throw error;}}
native('Document deletion stays concise with optional contents, Cancel then danger Delete and exact frozen callbacks',async()=>{
  for(const width of [1280,390])for(const kind of kinds){
    await browser('set','viewport',String(width),'844');await open(kind);
    expect(await evaluate("document.querySelector('[role=dialog] details').open")).toBe(false);
    expect(await evaluate("[...document.querySelectorAll('.document-dialog-actions button')].map(b=>b.getAttribute('aria-label')||b.textContent.trim())")).toEqual(['Cancel',`Delete ${label(kind)}`]);
    expect(await evaluate("!!document.querySelector('.document-dialog-actions button.bg-error[aria-label]')")).toBe(true);
    expect(await evaluate("document.querySelector('[role=dialog]').innerText.includes('Publications stay unchanged')")).toBe(false);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    if(kind==='Section')expect(await evaluate("document.querySelector('[data-slot=dialog-title]').textContent")).toBe('Delete “Example Section” and its 2 blocks?');
    await browser('snapshot','-i');await browser('click','summary');
    expect(await evaluate("document.querySelector('details').open")).toBe(true);
    expect(await evaluate("(()=>{const d=document.querySelector('details'),s=d.querySelector('summary'),next=s.nextElementSibling;return d.clientHeight<=innerHeight*.5+1&&next.getBoundingClientRect().top-s.getBoundingClientRect().bottom>=10})()")).toBe(true);
    if(kind==='Section')await browser('screenshot',`/tmp/${session}-section-expanded-${width}.png`);
    await browser('click','summary');
    if(kind==='Section')await browser('screenshot',`/tmp/${session}-section-${width}.png`);
    if(kind==='Step'||kind==='Section'){
      await browser('hover',await buttonRef(`Delete ${label(kind)}`));
      await wait(`!![...document.querySelectorAll('[data-slot=tooltip-content]')].find(p=>p.textContent===${JSON.stringify(`Delete ${label(kind)}`)})`);
      await browser('hover','[data-slot=dialog-title]');await browser('focus',await buttonRef('Cancel'));
      await browser('press','Shift+Tab');await browser('press','Tab');
      await wait("!![...document.querySelectorAll('[data-slot=tooltip-content]')].find(p=>p.textContent==='Cancel')");
    }
    await click('Cancel');await wait("!document.querySelector('[role=dialog]')");expect(await evaluate('window.deleteEvents')).toEqual([['close']]);
    await open(kind);await click(`Delete ${label(kind)}`);await wait("!document.querySelector('[role=dialog]')");
    expect(await evaluate('window.deleteEvents')).toEqual([['delete',await evaluate('window.frozenReview')],['close']]);
  }
},120_000);
native('stale reviews stay expanded and block deletion; unknown/pending lock dismissal; last Section stays protected',async()=>{
  for(const kind of kinds){
    await open(kind,'stale');expect(await evaluate("document.querySelector('details').open")).toBe(true);
    expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')===${JSON.stringify(`Delete ${label(kind)}`)}).disabled`)).toBe(true);
    const review=await evaluate("[...document.querySelectorAll('button')].map(b=>b.getAttribute('aria-label')||b.textContent).find(name=>name.startsWith('Review current'))");
    await click(review);expect(await evaluate('window.deleteEvents')).toEqual([['refresh']]);
    await open(kind,'unknown');await browser('press','Escape');expect(await evaluate("!!document.querySelector('[role=dialog]')")).toBe(true);
    expect(await evaluate("!document.querySelector('button[aria-label=Close]')&&[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Cancel').disabled")).toBe(true);
    await click('Check deletion status');expect(await evaluate('window.deleteEvents')).toEqual([['check']]);
    await open(kind,'pending');await browser('press','Escape');expect(await evaluate('window.deleteEvents')).toEqual([]);
    expect(await evaluate("!![...document.querySelectorAll('[role=status]')].find(p=>p.textContent.includes('Reviewing'))")).toBe(true);
    expect(await evaluate("[...document.querySelectorAll('.document-dialog-actions button')].filter(b=>b.getAttribute('aria-label')==='Cancel'||b.classList.contains('bg-error')).every(b=>b.disabled)")).toBe(true);
  }
  await open('Section','last');expect(await evaluate("[...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Delete Section').disabled")).toBe(true);
  expect(await evaluate("document.querySelector('[role=alert]').textContent")).toContain('At least one Section must remain');
},120_000);
