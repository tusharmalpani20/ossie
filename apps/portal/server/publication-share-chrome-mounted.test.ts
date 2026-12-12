import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBlankDraft, createId, documentPublicationReadiness } from '@ossie/shared';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

// Actual dialogs with domain-derived readiness and controlled read-only state.
// Publishing, Link mutations and file preparation are not performed here.
const native = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1' ? test : test.skip;
const session = `ossie-publication-share-chrome-${crypto.randomUUID().slice(0,8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
const writes: string[] = [];
const contentId = createId(), projectId = createId(), latestId = createId(), olderId = createId(), existingLinkId = createId();
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({command:['agent-browser','--session',session,...args],cwd:resolve('.'),env:{PATH:Bun.env.PATH??''},deadlineMs:30_000,maxBytes:1024*1024});
  if(result.exit)throw Error(`${args[0]}: ${result.stderr||result.stdout}`);
  return result.stdout.trim();
}
async function evaluate(code: string) {return JSON.parse(await browser('eval','-b',Buffer.from(code).toString('base64')));}
async function wait(code: string) {await browser('wait','--fn',code);}
async function click(name: string) {await browser('snapshot','-i');await browser('find','role','button','click','--name',name,'--exact');}
beforeAll(async()=>{
  if(Bun.env.OSSIE_BROWSER_ACCEPTANCE!=='1')return;
  root=await mkdtemp('/tmp/ossie-publication-share-chrome-');await symlink(resolve('apps/portal/node_modules'),`${root}/node_modules`);
  const empty=buildBlankDraft('document','Synthetic publication','').canonical;
  if(empty.kind!=='document')throw Error('Expected Document');
  const ready={...empty,sections:empty.sections.map((section,index)=>({...section,blocks:index===0?[{id:createId(),type:'text' as const,body:{type:'doc' as const,content:[{type:'paragraph' as const,content:[{type:'text' as const,text:'Synthetic saved instructions.'}]}]}}]:section.blocks}))};
  const source={generation:1,revision:1,draftDigest:createHash('sha256').update(JSON.stringify(ready)).digest('hex')};
  const publication = { id: latestId, contentId, projectId, kind: 'document', title: ready.title, summary: ready.summary,
    publishedAt: '2026-11-04T06:07:40.000Z', publishedBy: { id: createId(), name: 'Example author' }, source,
    sectionCount: 1, blockCount: 1, stepCount: 0, mediaCount: 0 };
  const publications = [publication, { ...publication, id: olderId, publishedAt: '2026-11-03T06:07:40.000Z' }];
  const existingLinks = [{id: existingLinkId, contentId, projectId, publicationId: latestId, kind: 'document', name: 'Training team', slug: 'synthetic-publication', path: {organizationSlug: 'fixture', projectSlug: 'fixture', linkSlug: 'synthetic-publication'}, createdAt: '2026-11-04T07:00:00.000Z', createdBy: publication.publishedBy, expiresAt: null, revokedAt: null, revision: 1}, {id: createId(), contentId, projectId, publicationId: olderId, kind: 'document', name: 'Earlier training', slug: 'earlier-training', path: {organizationSlug: 'fixture', projectSlug: 'fixture', linkSlug: 'earlier-training'}, createdAt: '2026-11-03T07:00:00.000Z', createdBy: publication.publishedBy, expiresAt: null, revokedAt: '2026-11-04T07:00:00.000Z', revision: 2}];
  const review=(draft:typeof empty)=>({content:{id:contentId,projectId,kind:'document',title:draft.title,generation:1,revision:1},draft,source,readiness:documentPublicationReadiness(draft),canPublish:true,publications:[],latestPublication:null,changedSincePublication:null});
  await Bun.write(`${root}/fixture.tsx`, `import React,{useRef,useState}from'react';import{createRoot}from'react-dom/client';
