import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { buildCaptureDraft, decodeDraft, setDemoScreenCrop, type DocumentCrop } from '@ossie/shared';
import * as Y from 'yjs';
import sharp from 'sharp';
import { createContent } from './content-store';
import type { Session } from './core';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { createApi } from './api';
import { previewInteractionTrace, captureNativeFailure } from './app-shell-layout-diagnostics';
import { retiredHeaderClearance } from './persistent-editor-header-native';
import { croppedGuideRepairJourney } from './cropped-guide-repair-native';

// Opt-in full production App acceptance; build portal before running.
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/app-shell-creation-mounted.test.ts
// Browser-only one-shot faults cover both a POST before HTTP and a lost actual
// committed acknowledgement. All status/creation/authority uses real SQL/HTTP.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-app-shell-${crypto.randomUUID().slice(0, 8)}`;
let root: string, fixture: ReturnType<typeof createHttpFixture>;
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>, auth: Client;
let owner: Awaited<ReturnType<typeof fixture.signup>>, member: typeof owner;
let projectId: string, organizationId: string;

async function browser(...args: string[]) {
  const process = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`Browser ${args.join(' ')} failed: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string, keyboard = false) {
  // Closing sheets and preview transitions can still cover their successor's
  // button. Wait for the native surface to settle before resolving its target.
  await evaluate('Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))).then(()=>true)');
  const snapshot = await browser('snapshot', '-i');
  await evaluate(`(() => {window.shellLastClick=null;if(window.shellClickListener)document.removeEventListener('click',window.shellClickListener,true);window.shellClickListener=e=>{const button=e.composedPath().find(node=>node instanceof Element&&node.matches('button'));if(button)window.shellLastClick={trusted:e.isTrusted,label:button.getAttribute('aria-label')||button.textContent.trim()};};document.addEventListener('click',window.shellClickListener,true);return true;})()`);
  if (keyboard) {
    const line = snapshot.split('\n').find(line => line.includes(`button ${JSON.stringify(name)}`));
    const ref = line?.match(/\[ref=(\w+)\]/)?.[1];
    // Icon controls have stable accessible names even when a tooltip/snapshot
    // wrapper retires its reference during a responsive layout transition.
    if (ref) await browser('focus', `@${ref}`);
    else await browser('focus', `button[aria-label=${JSON.stringify(name)}]`);
    await browser('press', 'Enter');
  } else await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
  const event = await evaluate('window.shellLastClick');
  console.info('Native shell action', name, JSON.stringify(event));
  if(!event)await captureNativeFailure(browser,evaluate,`/tmp/${session}-unclicked-${name.replaceAll(' ','-')}`);
  expect(event).toEqual({ trusted: true, label: name });
}
async function fill(label: string, value: string) { await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value); }

async function chooseGuideDestination(label: string) {
  await browser('find', 'role', 'combobox', 'click', '--name', 'On click', '--exact');
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=option]')).some(option => option.getClientRects().length)");
  await browser('find', 'role', 'option', 'click', '--name', label, '--exact');
}
async function pickNewGuidePoint() {
  expect(await evaluate("document.querySelector('[role=dialog]')===null")).toBe(true);
  expect(await evaluate("document.querySelector('[aria-label=\"Proposed Guide point\"]')===null")).toBe(true);
  await browser('scrollintoview', '.demo-screen-image');
  const rect = await evaluate("document.querySelector('.demo-screen-image img').getBoundingClientRect().toJSON()");
  // The uncropped 80×48 fixture must retain its source aspect ratio at either
  // viewport; the bitmap bounds, not the containing stage, own placement.
  expect(await evaluate("(()=>{const image=document.querySelector('.demo-screen-image img');return[image.naturalWidth,image.naturalHeight]})()")).toEqual([80,48]);
  expect(rect.width).toBeGreaterThan(0);
  expect(rect.height).toBeCloseTo(rect.width * 48 / 80, 0);
  // CSS rounds the element box independently on each axis. Derive the painted
  // 5:3 bitmap independently: contain fits one axis and centers the other.
  const sourceAspect = 5 / 3;
  const paintedWidth = rect.width / rect.height > sourceAspect ? rect.height * sourceAspect : rect.width;
  const paintedHeight = rect.width / rect.height > sourceAspect ? rect.height : rect.width / sourceAspect;
  const painted = { left: rect.left + (rect.width - paintedWidth) / 2, top: rect.top + (rect.height - paintedHeight) / 2, width: paintedWidth, height: paintedHeight };
  const x = Math.round(painted.left + painted.width * .2), y = Math.round(painted.top + painted.height * .2);
  await Bun.write(`/tmp/${session}-guide-placement-bounds.json`, JSON.stringify({ source: { width: 80, height: 48 }, rect, painted, pointer: { x, y } }));
  await browser('mouse', 'move', String(x), String(y));
  await browser('mouse', 'down'); await browser('mouse', 'up');
  await browser('wait', '--fn', "document.activeElement?.id==='demo-new-guide-title'&&document.activeElement.closest('[role=dialog]')!==null");
  return { x: (x - painted.left) / painted.width, y: (y - painted.top) / painted.height };
}
async function drawNewTextNote() {
  expect(await evaluate("document.querySelector('[role=dialog]')===null&&document.querySelector('[aria-label^=\"Move proposed \"]')===null")).toBe(true);
  await browser('wait', '--fn', "document.querySelector('[aria-label=\"Place Text note\"]')!==null");
  await browser('scrollintoview', '.demo-screen-image');
  const rect = await evaluate("document.querySelector('.demo-screen-image').getBoundingClientRect().toJSON()");
  await browser('mouse', 'move', String(Math.round(rect.left + rect.width * .2)), String(Math.round(rect.top + rect.height * .2)));
  await browser('mouse', 'down');
  await browser('mouse', 'move', String(Math.round(rect.left + rect.width * .55)), String(Math.round(rect.top + rect.height * .45)));
  await browser('mouse', 'up');
  await browser('wait', '--fn', "document.activeElement?.id==='demo-new-text-note-name'&&document.activeElement.closest('[role=dialog]')!==null");
}
async function waitText(text: string, phase: string) {
  try { await browser('wait', '--text', text); } catch (error) {
    await browser('screenshot', `/tmp/${session}-${phase}-failed.png`, '--full');
    await Bun.write(`/tmp/${session}-${phase}-failed.json`, JSON.stringify(await evaluate('({url:location.href,text:document.body.innerText,reads:window.shellReads})'), null, 2));
    throw error;
  }
}
async function widths(phase: string) {
  for (const [w, h, name] of [[1280, 800, 'desktop'], [390, 844, 'narrow']] as const) {
    await browser('set', 'viewport', String(w), String(h));
    await browser('screenshot', `/tmp/${session}-${phase}-${name}.png`, '--full');
    expect(await evaluate('document.documentElement.scrollWidth<=innerWidth')).toBe(true);
  }
  await browser('set', 'viewport', '1280', '800');
}
const key = (actor: string, kind: 'document' | 'demo') => `ossie:content-create:${actor}:${projectId}:${kind}`;
async function open(path: string, client = owner.client) {
  auth = client;
  await browser('open', `${server.url.origin}/__auth`);
  await browser('open', `${server.url.origin}${path}`);
}
async function waitEditor(kind: 'document' | 'demo', heading: string) {
  // A saved inspection view offers Edit Document/Demo; successful creation must
  // instead enter the connected, live editor directly.
  await waitText('All changes saved', `${kind}-editor`);
  await browser('wait', '--fn', `document.activeElement?.tagName==='H1' && document.activeElement.textContent.trim()===${JSON.stringify(heading)}`);
  expect(await evaluate('document.activeElement.textContent.trim()')).toBe(heading);
  expect(await evaluate(`new URLSearchParams(location.search).get('contentEdit')`)).toBe('1');
  expect(await evaluate(`['history','historyPreview','demoPreview','documentsStatus','demosStatus'].some(k=>new URLSearchParams(location.search).has(k))`)).toBe(false);
  expect(await evaluate(`Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Edit ${kind === 'document' ? 'Document' : 'Demo'}')`)).toBe(false);
}
async function closeDemoDetails() {
  if (await evaluate("!!document.querySelector('.document-editor-inspector-sheet[role=dialog]')")) {
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('.document-editor-inspector-sheet[role=dialog]')");
  }
}
async function chooseScreen() {
  await click('Contents');
  const line = (await browser('snapshot', '-i', '-s', '.demo-contents-dialog')).split('\n').find(line => line.includes('button "Screen '));
  const ref = line?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error('Current Contents has no captured Screen');
  await browser('click', `@${ref}`);
  await browser('wait', '--fn', "!document.querySelector('.demo-contents-dialog')&&document.querySelector('.demo-screen-image img')?.naturalWidth===80");
}
// Measure native focus against actual fixed chrome rather than pinning a retired
// rail width or requiring a particular number of editor columns.
async function expectFocusExposed() {
  expect(await evaluate(`(() => {
    const target=document.activeElement,r=target.getBoundingClientRect();
    const nav=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();
    const header=document.querySelector('.draft-editor-header'),bar=header?.getBoundingClientRect();
    const dialog=target.closest('[role=dialog]');
    return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0
      &&r.bottom<=(nav?.height&&!dialog?nav.top:innerHeight)
      &&(!!dialog||!bar||innerWidth<1050||header.contains(target)||r.top>=bar.bottom)
      &&target.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  })()`)).toBe(true);
}
async function editorHeaderScroll(kind: 'document'|'demo') {
  const scope=`[aria-label="${kind==='document'?'Document':'Demo'} editor header"]`;
  await evaluate(`window.shellHeader144=document.querySelector('${scope}');true`);
  const initial=await evaluate(`({title:window.shellHeader144.querySelector('h1').textContent,status:document.querySelector('.draft-editor [role=status]').textContent})`);
  const scrollable=await evaluate('document.documentElement.scrollHeight>innerHeight');
  await browser('scroll','down','2000');
  const state=await evaluate(`(() => {const header=window.shellHeader144,r=header.getBoundingClientRect(),status=document.querySelector('.draft-editor [role=status]').textContent;return {scrolled:scrollY>0,visible:r.top>=0&&r.bottom<=innerHeight,title:header.querySelector('h1').textContent,status,announcers:Array.from(document.querySelectorAll('.draft-editor [role=status]')).filter(node=>node.textContent===status).length};})()`);
  expect(state).toEqual({...initial,scrolled:scrollable,visible:true,announcers:1});
  expect(await evaluate("getComputedStyle(window.shellHeader144).position")).toBe('sticky');
  await browser('snapshot','-i');await browser('focus',`[aria-label="Preview ${kind==='document'?'Document':'Demo'}"]`);
  await expectFocusExposed();
  for(const width of [390,320]) {
    await browser('set','viewport',String(width),'844');await browser('scroll','down','2000');
    const narrow=await evaluate(`({same:document.querySelector('${scope}')===window.shellHeader144,position:getComputedStyle(document.querySelector('${scope}')).position,overflow:document.documentElement.scrollWidth>innerWidth})`);
    await Bun.write(`/tmp/${session}-header144-${kind}-${width}.json`,JSON.stringify(narrow));
    if(narrow.overflow){
      // Retain the immediate assertion while recording whether the offender is
      // persistent layout or a positioning transition during native resizing.
      const inspect=`(()=>{
        const describe=node=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node);return {
          tag:node.tagName,id:node.id,className:node.className,role:node.getAttribute('role'),slot:node.getAttribute('data-slot'),text:node.textContent.slice(0,120),
          rect:r.toJSON(),scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,
          style:{position:s.position,left:s.left,right:s.right,top:s.top,bottom:s.bottom,width:s.width,minWidth:s.minWidth,maxWidth:s.maxWidth,overflowX:s.overflowX,whiteSpace:s.whiteSpace,transform:s.transform,visibility:s.visibility,clip:s.clip,clipPath:s.clipPath},open:node.hasAttribute('data-open'),closed:node.hasAttribute('data-closed'),side:node.getAttribute('data-side'),
          clippingAncestors:Array.from((function*(parent){while(parent){const style=getComputedStyle(parent);if(['hidden','clip','auto','scroll'].includes(style.overflowX))yield {tag:parent.tagName,className:parent.className,overflowX:style.overflowX,rect:parent.getBoundingClientRect().toJSON()};parent=parent.parentElement;}})(node.parentElement)).slice(0,6)
        };};
        const offenders=Array.from(document.body.querySelectorAll('*')).filter(node=>{const r=node.getBoundingClientRect();return node.getClientRects().length&&r.width>0&&(r.right>innerWidth+.5||r.left<-.5);}).slice(0,100).map(describe);
        return {viewport:{width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,bodyScrollWidth:document.body.scrollWidth,scrollX,scrollY,dpr:devicePixelRatio,visual:visualViewport?{width:visualViewport.width,height:visualViewport.height,offsetLeft:visualViewport.offsetLeft}:null},
          fonts:document.fonts.status,active:describe(document.activeElement),header:describe(document.querySelector('${scope}')),offenders,
          tooltips:Array.from(document.querySelectorAll('[role=tooltip],[data-slot=tooltip-content]')).map(node=>({popup:describe(node),positioner:node.parentElement?describe(node.parentElement):null}))};
      })`;
      const immediate=await evaluate(`${inspect}()`);
      const settled=await evaluate(`new Promise(resolve=>{const measure=${inspect},deadline=performance.now()+2000;let previous='',stable=0;function frame(){const state=measure(),key=JSON.stringify(state),animating=document.getAnimations().some(animation=>animation.effect?.getComputedTiming().iterations!==Infinity&&(animation.pending||animation.playState==='running'));stable=key===previous&&!animating&&state.fonts==='loaded'?stable+1:0;previous=key;if(stable>=3||performance.now()>=deadline)resolve({stableFrames:stable,timedOut:stable<3,state});else requestAnimationFrame(frame);}requestAnimationFrame(frame);})`);
      await Bun.write(`/tmp/${session}-header144-${kind}-${width}-overflow.json`,JSON.stringify({immediate,settled},null,2));
      await browser('screenshot',`/tmp/${session}-header144-${kind}-${width}-overflow.png`,'--full');
    }
    expect(narrow).toEqual({same:true,position:'static',overflow:false});
  }
  await browser('set','viewport','1280','800');await browser('scroll','up','10000');
}
async function installedFault(path: string, afterCommit = false) {
  await evaluate(`(() => {
    const real=window.fetch.bind(window); window.shellRequests=[]; let stop=true;
    window.fetch=async(input,init)=>{
      const url=new URL(typeof input==='string'?input:input.url,location.href);
      if(url.pathname===${JSON.stringify(path)} && init?.method==='POST'){
        const body=JSON.parse(init.body); window.shellRequests.push(body);
        if(stop){stop=false;
          if(${afterCommit}){const response=await real(input,init);if(!response.ok)return response;await response.arrayBuffer();}
          throw new TypeError('Synthetic creation transport interruption');}
      }
      return real(input,init);
    }; return true;
  })()`);
}
async function durable(id: string, kind: 'document' | 'demo', title: string, operationId: string, actor = owner.userId) {
  const c = (await fixture.db`SELECT id::text,kind,title,generation,revision FROM contents WHERE id=${id}`)[0];
  expect(c).toMatchObject({ id, kind, title, generation: 1, revision: 1 });
  const d = (await fixture.db`SELECT encoded_state,projection FROM content_drafts WHERE content_id=${id}`)[0];
  const draft = decodeDraft(new Uint8Array(d.encoded_state));
  expect(draft).toEqual(d.projection); expect(draft.kind).toBe(kind); expect(draft.title).toBe(title);
  if (draft.kind === 'document') { expect(draft.sections).toHaveLength(1); expect(draft.sections[0]!.blocks).toEqual([]); }
  else { expect(draft.chapters).toHaveLength(1); expect(draft.chapters[0]!.screens).toEqual([]); }
  const history = await fixture.db`SELECT actor_id::text,audit_event_id::text,generation,revision,encoded_state,projection FROM content_history WHERE content_id=${id}`;
  expect(history).toHaveLength(1); expect(history[0]).toMatchObject({ actor_id: actor, generation: 1, revision: 1, projection: d.projection });
  expect(Buffer.from(history[0].encoded_state)).toEqual(Buffer.from(d.encoded_state));
  const audits = await fixture.db`SELECT id::text,actor_id::text,operation,summary FROM audit_events WHERE target_id=${id}`;
  expect(audits).toHaveLength(1); expect(audits[0]).toMatchObject({ id: history[0].audit_event_id, actor_id: actor, operation: 'content.draft.created', summary: { kind, source: 'blank', generation: 1, revision: 1 } });
  const operations = await fixture.db`SELECT operation_id,content_id::text FROM content_create_operations WHERE actor_id=${actor} AND operation_id=${operationId}`;
  expect(operations).toEqual([{ operation_id: operationId, content_id: id }]);
  const media = await fixture.db`SELECT asset_id FROM media_references WHERE reference_id=${id}`;
  expect(media).toEqual([]);
}
beforeAll(async () => {
  if (!enabled) return;
  const url = new URL(Bun.env.DATABASE_URL ?? 'http://missing');
  if (url.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(url.port) || !isDedicatedTestDatabasePath(url.pathname)) throw new Error('Use only the approved local acceptance database.');
  root = await mkdtemp('/tmp/ossie-app-shell-115-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_app_shell' });
  await fixture.setup();
  owner = await fixture.signup('shell-owner'); organizationId = await fixture.organization(owner.client, 'shell-organization');
  const created = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client, { name: 'Shell acceptance Project', slug: 'shell-project' });
  expect(created.status).toBe(201); projectId = created.data.project.id;
  member = await fixture.signup('shell-member');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  expect((await fixture.request('/api/organizations/select', member.client, { organizationId })).status).toBe(200);
  let api: ReturnType<typeof createApi>;
  const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args), message: (...args: any[]) => (service.adapter.websocket.message as any)(...args), close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
  const dist = resolve('apps/portal/dist');
  if (!await Bun.file(`${dist}/index.html`).exists()) throw new Error('Build portal before this acceptance test.');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, fetch(req, listener) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic acceptance session installed.', { headers: { 'Set-Cookie': `${auth.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
    if (path.startsWith('/api/')) return api(req);
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(`${dist}${path}`));
    return new Response(Bun.file(`${dist}/index.html`), { headers: { 'Content-Type': 'text/html' } });
  } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
  api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
});
afterAll(async () => {
  if (!enabled) return;
  try { await browser('close'); } finally {
    try { await service?.close(); } finally {
      server?.stop(true);
      try { await fixture?.teardown(); } finally { if (root) await rm(root, { recursive: true, force: true }); }
    }
  }
  console.info('App shell fixture closed', JSON.stringify({ schema: fixture?.schema, root, session }));
});

