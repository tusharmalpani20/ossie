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
import { inspectorLinkGeometry, previewInteractionTrace, captureNativeFailure } from './app-shell-layout-diagnostics';
import { persistentEditorHeader, focusedHeaderClearance, retiredHeaderClearance } from './persistent-editor-header-native';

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
  if (code) throw new Error(`Browser ${args[0]} failed: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string, keyboard = false) {
  const snapshot = await browser('snapshot', '-i');
  await evaluate(`(() => {window.shellLastClick=null;document.addEventListener('click',e=>{window.shellLastClick={trusted:e.isTrusted,label:e.target.closest('button')?.getAttribute('aria-label')||e.target.closest('button')?.textContent.trim()};},{once:true,capture:true});return true;})()`);
  if (keyboard) {
    const line = snapshot.split('\n').find(line => line.includes(`button ${JSON.stringify(name)}`));
    const ref = line?.match(/\[ref=(\w+)\]/)?.[1];
    if (!ref) throw new Error(`Snapshot has no ${name} button.`);
    await browser('focus', `@${ref}`); await browser('press', 'Enter');
  } else await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
  const event = await evaluate('window.shellLastClick');
  console.info('Native shell action', name, JSON.stringify(event));
  expect(event).toEqual({ trusted: true, label: name });
}
async function fill(label: string, value: string) { await browser('snapshot', '-i'); await browser('find', 'label', label, 'fill', value); }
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
    if (['document-created', 'demo-created'].includes(phase) && w === 1280) {
      const layout = await evaluate(`(() => {
        const frame = document.querySelector('.workspace-frame');
        const content = document.querySelector('.workspace-content');
        const editor = document.querySelector('.draft-editor');
        const stage = document.querySelector('.demo-editor-stage,.document-editor-canvas');
        const inspector = document.querySelector('.demo-inspector,.document-editor-inspector');
        return {
          frame: frame?.getBoundingClientRect().toJSON(),
          frameClass: frame?.className,
          tracks: frame ? getComputedStyle(frame).gridTemplateColumns : null,
          children: frame ? Array.from(frame.children).map(node => ({
            class: node.className,
            display: getComputedStyle(node).display,
            rect: node.getBoundingClientRect().toJSON(),
          })) : [],
          content: content?.getBoundingClientRect().toJSON(),
          padding: content
            ? parseFloat(getComputedStyle(content).paddingLeft) + parseFloat(getComputedStyle(content).paddingRight)
            : 0,
          editor: editor?.getBoundingClientRect().toJSON(),
          stage: stage?.getBoundingClientRect().toJSON(),
          inspector: inspector?.getBoundingClientRect().toJSON(),
          ancestors: editor ? Array.from((function* (node) {
            while (node) {
              yield node;
              node = node.parentElement;
            }
          })(editor)).map(node => ({
            class: node.className,
            width: node.getBoundingClientRect().width,
            tracks: getComputedStyle(node).gridTemplateColumns,
          })) : [],
        };
      })()`);
      await Bun.write(`/tmp/${session}-${phase}-${name}-layout.json`, JSON.stringify(layout));
      expect(layout.editor.width >= layout.frame.width - layout.padding - 4).toBe(true);
      expect(
        layout.stage.width > 0 && layout.inspector.width > 0
        && layout.stage.right <= layout.inspector.left
        && layout.inspector.right <= layout.editor.right,
      ).toBe(true);
    }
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
  if (await evaluate("Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Done editing')")) {
    await browser('wait', '--fn', "Array.from(document.querySelectorAll('[data-slot=dialog-content]')).every(dialog=>dialog.getAnimations().every(animation=>!animation.pending&&animation.playState!=='running'))");
    try { await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>{const r=button.getBoundingClientRect();return button.textContent.trim()==='Done editing'&&!button.disabled&&r.width>0&&r.height>0&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button})"); }
    catch(error) { await captureNativeFailure(browser, evaluate, `/tmp/${session}-details-done-hit-failure`); throw error; }
    await click('Done editing');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
  }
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
  if (url.hostname !== '127.0.0.1' || url.port !== '5432' || url.pathname !== '/ossie_rebuild') throw new Error('Use only the approved local acceptance database.');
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
  await open(`/projects/${projectId}?documentsStatus=deleted&history=1&historyPreview=obsolete&demoPreview=1&contentEdit=1`); await browser('wait', '--text', 'Make your first guide');
  await widths('overview-empty');
  await click('New blank Document'); await fill('Title', 'Overview recovery Document'); await fill('Summary', 'Retained only in this page');
  await installedFault(`/api/projects/${projectId}/contents`); await click('Create Document');
  await waitText('Creation is unconfirmed', 'document-unknown');
  const proposal = (await evaluate('window.shellRequests'))[0];
  expect(await evaluate(`sessionStorage.getItem(${JSON.stringify(key(owner.userId, 'document'))})`)).toBe(proposal.operationId);
  const before = await fixture.db`SELECT id FROM contents`;
  expect(before).toEqual([]);
  expect(await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Cancel').disabled`)).toBe(true);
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
  // Recents retain saved-inspection semantics even after stale recovery flags.
  await open(`/projects/${projectId}?documentsStatus=deleted&history=1&historyPreview=obsolete&demoPreview=1&contentEdit=1`);
  await browser('wait', '--text', proposal.title); await browser('snapshot', '-i');
  await browser('find', 'text', proposal.title, 'click', '--exact');
  await browser('wait', '--text', 'You are inspecting the saved Draft. Open the editor to work together.');
  expect(await evaluate(`['contentEdit','history','historyPreview','demoPreview','documentsStatus'].some(k=>new URLSearchParams(location.search).has(k))`)).toBe(false);
  expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id);
  await widths('document-recent-inspection');
}, 120000);