import{SavedDocumentActions}from'${resolve('apps/portal/src/SavedDocumentActions.tsx')}';
import{DocumentPublicationDialog}from'${resolve('apps/portal/src/DocumentPublicationDialog.tsx')}';
import{LinkExpiryField}from'${resolve('apps/portal/src/LinkExpiryField.tsx')}';
import{ContentShareDialog}from'${resolve('apps/portal/src/ContentShareDialog.tsx')}';
import'${resolve('packages/ui/src/styles/globals.css')}';
const params=new URL(location.href).searchParams,mode=params.get('mode')||'empty',phase=['pending','unknown','confirmed'].includes(mode)?mode:'review',noop=()=>{};window.chromeCallbacks=[];
if(params.has('denyClipboard'))Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Clipboard denied')}}});
const existingLinks=${JSON.stringify(existingLinks)},publications=${JSON.stringify(publications)},emptyReview=${JSON.stringify(review(empty))},readyReview=${JSON.stringify(review(ready))},versionsReview={...readyReview,publications,latestPublication:publications[0],changedSincePublication:false},linkReview={links:[],canManage:true,publicBaseUrl:location.origin,organizationSlug:'fixture',projectSlug:'fixture',publication:null,publications:[]};
function App(){const[open,setOpen]=useState(true),record=(name,value)=>window.chromeCallbacks.push({name,...(value===undefined?{}:{value})}),close=()=>{record('close');setOpen(false)};
if(mode==='saved-actions')return <SavedActions/>;
if(mode==='expiry')return <Expiry/>;
if(mode==='share'||mode==='share-versions'||mode==='share-existing'){const links={review:mode==='share-existing'?{...linkReview,links:existingLinks,publication:publications[0],publications}:mode==='share-versions'?{...linkReview,publication:publications[0],publications}:linkReview,view:{phase:'idle',proposal:null,operation:null,accessDenied:false,error:''},online:true,loading:false,busy:false,currentVerified:true,canManage:true,error:'',refresh:async()=>record('refresh'),dismiss:noop,check:async()=>record('check'),create:async proposal=>record('create',proposal),revoke:async()=>record('revoke')};return <ContentShareDialog contentKind=\"document\" open={open} contentId=\"${contentId}\" projectId=\"${projectId}\" links={links} onClose={close} onAccessLost={noop} onAnalytics={()=>record('analytics')} onPreviewPublication={id=>record('preview-publication',id)} finalFocus={()=>null}/>}
return <DocumentPublicationDialog open={open} view={{phase,review:mode==='empty'?emptyReview:mode==='versions'?versionsReview:readyReview,operation:mode==='confirmed'?{publication:{id:'published',title:'Synthetic publication',publishedAt:'2026-11-04T06:07:40.000Z',publishedBy:{name:'Example author'}}}:null,stale:params.has('stale'),publishDenied:params.has('readonly'),accessDenied:false,error:''}} preparing={false} online={!params.has('offline')} onClose={close} onReview={()=>record('review')} onPublish={()=>record('publish')} onCheck={()=>record('check')} onFix={issue=>record('fix',issue)} onPreview={()=>record('preview')} onRead={id=>record('read',id)} onShare={p=>record('share',p)} finalFocus={()=>null}/>}
function SavedActions(){const heading=useRef(null),noop=()=>{};return <main><h1 ref={heading} tabIndex={-1}>Saved Document actions fixture</h1><SavedDocumentActions contentId="${contentId}" projectId="${projectId}" generation={1} draft={readyReview.draft} heading={heading} hasItems onBack={noop} onHistory={noop} onAnalytics={noop} onDuplicate={noop} ready={true} onEdit={()=>window.chromeCallbacks.push({name:'edit'})} onAccessLost={()=>window.chromeCallbacks.push({name:'access-lost'})} onBlocked={noop}/></main>};
function Expiry(){const[value,setValue]=useState('');return <><LinkExpiryField value={value} onChange={setValue} disabled={false} inputRef={{current:null}}/><output>{value}</output></>};
createRoot(document.getElementById('root')).render(<App/>);`);
  await Bun.write(`${root}/index.html`,'<html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({configFile:false,root,logLevel:'warn',plugins:[react(),tailwindcss()],resolve:{alias:{react:resolve('apps/portal/node_modules/react'),'react-dom':resolve('apps/portal/node_modules/react-dom'),tailwindcss:resolve('apps/portal/node_modules/tailwindcss')}},build:{outDir:`${root}/dist`}});
  server=Bun.serve({hostname:'127.0.0.1',port:0,async fetch(request){const path=new URL(request.url).pathname;
    if(request.method!=='GET'){writes.push(path);return new Response('Read-only fixture',{status:405});}
    // Download configuration may read its source review; this fixture never
    // fabricates an exportable source or prepares a file.
    if(path===`/api/contents/${contentId}`)return Response.json({content:{id:contentId,projectId,kind:'document',title:ready.title,summary:ready.summary,generation:1,revision:1},draft:ready});
    if(path===`/api/projects/${projectId}`)return Response.json({project:{id:projectId,role:'owner',deletedAt:null}});
    if(path===`/api/contents/${contentId}/publication-review`)return Response.json(review(ready));
    if(path===`/api/contents/${contentId}/links`)return Response.json({links:[],canManage:true,publicBaseUrl:server.url.origin,organizationSlug:'fixture',projectSlug:'fixture',publication:null,publications:[]});
    if(path.startsWith('/api/'))return Response.json({error:'Source review unavailable in read-only chrome fixture.'},{status:503});
    const file=Bun.file(`${root}/dist${path==='/'?'/index.html':path}`);return await file.exists()?new Response(file):new Response('Not found',{status:404});
  }});
},60_000);
afterAll(async()=>{if(Bun.env.OSSIE_BROWSER_ACCEPTANCE!=='1')return;try{if(started)await browser('close');}finally{server?.stop(true);if(root)await rm(root,{recursive:true,force:true});}});

native('Document publication icon actions preserve empty-content routing and ready/pending/unknown gates',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=empty');
    await browser('wait','--text','Add content before publishing');
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Publish Document\"]')")).toBe(false);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-publication-actions button')).every(e=>e.textContent===''&&!!e.querySelector('svg'))")).toBe(true);
    await click('Add content');
    expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'fix',value:{code:'content-required',location:{field:'sections'}}}]);
    await click('Preview reviewed copy');await click('Review saved Document');
    expect(await evaluate('window.chromeCallbacks.map(e=>e.name)')).toEqual(['fix','preview','review']);
    await browser('screenshot',`/tmp/ossie-document-publication-empty-${width}.png`);
    await browser('open',server.url.href+'?mode=ready');await browser('wait','--text','Ready to publish?');
    expect(await evaluate("document.querySelector('button[aria-label=\"Publish Document\"]').disabled")).toBe(false);
    await click('Publish Document');expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'publish'}]);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',`/tmp/ossie-document-publication-ready-${width}.png`);
    for(const phase of ['pending','unknown']){
      await browser('open',server.url.href+'?mode='+phase);await browser('wait','[role=dialog]');
      expect(await evaluate("!!document.querySelector('[data-slot=dialog-close],button[aria-label=\"Back to editor\"],button[aria-label=\"Publish Document\"]')")).toBe(false);
      await browser('press','Escape');expect(await evaluate('window.chromeCallbacks')).toEqual([]);
      if(phase==='unknown'){await click('Check publication status');expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'check'}]);}
      else expect(await evaluate("document.querySelector('button[aria-label=\"Waiting for confirmation\"]').disabled")).toBe(true);
    }
  }
  for(const flag of ['stale','readonly','offline']){
    await browser('open',server.url.href+'?mode=ready&'+flag+'=1');await browser('wait','[role=dialog]');
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Publish Document\"]')")).toBe(false);
  }
  expect(writes).toEqual([]);
},90_000);

native('Document Share keeps Link Embed Download tabs and labelled footer icons without creating Links',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=share');
    await browser('wait','--text','Publish this Document before creating a Link.');
    expect(await evaluate("Array.from(document.querySelectorAll('[role=tab]')).map(e=>e.textContent)")).toEqual(['Link','Embed','Download']);
    expect(await evaluate("Array.from(document.querySelectorAll('.document-share-footer button')).map(e=>({label:e.getAttribute('aria-label'),icon:!!e.querySelector('svg'),text:e.textContent}))")).toEqual([{label:'Refresh Links',icon:true,text:''},{label:'Create Link',icon:true,text:''}]);
    expect(await evaluate("document.querySelector('button[aria-label=\"Create Link\"]').disabled")).toBe(true);
    await click('Refresh Links');expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'refresh'}]);
    await browser('screenshot',`/tmp/ossie-document-share-link-${width}.png`);
    await browser('snapshot','-i');await browser('find','role','tab','click','--name','Embed','--exact');
    await browser('wait','[role=tab][aria-selected=true][id]');
    expect(await evaluate("!!document.querySelector('.document-share-footer button[aria-label=\"Close\"]')")).toBe(false);
    await browser('snapshot','-i');await browser('find','role','tab','click','--name','Download','--exact');
    await browser('wait','.document-export-panel');
    expect(await evaluate("document.querySelector('[role=tab][aria-selected=true]').textContent")).toBe('Download');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('click','[data-slot=dialog-close]');await wait("!document.querySelector('[role=dialog]')");
    expect(await evaluate('window.chromeCallbacks.map(e=>e.name)')).toEqual(['refresh','close']);
  }
  expect(writes).toEqual([]);
},90_000);


native('published confirmation makes the title and author clear without content totals',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=confirmed');await browser('wait','--text','Document published');
    expect(await evaluate("document.querySelector('.document-publication-confirmation h2').textContent")).toBe('Synthetic publication');
    expect(await evaluate("document.querySelector('.document-publication-confirmation strong').textContent")).toBe('Example author');
    expect(await evaluate("document.querySelector('.document-publication-confirmation time').getAttribute('datetime')")).toBe('2026-11-04T06:07:40.000Z');
    expect(await evaluate("document.querySelector('.document-publication-confirmation').textContent")).not.toContain('blocks');
    expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain('Further edits only change your draft.');
    expect(await evaluate("document.querySelector('.document-publication-policy').textContent")).toContain('Existing links keep their original version.');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
},45000);

native('Download shows format choices with advanced settings collapsed by default',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=share');await browser('wait','--text','Publish this Document before creating a Link.');
    await browser('snapshot','-i');await browser('find','role','tab','click','--name','Download','--exact');await browser('wait','.document-export-panel');
    expect(await evaluate("!!document.querySelector('.document-export-actions button[aria-label=\"Download PDF\"] svg')")).toBe(true);
    expect(await evaluate("document.querySelector('.document-export-actions button[aria-label=\"Download PDF\"]').textContent")).toBe('');
    expect(await evaluate("!!document.querySelector('.document-share-footer button[aria-label=\"Close\"]')")).toBe(false);
    expect(await evaluate("document.querySelector('.document-export-settings').open")).toBe(false);
    expect(await evaluate("(()=>{const footer=document.querySelector('.document-share-footer');return footer.scrollWidth<=footer.clientWidth})()")).toBe(true);
    expect(await evaluate("document.querySelector('.document-export-pdf-options').checkVisibility()")).toBe(false);
    expect(await evaluate("document.querySelector('.document-export-panel').textContent")).not.toContain('generation');
    await click('HTML');
    expect(await evaluate("document.querySelector('button[aria-label=\"HTML\"]').getAttribute('aria-pressed')")).toBe('true');
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Download HTML ZIP\"] svg')")).toBe(true);
    await click('PDF');
    await browser('scrollintoview','.document-export-settings > summary');
    await browser('click','.document-export-settings > summary');
    expect(await evaluate("document.querySelector('.document-export-pdf-options').getBoundingClientRect().height>0")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
},45000);

native('Link expiry offers presets and reveals a custom date only when selected',async()=>{
  await browser('open',server.url.href+'?mode=expiry');await browser('wait','#document-share-expiry-choice');
  expect(await evaluate("!!document.querySelector('input[type=datetime-local]')")).toBe(false);
  await browser('click','#document-share-expiry-choice');await browser('find','role','option','click','--name','7 days','--exact');
  expect(await evaluate("Math.abs(Date.parse(document.querySelector('output').textContent+'Z')-Date.now()-7*86400000)<120000")).toBe(true);
  await browser('click','#document-share-expiry-choice');await browser('find','role','option','click','--name','Custom date','--exact');
  expect(await evaluate("!!document.querySelector('input[type=datetime-local]')")).toBe(true);
  expect(await evaluate("document.querySelector('input[type=datetime-local]').checkValidity()")).toBe(false);
  await browser('click','#document-share-expiry-choice');await browser('find','role','option','click','--name','Never','--exact');
  expect(await evaluate("document.querySelector('output').textContent")).toBe('');
},30000);


native('Publish and Share expose older unlinked published versions with exact preview and Link targets',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');
    await browser('open',server.url.href+'?mode=versions');await browser('wait','--text','Previously published (2)');
    await browser('snapshot','-i');await browser('click','.publication-version-history > summary');
    expect(await evaluate("document.querySelectorAll('.publication-version-history li').length")).toBe(2);
    expect(await evaluate("getComputedStyle(document.querySelector('.publication-version-history ul')).overflowY")).toBe('visible');
    // Preview shadows and keyboard focus rings need room without a nested scroller.
    expect(await evaluate("(()=>{const list=document.querySelector('.publication-version-history ul').getBoundingClientRect();return [...document.querySelectorAll('.publication-version-history li button')].every(button=>list.right-button.getBoundingClientRect().right>=7.5)})()")).toBe(true);
    await browser('snapshot','-i');await browser('click','.publication-version-history li:last-child button');
    expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'read',value:olderId}]);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('open',server.url.href+'?mode=share-versions');await browser('wait','#share-publication-version');
    expect(await evaluate("document.querySelector('#share-publication-version').textContent")).toContain('Latest');
    await browser('snapshot','-i');await browser('click','#share-publication-version');
    await browser('snapshot','-i');await browser('click','[role=option]:last-child');
    await click('Preview selected published version');
    expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'preview-publication',value:olderId}]);
    await browser('snapshot','-i');await browser('fill','#document-share-name','Older version Link');
    await click('Create Link');
    expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'preview-publication',value:olderId},{name:'create',value:{publicationId:olderId,name:'Older version Link',slug:'synthetic-publication',expiresAt:null}}]);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  expect(writes).toEqual([]);
},60000);

native('existing Document Links use compact labelled icon rows and one clear creation entry',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=share-existing');
    await browser('wait','.document-share-row-compact');
    expect(await evaluate("document.querySelectorAll('.document-share-row-compact').length")).toBe(2);
    expect(await evaluate("[...document.querySelectorAll('.document-share-row-compact strong')].map(e=>e.textContent)")).toEqual(['Training team','Earlier training']);
    expect(await evaluate("[...document.querySelectorAll('.document-share-row-compact')].map(row=>row.querySelector('p').firstChild.textContent.trim())")).toEqual(['Active at last refresh','Revoked']);
    expect(await evaluate("document.querySelectorAll('.document-share-row-compact .document-share-row-version').length")).toBe(2);
    expect(await evaluate("[...document.querySelectorAll('.document-share-row-compact')][0].querySelectorAll('button').length")).toBe(6);
    expect(await evaluate("[...document.querySelectorAll('.document-share-row-compact')][0].querySelectorAll('button[aria-label] svg').length")).toBe(6);
    expect(await evaluate("[...[...document.querySelectorAll('.document-share-row-compact')][0].querySelectorAll('button')].map(b=>b.getAttribute('aria-label')).sort()")).toEqual(['Copy Link: Training team','Duplicate Link: Training team','Open Link: Training team','Rename Link: Training team','Revoke Link: Training team','View analytics: Training team'].sort());
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Revoke Link: Earlier training\"]')")).toBe(false);
    expect(await evaluate("!!document.querySelector('#document-share-url')")).toBe(false);
    expect(await evaluate("!!document.querySelector('#document-share-create')")).toBe(false);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',`/tmp/ossie-existing-document-links-${width}.png`);
    expect(await evaluate(`(()=>{const b=document.querySelector('.document-share-list-heading button');return {label:b.getAttribute('aria-label'),text:b.textContent,icon:!!b.querySelector('svg')};})()`)).toEqual({label:'Create another Link',text:'',icon:true});
    expect(await evaluate("document.querySelector('button[aria-label=\"Revoke Link: Training team\"]').classList.contains('bg-error')")).toBe(true);
    await click('Rename Link: Training team');await browser('wait','#content-link-rename-name');
    expect(await evaluate("document.querySelector('[data-slot=\"dialog-title\"]').textContent")).toBe('Rename Link');
    expect(await evaluate("document.querySelector('#content-link-rename-name').value")).toBe('Training team');
    expect(await evaluate("document.querySelector('.document-share-dialog').getBoundingClientRect().height<500")).toBe(true);
    expect(await evaluate("document.querySelector('.document-share-rename-body').textContent")).toContain('Only your team sees this name.');
    expect(await evaluate("document.querySelectorAll('.document-share-rename-body .document-share-publication').length")).toBe(0);
    expect(await evaluate("[...document.querySelectorAll('button')].find(b=>(b.ariaLabel||b.textContent.trim())==='Save').disabled")).toBe(true);
    await click('Cancel');await browser('wait','.document-share-row-compact');
    await click('Create another Link');await browser('wait','#document-share-create');
    expect(await evaluate("document.querySelector('#document-share-create h2').textContent")).toBe('Create another Link');
    expect(await evaluate("document.querySelector('#document-share-slug').value")).toBe('synthetic-publication-2');
    expect(await evaluate("!!document.querySelector('.document-share-row-compact')")).toBe(false);
    expect(await evaluate('window.chromeCallbacks')).toEqual([]);
    await click('Back to links');await browser('wait','.document-share-row-compact');
    expect(await evaluate("!!document.querySelector('#document-share-create')")).toBe(false);
    await browser('open',server.url.href+'?mode=share-existing');await browser('wait','.document-share-row-compact');
    await click('View analytics: Training team');
    expect(await evaluate('window.chromeCallbacks')).toEqual([{name:'close'},{name:'analytics'}]);
  }
  expect(writes).toEqual([]);
},60_000);

native('saved Document Publish and Share open their real read-only review flows without entering edit',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');await browser('open',server.url.href+'?mode=saved-actions');
    await browser('wait','.saved-document-actions');
    expect(await evaluate("[...document.querySelectorAll('.saved-document-actions button')].map(button=>button.getAttribute('aria-label'))")).toEqual(['Contents','Publish','Share Document','More Document actions','Edit Document']);
    expect(await evaluate("new Set([...document.querySelectorAll('.saved-document-bar button')].map(button=>Math.round(button.getBoundingClientRect().top))).size")).toBe(1);
    await click('More Document actions');
    await wait("document.querySelectorAll('[role=menuitem]').length===3");
    expect(await evaluate("[...document.querySelectorAll('[role=menuitem]')].map(item=>item.textContent.trim())")).toEqual(['Document history','Document analytics','Duplicate Document']);
    await browser('press','Escape');await wait("!document.querySelector('[role=menu]')");
    await click('Publish');await browser('wait','--text','Ready to publish?');
    expect(await evaluate("!!document.querySelector('.document-publication-body')")).toBe(true);
    expect(await evaluate("!!document.querySelector('button[aria-label=\"Back to Document\"]')")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await click('Back to Document');await wait("!document.querySelector('[role=dialog]')");
    await click('Share Document');await browser('wait','--text','Publish this Document before creating a Link.');
    expect(await evaluate("[...document.querySelectorAll('[role=tab]')].map(tab=>tab.textContent)")).toEqual(['Link','Embed','Download']);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    await browser('screenshot',`/tmp/ossie-saved-document-share-${width}.png`);
    await click('Close');await wait("!document.querySelector('[role=dialog]')");
    expect(await evaluate('window.chromeCallbacks')).toEqual([]);
  }
  expect(writes).toEqual([]);
},60_000);


native('Embed starts with copy, reveals customization and preview on demand, and recovers denied clipboard access',async()=>{
  for(const width of [1280,390]){
    await browser('set','viewport',String(width),'844');
    await browser('open',server.url.href+'?mode=share-existing&denyClipboard');
    await browser('wait','.document-share-row-compact');
    await browser('find','role','tab','click','--name','Embed','--exact');
    await browser('wait','.document-embed-panel');
    expect(await evaluate("document.querySelector('.document-embed-panel .document-share-publication')===null")).toBe(true);
    expect(await evaluate("document.querySelector('.document-embed-options').open")).toBe(false);
    expect(await evaluate("document.querySelector('.document-embed-source').open")).toBe(false);
    expect(await evaluate("document.querySelector('.document-embed-dimensions')===null")).toBe(true);
    expect(await evaluate("document.querySelector('.document-embed-frame')===null")).toBe(true);
    await browser('click','.document-embed-panel > details:last-of-type > summary');
    await browser('wait','.document-embed-frame');
    expect(await evaluate("document.querySelector('.document-embed-frame').getAttribute('src').startsWith('/_preview/documents/')")).toBe(true);
    await browser('click','.document-embed-options summary');
    expect(await evaluate("[...document.querySelectorAll('.document-embed-actions button')].map(b=>({label:b.getAttribute('aria-label'),text:b.textContent,icon:!!b.querySelector('svg')}))")).toEqual([{label:'Open preview in new tab',text:'',icon:true},{label:'Copy embed code',text:'',icon:true}]);
    await browser('find','role','radio','click','--name','Fixed size','--exact');
    await browser('wait','.document-embed-dimensions');
    await browser('find','label','Width (px)','fill','800');
    await browser('find','label','Height (px)','fill','600');
    expect(await evaluate("document.querySelector('.document-embed-code').value")).toContain('width="800" height="600"');
    await browser('find','label','Width (px)','fill','0');
    await browser('find','label','Height (px)','fill','0');
    expect(await evaluate("document.querySelector('button[aria-label=\"Copy embed code\"]').disabled")).toBe(true);
    await browser('find','role','radio','click','--name','Responsive width','--exact');
    await wait("document.querySelector('.document-embed-dimensions')===null");
    expect(await evaluate("document.querySelector('.document-embed-dimensions')===null")).toBe(true);
    expect(await evaluate("document.querySelector('button[aria-label=\"Copy embed code\"]').disabled")).toBe(false);
    expect(await evaluate("document.querySelector('.document-embed-code').value")).toContain('width:100%');
    expect(await evaluate("document.querySelector('.document-embed-frame').style.width")).toBe('100%');
    await browser('find','role','radio','click','--name','Fixed size','--exact');
    await browser('wait','.document-embed-dimensions');
    expect(await evaluate("document.querySelector('input[id$=\"-width\"]').value")).toBe('0');
    expect(await evaluate("document.querySelector('button[aria-label=\"Copy embed code\"]').disabled")).toBe(true);
    await browser('find','label','Width (px)','fill','800');
    await browser('find','label','Height (px)','fill','600');
    await browser('find','label','Accessible title','fill','Training guide');
    expect(await evaluate("document.querySelector('.document-embed-code').value")).toContain('title="Training guide"');
    await click('Copy embed code');
    await browser('wait','--text','Clipboard access was denied. Select the code below and copy it manually.');
    expect(await evaluate("document.querySelector('.document-embed-source').open")).toBe(true);
    expect(await evaluate("document.activeElement===document.querySelector('.document-embed-code')")).toBe(true);
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
    expect(await evaluate('window.chromeCallbacks')).toEqual([]);
  }
  expect(writes).toEqual([]);
},90_000);