native('full App: Overview creation, precommit absence and same-operation retry enter the Document editor', async () => {
  await open(`/projects/${projectId}?documentsStatus=deleted&history=1&historyPreview=obsolete&demoPreview=1&contentEdit=1`); await browser('wait', '--text', 'No published guides yet');
  await widths('overview-empty');
  await click('New Document'); await fill('Title', 'Overview recovery Document'); await fill('Summary', 'Retained only in this page');
  await installedFault(`/api/projects/${projectId}/contents`); await click('Create Document');
  await waitText('Creation is unconfirmed', 'document-unknown');
  const proposal = (await evaluate('window.shellRequests'))[0];
  expect(await evaluate(`sessionStorage.getItem(${JSON.stringify(key(owner.userId, 'document'))})`)).toBe(proposal.operationId);
  const before = await fixture.db`SELECT id FROM contents`;
  expect(before).toEqual([]);
  expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>(b.getAttribute('aria-label')||b.textContent.trim())==='Cancel').disabled`)).toBe(true);
  await widths('document-unknown'); await click('Check creation status', true);
  await waitText('No Draft was created by this attempt. Retry the same creation', 'document-absence');
  expect(await evaluate(`document.getElementById('content-title').value`)).toBe(proposal.title);
  await click('Retry creation', true);
  await browser('wait', '--fn', "new URLSearchParams(location.search).has('contentId')");
  const id = await evaluate("new URLSearchParams(location.search).get('contentId')");
  await durable(id, 'document', proposal.title, proposal.operationId);
  expect(await evaluate('window.shellRequests')).toEqual([proposal, proposal]);
  await waitEditor('document', proposal.title);
  await widths('document-created');
  await Bun.write(`/tmp/${session}-document-created-dom.json`, JSON.stringify(await evaluate("({url:location.href,text:document.body.innerText})"), null, 2));
  // Unpublished work belongs to the Document library, not the overview's
  // published-only list. Library selection still retires stale inspection flags.
  await open(`/projects/${projectId}?documentsStatus=deleted&history=1&historyPreview=obsolete&demoPreview=1&contentEdit=1`);
  await browser('wait', '--text', 'No published guides yet');
  expect(await evaluate(`document.querySelector('.project-overview-published').textContent.includes(${JSON.stringify(proposal.title)})`)).toBe(false);
  await open(`/projects/${projectId}?view=documents&history=1&historyPreview=obsolete&demoPreview=1&contentEdit=1`);
  await browser('wait', '--text', proposal.title); await browser('snapshot', '-i');
  await browser('find', 'text', proposal.title, 'click', '--exact');
  await browser('wait', '--fn', "!!document.querySelector('.content-draft button[aria-label=\"Edit Document\"]') && !document.querySelector('.draft-editor')");
  expect(await evaluate(`['contentEdit','history','historyPreview','demoPreview','documentsStatus'].some(k=>new URLSearchParams(location.search).has(k))`)).toBe(false);
  expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id);
  await widths('document-library-inspection');
}, 120000);

native('full App: cold absent Demo UUID requires status before explicit fresh creation', async () => {
  await open(`/projects/${projectId}?view=demos`); await browser('wait', '--fn', `!!document.querySelector('button[aria-label="Create Demo"]')`);
  const absent = crypto.randomUUID(), storage = key(owner.userId, 'demo');
  await evaluate(`sessionStorage.setItem(${JSON.stringify(storage)},${JSON.stringify(absent)}); true`);
  await browser('open', `${server.url.origin}/__auth`);
  await browser('open', `${server.url.origin}/projects/${projectId}?view=demos`);
  await browser('wait', '--text', 'Check Draft creation'); await widths('demo-cold-unknown');
  expect(await evaluate(`document.querySelector('#content-title')===null`)).toBe(true);
  await evaluate(`(() => {const real=fetch.bind(window);window.shellReads=[];window.fetch=async(input,init)=>{const r=await real(input,init);if(new URL(input,location.href).pathname.includes('/content-operations/'))window.shellReads.push({status:r.status,body:await r.clone().json()});return r;};return true;})()`);
  await click('Check creation status', true); await waitText('No Draft was created by this attempt. You can start a new blank Draft.', 'demo-cold-absence');
  expect(await evaluate(`sessionStorage.getItem(${JSON.stringify(storage)})`)).toBeNull();
  await fill('Title', 'Cold recovered Demo');
  // Log real submission without interrupting it.
  await evaluate(`(() => { const real=fetch.bind(window); window.demoPosts=[]; window.fetch=(input,init)=>{if(init?.method==='POST'&&new URL(input,location.href).pathname===${JSON.stringify(`/api/projects/${projectId}/contents`)})window.demoPosts.push(JSON.parse(init.body));return real(input,init);}; return true; })()`);
  await click('Create Demo', true); await browser('wait', '--fn', "new URLSearchParams(location.search).has('contentId')");
  const id = await evaluate("new URLSearchParams(location.search).get('contentId')"), posts = await evaluate('window.demoPosts');
  expect(posts).toHaveLength(1); expect(posts[0].operationId).not.toBe(absent);
  await durable(id, 'demo', 'Cold recovered Demo', posts[0].operationId);
  await waitEditor('demo', 'Cold recovered Demo'); await widths('demo-created');
}, 120000);

native('full App: actual membership loss during unknown creation clears private context and stored attempt', async () => {
  await open(`/projects/${projectId}`, member.client); await browser('wait', 'button[aria-label="New Document"]');
  await click('New Document'); await fill('Title', 'Member private proposal');
  await installedFault(`/api/projects/${projectId}/contents`, true); await click('Create Document'); await browser('wait', '--text', 'Creation is unconfirmed');
  const proposal = (await evaluate('window.shellRequests'))[0];
  const committed = await fixture.db`SELECT content_id::text FROM content_create_operations WHERE actor_id=${member.userId} AND operation_id=${proposal.operationId}`;
  expect(committed).toHaveLength(1);
  const id = committed[0].content_id as string;
  await durable(id, 'document', 'Member private proposal', proposal.operationId, member.userId);
  expect((await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, owner.client, {})).status).toBe(200);
  await click('Check creation status', true); await browser('wait', '--text', 'This Project is unavailable');
  await browser('wait', '--fn', "document.activeElement?.textContent==='Back to Projects'");
  expect(await evaluate(`sessionStorage.getItem(${JSON.stringify(key(member.userId, 'document'))})`)).toBeNull();
  const text = await evaluate('document.body.innerText');
  for (const hidden of ['Shell acceptance Project', 'shell-organization', 'Member private proposal', 'Overview recovery Document', 'Cold recovered Demo']) expect(text.includes(hidden)).toBe(false);
  expect(await evaluate('document.querySelectorAll("[role=dialog]").length')).toBe(0);
  expect(await evaluate('window.shellRequests')).toHaveLength(1);
  const operations = await fixture.db`SELECT operation_id FROM content_create_operations WHERE actor_id=${member.userId}`;
  const contents = await fixture.db`SELECT id FROM contents WHERE creator_id=${member.userId}`;
  expect(operations).toEqual([{ operation_id: proposal.operationId }]); expect(contents).toHaveLength(1);
  expect((await fixture.request(`/api/projects/${projectId}/content-operations/${proposal.operationId}`, member.client)).status).toBe(404);
  await durable(id, 'document', 'Member private proposal', proposal.operationId, member.userId);
  await widths('member-denied');
}, 120000);

async function capturedDraft(kind: 'document' | 'demo', title: string, instruction: string, color = 'purple', crop?: DocumentCrop) {
  const bytes = await sharp({ create: { width: 80, height: 48, channels: 4, background: color } }).png().toBuffer();
  const upload = await fetch(`${server.url.origin}/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=synthetic136.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: bytes,
  });
  expect(upload.status).toBe(201);
  const assetId = (await upload.json()).asset.id as string;
  const actor = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  let bootstrap = buildCaptureDraft(kind, title, 'Private saved preview summary', [{ assetId, width: 80, height: 48,
    instruction, altText: 'Private captured screenshot136', sourceUrl: null, click: { x: .2, y: .3 } }]);
  if (crop) {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, bootstrap.state);
      const draft = decodeDraft(bootstrap.state);
      if (draft.kind !== 'demo') throw Error('Crop acceptance requires a Demo');
      const screen = draft.chapters[0]!.screens[0]!;
      setDemoScreenCrop(doc, screen.id, screen, crop, {});
      const state = Y.encodeStateAsUpdate(doc);
      bootstrap = { state, canonical: decodeDraft(state) };
    } finally { doc.destroy(); }
  }
  const created = await fixture.db.begin(tx => createContent(tx, actor, { id: projectId, organizationId }, bootstrap, 'capture', [assetId]));
  const id = created.content.id as string;
  const originalKey = (await fixture.db`SELECT original_key FROM media_assets WHERE id=${assetId}`)[0].original_key;
  async function pin() {
    return {
      content: await fixture.db`SELECT * FROM contents WHERE id=${id}`,
      draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
      history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
      audit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
      media: await fixture.db`SELECT * FROM media_assets WHERE id=${assetId}`,
      references: await fixture.db`SELECT * FROM media_references WHERE asset_id=${assetId} ORDER BY reference_kind,reference_id`,
      publications: await fixture.db`SELECT * FROM demo_publications WHERE content_id=${id} ORDER BY id`,
      links: await fixture.db`SELECT * FROM demo_links WHERE content_id=${id} ORDER BY id`,
      visits: await fixture.db`SELECT * FROM demo_link_visits WHERE content_id=${id} ORDER BY id`,
      events: await fixture.db`SELECT * FROM demo_link_events WHERE content_id=${id} ORDER BY id`,
      documentPublications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,
      documentLinks: await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`,
      documentVisits: await fixture.db`SELECT * FROM document_link_visits WHERE content_id=${id} ORDER BY id`,
      documentEvents: await fixture.db`SELECT * FROM document_link_events WHERE content_id=${id} ORDER BY id`,
      original: new Uint8Array(await Bun.file(resolve(root, originalKey)).arrayBuffer()),
    };
  }
  return { id, assetId, pin };
}

native('full App: private captured Demo Preview fills the workspace and retains the selected Screen', async () => {
  const title = 'Private workspace Demo136', instruction = 'Captured Screen136';
  const { id, assetId, pin } = await capturedDraft('demo', title, instruction);
  const before = await pin();
  for (const [width, height] of [[1280, 800], [390, 844]] as const) {
    await browser('set', 'viewport', String(width), String(height));
    await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
    await waitText('All changes saved', `preview136-editor-${width}`);
    await browser('scroll', 'up', '10000');
    await chooseScreen();
    await evaluate(previewInteractionTrace);
    await click('Preview Demo');
    await browser('wait', '--fn', "document.querySelector('.demo-private-preview .demo-screen-image img')?.complete && document.querySelector('.demo-private-preview .demo-screen-image img')?.naturalWidth===80");
    const geometry = await evaluate(`(() => {
      const frame = document.querySelector('.workspace-frame');
      const content = document.querySelector('.workspace-content');
      const preview = document.querySelector('.demo-private-preview');
      const back = preview.querySelector('button[aria-label="Back to editor"]');
      const header = preview.querySelector('.demo-preview-header');
      const image = preview.querySelector('.demo-screen-image img');
      return {
        frame: frame.getBoundingClientRect().toJSON(), tracks: getComputedStyle(frame).gridTemplateColumns,
        padding: parseFloat(getComputedStyle(content).paddingLeft) + parseFloat(getComputedStyle(content).paddingRight),
        preview: preview.getBoundingClientRect().toJSON(), back: back.getBoundingClientRect().toJSON(),
        workspaceFooterVisible: !!document.querySelector('.workspace-compact-bottom')?.getClientRects().length,
        headerCopy: header.firstElementChild.getBoundingClientRect().toJSON(), image: image.getBoundingClientRect().toJSON(),
        imageSource: image.getAttribute('src'), naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    })()`);
    await Bun.write(`/tmp/${session}-private-preview136-${width}-layout.json`, JSON.stringify(geometry, null, 2));
    await Bun.write(`/tmp/${session}-private-preview136-${width}-trace.json`, JSON.stringify(await evaluate('({trace:window.previewTrace140,scrollY,focus:document.activeElement.outerHTML})'), null, 2));
    await browser('screenshot', `/tmp/${session}-private-preview136-${width}.png`, '--full');
    expect(geometry.naturalWidth).toBe(80); expect(geometry.naturalHeight).toBe(48); await retiredHeaderClearance(evaluate);
    expect(geometry.imageSource).toContain(assetId); expect(geometry.imageSource).toContain('/original');
    expect(geometry.workspaceFooterVisible).toBe(false);
    expect(geometry.preview.width >= Math.min(1180, geometry.frame.width - geometry.padding) - 4).toBe(true);
    expect(geometry.preview.width <= 1180).toBe(true); expect(geometry.overflow).toBe(false);
    expect(geometry.back.width >= 44 && geometry.back.height >= 44 && geometry.back.top >= 0
      && geometry.back.bottom <= height && geometry.back.right <= width).toBe(true);
    expect(geometry.headerCopy.right <= geometry.back.left || geometry.headerCopy.bottom <= geometry.back.top).toBe(true);
    // Desktop focused Preview exposes this screen-reader fallback on keyboard
    // focus; its pointer action is the Guide on the screenshot.
    await click('Finish Demo',true); await waitText('Demo complete', `preview136-finish-${width}`);
    await browser('screenshot', `/tmp/${session}-private-preview136-finish-${width}.png`, '--full');
    await click('Restart Demo');
    await browser('wait', '--fn', "!document.querySelector('.demo-preview-complete') && document.querySelector('.demo-private-preview .demo-screen-image img')?.naturalWidth===80");
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Back to editor', '--exact');
    await waitText('All changes saved', `preview136-return-${width}`);
    await browser('wait', '--fn', `document.activeElement?.id==='demo-selected-heading' && document.activeElement.textContent.trim()===${JSON.stringify(instruction)}`);
    expect(await evaluate("document.querySelector('[aria-label=\"Demo editor header\"] h1').textContent")).toBe(title);
    expect(await evaluate("document.querySelector('#demo-selected-heading').textContent")).toBe(instruction);
    expect(await evaluate("new URLSearchParams(location.search).has('demoPreview')")).toBe(false);
    expect(await pin()).toEqual(before);
    await browser('screenshot', `/tmp/${session}-private-preview136-return-${width}.png`, '--full');
  }
}, 120000);

native('full App: Demo secondary actions use native More and retain lifecycle focus without writes', async () => {
  const title = 'Demo actions137';
  const { id, pin } = await capturedDraft('demo', title, 'Actions Screen137', 'teal');
  const before = await pin();
  for (const [width, height] of [[1280, 800], [390, 844]] as const) {
    await browser('set', 'viewport', String(width), String(height));
    await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
    await waitText('All changes saved', `more137-editor-${width}`);
    await browser('scroll', 'up', '10000');
    await browser('screenshot', `/tmp/${session}-demo-more137-${width}-header.png`);
    const moreLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "More Demo actions"'));
    const moreRef = moreLine?.match(/\bref=(\w+)/)?.[1];
    expect(moreRef).toBeDefined();
    await browser('focus', `@${moreRef}`); await browser('press', 'Enter');
    await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='menuitem'");
    const items = await evaluate("Array.from(document.querySelectorAll('[role=menu][aria-label=\"Demo actions\"] [role=menuitem]')).map(item=>({name:item.textContent.trim(),disabled:item.getAttribute('aria-disabled')==='true'}))");
    expect(items).toEqual([{ name: 'Rename Demo', disabled: false }, { name: 'Demo history', disabled: false }, { name: 'Duplicate saved Demo', disabled: false }, { name: 'Delete Demo', disabled: false }]);
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).filter(item=>item.classList.contains('text-error')).map(item=>item.textContent.trim())")).toEqual(['Delete Demo']);
    await browser('screenshot', `/tmp/${session}-demo-more137-${width}-menu.png`);
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='More Demo actions'");
    expect(await pin()).toEqual(before);
    expect(await evaluate("document.querySelector('[role=menuitem]')===null")).toBe(true);
    await chooseScreen();
    await click('Add Guide');
    await pickNewGuidePoint();
    // Picking a point opens its only settings owner; secondary lifecycle
    // actions remain fenced while this local proposal exists.
    expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(1);
    expect(await evaluate("document.querySelector('[role=dialog]').classList.contains('demo-guide-composer')")).toBe(true);
    expect(await evaluate("document.querySelector('[role=menu]')===null")).toBe(true);
    expect(await evaluate("document.querySelector('button[aria-label=\"More Demo actions\"]').disabled")).toBe(true);
    expect(await pin()).toEqual(before);
    await browser('screenshot', `/tmp/${session}-demo-more137-${width}-staged-guide.png`, '--full');
    await click('Cancel');
    await browser('wait', '--fn', "!document.querySelector('button[aria-label=\"More Demo actions\"]').disabled");
    expect(await pin()).toEqual(before);
    for (const action of ['Duplicate saved Demo', 'Delete Demo']) for (const cancel of ['Cancel', 'Escape']) {
      await browser('scroll', 'up', '10000');
      await browser('snapshot', '-i');
      await browser('find', 'role', 'button', 'click', '--name', 'More Demo actions', '--exact');
      await browser('wait', '--fn', `Array.from(document.querySelectorAll('[role=menuitem]')).some(item=>item.textContent.trim()===${JSON.stringify(action)})`);
      await browser('snapshot', '-i');
      await browser('find', 'role', 'menuitem', 'click', '--name', action, '--exact');
      await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&!document.querySelector('[role=menu]')&&document.activeElement?.closest('[role=dialog]')!==null");
      await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Cancel'&&!button.disabled)");
      const phase = `${action.startsWith('Duplicate') ? 'duplicate' : 'delete'}-${cancel.toLowerCase()}`;
      await browser('screenshot', `/tmp/${session}-demo-more137-${width}-${phase}-dialog.png`);
      if (cancel === 'Escape') await browser('press', 'Escape'); else await click('Cancel', true);
      await browser('wait', '--fn', "!document.querySelector('[role=dialog],[role=menu]')&&document.activeElement?.getAttribute('aria-label')==='More Demo actions'");
      const focus = await evaluate(`(() => {
        const control = document.activeElement, rect = control.getBoundingClientRect();
        return { name: control.getAttribute('aria-label'), enabled: !control.disabled && control.isConnected,
          rect: rect.toJSON(), editor: !!document.querySelector('[aria-label="Demo editor header"]') };
      })()`);
      expect(focus.enabled && focus.editor && focus.rect.height >= 44 && focus.rect.width > 0
        && focus.rect.left >= 0 && focus.rect.right <= width && focus.rect.top >= 0 && focus.rect.bottom <= height).toBe(true);
      await Bun.write(`/tmp/${session}-demo-more137-${width}-${phase}-focus.json`, JSON.stringify(focus));
      expect(await pin()).toEqual(before);
    }
    await browser('press', 'Enter');
    // Wait for native Menu focus before using keyboard navigation to History.
    await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='menuitem'");
    await browser('press', 'Home'); await browser('press', 'ArrowDown');
    await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='menuitem'&&document.activeElement.textContent.trim()==='Demo history'");
    await browser('press', 'Enter');
    await browser('wait', '--fn', "new URLSearchParams(location.search).get('history')==='1'&&document.querySelector('.history-context-label')?.textContent==='Demo history'");
    expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id); await retiredHeaderClearance(evaluate);
    expect(await pin()).toEqual(before);
    await browser('screenshot', `/tmp/${session}-demo-more137-${width}-history.png`, '--full');
    await click('Back to saved Draft');
    await browser('wait', '--fn', "!!document.querySelector('.content-draft button[aria-label=\"Edit Demo\"]') && !document.querySelector('[aria-label=\"Demo editor header\"]')");
    expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id); await retiredHeaderClearance(evaluate);
    expect(await evaluate("new URLSearchParams(location.search).has('history')")).toBe(false);
    expect(await pin()).toEqual(before);
  }
}, 120000);

native('full App: Document title and Demo Rename expose the current editable identity without saved writes', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const noun = kind === 'document' ? 'Document' : 'Demo';
    const title = `Rename ${noun}138 with a long authored identity that wraps across desktop and narrow layouts`;
    const { id, pin } = await capturedDraft(kind, title, `Selected ${noun} item138`, kind === 'document' ? 'orange' : 'navy');
    const before = await pin();
    const fieldId = `${kind === 'document' ? 'draft' : 'demo'}-label-draft--title`;
    for (const [width, height] of [[1280, 800], [390, 844]] as const) {
      await browser('set', 'viewport', String(width), String(height));
      await open(`/projects/${projectId}?view=${kind === 'document' ? 'documents' : 'demos'}&contentId=${id}&contentEdit=1`);
      await waitText('All changes saved', `rename138-${kind}-${width}`);
      if (kind === 'demo') {
        await chooseScreen();if(width===1280)await editorHeaderScroll(kind);await click('More Demo actions', true);
        await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='menuitem'");
        await browser('press', 'Home'); await browser('press', 'Enter');
      } else {if(width===1280)await editorHeaderScroll(kind);await browser('focus', `#${fieldId}`);}
      await browser('wait', '--fn', `document.activeElement?.id===${JSON.stringify(fieldId)}`);
      const focused = await evaluate(`(() => {const field=document.activeElement,r=field.getBoundingClientRect();return {tag:field.tagName,value:field.value,enabled:!field.disabled,count:document.querySelectorAll('#${fieldId}').length,visible:r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,title:document.querySelector('[aria-label="${noun} editor header"] h1').textContent};})()`);
      expect(focused).toEqual({tag:kind === 'document' ? 'TEXTAREA' : 'INPUT',value:title,enabled:true,count:1,visible:true,title});
      await expectFocusExposed();
      expect(await pin()).toEqual(before);
      await browser('screenshot', `/tmp/${session}-rename138-${kind}-${width}.png`);
      if (kind === 'demo') await closeDemoDetails();
    }
  }
}, 120000);

