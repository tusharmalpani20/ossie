import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { runFreshSourceProcess } from './fresh-source-process';

const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1', native = enabled ? test : test.skip;
const session = `ossie-approval-lifecycle-${crypto.randomUUID().slice(0, 8)}`;
let root: string, server: ReturnType<typeof Bun.serve>, started = false;
async function browser(...args: string[]) {
  started = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args],
    cwd: resolve('.'), env: { PATH: Bun.env.PATH ?? '' }, deadlineMs: 30000, maxBytes: 1024 * 1024 });
  if (result.exit) throw Error(result.stderr || result.stdout);
  return result.stdout.trim();
}
async function evaluate(expression: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(expression).toString('base64'))); }
async function click(name: string) { await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
async function fresh(legacy = false) {
  await browser('open', server.url.href + (legacy ? '?mode=legacy' : ''));
  await browser('wait', '--fn', "!!window.approvalFixture && !!document.querySelector('button[aria-label=\"Approve extension access\"]')");
  await click('Approve extension access');
  await browser('wait', '--fn', legacy ? "!!document.getElementById('extension-approval-code')" : "!!document.querySelector('[data-ossie-extension-approval]')");
}
const state = `(() => ({pending:document.body.textContent.includes('Checking with this instance…'),
  checkDisabled:document.querySelector('button[aria-label="Check approval status"]')?.disabled,
  payload:!!document.querySelector('[data-ossie-extension-approval]')?.textContent,
  code:!!document.getElementById('extension-approval-code'),
  posts:window.approvalFixture.posts,
  feedback:document.body.textContent.includes('Code copied.')||document.body.textContent.includes('Clipboard access was unavailable.'),
  lost:document.body.textContent.includes('The code is no longer available.')}))()`;

beforeAll(async () => {
  if (!enabled) return;
  root = await mkdtemp('/tmp/ossie-approval-lifecycle-');
  await symlink(resolve('apps/portal/node_modules'), `${root}/node_modules`);
  await Bun.write(`${root}/index.html`, '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await Bun.write(`${root}/fixture.tsx`, `
import React from 'react';import {createRoot} from 'react-dom/client';
import {ExtensionAuthorization} from '${resolve('apps/portal/src/ExtensionAuthorization.tsx')}';
import {beforeNavigateEvent,navigate} from '${resolve('apps/portal/src/navigation.ts')}';
import '${resolve('packages/ui/src/styles/globals.css')}';import '${resolve('apps/portal/src/entry.css')}';import '${resolve('apps/portal/src/workspace.css')}';
const user={id:'01K6M000000000000000000002',name:'Approval fixture',email:'approval@example.invalid'};
const proof={instanceId:'01K6M000000000000000000001',codeChallenge:'A'.repeat(43),credentialDigest:'a'.repeat(64),...(new URLSearchParams(location.search).get('mode')==='legacy'?{}:{handoff:'automatic'})};
sessionStorage.clear();let record=null,hold=false,statusRelease=null,clipboardRelease=null,offset=0,holdAccount=false,accountRelease=null;
const realNow=Date.now.bind(Date);Date.now=()=>realNow()+offset;
const controls={posts:0,revokes:0,sessions:0,reads:0,settled:0,accountStarted:0,accountSettled:0,clipboardStarted:0,hold:()=>{hold=true;},unhold:()=>{hold=false;},holdAccount:()=>{holdAccount=true;},releaseAccount:()=>{accountRelease?.();accountRelease=null;},
 release:()=>{hold=false;statusRelease?.();statusRelease=null;},
 status:(value)=>{record={...record,status:value};},advance:()=>{offset+=360000;},
 clipboard:(reject)=>{clipboardRelease?.(reject);clipboardRelease=null;},
 cancel:()=>navigate('/blocked'),
 restore:()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));hold=false;window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));}
};window.approvalFixture=controls;
window.addEventListener(beforeNavigateEvent,e=>e.preventDefault());
const reply=data=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
window.fetch=async(input,init)=>{const path=new URL(typeof input==='string'?input:input.url,location.href).pathname;
 if(path==='/api/session'){if(holdAccount){holdAccount=false;controls.accountStarted++;await new Promise(r=>accountRelease=r);controls.accountSettled++;return reply({user:{...user,id:'01K6M000000000000000000004'},organizations:[],activeOrganizationId:null});}return reply({user,organizations:[],activeOrganizationId:null});}
 if(path==='/api/extension/authorizations'&&init?.method==='POST'){
  controls.posts++;const proposal=JSON.parse(init.body);const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proposal.code));
  record={id:'01K6M000000000000000000003',operationId:proposal.operationId,status:'ready',expiresAt:new Date(Date.now()+300000).toISOString(),codeDigest:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''),codeChallenge:proposal.codeChallenge,credentialDigest:proposal.credentialDigest};return reply({authorization:record});
 }
 if(path.endsWith('/revoke')){controls.revokes++;record={...record,status:'revoked'};return reply({authorization:record});}
 if(path.startsWith('/api/extension/authorizations/')){controls.reads++;if(hold)await new Promise(r=>statusRelease=r);controls.settled++;return reply({authorization:record});}
 return new Response('{}',{status:501});
};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>{controls.clipboardStarted++;return new Promise((resolve,reject)=>{clipboardRelease=fail=>fail?reject(new Error('Synthetic clipboard failure')):resolve();});}}});
createRoot(document.getElementById('root')).render(<ExtensionAuthorization route={'/extension/connect?'+new URLSearchParams(proof)} user={user} sessionError="" onSession={()=>{controls.sessions++;}} onSignOut={()=>{}} signingOut={false} onRefresh={async()=>{}}/>);
`);
  await build({ configFile: false, root, logLevel: 'warn', plugins: [react(), tailwindcss()],
    resolve: { alias: { react: resolve('apps/portal/node_modules/react'), 'react-dom': resolve('apps/portal/node_modules/react-dom'), tailwindcss: resolve('apps/portal/node_modules/tailwindcss') } },
    build: { outDir: `${root}/dist` } });
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) return new Response('No real API exists in this fixture.', { status: 501 });
    const file = Bun.file(`${root}/dist${path === '/' ? '/index.html' : path}`);
    return await file.exists() ? new Response(file) : new Response('Not found', { status: 404 });
  } });
}, 60000);
afterAll(async () => {
  if (!enabled) return;
  try { if (started) await browser('close'); } finally { server?.stop(true); if (root) await rm(root, { recursive: true, force: true }); }
});

native('retired status reads cannot deadlock canceled navigation or a persisted page lifecycle', async () => {
  for (const restore of [false, true]) {
    await fresh(); await evaluate('window.approvalFixture.hold();true');
    await click('Check approval status');
    await browser('wait', '--fn', 'window.approvalFixture.reads>0');
    // Model the browser lifecycle boundary directly; this does not claim BFCache eligibility.
    await evaluate(restore ? 'window.approvalFixture.restore();true' : 'window.approvalFixture.cancel();true');
    if (restore) await browser('wait', '--fn', 'window.approvalFixture.reads>1&&window.approvalFixture.settled>0');
    const cleared = await evaluate(state);
    expect(cleared.payload).toBe(false); expect(cleared.code).toBe(false);
    expect(cleared.pending).toBe(false); expect(cleared.checkDisabled).toBe(false);
    expect(cleared.posts).toBe(1); expect(cleared.lost).toBe(true);
    await evaluate('window.approvalFixture.release();true');
    await browser('wait', '--fn', 'window.approvalFixture.settled>0');
    expect((await evaluate(state)).payload).toBe(false);
    await click('Check approval status');
    await browser('wait', '--fn', '!document.querySelector(\'button[aria-label="Check approval status"]\')?.disabled');
    expect((await evaluate(state)).posts).toBe(1);
  }
}, 90000);

native('automatic status polling preserves the focused fallback shell while fencing its code', async () => {
  await fresh(); await evaluate('window.approvalFixture.hold();true');
  await browser('focus', '.extension-code-fallback > summary');
  await evaluate('window.fixtureSummary=document.activeElement;true');
  await browser('wait', '--fn', 'window.approvalFixture.reads>0');
  expect(await evaluate('window.fixtureSummary.isConnected&&document.activeElement===window.fixtureSummary')).toBe(true);
  expect((await evaluate(state)).payload).toBe(false);
  expect((await evaluate(state)).checkDisabled).toBe(false);
  await browser('press', 'Enter');
  expect(await evaluate("document.querySelector('.extension-code-fallback')?.open")).toBe(true);
  await evaluate('window.approvalFixture.release();true');
  await browser('wait', '--fn', "!!document.getElementById('extension-approval-code')");
  expect(await evaluate("document.querySelector('.extension-code-fallback')?.open")).toBe(true);
}, 60000);

native('late clipboard completion cannot overwrite consumed, revoked or expired recovery', async () => {
  for (const outcome of ['consumed', 'revoked', 'expired']) {
    await fresh(); await browser('find', 'text', 'Use a sign-in code instead', 'click', '--exact');
    await click('Copy code'); await browser('wait', '--fn', 'window.approvalFixture.clipboardStarted===1');
    if (outcome === 'expired') {
      await evaluate('window.approvalFixture.advance();true');
      await browser('wait', '--text', 'This code expired.');
    } else {
      await evaluate(`window.approvalFixture.status(${JSON.stringify(outcome)});true`);
      await click('Check approval status');
      await browser('wait', '--text', outcome === 'consumed' ? 'Continue in the extension. You can close this tab.' : 'This code was revoked');
    }
    await evaluate(`window.approvalFixture.clipboard(${outcome !== 'revoked'});true`);
    expect((await evaluate(state)).feedback).toBe(false);
    expect((await evaluate(state)).payload).toBe(false);
    expect((await evaluate(state)).code).toBe(false);
  }
}, 90000);

native('foreground status or revocation supersedes only background reads without stealing action focus', async () => {
  for (const action of ['Check approval status', 'Revoke this approval']) {
    await fresh();
    await evaluate(action === 'Check approval status' ? 'window.approvalFixture.hold();true' : 'window.approvalFixture.holdAccount();true');
    await browser('focus', `button[aria-label="${action}"]`);
    await evaluate('window.fixtureAction=document.activeElement;true');
    await browser('wait', '--fn', action === 'Check approval status' ? 'window.approvalFixture.reads>0' : 'window.approvalFixture.accountStarted>0');
    expect(await evaluate('window.fixtureAction.isConnected&&document.activeElement===window.fixtureAction&&!window.fixtureAction.disabled')).toBe(true);
    expect((await evaluate(state)).payload).toBe(false);
    await evaluate('window.approvalFixture.unhold();true');
    await click(action);
    if (action === 'Check approval status') {
      await browser('wait', '--fn', 'window.approvalFixture.reads>1&&window.approvalFixture.settled>0');
      expect((await evaluate(state)).checkDisabled).toBe(false);
      await evaluate('window.approvalFixture.release();true');
      await browser('wait', '--fn', 'window.approvalFixture.settled>1');
    } else {
      await browser('wait', '--text', 'This code was revoked');
      await evaluate('window.approvalFixture.releaseAccount();true');
      await browser('wait', '--fn', 'window.approvalFixture.accountSettled>0');
      expect(await evaluate('window.approvalFixture.revokes')).toBe(1);
      expect((await evaluate(state)).payload).toBe(false);
    }
    expect((await evaluate(state)).posts).toBe(1);
    expect(await evaluate('window.approvalFixture.sessions')).toBe(0);
  }
}, 90000);

native('automatic expired or revoked approvals require a fresh extension tab while legacy keeps inline approval', async () => {
  for (const legacy of [false, true]) for (const outcome of ['revoked', 'expired']) {
    await fresh(legacy);
    if (outcome === 'revoked') await click('Revoke this approval');
    else { await evaluate("window.approvalFixture.status('expired');true"); await click('Check approval status'); }
    await browser('wait', '--text', outcome === 'revoked' ? 'This code was revoked' : 'This code expired.');
    expect(await evaluate(`!!document.querySelector('button[aria-label="Approve extension access"]')`)).toBe(legacy);
    expect(await evaluate("document.body.textContent.includes('Reopen sign-in from the extension.')")).toBe(!legacy);
    if (!legacy) expect(await evaluate("document.body.textContent.includes('Approve again')||document.body.textContent.includes('approving a replacement')")).toBe(false);
    expect((await evaluate(state)).payload).toBe(false);
  }
}, 90000);