native('full App: cold absent Demo UUID requires status before explicit fresh creation', async () => {
  await open(`/projects/${projectId}?view=demos`); await browser('wait', '--text', 'New blank Demo');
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
  await open(`/projects/${projectId}`, member.client); await browser('wait', '--text', 'New blank Document');
  await click('New blank Document'); await fill('Title', 'Member private proposal');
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
    if (width === 390) {
      await Bun.write(`/tmp/${session}-preview136-outline-before.json`, JSON.stringify(await evaluate(`(() => {
        const control = Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Choose Chapter & Screen');
        const rect = control.getBoundingClientRect();
        return { scrollY, active: document.activeElement.outerHTML.slice(0, 500), rect: rect.toJSON(),
          hit: document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.outerHTML.slice(0, 500) };
      })()`), null, 2));
      try { await click('Choose Chapter & Screen'); }
      catch (error) {
        await browser('screenshot', `/tmp/${session}-preview136-outline-failure.png`);
        await Bun.write(`/tmp/${session}-preview136-outline-failure.json`, JSON.stringify(await evaluate(`(() => {
          const control = Array.from(document.querySelectorAll('button')).find(button => button.textContent.trim() === 'Choose Chapter & Screen');
          const rect = control.getBoundingClientRect();
          return { scrollY, rect: rect.toJSON(), hit: document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.outerHTML.slice(0, 500) };
        })()`), null, 2));
        throw error;
      }
    }
    const scope = width === 390 ? '[role=dialog]' : '.demo-outline';
    const line = (await browser('snapshot', '-i', '-s', scope)).split('\n').find(line => line.includes('button "Screen '));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Captured Screen selection is unavailable');
    await browser('click', `@${ref}`);
    await closeDemoDetails();
    await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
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
    expect(geometry.preview.width >= Math.min(1180, geometry.frame.width - geometry.padding) - 4).toBe(true);
    expect(geometry.preview.width <= 1180).toBe(true); expect(geometry.overflow).toBe(false);
    expect(geometry.back.width >= 44 && geometry.back.height >= 44 && geometry.back.top >= 0
      && geometry.back.bottom <= height && geometry.back.right <= width).toBe(true);
    expect(geometry.headerCopy.right <= geometry.back.left || geometry.headerCopy.bottom <= geometry.back.top).toBe(true);
    await click('Finish Demo'); await waitText('You reached Finish', `preview136-finish-${width}`);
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
    if (width === 390) await click('Choose Chapter & Screen');
    const screenScope = width === 390 ? '[role=dialog]' : '.demo-outline';
    const screenLine = (await browser('snapshot', '-i', '-s', screenScope)).split('\n').find(line => line.includes('button "Screen '));
    const screenRef = screenLine?.match(/\bref=(\w+)/)?.[1];
    if (!screenRef) throw Error('Captured Screen for staged Guide review is unavailable');
    await browser('click', `@${screenRef}`);
    await closeDemoDetails();
    await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
    await click('Add Guide'); await waitText('Place a Guide', `more137-placement-${width}`);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'More Demo actions', '--exact');
    await browser('wait', '--fn', "document.querySelector('[role=menu]')!==null");
    expect(await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).every(item=>item.getAttribute('aria-disabled')==='true')")).toBe(true);
    await browser('press', 'Escape');
    await click('Review Guide');
    await browser('wait', '--fn', "document.querySelector('[role=dialog]')!==null");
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
      await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Cancel'&&!button.disabled)");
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
    await browser('wait', '--fn', "new URLSearchParams(location.search).get('history')==='1'&&Array.from(document.querySelectorAll('h1')).some(heading=>heading.textContent.trim()==='Demo history')");
    expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id); await retiredHeaderClearance(evaluate);
    expect(await pin()).toEqual(before);
    await browser('screenshot', `/tmp/${session}-demo-more137-${width}-history.png`, '--full');
    await click('Back to saved Draft');
    await waitText('You are inspecting the saved Draft. Open the editor to work together.', `more137-return-${width}`);
    expect(await evaluate("new URLSearchParams(location.search).get('contentId')")).toBe(id); await retiredHeaderClearance(evaluate);
    expect(await evaluate("new URLSearchParams(location.search).has('history')")).toBe(false);
    expect(await pin()).toEqual(before);
  }
}, 120000);