native('full App: Demo Contents remains keyboard reachable and restores focus above fixed navigation', async () => {
  const { id, pin } = await capturedDraft('demo', 'Contents139', 'Selected screenshot139', 'maroon');
  const before = await pin();
  for (const width of [1280, 390, 320]) {
    await openCapturedScreen(id, width);
    const snapshot = await browser('snapshot', '-i');
    const ref = snapshot.split('\n').find(line => line.includes('button "Contents"'))?.match(/ref=(\w+)/)?.[1];
    if (!ref) throw Error('Current Contents trigger is unavailable');
    await browser('focus', `@${ref}`);
    const focused = await evaluate(`(() => {const e=document.activeElement,r=e.getBoundingClientRect(),nav=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return {name:e.getAttribute('aria-label'),visible:r.top>=0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=(nav?.height?nav.top:innerHeight)};})()`);
    expect(focused).toEqual({name:'Contents',visible:true});
    await expectFocusExposed();
    await browser('press','Shift+Tab');await browser('scroll','up','10000');await browser('press','Tab');
    expect(await evaluate("document.activeElement?.getAttribute('aria-label')")).toBe('Contents');
    await expectFocusExposed();
    await browser('press', 'Enter'); await browser('wait', '--fn', "!!document.querySelector('.demo-contents-dialog')");
    expect(await evaluate("!!document.activeElement?.closest('.demo-contents-dialog')")).toBe(true);
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('.demo-contents-dialog')&&document.activeElement?.getAttribute('aria-label')==='Contents'");
    await expectFocusExposed();
    expect(await pin()).toEqual(before);
    await browser('screenshot', `/tmp/${session}-contents139-${width}.png`);
  }
}, 120000);

