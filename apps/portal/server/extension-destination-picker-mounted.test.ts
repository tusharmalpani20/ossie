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
import {Popup} from '${repo}/apps/extension/src/Popup.tsx';
import '${repo}/packages/ui/src/styles/globals.css';import '${repo}/apps/extension/src/popup.css';import '${repo}/apps/extension/src/destination-ui.css';
const query=new URLSearchParams(location.search),kind=query.get('kind')||'organization';
const panel=location.pathname==='/sidepanel.html'||query.has('panel');
if(panel)document.documentElement.classList.add('extension-sidepanel');
const id=n=>String(n).padStart(26,'0');
const organization={id:id(2),name:'Organization',slug:'organization',role:'admin',internalTheme:'ossie-pop',internalFontPair:'ossie-pop'};
const project={id:id(3),organizationId:organization.id,name:'Project',slug:'project',role:'owner'};
const state={instance:{id:id(4),origin:'https://example.invalid',label:'Ossie',capture:true,protocolMajor:1},user:{id:id(1),name:'Alex',email:'alex@example.invalid'},organization,project,sessionExpiresAt:'2099-01-01T00:00:00.000Z',pendingSignIn:false,exchangeUnknown:false,signoutUnknown:false};
const f=window.fixture={queries:[],state};
window.chrome={windows:{getCurrent:async()=>({id:1})},sidePanel:{open:async()=>{}},storage:{onChanged:{addListener(){},removeListener(){}}},runtime:{sendMessage:async message=>{
 if(message.action==='refresh'||message.action==='state')return {ok:true,data:structuredClone(state)};
 if(message.action==='captureState')return {ok:true,data:null};
 if(message.action==='captureStepScreenshotState')return {ok:true,data:{phase:'empty'}};
 if(message.action==='extensionRecentContents')return {ok:true,data:{projectId:state.project.id,items:[]}};
 if(message.action==='label'){state.instance.label=message.label;return {ok:true,data:structuredClone(state)};}
 if(message.action==='selectDestination'){state.organization=organization;state.project=message.projectId?project:null;return {ok:true,data:structuredClone(state)};}
 f.queries.push(structuredClone(message));return {ok:true,data:{items:[message.action==='projects'?project:organization],total:1,page:message.page,pageSize:message.pageSize}};
}}};
createRoot(document.getElementById('root')).render(query.has('popup')?<Popup/>:<DestinationPicker kind={kind} state={state} busy={false} mutationError="" onSelect={async()=>{}} onAuthorityLost={()=>{}} onClose={()=>{}} finalFocus={()=>null}/>);`);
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
  for (const width of [380, 420]) {
    await browser('set', 'viewport', String(width), '760');
    await browser('open', `${server.url.href}?popup=1${width === 420 ? '&panel=1' : ''}`);
    try { await browser('wait', '--fn', `!![...document.querySelectorAll('button')].find(button=>button.getAttribute('aria-label')==='Edit label'&&!button.disabled)`); } catch (error) { console.warn(await browser('snapshot', '-i')); throw error; }
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Edit label', '--exact');
    await browser('find', 'label', 'Instance label', 'fill', 'Local workspace');
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Save label', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.getAttribute('aria-label')==='Edit label'`);
    expect(await evaluate("document.activeElement.getAttribute('aria-label')")).toBe('Edit label');
    expect(await evaluate("document.querySelector('[role=status].sr-only')?.textContent")).toContain('Instance label updated');
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Organization Organization', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Organization destinations"] button:not(:disabled)')`);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Organization Organization Admin Selected', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.textContent.startsWith('Organization')`);
    expect(await evaluate("document.activeElement.textContent")).toContain('Organization');
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Project Choose a Project', '--exact');
    await browser('wait', '--fn', `!!document.querySelector('[aria-label="Project destinations"] button:not(:disabled)')`);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Project Project Owner', '--exact');
    await browser('wait', '--fn', `!document.querySelector('[data-slot="dialog-content"]') && document.activeElement?.textContent.startsWith('Project')`);
    expect(await evaluate("document.activeElement.textContent")).toContain('Project');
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
        capture: [...capture.querySelectorAll('button')].map(button => button.textContent.trim()),
        recentActions: recents.querySelectorAll('[aria-label="Refresh recent items"], [aria-label="View all in Project"]').length,
        panelInFooter: panel ? Boolean(panel.closest('footer')) : null,
        fits: document.querySelector('.extension-content').scrollWidth <= document.querySelector('.extension-content').clientWidth,
      };
    })()`);
    expect(layout).toEqual({
      capture: ['Document', 'Demo'],
      recentActions: 2,
      panelInFooter: surface === 'sidepanel' ? null : true,
      fits: true,
    });
    await browser('screenshot', `${evidence}/${surface}-${width}.png`);
  }
  console.info('Ready screen screenshots:', evidence);
}, 30000);
