import { beforeAll, afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Actual picker + React input events, synthetic read-only extension broker.
// Does not exercise installed Chrome permissions or real Organization access.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const mounted = enabled ? test : test.skip;
const session = `ossie-destination-ime-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>;
async function browser(...args: string[]) {
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) {
    if (args[0] === 'wait') {
      console.warn('Failed wait:', args.at(-1));
      console.warn(await browser('snapshot', '-i'));
      console.warn(await evaluate(`({active:document.activeElement?.outerHTML,dialogs:[...document.querySelectorAll('[data-slot="dialog-content"]')].map(el=>el.outerHTML),state:fixture.state})`));
    }
    throw Error(err || out);
  }
  return out;
}
async function evaluate(code: string) {
  return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64')));
}
beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-destination-ime-');
  await symlink(resolve('apps/extension/node_modules'), `${root}/node_modules`);
  const repo = resolve('.');
  await Bun.write(`${root}/fixture.tsx`, `import React from 'react';import {createRoot} from 'react-dom/client';
import {DestinationPicker} from '${repo}/apps/extension/src/DestinationPicker.tsx';
import {CaptureExistingDestinationChooser} from '${repo}/apps/extension/src/CaptureExistingDestinationChooser.tsx';
import {Popup} from '${repo}/apps/extension/src/Popup.tsx';
import '${repo}/packages/ui/src/styles/globals.css';import '${repo}/apps/extension/src/popup.css';import '${repo}/apps/extension/src/destination-ui.css';
const query=new URLSearchParams(location.search),kind=query.get('kind')||'organization';
const panel=location.pathname==='/sidepanel.html'||query.has('panel');
if(panel)document.documentElement.classList.add('extension-sidepanel');
const id=n=>String(n).padStart(26,'0');
const organization={id:id(2),name:'Organization',slug:'organization',role:'admin',internalTheme:'ossie-pop',internalFontPair:'ossie-pop'};
const project={id:id(3),organizationId:organization.id,name:'Project',slug:'project',role:'owner'};
const state={instance:{id:id(4),origin:'https://example.invalid',label:'Ossie',capture:true,protocolMajor:1},user:{id:id(1),name:'Alex',email:'alex@example.invalid'},organization,project,sessionExpiresAt:'2099-01-01T00:00:00.000Z',pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
const receipt={scope:{instanceId:id(4),origin:state.instance.origin,instanceLabel:'Ossie',actorId:id(1),organizationId:id(2),organizationName:'Organization',projectId:id(3),projectName:'Project',kind:'document'},session:{id:id(5),state:'finished',revision:2,confirmedCount:1,contentId:id(6)},status:'saved',pending:false,finishUnknown:false,error:null,shortcut:null,saved:{id:id(6),kind:'document',title:'Private capture title',portalPath:'/projects/'+id(3)}};
const existingContent={id:id(6),projectId:project.id,kind,title:'Sample capture destination',generation:1,revision:2};
const parents=[{id:id(11),title:'Workflow',position:1,entryCount:1},{id:id(12),title:'Another workflow',position:2,entryCount:2}];
const f=window.fixture={queries:[],state,capture:query.has('saved')?receipt:null,clearSavedCalls:0,captureReads:0,verifyStatus:0,refreshReads:0,storedReads:0,starts:[]};
const storageListeners=new Set();
f.receivePopupEdit=async values=>{
 await reviewSession.set(values);
 const changes=Object.fromEntries(Object.entries(values).map(([key,newValue])=>[key,{newValue}]));
 for(const listener of storageListeners)listener(changes,'session');
};
// A reload recreates the popup but retains the simulated extension session.
const reviewSession={
 async get(key){const value=sessionStorage.getItem(key);return value===null?{}:{[key]:JSON.parse(value)};},
 async set(values){for(const [key,value] of Object.entries(values))sessionStorage.setItem(key,JSON.stringify(value));},
 async remove(key){sessionStorage.removeItem(key);}
};
f.choosePeerProject=()=>{
 state.project={...project,id:id(11),name:'Project selected in popup'};
 for (const listener of storageListeners) listener({'ossie.connection':{}},'local');
};
if(query.has('first-use')){
 organization.name='Hopnet Communications LLP';
 project.name='SF Inventory';
 Object.assign(state,{organization:null,project:null});
}
if(query.has('signed-out'))Object.assign(state,{user:null,organization:null,project:null,sessionExpiresAt:null});
if(query.has('new-instance'))Object.assign(state,{instance:null,user:null,organization:null,project:null,sessionExpiresAt:null});
if(query.has('another-account'))state.user={...state.user,id:id(7)};
if(query.has('review'))f.capture={...receipt,status:'reviewing',saved:null,session:{...receipt.session,state:'paused',contentId:null}};
window.chrome={permissions:{request:async()=>true},windows:{getCurrent:async()=>({id:1})},sidePanel:{open:async()=>{}},storage:{session:query.has('review')?reviewSession:undefined,onChanged:{addListener(fn){storageListeners.add(fn);},removeListener(fn){storageListeners.delete(fn);}}},runtime:{sendMessage:async message=>{
 if(message.action==='refresh'||message.action==='state'){if(query.has('late-account'))await new Promise(resolve=>setTimeout(resolve,250));if(message.action==='refresh')f.refreshReads++;else f.storedReads++;return {ok:true,data:structuredClone(state)};}
 if(message.action==='captureStart'){f.starts.push(structuredClone(message));return {ok:true,data:null};}
 if(message.action==='verify')return {ok:false,status:f.verifyStatus,error:f.verifyStatus===403?'Allow access to this instance.':f.verifyStatus===422?'This is not a compatible Ossie instance.':'The instance could not confirm the result. Retry or check this same instance.'};
 if(message.action==='captureState'){f.captureReads++;return {ok:true,data:f.capture};}
 if(message.action==='captureActions')return {ok:true,data:{total:1,page:1,pageSize:25,items:[{
   id:id(9),assetId:id(10),sequence:1,instruction:'Select the project',pageTitle:'Private source title',sourceUrl:'https://source.invalid/private-path',
   viewport:{width:100,height:80},click:{x:0.5,y:0.5},capturedAt:'2026-01-01T00:00:00.000Z'
 }]}};
 if(message.action==='capturePreview')return {ok:true,data:{dataUrl:document.createElement('canvas').toDataURL()}};
 if(message.action==='captureClearSaved'){f.clearSavedCalls++;f.capture=null;return {ok:true,data:null};}
 if(message.action==='captureStepScreenshotState')return {ok:true,data:{phase:'empty'}};
 if(message.action==='extensionRecentContents'){
   if(f.holdRecents)return new Promise(resolve=>{f.resolveRecents=resolve;});
   return {ok:true,data:{projectId:state.project.id,items:query.has('recent')?[
   {id:id(10),projectId:project.id,kind:'document',title:'First guide',stepCount:1,hasPublication:false,updatedAt:'2026-01-05T00:00:00.000Z'},
   {id:id(9),projectId:project.id,kind:'demo',title:'First demo',screenCount:1,hasPublication:false,updatedAt:'2026-01-04T00:00:00.000Z'},
   {id:id(8),projectId:project.id,kind:'document',title:'Longer guide',stepCount:2,hasPublication:false,updatedAt:'2026-01-03T00:00:00.000Z'},
   {id:id(7),projectId:project.id,kind:'demo',title:'Longer demo',screenCount:2,hasPublication:false,updatedAt:'2026-01-02T00:00:00.000Z'}
 ]:[]}};
 }
 if(message.action==='captureDestinations'){
   f.queries.push(structuredClone(message));
   const items=message.q?[]:[existingContent];
   return {ok:true,data:{items,total:items.length,totalAll:1,page:1,pageSize:25}};
 }
 if(message.action==='captureParents')return {ok:true,data:{content:existingContent,items:parents,total:2,page:1,pageSize:25}};
 if(message.action==='captureEntries'){
   const {entryCount,...parent}=parents.find(parent=>parent.id===message.parentId);
   const items=Array.from({length:entryCount},(_,index)=>({id:id(13+index),type:kind==='demo'?'screen':'step',title:'Captured action',position:index+1,ordinal:index+1}));
   return {ok:true,data:{content:existingContent,parent,previous:null,items,total:entryCount,page:1,pageSize:25}};
 }
 if(message.action==='label'){state.instance.label=message.label;return {ok:true,data:structuredClone(state)};}
 if(message.action==='selectDestination'){f.queries.push(structuredClone(message));state.organization=organization;state.project=message.projectId?project:null;return {ok:true,data:structuredClone(state)};}
 f.queries.push(structuredClone(message));return {ok:true,data:{items:[message.action==='projects'?project:organization],total:1,page:message.page,pageSize:message.pageSize}};
}}};
createRoot(document.getElementById('root')).render(query.has('popup')?<Popup/>:query.has('existing')?
 <CaptureExistingDestinationChooser kind={kind} connection={state} disabled={false} onAuthorityLost={()=>{}} onChooseNew={()=>{}} onChecked={()=>{}}/>:
 <DestinationPicker kind={kind} state={state} busy={false} mutationError="" onOpenWorkspace={()=>{}} onSelect={async()=>{}} onAuthorityLost={()=>{}} onClose={()=>{}} finalFocus={()=>null}/>);`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()], resolve: { alias: { react: resolve('apps/extension/node_modules/react'), 'react-dom': resolve('apps/extension/node_modules/react-dom') } }, build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    const file = Bun.file(`${root}/dist${path === '/' || path === '/sidepanel.html' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});
mounted('Organization and Project searches wait for IME commit, then preserve normal Enter and Clear at popup/panel widths', async () => {
  for (const kind of ['organization', 'project']) for (const width of [380, 420]) {
    await browser('set', 'viewport', String(width), '760');
    await browser('open', `${server.url.href}?kind=${kind}${width === 420 ? '&panel=1' : ''}`);
    await browser('wait', '--fn', "!!document.querySelector('#destination-search') && fixture.queries.length===1");
    expect(await evaluate(`(()=>{const input=document.getElementById('destination-search');input.focus();input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'tou');input.dispatchEvent(new InputEvent('input',{bubbles:true,data:'tou',isComposing:true}));const event=new KeyboardEvent('keydown',{key:'Enter',keyCode:229,isComposing:true,bubbles:true,cancelable:true});input.dispatchEvent(event);return event.defaultPrevented})()`)).toBe(false);
    // Wait beyond the real debounce: incomplete candidate text must never reach the broker.
    await evaluate('new Promise(resolve=>setTimeout(()=>resolve(null),450))');
    expect(await evaluate('fixture.queries.map(message=>message.q)')).toEqual(['']);
    await evaluate(`(()=>{const input=document.getElementById('destination-search');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'東京');input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'東京'}));input.dispatchEvent(new InputEvent('input',{bubbles:true,data:'東京'}));})()`);
    await browser('press', 'Enter');
    await browser('wait', '--fn', "fixture.queries.at(-1).q==='東京'");
    expect(await evaluate('fixture.queries.map(message=>message.q)')).toEqual(['', '東京']);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Clear search', '--exact');
    await browser('wait', '--fn', "fixture.queries.at(-1).q==='' && document.activeElement.id==='destination-search'");
    expect(await evaluate('document.getElementById("destination-search").value')).toBe('');
    expect(await evaluate(`document.querySelector('[aria-label="Clear search"]')===null`)).toBe(true);
  }
}, 60000);

mounted('successful label and destination mutations return focus after their controls reconcile', async () => {
  const evidence = await mkdtemp('/tmp/ossie-destination-screens-');
  console.info('First-use destination screenshots:', evidence);
  for (const [surface, width, height] of [['popup', 320, 568], ['sidepanel', 680, 760]] as const) {
    await browser('set', 'viewport', String(width), String(height));
    const path = surface === 'sidepanel' ? 'sidepanel.html' : '';
    await browser('open', `${server.url.href}${path}?popup=1&first-use=1&recent=1`);
    const screenshot = async (stage: string) => {
      await browser('wait', '--fn', 'document.fonts.status==="loaded" && document.getAnimations().every(a=>a.playState!=="running" || a.effect.getTiming().iterations===Infinity) && !document.querySelector("[data-starting-style],[data-ending-style]")');
      await browser('screenshot', `${evidence}/${surface}-${width}-${stage}.png`);
    };
    try { await browser('wait', '--fn', `!![...document.querySelectorAll('button')].find(button=>button.getAttribute('aria-label')==='Account settings'&&!button.disabled)`); } catch (error) { console.warn(await browser('snapshot', '-i')); throw error; }
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Account settings', '--exact');
    await browser('find', 'role', 'button', 'click', '--name', 'Edit label', '--exact');
    await browser('find', 'label', 'Instance label', 'fill', 'Local workspace');
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Save label', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.getAttribute('aria-label')==='Account settings'`);
    expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe('Account settings');
    expect(await evaluate("document.querySelector('[role=status].sr-only')?.textContent")).toContain('Instance label updated');
    await browser('wait','--fn', "!!document.querySelector('.extension-destination-grid button:enabled')");
    await screenshot('unselected');
    await browser('find', 'role', 'button', 'click', '--name', 'Organization Choose an Organization', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Organization destinations"] button:not(:disabled)')`);
    await screenshot('organization');
    await browser('find', 'role', 'button', 'click', '--name', 'Hopnet Communications LLP Organization Admin', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.querySelector('.destination-label')?.textContent.startsWith('Organization')`);
    expect(await evaluate("document.activeElement.textContent")).toContain('Organization');
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Project Choose a Project', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Project destinations"] button:not(:disabled)')`);
    await screenshot('project');
    await browser('find', 'role', 'button', 'click', '--name', 'SF Inventory Project Owner', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.querySelector('.destination-label')?.textContent.startsWith('Project')`);
    expect(await evaluate("document.activeElement.textContent")).toContain('Project');
    await browser('wait', '--text', 'First guide');
    const ready = `!!document.querySelector('[aria-label="Start Document capture"]:enabled')`;
    await browser('wait', '--fn', ready);
    await screenshot('ready');

    // Confirming either checked row should leave the destination intact without a write.
    const writes = "fixture.queries.filter(message=>message.action==='selectDestination').length";
    expect(await evaluate(writes)).toBe(2);
    for (const [trigger, selected] of [
      ['Organization Hopnet Communications LLP', 'Hopnet Communications LLP Organization Admin Selected'],
      ['Project SF Inventory', 'SF Inventory Project Owner Selected'],
    ] as const) {
      await browser('find', 'role', 'button', 'click', '--name', trigger, '--exact');
      await browser('find', 'role', 'button', 'click', '--name', selected, '--exact');
      await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]')`);
      expect(await evaluate(writes)).toBe(2);
      expect(await evaluate('fixture.state.project?.name')).toBe('SF Inventory');
      expect(await evaluate(ready)).toBe(true);
    }
  }
}, 60000);

mounted('ready capture and navigation actions stay grouped in the popup and side panel', async () => {
  const evidence = await mkdtemp('/tmp/ossie-ready-screen-');
  for (const [surface, width, height] of [['popup', 380, 600], ['popup', 320, 568], ['sidepanel', 420, 760]] as const) {
    await browser('set', 'viewport', String(width), String(height));
    const path = surface === 'sidepanel' ? 'sidepanel.html' : '';
    await browser('open', `${server.url.href}${path}?popup=1`);
    await browser('wait', '--fn', 'document.body.textContent.includes("No recent Documents or Demos.")');
    const layout = await evaluate(`(() => {
      const capture = document.querySelector('.capture-start-actions');
      const recents = document.querySelector('.extension-recents-heading');
      const panel = document.querySelector('[aria-label="Open side panel"]');
      return {
        primary: !!capture.querySelector('[aria-label="Start Document capture"]'),
        singleStart: capture.querySelectorAll('[aria-label^="Start "]').length,
        project: !!recents.querySelector('[aria-label="Open Project overview"]'),
        account: !!document.querySelector('header [aria-label="Account settings"]'),
        panelInHeader: panel ? Boolean(panel.closest('header')) : null,
        fits: document.querySelector('.extension-content').scrollWidth <= document.querySelector('.extension-content').clientWidth,
      };
    })()`);
    expect(layout).toEqual({
      primary: true,
      singleStart: 1,
      project: true,
      account: true,
      panelInHeader: surface === 'sidepanel' ? null : true,
      fits: true,
    });
    await browser('screenshot', `${evidence}/${surface}-${width}.png`);
    await browser('find', 'role', 'button', 'click', '--name', 'Capture type', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[role="menu"]')`);
    await browser('screenshot', `${evidence}/${surface}-${width}-open.png`);
    expect(await evaluate(`(() => {
      const group = document.querySelector('.capture-start-actions');
      const [start, trigger] = group.querySelectorAll('button');
      const a = start.getBoundingClientRect(), b = trigger.getBoundingClientRect();
      const style = getComputedStyle(trigger);
      return {
        aligned: a.right === b.left && a.top === b.top && a.bottom === b.bottom && b.right === group.getBoundingClientRect().right,
        innerCorners: [getComputedStyle(start).borderTopRightRadius, style.borderTopLeftRadius, style.borderBottomLeftRadius],
        extraBorder: style.borderLeftWidth,
      };
    })()`)).toEqual({ aligned: true, innerCorners: ['0px', '0px', '0px'], extraBorder: '0px' });
    await browser('find', 'role', 'menuitem', 'click', '--name', 'Demo', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Start Demo capture"]')`);
    await browser('find', 'role', 'button', 'click', '--name', 'Capture type', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[role="menu"]')`);
    await browser('screenshot', `${evidence}/${surface}-${width}-demo.png`);
    await browser('find', 'role', 'menuitem', 'click', '--name', 'Document', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Start Document capture"]')`);
  }
  console.info('Ready screen screenshots:', evidence);
}, 30000);

mounted('the popup masks a completed receipt outside its original account and preserves it on sign-out', async () => {
  await browser('open', `${server.url.href}?popup=1&saved=1&signed-out=1`);
  await browser('wait', '--fn', `fixture.captureReads>0 && !!document.querySelector('[aria-label="Sign in to Ossie"]') && !document.body.textContent.includes('Checking capture recovery')`);
  expect(await evaluate(`(() => ({
    heading: document.querySelector('h1:not(.sr-only)')?.textContent,
    signInText: document.querySelector('[aria-label="Sign in to Ossie"]').textContent.trim(),
    hasSaved: Boolean(document.querySelector('.capture-saved, .capture-counts, [aria-label="Change destination"]')),
    recoveryPrompt: document.body.textContent.includes('recover this capture'),
    originalTitle: document.body.textContent.includes('Private capture title'),
    clears: fixture.clearSavedCalls,
  }))()`)).toEqual({ heading: 'Sign in', signInText: 'Sign in', hasSaved: false, recoveryPrompt: false, originalTitle: false, clears: 0 });

  await browser('open', `${server.url.href}?popup=1&saved=1&another-account=1`);
  await browser('wait', '--fn', `fixture.captureReads>0 && !!document.querySelector('[aria-label="New capture"]')`);
  expect(await evaluate(`!!document.querySelector('.capture-saved, .capture-counts, [aria-label="Change destination"]')`)).toBe(false);
  await browser('find', 'role', 'button', 'click', '--name', 'New capture', '--exact');
  await browser('wait', '--fn', `!!document.querySelector('[aria-label="Start Document capture"]')`);
  expect(await evaluate('fixture.clearSavedCalls')).toBe(1);

  await browser('open', `${server.url.href}?popup=1&saved=1`);
  await browser('wait', '--fn', `!!document.querySelector('[aria-label="Edit Document"]')`);
  expect(await evaluate(`document.querySelector('.capture-saved h2').textContent.trim()`)).toBe('Private capture title');
  await evaluate('window.open=(...args)=>{fixture.openedDraft=args};');
  await browser('find', 'role', 'button', 'click', '--name', 'Edit Document', '--exact');
  expect(await evaluate('fixture.openedDraft')).toEqual([
    'https://example.invalid/projects/00000000000000000000000003?view=documents&contentId=00000000000000000000000006&contentEdit=1',
    '_blank', 'noopener,noreferrer',
  ]);
}, 30000);

mounted('unsaved popup edits block leaving for the side panel or workspace until the review is clean', async () => {
  await browser('open', `${server.url.href}?popup=1&review=1`);
  await browser('wait', '--fn', '!!document.querySelector("#capture-review-instruction:enabled")');
  const panelButton = 'button[aria-label*="side panel"]';
  const canSwitch = `!!document.querySelector('${panelButton}:enabled')`;
  await browser('wait', '--fn', canSwitch);
  await browser('find', 'label', 'Instruction', 'fill', 'Select the destination project');
  await browser('wait', '--fn', `!!document.querySelector('${panelButton}:disabled')`);
  await browser('find', 'role', 'button', 'click', '--name', 'Account settings', '--exact');
  await browser('wait', '--text', 'Save or discard your review edits');
  expect(await evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.includes('Open Ossie workspace')).disabled`)).toBe(true);
  await browser('press', 'Escape');
  await browser('wait', '--fn', '!document.querySelector("[role=dialog]")');
  expect(await evaluate('document.getElementById("capture-review-instruction").value')).toBe('Select the destination project');
  await browser('find', 'label', 'Instruction', 'fill', 'Select the project');
  await browser('wait', '--fn', canSwitch);
  expect(await evaluate(canSwitch)).toBe(true);
}, 30000);

mounted('reopening the popup recovers review edits without source metadata until Leave review is confirmed', async () => {
  await browser('open', `${server.url.href}?popup=1&review=1`);
  const input = 'document.querySelector("#capture-review-instruction:enabled")';
  const edited = 'Review the selected destination before saving';
  const stored = `JSON.stringify(sessionStorage).includes('${edited}')`;
  await browser('wait', '--fn', `${input}?.value==='Select the project'`);
  await browser('find', 'label', 'Instruction', 'fill', edited);
  await browser('wait', '--fn', stored);
  const storage = await evaluate('JSON.stringify(sessionStorage)');
  for (const metadata of ['Private source title', 'source.invalid', 'sourceUrl', 'viewport', 'capturedAt', 'assetId', 'data:image/']) {
    expect(storage).not.toContain(metadata);
  }

  await browser('open', `${server.url.href}?popup=1&review=1&late-account=1`);
  await browser('wait', '--fn', `${input}?.value==='${edited}'`);
  expect(await evaluate(`${input}.value`)).toBe(edited);
  await browser('find', 'role', 'button', 'click', '--name', 'Back to capture', '--exact');
  await browser('wait', '--text', 'Leave review?');
  expect(await evaluate(stored)).toBe(true);
  await browser('find', 'role', 'button', 'click', '--name', 'Leave review', '--exact');
  await browser('wait', '--fn', `!${input} && !${stored}`);
  await browser('open', `${server.url.href}?popup=1&review=1`);
  await browser('wait', '--fn', `${input}?.value==='Select the project'`);
  expect(await evaluate(stored)).toBe(false);
}, 30000);

mounted('an already-open clean side panel picks up edits from a popup that closed between polls', async () => {
  const input = 'document.querySelector("#capture-review-instruction:enabled")';
  const edited = 'Choose the project from the popup';
  // Capture a real popup write and replay its storage event after the clean panel mounts.
  await browser('open', `${server.url.href}?popup=1&review=1`);
  await browser('wait', '--fn', `${input}?.value==='Select the project'`);
  await browser('find', 'label', 'Instruction', 'fill', edited);
  await browser('wait', '--fn', `JSON.stringify(sessionStorage).includes('${edited}')`);
  const values = await evaluate(`(() => {
    const writes = Object.fromEntries(Object.entries(sessionStorage).map(([k,v])=>[k,JSON.parse(v)]));
    sessionStorage.clear();
    return writes;
  })()`);
  await browser('open', `${server.url.href}sidepanel.html?popup=1&review=1`);
  await browser('wait', '--fn', `${input}?.value==='Select the project'`);
  await evaluate(`fixture.receivePopupEdit(${JSON.stringify(values)}).then(()=>true)`);
  await browser('wait', '--fn', `${input}?.value==='${edited}'`);
  expect(await evaluate(`${input}.value`)).toBe(edited);
  await browser('find', 'label', 'Instruction', 'fill', 'Select the project');
  await browser('wait', '--fn', `!JSON.stringify(sessionStorage).includes('${edited}')`);
}, 30000);

mounted('side panel failures are visible before sign-in and clear when a retry succeeds', async () => {
  await browser('open', `${server.url.href}?popup=1&new-instance=1`);
  await browser('wait', '--text', 'Connect to Ossie');
  await evaluate("chrome.sidePanel.open=async()=>{throw Error('Unavailable')};true");
  await browser('find', 'role', 'button', 'click', '--name', 'Open side panel', '--exact');
  await browser('wait', '--text', 'The side panel could not open.');
  expect(await evaluate("document.querySelector('[role=alert]').textContent")).toContain('Open side panel again');
  await evaluate("chrome.sidePanel.open=async()=>{};true");
  await browser('find', 'role', 'button', 'click', '--name', 'Open side panel', '--exact');
  await browser('wait', '--fn', "!document.querySelector('[role=alert]')");
  expect(await evaluate("document.querySelector('h1').textContent")).toBe('Connect to Ossie');
}, 30000);

mounted('instance verification tells users how to recover from a network, permission or compatibility error', async () => {
  await browser('open', `${server.url.href}?popup=1&new-instance=1`);
  await browser('wait', '--text', 'Connect to Ossie');
  await browser('find', 'role', 'button', 'click', '--name', 'Use a custom server', '--exact');
  expect(await evaluate("document.activeElement.id")).toBe('instance-url');
  await browser('find', 'label', 'Ossie URL', 'fill', 'http://localhost:5173');
  await browser('find', 'role', 'button', 'click', '--name', 'Verify instance', '--exact');
  await browser('wait', '--text', 'Could not reach the instance');
  expect(await evaluate("document.querySelector('.extension-connect [role=alert] p').textContent"))
    .toBe('Check the Ossie URL and make sure the instance is running.');
  for (const [status, title, message] of [
    [403, 'Instance access is needed', 'Allow access to this instance.'],
    [422, 'Instance not compatible', 'This is not a compatible Ossie instance.'],
  ] as const) {
    await evaluate(`fixture.verifyStatus=${status}`);
    await browser('find', 'role', 'button', 'click', '--name', 'Retry verification', '--exact');
    await browser('wait', '--text', title);
    expect(await evaluate("document.querySelector('.extension-connect [role=alert] p').textContent")).toBe(message);
  }
}, 30000);

mounted('existing Document and Demo destination search submits on Enter or debounce and only displays a conditional Clear control', async () => {
  for (const [kind, label] of [['document', 'Search Documents in this Project'], ['demo', 'Search Demos in this Project']] as const) {
    await browser('set', 'viewport', '320', '568');
    await browser('open', `${server.url.href}?existing=1&kind=${kind}`);
    await browser('wait', '--text', 'Sample capture destination');
    expect(await evaluate("document.querySelector('.extension-search-row').querySelectorAll('button').length")).toBe(0);
    await browser('find', 'label', label, 'fill', 'debounced');
    await browser('wait', '--fn', "fixture.queries.at(-1)?.q==='debounced'");
    expect(await evaluate("Array.from(document.querySelectorAll('.extension-search-row button'), button=>button.ariaLabel)")).toEqual(['Clear search']);
    await browser('find', 'label', label, 'fill', 'keyboard');
    await browser('press', 'Enter');
    await browser('wait', '--fn', "fixture.queries.at(-1)?.q==='keyboard'");
    await browser('find', 'role', 'button', 'click', '--name', 'Clear search', '--exact');
    await browser('wait', '--fn', "fixture.queries.at(-1)?.q==='' && document.activeElement.getAttribute('role')==='searchbox'");
    expect(await evaluate("document.querySelector('.extension-search-row').querySelectorAll('button').length")).toBe(0);
    await browser('find', 'role', 'button', 'click', '--name', 'Sample capture destination', '--exact');
    const parent = kind === 'document' ? 'Section' : 'Chapter';
    const entry = kind === 'document' ? 'block' : 'Screen';
    await browser('find', 'role', 'combobox', 'click', '--name', parent, '--exact');
    await browser('wait', '--text', `Another workflow · 2 ${entry}s`);
    await browser('find', 'role', 'option', 'click', '--name', `Workflow · 1 ${entry}`, '--exact');
    await browser('wait', '--fn', `[...document.querySelectorAll('[role="combobox"]')].some(select=>select.textContent.includes('Workflow · 1 ${entry}'))`);
    expect(await evaluate("document.querySelector('[role=combobox] [data-slot=select-value]').textContent.trim()")).toBe(`Workflow · 1 ${entry}`);
  }
}, 30000);

mounted('a peer destination change retires the old Start dialog and the new dialog submits its displayed scope', async () => {
  await browser('open', `${server.url.origin}/sidepanel.html?popup=1`);
  await browser('wait', '--fn', "!!document.querySelector('[aria-label=\"Start Document capture\"]:enabled')");
  await browser('find', 'role', 'button', 'click', '--name', 'Start Document capture', '--exact');
  await browser('wait', '--text', 'Before you capture');
  const refreshReads = await evaluate('fixture.refreshReads');
  await evaluate('fixture.choosePeerProject()');
  await browser('wait', '--text', 'Project selected in popup');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
  expect(await evaluate('fixture.storedReads')).toBeGreaterThan(0);
  expect(await evaluate('fixture.refreshReads')).toBe(refreshReads);
  expect(await evaluate('fixture.starts')).toHaveLength(0);
  await browser('find', 'role', 'button', 'click', '--name', 'Start Document capture', '--exact');
  await browser('find', 'role', 'button', 'click', '--name', 'Start capture', '--exact');
  expect(await evaluate('fixture.starts')).toEqual([{action:'captureStart',kind:'document',reviewedScope:{
    instanceId:'4'.padStart(26,'0'),origin:'https://example.invalid',actorId:'1'.padStart(26,'0'),
    organizationId:'2'.padStart(26,'0'),projectId:'11'.padStart(26,'0')}}]);
}, 30000);

mounted('Recent work uses singular Step and Screen for one capture and plural otherwise', async () => {
  await browser('open', `${server.url.href}?popup=1&recent=1`);
  await browser('wait', '--text', 'Longer guide');
  expect(await evaluate("document.querySelectorAll('.extension-recent-row').length")).toBe(3);
  await browser('open', server.url.origin + '/sidepanel.html?popup=1&recent=1');
  await browser('wait', '--text', 'Longer demo');
  expect(await evaluate("Array.from(document.querySelectorAll('.extension-recent-row small'), row=>row.textContent)"))
    .toEqual(['Document · Draft · 1 Step', 'Demo · Draft · 1 Screen', 'Document · Draft · 2 Steps', 'Demo · Draft · 2 Screens']);
  await browser('find', 'role', 'button', 'click', '--name', 'Demos', '--exact');
  await browser('find', 'label', 'Search recent work', 'fill', 'longer');
  expect(await evaluate("Array.from(document.querySelectorAll('.extension-recent-row strong'), row=>row.textContent)")).toEqual(['Longer demo']);
  await browser('find', 'role', 'button', 'click', '--name', 'Clear search', '--exact');
  await browser('find', 'role', 'button', 'click', '--name', 'All', '--exact');
  await browser('wait', '--fn', "document.querySelectorAll('.extension-recent-row').length===4");
  await evaluate("document.querySelector('[aria-label=\"Filter recent work\"] button:last-child').focus()");
  await browser('press','Tab');
  expect(await evaluate("document.activeElement.className")).toContain('extension-recent-row');
  await browser('wait','--fn',"[...document.querySelectorAll('[data-slot=tooltip-content][data-open]')].some(tip=>tip.textContent==='Open Document')");
  await evaluate('fixture.holdRecents=true');
  await evaluate('window.dispatchEvent(new Event("focus"))');
  await browser('wait','--fn','!!fixture.resolveRecents');
  expect(await evaluate("document.querySelectorAll('.extension-recent-row').length")).toBe(4);
  await evaluate("fixture.resolveRecents({ok:false,status:403,error:'Access changed'})");
  await browser('wait','--text','Recent items could not load');
  expect(await evaluate("document.querySelectorAll('.extension-recent-row').length")).toBe(0);
}, 30000);