native('full App: Demo settings use one on-demand sheet and retain the selected screenshot and local destination and appearance', async () => {
  const instruction = 'Inspector screenshot140';
  const { id, pin } = await capturedDraft('demo', 'Demo inspector140', instruction, 'olive');
  const before = await pin();
  for (const width of [1280, 390, 320]) {
    await openCapturedScreen(id, width);
    expect(await evaluate("document.querySelectorAll('.document-editor-inspector-sheet[role=dialog]').length")).toBe(0);
    await click('Screen settings', true);
    await browser('wait', '--fn', "document.querySelectorAll('.document-editor-inspector-sheet[role=dialog]').length===1");
    expect(await evaluate("!!document.activeElement?.closest('[role=dialog]')")).toBe(true);
    expect(await evaluate("document.querySelectorAll('[role=dialog] input[id^=demo-label-screen]').length")).toBe(1);
    expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain('Screen details');
    expect(await evaluate("document.querySelector('.demo-screen-image img').naturalWidth")).toBe(80);
    await closeDemoDetails();
    await browser('find', 'role', 'button', 'click', '--name', `Guide 1: ${instruction}`, '--exact');
    if (!await evaluate("!!document.querySelector('.document-editor-inspector-sheet[role=dialog]')")) await click('Guide settings');
    await browser('wait', '--fn', "document.querySelectorAll('.document-editor-inspector-sheet[role=dialog]').length===1");
    await chooseGuideDestination('External URL');
    await fill('Web address', 'https://example.test/proposal140');
    await closeDemoDetails();
    // Closing must preserve both the local proposal and access to its owner.
    // Disabling the only settings entry here strands an unapplied destination.
    expect(await evaluate("Array.from(document.querySelectorAll('button[aria-label=\"Guide settings\"]')).some(button=>!button.disabled&&button.getClientRects().length)")).toBe(true);
    await click('Guide settings',true);
    await browser('wait', '--fn', "!!document.querySelector('[role=dialog] #demo-destination-url')");
    expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
    await browser('set', 'viewport', width === 1280 ? '390' : '1280', '844');
    expect(await evaluate("document.querySelectorAll('.document-editor-inspector-sheet[role=dialog]').length")).toBe(1);
    expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
    expect(await pin()).toEqual(before);
    await click('Cancel'); await closeDemoDetails();
    await browser('set','viewport',String(width),width===1280?'800':'844');
    await click('Guide settings',true);
    await browser('wait','--fn',"!!document.querySelector('[role=dialog] .demo-guide-appearance-fields')");
    expect(await evaluate("document.querySelector('[role=dialog] [role=combobox][aria-labelledby=demo-guide-bubble-placement-label] [data-slot=select-value]').textContent")).toBe('Automatic');
    expect(await evaluate("document.querySelector('[role=dialog] .demo-guide-appearance-fields [role=checkbox]').getAttribute('aria-checked')")).toBe('true');
    await browser('find','role','combobox','click','--name','Bubble position','--exact');
    // The native CLI's role lookup is immediate; wait for the portal opened by
    // this trigger rather than treating an unmounted option as a missing action.
    await browser('wait','--fn',"document.querySelector('[role=combobox][aria-labelledby=demo-guide-bubble-placement-label]')?.getAttribute('aria-expanded')==='true'&&Array.from(document.querySelectorAll('[role=option]')).some(option=>option.textContent.trim()==='Below'&&option.getClientRects().length>0)");
    await browser('find','role','option','click','--name','Below','--exact');
    await browser('find','role','checkbox','click','--name','Show connector line','--exact');
    expect(await pin()).toEqual(before);
    await closeDemoDetails();
    expect(await evaluate("Array.from(document.querySelectorAll('button[aria-label=\"Guide settings\"]')).some(button=>!button.disabled&&button.getClientRects().length)")).toBe(true);
    // Reopening the proposal owner is allowed; applying other actions or
    // selecting/moving points remains fenced until explicit Save or Cancel.
    expect(await evaluate("document.querySelector('.demo-guide-target[aria-pressed=true]').disabled")).toBe(true);
    expect(await evaluate("document.querySelector('button[aria-label=Publish]').disabled")).toBe(true);
    await click('Guide settings',true);
    await browser('wait','--fn',"!!document.querySelector('[role=dialog] .demo-guide-appearance-fields')");
    expect(await evaluate("document.querySelector('[role=dialog] [role=combobox][aria-labelledby=demo-guide-bubble-placement-label] [data-slot=select-value]').textContent")).toBe('Below');
    expect(await evaluate("document.querySelector('[role=dialog] .demo-guide-appearance-fields [role=checkbox]').getAttribute('aria-checked')")).toBe('false');
    expect(await evaluate("document.querySelector('[role=dialog] button[aria-label=\"Delete Guide\"]').disabled")).toBe(true);
    expect(await pin()).toEqual(before);
    await click('Cancel');
    expect(await evaluate("document.querySelector('[role=dialog] [role=combobox][aria-labelledby=demo-guide-bubble-placement-label] [data-slot=select-value]').textContent")).toBe('Automatic');
    expect(await evaluate("document.querySelector('[role=dialog] .demo-guide-appearance-fields [role=checkbox]').getAttribute('aria-checked')")).toBe('true');
    expect(await pin()).toEqual(before);await closeDemoDetails();
    await click('Demo details');
    await browser('wait', '--fn', "!!document.querySelector('[role=dialog] #demo-label-draft--title')");
    expect(await evaluate("document.querySelector('#demo-label-draft--title').value")).toBe('Demo inspector140');
    await closeDemoDetails();
    expect(await evaluate("document.querySelector('.demo-screen-image img').naturalWidth")).toBe(80);
    expect(await pin()).toEqual(before);
  }
}, 120000);