native('full App: Rename Document and Demo focus their existing editable title without saving navigation', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const name = kind === 'document' ? 'Document' : 'Demo';
    const title = `Rename ${name}138 with a deliberately long authored identity that wraps safely across desktop and narrow editor layouts`, instruction = `Selected ${name} item138`;
    const { id, pin } = await capturedDraft(kind, title, instruction, kind === 'document' ? 'orange' : 'navy');
    const before = await pin();
    const fieldId = `${kind === 'document' ? 'draft' : 'demo'}-label-draft--title`;
    for (const [width, height] of [[1280, 800], [390, 844]] as const) {
      await browser('set', 'viewport', String(width), String(height));
      await open(`/projects/${projectId}?view=${kind === 'document' ? 'documents' : 'demos'}&contentId=${id}&contentEdit=1`);
      await waitText('All changes saved', `rename138-${kind}-${width}`);
      if (kind === 'demo') {
        if (width === 390) await click('Choose Chapter & Screen');
        const scope = width === 390 ? '[role=dialog]' : '.demo-outline';
        const line = (await browser('snapshot', '-i', '-s', scope)).split('\n').find(line => line.includes('button "Screen '));
        const ref = line?.match(/\bref=(\w+)/)?.[1];
        if (!ref) throw Error('Captured Screen before Rename is unavailable');
        await browser('click', `@${ref}`);
        await closeDemoDetails();
      } else {
        if (width === 390) await click('Open Contents');
        const scope = width === 390 ? '[role=dialog] [aria-label="Draft contents"]' : '.draft-outline-desktop [aria-label="Draft contents"]';
        await browser('snapshot', '-i', '-s', scope);
        await browser('find', 'role', 'button', 'click', '--name', `Step 1: ${instruction}`, '--exact');
        if (width === 390) await click('Done editing');
      }
      if(width===1280)await persistentEditorHeader({browser,evaluate,kind,evidencePrefix:`/tmp/${session}-persistent144`});
      await browser('scroll', 'up', '10000');
      const moreLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes(`button "More ${name} actions"`));
      const moreRef = moreLine?.match(/\bref=(\w+)/)?.[1];
      if (!moreRef) throw Error(`Current More ${name} actions control is unavailable`);
      await browser('focus', `@${moreRef}`); await browser('press', 'Enter');
      await browser('wait', '--fn', "document.activeElement?.getAttribute('role')==='menuitem'");
      const items = await evaluate("Array.from(document.querySelectorAll('[role=menuitem]')).map(item=>({name:item.textContent.trim(),enabled:item.getAttribute('aria-disabled')!=='true'}))");
      await browser('screenshot', `/tmp/${session}-rename138-${kind}-${width}-menu.png`);
      expect(items[0]).toEqual({ name: `Rename ${name}`, enabled: true });
      await browser('press', 'Home');
      await browser('wait', '--fn', `document.activeElement?.textContent.trim()===${JSON.stringify('Rename '+name)}`);
      await browser('press', 'Enter');
      await browser('wait', '--fn', `!document.querySelector('[role=menu]')&&document.activeElement?.id===${JSON.stringify(fieldId)}`);
      const focused = await evaluate(`(() => {
        const field = document.activeElement, rect = field.getBoundingClientRect();
        return { id: field.id, tag: field.tagName, enabled: !field.disabled, value: field.value,
          rect: rect.toJSON(), count: document.querySelectorAll('#${fieldId}').length,
          navigationTop: document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect().top ?? innerHeight,
          dialog: field.closest('[role=dialog]')?.getBoundingClientRect().toJSON(),
          inner: field.closest('.document-editor-inspector-fields')?.getBoundingClientRect().toJSON(),
          selected: document.querySelector('#${kind === 'document' ? 'draft' : 'demo'}-selected-heading')?.textContent,
          title: document.querySelector('[aria-label="${name} editor header"] h1')?.textContent };
      })()`);
      expect(focused.tag).toBe('INPUT'); expect(focused.enabled).toBe(true); expect((await evaluate(focusedHeaderClearance)).clear).toBe(true);
      expect(focused.value).toBe(title); expect(focused.title).toBe(title); expect(focused.count).toBe(1);
      expect(focused.rect.width > 0 && focused.rect.height >= 44 && focused.rect.left >= 0
        && focused.rect.right <= width && focused.rect.top >= 0 && focused.rect.bottom <= height).toBe(true);
      if (width === 390 && kind === 'demo') {
        expect(focused.dialog).toBeDefined();
        expect(focused.inner).toBeDefined();
        expect(focused.rect.top >= focused.inner.top && focused.rect.bottom <= focused.inner.bottom).toBe(true);
        expect(await evaluate("document.querySelectorAll('[role=dialog]').length")).toBe(1);
      } else if (width === 390) expect(focused.rect.bottom <= focused.navigationTop).toBe(true);
      if (kind === 'document') expect(focused.selected).toContain(instruction);
      else expect(focused.selected).toBe('Draft details');
      expect(await pin()).toEqual(before);
      await Bun.write(`/tmp/${session}-rename138-${kind}-${width}-focus.json`, JSON.stringify(focused, null, 2));
      await browser('screenshot', `/tmp/${session}-rename138-${kind}-${width}-focused.png`);
      if (width === 390 && kind === 'demo') await closeDemoDetails();
    }
  }
}, 120000);