native('full App: retained Guide destination owner validates and cancels a literal proposal without saved writes', async () => {
  const instruction = 'Destination owner140';
  const { id, pin } = await capturedDraft('demo', 'Guide owner140', instruction, 'pink');
  const before = await pin(), proposal = '  not-a-url140  ';
  await browser('set', 'viewport', '1280', '800');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'destination-owner140');
  await chooseScreen();
  await browser('find', 'role', 'button', 'click', '--name', `Guide 1: ${instruction}`, '--exact');
  await click('Guide settings');
  await browser('snapshot', '-i');
  await chooseGuideDestination('External URL');
  await browser('wait', '--fn', "document.querySelector('#demo-destination-url')!==null&&!document.querySelector('#demo-destination-url').disabled&&Array.from(document.querySelectorAll('.demo-guide-destination-fields button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Cancel'&&!button.disabled)");
  await browser('snapshot', '-i');
  await browser('find', 'role', 'textbox', 'fill', proposal, '--name', 'Web address', '--exact');
  await Bun.write(`/tmp/${session}-destination-owner140-filled.json`, JSON.stringify(await evaluate("({value:document.querySelector('#demo-destination-url').value,disabled:document.querySelector('#demo-destination-url').disabled,text:document.querySelector('.demo-guide-destination-fields').textContent})"), null, 2));
  expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe(proposal);
  expect(await evaluate("document.querySelector('button[aria-label=\"Preview Demo\"]').disabled")).toBe(true);
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('.demo-guide-destination-fields button')).some(button=>button.getAttribute('aria-label')==='Save destination'&&!button.disabled)");
  await click('Save destination');
  await browser('wait', '--fn', "document.activeElement?.id==='demo-destination-url'&&document.querySelector('#demo-destination-error')!==null");
  expect(await evaluate("document.querySelector('#demo-destination-error').textContent")).toContain('absolute HTTPS URL');
  expect(await evaluate("document.activeElement.value")).toBe(proposal);
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-destination-owner140-invalid.png`);
  await click('Cancel');
  await browser('wait', '--fn', "document.querySelector('#demo-destination-url')===null&&!document.querySelector('button[aria-label=\"Preview Demo\"]').disabled");
  expect(await evaluate("document.querySelector('.demo-guide-destination-fields').textContent")).toContain('Finish');
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-destination-owner140-cancelled.png`);
}, 120000);