native('full App: narrow Demo picker native focus clears fixed workspace navigation', async () => {
  const { id, pin } = await capturedDraft('demo', 'Narrow picker139', 'Selected screenshot139', 'maroon');
  const before = await pin();
  await browser('set', 'viewport', '1280', '800');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'picker139-desktop');
  const screenLine = (await browser('snapshot', '-i', '-s', '.demo-outline')).split('\n').find(line => line.includes('button "Screen '));
  const screenRef = screenLine?.match(/\bref=(\w+)/)?.[1];
  if (!screenRef) throw Error('Desktop captured Screen outline is unavailable');
  await browser('click', `@${screenRef}`);
  await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
  expect(await evaluate("document.querySelector('.demo-outline').getBoundingClientRect().width>0&&document.querySelector('.demo-outline-toggle').getBoundingClientRect().width===0")).toBe(true);
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-picker139-desktop.png`);
  for (const width of [390, 320]) {
    await browser('set', 'viewport', String(width), '844');
    // The previous Escape returns focus to this picker; leave it natively so
    // each width tests a fresh focus transition from an offscreen target.
    if (width === 320) await browser('press', 'Shift+Tab');
    await browser('scroll', 'up', '10000');
    const pickerLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Choose Chapter & Screen"'));
    const pickerRef = pickerLine?.match(/\bref=(\w+)/)?.[1];
    if (!pickerRef) throw Error('Narrow Chapter/Screen picker is unavailable');
    const beforeFocus = await evaluate(`(() => {
      const target = document.querySelector('.demo-outline-toggle');
      return { rect: target.getBoundingClientRect().toJSON(), viewport: innerHeight,
        navigation: document.querySelector('.workspace-compact-bottom').getBoundingClientRect().toJSON() };
    })()`);
    await Bun.write(`/tmp/${session}-picker139-${width}-before.json`, JSON.stringify(beforeFocus, null, 2));
    await browser('screenshot', `/tmp/${session}-picker139-${width}-before.png`);
    // Native focus must expose the whole control without a compensating wheel scroll.
    await browser('focus', `@${pickerRef}`);
    const focused = await evaluate(`(() => {
      const target = document.activeElement, rect = target.getBoundingClientRect();
      const navigation = document.querySelector('.workspace-compact-bottom').getBoundingClientRect();
      return { name: target.textContent.trim(), rect: rect.toJSON(), navigation: navigation.toJSON(),
        viewport: innerHeight, hit: document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.outerHTML.slice(0, 500) };
    })()`);
    await Bun.write(`/tmp/${session}-picker139-${width}-focused.json`, JSON.stringify(focused, null, 2));
    await browser('screenshot', `/tmp/${session}-picker139-${width}-focused.png`);
    expect(focused.name).toBe('Choose Chapter & Screen');
    expect(focused.rect.width > 0 && focused.rect.height >= 44 && focused.rect.top >= 0
      && focused.rect.bottom + 2 <= focused.navigation.top && focused.rect.right <= width).toBe(true);
    expect(await pin()).toEqual(before);
    await browser('press', 'Shift+Tab');
    expect(await evaluate("document.activeElement.textContent.trim()")).toBe('Screen actions');
    await browser('scroll', 'up', '10000');
    await browser('press', 'Tab');
    const tabbed = await evaluate(`(() => {
      const rect = document.activeElement.getBoundingClientRect();
      return { name: document.activeElement.textContent.trim(), rect: rect.toJSON(),
        navigationTop: document.querySelector('.workspace-compact-bottom').getBoundingClientRect().top };
    })()`);
    await Bun.write(`/tmp/${session}-picker139-${width}-tabbed.json`, JSON.stringify(tabbed, null, 2));
    await browser('screenshot', `/tmp/${session}-picker139-${width}-tabbed.png`);
    expect(tabbed.name).toBe('Choose Chapter & Screen');
    expect(tabbed.rect.top >= 0 && tabbed.rect.bottom + 2 <= tabbed.navigationTop).toBe(true);
    await browser('scroll', 'up', '10000');
    await browser('snapshot', '-i');
    try { await browser('find', 'role', 'button', 'click', '--name', 'Choose Chapter & Screen', '--exact'); }
    catch (error) {
      await browser('screenshot', `/tmp/${session}-picker139-${width}-pointer-failure.png`);
      throw error;
    }
    await browser('wait', '--fn', "document.querySelector('[role=dialog]')!==null");
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.textContent.trim()==='Choose Chapter & Screen'");
    const returned = await evaluate(`(() => {
      const rect = document.activeElement.getBoundingClientRect();
      return { rect: rect.toJSON(), navigationTop: document.querySelector('.workspace-compact-bottom').getBoundingClientRect().top };
    })()`);
    expect(returned.rect.top >= 0 && returned.rect.bottom + 2 <= returned.navigationTop).toBe(true);
    expect(await pin()).toEqual(before);
  }
}, 120000);

native('full App: narrow Demo details use a single inspector sheet while the selected screenshot stays in the stage', async () => {
  const instruction = 'Inspector screenshot140';
  const { id, pin } = await capturedDraft('demo', 'Demo inspector140', instruction, 'olive');
  const before = await pin();
  await browser('set', 'viewport', '1280', '800');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'inspector140-desktop');
  const line = (await browser('snapshot', '-i', '-s', '.demo-outline')).split('\n').find(line => line.includes('button "Screen '));
  const ref = line?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error('Captured Screen for inspector is unavailable');
  await browser('click', `@${ref}`);
  await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
  expect(await evaluate("!!document.querySelector('.demo-inspector input[id^=demo-label-screen]')&&!document.querySelector('[role=dialog]')")).toBe(true);
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-inspector140-desktop.png`);
  for (const width of [390, 320]) {
    await browser('set', 'viewport', String(width), '844');
    await browser('scroll', 'up', '10000');
    const detailsLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Edit details"'));
    const detailsRef = detailsLine?.match(/\bref=(\w+)/)?.[1];
    await browser('screenshot', `/tmp/${session}-inspector140-${width}-closed.png`);
    expect(detailsRef).toBeDefined();
    expect(await evaluate("Array.from(document.querySelectorAll('input[id^=demo-label-screen]')).every(field=>field.getBoundingClientRect().width===0)")).toBe(true);
    await browser('focus', `@${detailsRef}`); await browser('press', 'Enter');
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement?.closest('[role=dialog]')!==null");
    expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain('Screen details');
    expect(await evaluate("document.querySelectorAll('input[id^=demo-label-screen]').length")).toBe(1);
    expect(await evaluate("document.querySelector('.demo-screen-image img').naturalWidth")).toBe(80);
    await browser('screenshot', `/tmp/${session}-inspector140-${width}-screen.png`);
    expect(await pin()).toEqual(before);
    await click('Done editing');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'");
    expect(await evaluate("document.activeElement.textContent")).toBe(instruction);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1");
    await browser('press', 'Escape');
    await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'");
    expect(await pin()).toEqual(before);
    await browser('snapshot', '-i');
    await browser('find', 'role', 'button', 'click', '--name', `Guide 1: ${instruction}`, '--exact');
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1");
    expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain(`Guide: ${instruction}`);
    expect(await evaluate("document.querySelector('.demo-screen-image img').naturalWidth")).toBe(80);
    await browser('screenshot', `/tmp/${session}-inspector140-${width}-guide.png`);
    if (width === 390) {
      await browser('snapshot', '-i');
      await browser('find', 'role', 'radio', 'click', '--name', 'External URL', '--exact');
      await browser('wait', '--fn', "document.querySelector('#demo-destination-url')&&!document.querySelector('#demo-destination-url').disabled&&Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Cancel destination proposal'&&!button.disabled)");
      await browser('snapshot', '-i');
      await browser('find', 'role', 'textbox', 'fill', 'https://example.test/proposal140', '--name', 'External URL', '--exact');
      expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
      await click('Done editing');
      await browser('snapshot', '-i');
      await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
      await browser('wait', '--fn', "document.querySelector('[role=dialog] #demo-destination-url')!==null");
      expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
      await browser('set', 'viewport', '1280', '800');
      await browser('wait', '--fn', "!document.querySelector('[role=dialog]')");
      expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
      await browser('set', 'viewport', '390', '844');
      if (!await evaluate("!!document.querySelector('[role=dialog]')")) {
        await browser('snapshot', '-i');
        await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
      }
      await browser('wait', '--fn', "document.querySelector('[role=dialog] #demo-destination-url')!==null");
      expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe('https://example.test/proposal140');
      expect(await pin()).toEqual(before);
      await browser('screenshot', `/tmp/${session}-inspector140-retained-destination.png`);
      await click('Cancel destination proposal');
    }
    await closeDemoDetails();
    const saved = decodeDraft(new Uint8Array(before.draft[0].encoded_state));
    if (saved.kind !== 'demo') throw Error('Expected saved Demo for inspector selection');
    for (const [choice, expected] of [[`Chapter: ${saved.chapters[0]!.title}`, 'Chapter details'], ['Draft details', 'Draft details']]) {
      await click('Choose Chapter & Screen');
      await browser('snapshot', '-i', '-s', '[role=dialog]');
      await browser('find', 'role', 'button', 'click', '--name', choice!, '--exact');
      await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Done editing')");
      expect(await evaluate("document.querySelector('[role=dialog]').textContent")).toContain(expected!);
      await browser('screenshot', `/tmp/${session}-inspector140-${width}-${expected!.split(' ')[0].toLowerCase()}.png`);
      await closeDemoDetails();
      expect(await pin()).toEqual(before);
    }
    await click('Choose Chapter & Screen');
    const screenLine = (await browser('snapshot', '-i', '-s', '[role=dialog]')).split('\n').find(line => line.includes('button "Screen '));
    const screenRef = screenLine?.match(/\bref=(\w+)/)?.[1];
    if (!screenRef) throw Error('Screen restoration after inspector selection is unavailable');
    await browser('click', `@${screenRef}`);
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.querySelector('[role=dialog]').textContent.includes('Screen details')");
    await closeDemoDetails();
  }
}, 120000);

native('full App: retained Guide destination owner validates and cancels a literal proposal without saved writes', async () => {
  const instruction = 'Destination owner140';
  const { id, pin } = await capturedDraft('demo', 'Guide owner140', instruction, 'pink');
  const before = await pin(), proposal = '  not-a-url140  ';
  await browser('set', 'viewport', '1280', '800');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'destination-owner140');
  await browser('snapshot', '-i', '-s', '.demo-outline');
  await browser('find', 'role', 'button', 'click', '--name', `Guide: ${instruction}`, '--exact');
  await browser('snapshot', '-i');
  await browser('find', 'role', 'radio', 'click', '--name', 'External URL', '--exact');
  await browser('wait', '--fn', "document.querySelector('#demo-destination-url')!==null&&!document.querySelector('#demo-destination-url').disabled&&Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Cancel destination proposal'&&!button.disabled)");
  await browser('snapshot', '-i');
  await browser('find', 'role', 'textbox', 'fill', proposal, '--name', 'External URL', '--exact');
  await Bun.write(`/tmp/${session}-destination-owner140-filled.json`, JSON.stringify(await evaluate("({value:document.querySelector('#demo-destination-url').value,disabled:document.querySelector('#demo-destination-url').disabled,text:document.querySelector('.demo-guide-destination-fields').textContent})"), null, 2));
  expect(await evaluate("document.querySelector('#demo-destination-url').value")).toBe(proposal);
  expect(await evaluate("Array.from(document.querySelectorAll('button')).find(button=>button.textContent.trim()==='Preview Demo').disabled")).toBe(true);
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Apply destination'&&!button.disabled)");
  await click('Apply destination');
  await browser('wait', '--fn', "document.activeElement?.id==='demo-destination-url'&&document.querySelector('#demo-destination-error')!==null");
  expect(await evaluate("document.querySelector('#demo-destination-error').textContent")).toContain('absolute HTTPS URL');
  expect(await evaluate("document.activeElement.value")).toBe(proposal);
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-destination-owner140-invalid.png`);
  await click('Cancel destination proposal');
  await browser('wait', '--fn', "document.querySelector('#demo-destination-url')===null&&!Array.from(document.querySelectorAll('button')).find(button=>button.textContent.trim()==='Preview Demo').disabled");
  expect(await evaluate("document.querySelector('.demo-guide-destination-fields').textContent")).toContain('Finish');
  expect(await pin()).toEqual(before);
  await browser('screenshot', `/tmp/${session}-destination-owner140-cancelled.png`);
}, 120000);

async function openCapturedScreen(id: string, width = 390) {
  await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
  await open(`/projects/${projectId}?view=demos&contentId=${id}&contentEdit=1`);
  await waitText('All changes saved', 'authoring140-editor');
  if (width < 700) await click('Choose Chapter & Screen');
  const scope = width < 700 ? '[role=dialog]' : '.demo-outline';
  const line = (await browser('snapshot', '-i', '-s', scope)).split('\n').find(line => line.includes('button "Screen '));
  const ref = line?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error('Captured Screen for authoring is unavailable');
  await browser('click', `@${ref}`); await closeDemoDetails();
  await browser('wait', '--fn', "document.querySelector('.demo-screen-image img')?.naturalWidth===80");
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
  await click('Add Guide'); await click('Review Guide');
  await fill('Guide title (required)', 'Added Guide140');
  await fill('Accessible text (required)', 'Added accessible140');
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Add Guide'&&!button.disabled)");
  await click('Add Guide');
  try {
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement?.id.startsWith('demo-label-guide-')&&document.activeElement.id.endsWith('-title')&&document.activeElement.value==='Added Guide140'");
  } catch (error) {
    await captureNativeFailure(browser, evaluate, `/tmp/${session}-authoring140-created-focus-failure`);
    throw error;
  }
  const created = await pin(), createdDraft = decodeDraft(new Uint8Array(created.draft[0].encoded_state));
  if (createdDraft.kind !== 'demo') throw Error('Expected authored Demo');
  const screen = createdDraft.chapters[0]!.screens[0]!;
  expect(screen.overlays.map(overlay => overlay.title)).toEqual(['Existing Guide140', 'Added Guide140']);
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
  await browser('mouse', 'move', String(x), String(y)); await browser('mouse', 'down');
  await browser('mouse', 'move', String(x + 30), String(y + 20)); await browser('mouse', 'up');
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

native('full App: cropped Guide Publication Fix hands focus to the visible narrow position field without saved writes', async () => {
  // Seed a real valid saved crop whose retained target requires correction;
  // this proves Publication repair navigation, not the unbuilt Crop authoring UI.
  const { id, pin } = await capturedDraft('demo', 'Crop repair140', 'Outside crop140', 'silver', { x: .4, y: .4, width: .5, height: .5 });
  const before = await pin();
  const readiness = await fixture.request(`/api/contents/${id}/publication-review`, owner.client);
  expect(readiness.status).toBe(200);
  expect(readiness.data.readiness.issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'guide-outside-crop' })]));
  for (const width of [390, 320]) {
    await openCapturedScreen(id, width);
    await browser('scroll', 'up', '10000'); await click('Review & publish');
    await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Fix Guide position'&&!button.disabled)");
    await browser('snapshot', '-i');
    const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('button "Fix Guide position:'));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Actual cropped Guide publication issue is unavailable');
    await browser('click', `@${ref}`);
    await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement?.id==='demo-guide-x'");
    const focus = await evaluate("(()=>{const target=document.activeElement,rect=target.getBoundingClientRect(),inner=target.closest('.document-editor-inspector-fields').getBoundingClientRect();return {id:target.id,disabled:target.disabled,rect:rect.toJSON(),inner:inner.toJSON()}})()");
    expect(focus.disabled).toBe(false);
    expect(focus.rect.top >= focus.inner.top && focus.rect.bottom <= focus.inner.bottom && focus.rect.left >= 0 && focus.rect.right <= width).toBe(true);
    expect(await pin()).toEqual(before);
    await Bun.write(`/tmp/${session}-publication140-${width}-focus.json`, JSON.stringify(focus, null, 2));
    await browser('screenshot', `/tmp/${session}-publication140-${width}-fix.png`);
    await closeDemoDetails();
  }
}, 120000);

native('full App: rich Text note prose history and local Link proposal survive inspector width changes', async () => {
  const { id, pin } = await capturedDraft('demo', 'Rich inspector140', 'Rich Screen140', 'coral');
  const before = await pin();
  await openCapturedScreen(id);
  await click('Add Text note'); await click('Review Text note');
  await fill('Name (required)', 'Rich note140');
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>button.textContent.trim()==='Add Text note'&&!button.disabled)");
  await click('Add Text note');
  try { await browser('wait', '--fn', "document.querySelectorAll('[role=dialog]').length===1&&document.activeElement?.value==='Rich note140'"); }
  catch (error) { await captureNativeFailure(browser, evaluate, `/tmp/${session}-rich140-created-focus-failure`); throw error; }
  const created = await pin(), createdDraft = decodeDraft(new Uint8Array(created.draft[0].encoded_state));
  if (createdDraft.kind !== 'demo') throw Error('Expected Text note Demo');
  const note = createdDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.type === 'text');
  if (!note || note.type !== 'text') throw Error('Created Text note missing');
  expect(created.content[0].revision).toBe(before.content[0].revision + 1);
  expect(created.history).toHaveLength(before.history.length + 1); expect(created.audit).toHaveLength(before.audit.length + 1);
  await browser('snapshot', '-i');
  const bodyLine = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('textbox "Text note body"'));
  const bodyRef = bodyLine?.match(/\bref=(\w+)/)?.[1];
  if (!bodyRef) throw Error('Actual Text note rich body editor is unavailable');
  await browser('focus', `@${bodyRef}`); await browser('press', 'Control+b');
  await browser('type', `@${bodyRef}`, 'Literal rich prose140');
  await waitRevision(id, created.content[0].revision + 1);
  const edited = await pin(), editedDraft = decodeDraft(new Uint8Array(edited.draft[0].encoded_state));
  if (editedDraft.kind !== 'demo') throw Error('Expected rich Demo');
  const editedNote = editedDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id);
  if (!editedNote || editedNote.type !== 'text') throw Error('Expected saved rich note');
  expect(JSON.stringify(editedNote.body)).toContain('Literal rich prose140');
  expect(JSON.stringify(editedNote.body)).toContain('bold');
  await browser('press', 'Control+z'); await waitRevision(id, edited.content[0].revision + 1);
  const undone = await pin(), undoDraft = decodeDraft(new Uint8Array(undone.draft[0].encoded_state));
  if (undoDraft.kind !== 'demo') throw Error('Expected Undo Demo');
  expect(undoDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id)).toEqual(note);
  await browser('press', 'Control+Shift+z'); await waitRevision(id, undone.content[0].revision + 1);
  const redone = await pin(), redoDraft = decodeDraft(new Uint8Array(redone.draft[0].encoded_state));
  if (redoDraft.kind !== 'demo') throw Error('Expected Redo Demo');
  expect(redoDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id)).toEqual(editedNote);
  expect(redone.history).toHaveLength(before.history.length + 4); expect(redone.audit).toHaveLength(before.audit.length + 4);
  expect(redone.references).toHaveLength(before.references.length + 4);
  expect(redone.audit.filter((event: { operation: string }) => event.operation === 'content.draft.edited')).toHaveLength(3);
  expect(redone.history[0]).toEqual(before.history[0]); expect(redone.media).toEqual(before.media); expect(redone.original).toEqual(before.original);
  expect(redone.publications).toEqual(before.publications); expect(redone.links).toEqual(before.links); expect(redone.events).toEqual(before.events);
  await evaluate("window.richBody140=document.querySelector('[contenteditable=true]');true");
  await click('Link'); await fill('Link address', 'https://example.test/local-link140');
  for (const width of [1280, 320, 390]) {
    await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
    expect(await evaluate("document.querySelector('#document-body-link').value")).toBe('https://example.test/local-link140');
    expect(await evaluate("window.richBody140===document.querySelector('[contenteditable=true]')&&document.querySelectorAll('[contenteditable=true]').length===1")).toBe(true);
    expect(await evaluate("document.activeElement.closest('[role=dialog]')!==null")).toBe(true);
    expect(await pin()).toEqual(redone);
    await browser('wait', '--fn', "document.querySelector('#document-body-link')?.closest('[role=dialog]')&&!document.querySelector('#document-body-link').closest('[role=dialog]').hasAttribute('data-starting-style')");
    await browser('wait', '--fn', "document.querySelector('#document-body-link').closest('[role=dialog]').getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')");
    await Bun.write(`/tmp/${session}-rich140-link-${width}-layout.json`, JSON.stringify(await evaluate(inspectorLinkGeometry), null, 2));
    await browser('screenshot', `/tmp/${session}-rich140-link-${width}.png`);
  }
  await click('Cancel');
  await closeDemoDetails();
  await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
  await browser('wait', '--fn', "document.querySelector('[role=dialog] [contenteditable=true]')!==null");
  expect(await evaluate("document.querySelector('[contenteditable=true]').textContent")).toBe('Literal rich prose140');
  expect(await pin()).toEqual(redone);
  await browser('screenshot', `/tmp/${session}-rich140-reopened.png`);
  const linkedHref = 'https://example.test/applied140';
  async function focusBody() {
    const line = (await browser('snapshot', '-i')).split('\n').find(line => line.includes('textbox "Text note body"'));
    const ref = line?.match(/\bref=(\w+)/)?.[1];
    if (!ref) throw Error('Current rich Text note body is unavailable');
    await browser('focus', `@${ref}`);
  }
  await focusBody(); await browser('press', 'Control+a');
  await evaluate("window.linkApplyBody140=document.querySelector('[contenteditable=true]');true");
  await click('Link'); await fill('Link address', linkedHref);
  await browser('set', 'viewport', '1280', '800');
  expect(await evaluate("window.linkApplyBody140===document.querySelector('[contenteditable=true]')")).toBe(true);
  await browser('wait', '--fn', "Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Apply link'&&!button.disabled&&button.getBoundingClientRect().width>0&&!button.closest('[role=dialog]').hasAttribute('data-starting-style'))");
  await browser('wait', '--fn', "document.querySelector('#document-body-link').closest('[role=dialog]').getAnimations().every(animation=>!animation.pending&&animation.playState!=='running')");
  await browser('screenshot', `/tmp/${session}-rich140-before-apply.png`);
  await evaluate("document.addEventListener('pointerdown',e=>{window.linkPointer140={target:e.target.outerHTML,path:e.composedPath().filter(n=>n instanceof Element).map(n=>n.outerHTML.slice(0,300))};},{once:true,capture:true});document.addEventListener('click',e=>{window.linkClick140={target:e.target.outerHTML,path:e.composedPath().filter(n=>n instanceof Element).map(n=>n.outerHTML.slice(0,300)),text:document.body.innerText};},{once:true,capture:true});true");
  try { await click('Apply link'); } finally {
    await Bun.write(`/tmp/${session}-rich140-apply-events.json`, JSON.stringify(await evaluate('({pointer:window.linkPointer140,click:window.linkClick140})'), null, 2));
    await browser('screenshot', `/tmp/${session}-rich140-after-apply.png`);
  }
  await waitRevision(id, redone.content[0].revision + 1);
  const linked = await pin(), linkedDraft = decodeDraft(new Uint8Array(linked.draft[0].encoded_state));
  if (linkedDraft.kind !== 'demo') throw Error('Expected linked Demo');
  const linkedNote = linkedDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id);
  if (!linkedNote || linkedNote.type !== 'text') throw Error('Expected linked Text note');
  expect(JSON.stringify(linkedNote.body)).toContain(`"href":"${linkedHref}"`);
  expect(JSON.stringify(linkedNote.body)).toContain('Literal rich prose140');
  expect(JSON.stringify(linkedNote.body)).toContain('bold');
  expect(linked.history).toHaveLength(redone.history.length + 1); expect(linked.audit).toHaveLength(redone.audit.length + 1);
  await browser('screenshot', `/tmp/${session}-rich140-link-applied.png`);
  await focusBody(); await browser('press', 'Control+z'); await waitRevision(id, linked.content[0].revision + 1);
  const unlinked = await pin(), unlinkedDraft = decodeDraft(new Uint8Array(unlinked.draft[0].encoded_state));
  if (unlinkedDraft.kind !== 'demo') throw Error('Expected link Undo Demo');
  expect(unlinkedDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id)).toEqual(editedNote);
  await focusBody(); await browser('press', 'Control+Shift+z'); await waitRevision(id, unlinked.content[0].revision + 1);
  const relinked = await pin(), relinkedDraft = decodeDraft(new Uint8Array(relinked.draft[0].encoded_state));
  if (relinkedDraft.kind !== 'demo') throw Error('Expected link Redo Demo');
  expect(relinkedDraft.chapters[0]!.screens[0]!.overlays.find(overlay => overlay.id === note.id)).toEqual(linkedNote);
  expect(relinked.history).toHaveLength(before.history.length + 7); expect(relinked.audit).toHaveLength(before.audit.length + 7);
  expect(relinked.references).toHaveLength(before.references.length + 7);
  expect(relinked.history.slice(0, redone.history.length)).toEqual(redone.history);
  expect(relinked.media).toEqual(before.media); expect(relinked.original).toEqual(before.original);
  expect(relinked.publications).toEqual(before.publications); expect(relinked.links).toEqual(before.links);
  expect(relinked.visits).toEqual(before.visits); expect(relinked.events).toEqual(before.events);
  await browser('set', 'viewport', '390', '844');
  await closeDemoDetails();
  await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
  await click('Edit Text note position');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&Array.from(document.querySelectorAll('button')).some(button=>button.textContent.trim()==='Review position'&&!button.disabled&&button.getClientRects().length)");
  await browser('focus', '.demo-note-position-narrow button:last-child');
  expect(await evaluate("(()=>{const r=document.activeElement.getBoundingClientRect(),nav=document.querySelector('.workspace-compact-bottom').getBoundingClientRect();return document.activeElement.textContent.trim()==='Review position'&&r.top>=0&&r.bottom<=nav.top})()")).toBe(true);
  await browser('screenshot', `/tmp/${session}-rich140-position-panel.png`);
  await click('Cancel position');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'");
  expect(await pin()).toEqual(relinked);
  await browser('set', 'viewport', '320', '844');
  await browser('snapshot', '-i'); await browser('find', 'role', 'button', 'click', '--name', 'Edit details', '--exact');
  await click('Edit Text note position'); await browser('focus', '.demo-note-position-narrow button:last-child');
  await browser('screenshot', `/tmp/${session}-rich140-position-panel-320.png`);
  await click('Review position'); await browser('wait', '--text', 'Review Text note position');
  await click('Cancel position');
  await browser('wait', '--fn', "!document.querySelector('[role=dialog]')&&document.activeElement?.id==='demo-selected-heading'");
  const returned = await evaluate('document.activeElement.getBoundingClientRect().toJSON()');
  expect(returned.top >= 0 && returned.bottom <= 844).toBe(true);
  expect(await pin()).toEqual(relinked);
  await browser('screenshot', `/tmp/${session}-rich140-position-cancelled.png`);

}, 120000);