async function openCapturedScreen(id: string, width = 390) {
  await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'authoring140-editor');
  await chooseScreen();
}

async function waitRevision(id: string, expected: number) {
  for (let attempt = 0; attempt < 200; attempt++) {
    if ((await fixture.db`SELECT revision FROM contents WHERE id=${id}`)[0].revision === expected) return;
    await Bun.sleep(25);
  }
  throw Error(`Saved revision ${expected} was not confirmed`);
}
native('full App: narrow Guide creation focuses details and an actual drag commits position without opening them', async () => {
  const { id, pin } = await capturedDraft('demo', 'Guide authoring140', 'Existing Guide140', 'gold');
  const before = await pin();
  await openCapturedScreen(id);
  await click('Add Guide');
  const selectedPoint = await pickNewGuidePoint();
  expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(1);
  expect(await evaluate("document.querySelector('[role=dialog] #demo-new-guide-x')===null&&document.querySelector('[role=dialog] #demo-new-guide-y')===null")).toBe(true);
  await fill('Instruction', 'Added Guide140');
  await browser('mouse', 'move', '8', '8');
  await browser('mouse', 'down');
  await browser('mouse', 'up');
  await browser('wait', '--text', 'Discard this instruction?');
  await click('Keep editing');
  expect(await evaluate("document.getElementById('demo-new-guide-title')?.value")).toBe('Added Guide140');
  await browser('snapshot', '-i');
  await chooseGuideDestination('Finish');
  // Choosing a point and typing are local until the explicit Add action.
  expect(await pin()).toEqual(before);
  expect(await evaluate("document.querySelector('#demo-new-guide-accessible')===null")).toBe(true);
  await click('Customize spoken name');
  await browser('wait','--fn',"document.activeElement?.id==='demo-new-guide-accessible'");
  await fill('Screen-reader label', 'Added accessible140');
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Add instruction'&&!button.disabled)");
  await click('Add instruction');
  try {
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id.startsWith('demo-label-guide-')&&document.activeElement.id.endsWith('-title')&&document.activeElement.value==='Added Guide140'");
  } catch (error) {
    await captureNativeFailure(browser, evaluate, `/tmp/${session}-authoring140-created-focus-failure`);
    throw error;
  }
  const created = await pin(), createdDraft = decodeDraft(new Uint8Array(created.draft[0].encoded_state));
  if (createdDraft.kind !== 'demo') throw Error('Expected authored Demo');
  const screen = createdDraft.chapters[0]!.screens[0]!;
  expect(screen.overlays.map(overlay => overlay.title)).toEqual(['Existing Guide140', 'Added Guide140']);
  const createdGuide = screen.overlays[1]!;
  if (createdGuide.type !== 'guide') throw Error('Expected the point-picked Guide');
  expect(createdGuide.point.x).toBeCloseTo(selectedPoint.x, 6);
  expect(createdGuide.point.y).toBeCloseTo(selectedPoint.y, 6);
  expect(createdGuide.accessibleText).toBe('Added accessible140');
  expect(createdGuide.destination).toEqual({type:'finish'});
  expect(created.content[0].revision).toBe(before.content[0].revision + 1);
  expect(created.history).toHaveLength(before.history.length + 1);
  expect(created.audit).toHaveLength(before.audit.length + 1);
  expect(created.audit.find((event: { operation: string; summary: { changes: { guideTitle?: string } } }) => event.operation === 'content.draft.demo_guide_created')?.summary.changes.guideTitle).toBe('Added Guide140');
  expect(created.references).toHaveLength(before.references.length + 1);
  expect(created.history[0]).toEqual(before.history[0]); expect(created.media).toEqual(before.media); expect(created.original).toEqual(before.original);
  expect(created.publications).toEqual(before.publications); expect(created.links).toEqual(before.links); expect(created.events).toEqual(before.events);
  await browser('screenshot', `/tmp/${session}-authoring140-guide-created.png`);
  await closeDemoDetails();
  const guideLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Guide 2: Added accessible140"'));
  const guideRef = guideLine?.match(/\bref=(\w+)/)?.[1];
  if (!guideRef) throw Error('Added Guide drag target is unavailable');
  await browser('scrollintoview', `@${guideRef}`);
  const bounds = await evaluate("(()=>{const target=document.querySelector('.demo-guide-target[aria-label=\"Guide 2: Added accessible140\"]');return target.getBoundingClientRect().toJSON()})()");
  await Bun.write(`/tmp/${session}-authoring140-drag-bounds.json`, JSON.stringify(bounds, null, 2));
  await browser('screenshot', `/tmp/${session}-authoring140-before-drag.png`);
  const x = Math.round(bounds.left + bounds.width / 2), y = Math.round(bounds.top + bounds.height / 2);
  const originalTop = await evaluate("document.querySelector('.demo-screen-image img').getBoundingClientRect().top");
  await browser('mouse', 'move', String(x), String(y)); await browser('mouse', 'down');
  await browser('mouse', 'move', String(x + 30), String(y + 20));
  expect(await evaluate("document.querySelector('.demo-screen-image img').getBoundingClientRect().top")).toBe(originalTop);
  await browser('mouse', 'up');
  await waitRevision(id, created.content[0].revision + 1);
  await waitText('All changes saved', 'authoring140-drag');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
  const dragged = await pin(), draggedDraft = decodeDraft(new Uint8Array(dragged.draft[0].encoded_state));
  if (draggedDraft.kind !== 'demo') throw Error('Expected dragged Demo');
  const added = screen.overlays[1]!, moved = draggedDraft.chapters[0]!.screens[0]!.overlays[1]!;
  if (added.type !== 'guide' || moved.type !== 'guide') throw Error('Expected Guide points');
  expect(moved.point.x > added.point.x && moved.point.y > added.point.y).toBe(true);
  expect(dragged.content[0].revision).toBe(created.content[0].revision + 1);
  expect(dragged.history).toHaveLength(created.history.length + 1);
  expect(dragged.audit).toHaveLength(created.audit.length + 1);
  expect(dragged.audit.find((event: { operation: string; summary: { changes: { guidePositions?: number } } }) => event.operation === 'content.draft.edited')?.summary.changes.guidePositions).toBe(1);
  expect(dragged.history.slice(0, created.history.length)).toEqual(created.history);
  expect(dragged.references).toHaveLength(before.references.length + 2);
  expect(dragged.publications).toEqual(before.publications); expect(dragged.links).toEqual(before.links); expect(dragged.events).toEqual(before.events);
  expect(dragged.media).toEqual(before.media); expect(dragged.original).toEqual(before.original);
  await browser('screenshot', `/tmp/${session}-authoring140-guide-dragged.png`);
}, 120000);

native('full App: cropped Guide Publication Fix, literal repair and actor Undo/Redo preserve the source', async () => {
  const { id, pin } = await capturedDraft('demo', 'Crop repair140', 'Outside crop140', 'silver', { x: .4, y: .4, width: .5, height: .5 });
  try {
    await croppedGuideRepairJourney({ id, pin, actorId: owner.userId, session, browser, evaluate, click, fill,
      openScreen: openCapturedScreen, closeDetails: closeDemoDetails, waitRevision,
      request: (path, body) => fixture.request(path, owner.client, body) });
  } catch (error) { await captureNativeFailure(browser, evaluate, `/tmp/${session}-publication165-failure`); throw error; }
}, 120000);

native('full App: Text note Markdown, actor Undo/Redo and one editor survive settings width changes', async () => {
  const { id, pin } = await capturedDraft('demo', 'Markdown inspector140', 'Markdown Screen140', 'coral');
  const before = await pin(); await openCapturedScreen(id);
  await click('Add Text note'); await drawNewTextNote(); await fill('Title', 'Markdown note140');
  await click('Add Text note');
  await browser('wait', '--fn', "!!document.querySelector('[role=dialog] [aria-label=\"Edit Text note body\"]')");
  const created = await pin(), createdDraft = decodeDraft(new Uint8Array(created.draft[0].encoded_state));
  if (createdDraft.kind !== 'demo') throw Error('Expected Text note Demo');
  const note = createdDraft.chapters[0]!.screens[0]!.overlays.find(item => item.type === 'text');
  if (!note || note.type !== 'text') throw Error('Created Text note missing');
  expect(created.content[0].revision).toBe(before.content[0].revision + 1);
  expect(created.history).toHaveLength(before.history.length+1);expect(created.audit).toHaveLength(before.audit.length+1);
  const source = '**Literal Markdown prose140**\n\n[References](https://example.test/markdown140)';
  await browser('find', 'role', 'group', 'click', '--name', 'Edit Text note body', '--exact');
  await browser('fill', '[role=dialog] [contenteditable=true]', source);
  await waitRevision(id, created.content[0].revision + 1);
  const edited = await pin(), editedDraft = decodeDraft(new Uint8Array(edited.draft[0].encoded_state));
  if (editedDraft.kind !== 'demo') throw Error('Expected Markdown Demo');
  const editedNote = editedDraft.chapters[0]!.screens[0]!.overlays.find(item => item.id === note.id);
  if (!editedNote || editedNote.type !== 'text') throw Error('Saved Text note missing');
  expect(editedNote.body).toEqual({type:'doc',content:[{type:'markdown',text:source}]});
  await browser('focus', '[role=dialog] [contenteditable=true]'); await browser('press', 'Control+z');
  await waitRevision(id, edited.content[0].revision + 1);
  const undone = await pin(), undoDraft = decodeDraft(new Uint8Array(undone.draft[0].encoded_state));
  if (undoDraft.kind !== 'demo') throw Error('Expected Undo Demo');
  expect(undoDraft.chapters[0]!.screens[0]!.overlays.find(item => item.id === note.id)).toEqual(note);
  await browser('focus', '[role=dialog] [contenteditable=true]'); await browser('press', 'Control+Shift+z');
  await waitRevision(id, undone.content[0].revision + 1);
  const redone = await pin(), redoDraft = decodeDraft(new Uint8Array(redone.draft[0].encoded_state));
  if (redoDraft.kind !== 'demo') throw Error('Expected Redo Demo');
  expect(redoDraft.chapters[0]!.screens[0]!.overlays.find(item => item.id === note.id)).toEqual(editedNote);
  expect(redone.history).toHaveLength(before.history.length+4);expect(redone.audit).toHaveLength(before.audit.length+4);
  expect(redone.references).toHaveLength(before.references.length+4);
  expect(redone.audit.filter((event:{operation:string})=>event.operation==='content.draft.edited')).toHaveLength(3);
  await evaluate("window.noteEditor140=document.querySelector('[role=dialog] [contenteditable=true]');true");
  for (const width of [1280, 320, 390]) {
    await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
    // ResizeObserver delivery and responsive sheet transitions finish after the
    // viewport command. Measure the settled layout, without waiting for it to fit.
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))).then(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))).then(()=>true)');
    expect(await evaluate('innerWidth')).toBe(width);
    expect(await evaluate("document.querySelectorAll('[role=dialog] [contenteditable=true]').length")).toBe(1);
    expect(await evaluate("window.noteEditor140===document.querySelector('[role=dialog] [contenteditable=true]')")).toBe(true);
    expect(await evaluate("document.querySelector('[role=dialog] [contenteditable=true]').textContent")).toBe(source);
    expect(await evaluate("!!document.activeElement?.closest('[role=dialog]')")).toBe(true);
    const fits = await evaluate('document.documentElement.scrollWidth<=innerWidth');
    if (!fits) {
      await Bun.write(`/tmp/${session}-markdown140-${width}-overflow.json`, JSON.stringify(await evaluate(`({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,focus:document.activeElement?.outerHTML,offenders:Array.from(document.querySelectorAll('body *')).filter(node=>{const rect=node.getBoundingClientRect();return rect.width>0&&(rect.left<0||rect.right>innerWidth);}).map(node=>({tag:node.tagName,class:node.className,rect:node.getBoundingClientRect().toJSON(),text:node.textContent?.slice(0,120)}))})`), null, 2));
      await browser('screenshot', `/tmp/${session}-markdown140-${width}-overflow.png`);
    }
    expect(fits).toBe(true);
    expect(await pin()).toEqual(redone);
    await browser('screenshot', `/tmp/${session}-markdown140-${width}.png`);
  }
  await closeDemoDetails(); await click('Text note settings');
  await browser('wait', '--fn', "!!document.querySelector('[role=dialog] [aria-label=\"Edit Text note body\"]')");
  expect(await evaluate("document.querySelector('[role=dialog] .markdown-body-preview strong').textContent")).toBe('Literal Markdown prose140');
  expect(await evaluate("document.querySelector('[role=dialog] .markdown-body-preview a').href")).toBe('https://example.test/markdown140');
  // Position editing now opens this same settings sheet directly. Native Escape
  // must still return to its real invoker with no position or prose write.
  for(const width of [390,320]) {
    await browser('set','viewport',String(width),'844');
    await closeDemoDetails();await browser('snapshot','-i');await browser('focus','[aria-label="Text note settings"]');
    await expectFocusExposed();await browser('press','Enter');
    await browser('wait','--fn',"!!document.activeElement?.closest('[role=dialog]')");
    // A fresh settings sheet reviews its saved position asynchronously. Escape
    // is intentionally locked during that read; test cancellation once ready.
    await browser('wait','--fn',"Array.from(document.querySelectorAll('[role=dialog] .demo-overlay-settings [role=status]')).some(node=>node.textContent==='All changes saved.')");
    await browser('press','Escape');
    try{await browser('wait','--fn',"!document.querySelector('[role=dialog]')&&document.activeElement?.getAttribute('aria-label')==='Text note settings'",'--timeout','5000');}
    catch(error){await captureNativeFailure(browser,evaluate,`/tmp/${session}-markdown140-escape-${width}`);throw error;}
    await expectFocusExposed();expect(await pin()).toEqual(redone);
  }
  const final = await pin(); expect(final).toEqual(redone);
  expect(final.history.slice(0, before.history.length)).toEqual(before.history);
  for (const key of ['media','original','publications','links','visits','events'] as const) expect(final[key]).toEqual(before[key]);
}, 120000);
