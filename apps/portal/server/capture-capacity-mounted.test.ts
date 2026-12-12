import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
/// <reference path="../../extension/node_modules/@types/chrome/index.d.ts" />
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, readFile, lstat, statfs, readdir, open as openFile, unlink, readlink, rm, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { CaptureController } from '../../extension/src/capture-controller';
import { CaptureStorage, type CaptureStorageAdapter } from '../../extension/src/capture-storage';
import { CaptureError, type CaptureTransport } from '../../extension/src/capture-transport';
import type { CaptureScope, PendingCaptureAction, ServerCaptureReceipt } from '../../extension/src/capture-types';
import { buildCaptureDraft, decodeDraft, validateRecentContents } from '@ossie/shared';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import type { Session } from './core';
import { cleanupMediaFiles, mediaStorageConfig } from './media-storage';

// Real capture HTTP/SQL and production controller/controls under bounded ENOSPC.
// Synthetic local storage/message adapters are used; installed Chrome messaging,
// storage, permissions and pixel acquisition are excluded. PNG bytes are persisted
// through production CaptureStorage before their first submission.
const enabled = Bun.env.OSSIE_CAPTURE_CAPACITY_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const fullShell = Bun.env.OSSIE_CAPTURE_FULL_SHELL_ACCEPTANCE === '1';
const recentReads: Array<{ status: number; projectId: string }> = [];
const session = `ossie-capture-capacity154-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
let harness: string, controller: CaptureController, local: CaptureStorage;
let scope: CaptureScope, credential: string;
const transport: Array<{method:string;operation:string;status:number;data:any}>=[];

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Capacity154 ${args[0]}: ${err || out}`);
  return out;
}
async function evaluate(code: string) { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function click(name: string) {
  await browser('snapshot', '-i');
  await browser('find', 'role', 'button', 'click', '--name', name, '--exact');
}
async function request(path: string, body?: object) {
  const response = await fetch(server.url.origin + path, {
    method: body ? 'POST' : 'GET', headers: { cookie: owner.client.cookie,
      ...(body ? { origin: server.url.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  return { status: response.status, data: await response.json() };
}
async function open(path: string) {
  await browser('open', server.url.origin + '/__auth');
  await browser('open', server.url.origin + path);
}
beforeAll(async () => {
  if (!enabled) return;
  const target = new URL(Bun.env.DATABASE_URL ?? '');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search)
    throw Error('Use only the authorized local acceptance database.');
  await verifyMount();
  evidence = await mkdtemp('/tmp/ossie-capture-capacity154-evidence-');
  await Bun.write(join(evidence, 'mount-proof.json'), await readFile(join(Bun.env.OSSIE_CAPACITY_OUTER_ROOT!, 'mount-proof.json')));
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_capture_capacity154' });
  await fixture.setup();
  owner = await fixture.signup('capacity154-author'); org = await fixture.organization(owner.client, 'capacity154-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Capacity154 Project', slug: 'capacity154-project' })).data.project.id;
  let api: ReturnType<typeof createApi>;
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (['/__capture', '/popup.html', '/sidepanel.html'].includes(path)) return new Response(Bun.file(join(harness, 'dist/index.html')), { headers: { 'Content-Type': 'text/html' } });
    if (path === '/icons/ossie-48.png') return new Response(Bun.file(resolve('apps/extension/public/icons/ossie-48.png')));
    if (path.startsWith('/harness-assets/')) return new Response(Bun.file(join(harness, 'dist', path)));
    if (path === '/__broker' && req.method === 'POST') {
      const command = await req.json();
      try {
        if (!command || typeof command !== 'object' || Array.isArray(command) ||
          Object.keys(command).length !== 1 || !Object.hasOwn(command, 'action')) throw Error('Invalid synthetic broker envelope');
        const allowed = fullShell ? ['captureState', 'captureCheck', 'refresh', 'extensionRecentContents'] : ['captureState', 'captureCheck'];
        if (!allowed.includes(command.action)) throw Error('Unexpected synthetic broker command');
        let data: unknown;
        if (command.action === 'refresh') data = safeConnection();
        else if (command.action === 'extensionRecentContents') {
          // Real authenticated read; the same production response validator used by
          // the broker rejects wrong-scope or private/malformed response shapes.
          const raw = await extension(`/api/extension/projects/${project}/recent-contents`);
          data = validateRecentContents(raw, project);
          if (!data) throw Error('Invalid recent contents response');
        } else data = command.action === 'captureState' ? await controller.state() : await controller.check();
        return Response.json({ ok: true, data });
      } catch (error) { return Response.json({ ok: false, status: error instanceof CaptureError ? error.status : 0, error: error instanceof Error ? error.message : 'Capture failed' }); }
    }
    if (path === '/__auth') return new Response('Synthetic session installed.',
      { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/') || path === '/.well-known/ossie') {
      const response = await api(req);
      if (path === `/api/extension/projects/${project}/recent-contents`) recentReads.push({ status: response.status, projectId: project });
      const action = path.match(/\/capture-sessions\/[^/]+\/actions\/([^/?]+)$/);
      if (action) transport.push({ method: req.method, operation: action[1]!, status: response.status, data: await response.clone().json() });
      return response;
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  api = createApi(fixture.db, server.url.origin, { storageRoot: storage });
});
afterAll(async()=>{
  if(!enabled)return;
  try { if(browserStarted)await browser('close'); } finally {
    server?.stop(true); await fixture?.teardown();
    if (harness) await rm(harness, { recursive: true, force: true });
  }
  console.info('Closed capacity154 fixture',JSON.stringify({schema:fixture?.schema,storage,evidence,session}));
});

async function verifyMount() {
  storage = Bun.env.OSSIE_CAPACITY_MEDIA_ROOT ?? '';
  if (Bun.env.OSSIE_BROWSER_ACCEPTANCE !== '1' || !/^\/tmp\/ossie-capture-capacity154-runtime-[a-zA-Z0-9]{6}\/media$/.test(storage))
    throw Error('Capacity acceptance requires the reviewed owned namespace driver.');
  const info = await lstat(storage);
  if (!info.isDirectory() || info.isSymbolicLink() || (info.mode & 0o777) !== 0o700) throw Error('Expected private media directory.');
  for (const [name, parent] of [['user', Bun.env.OSSIE_CAPACITY_PARENT_USER_NS], ['mnt', Bun.env.OSSIE_CAPACITY_PARENT_MOUNT_NS]]) {
    if (!parent || await readlink(`/proc/self/ns/${name}`) === parent) throw Error('Expected distinct private namespaces.');
  }
  const row = (await readFile('/proc/self/mountinfo', 'utf8')).split('\n').find(line => line.split(' ')[4] === storage);
  if (!row?.includes(' - tmpfs ') || !['nosuid', 'nodev', 'noexec'].every(flag => row.includes(flag)) || /\b(shared|master):/.test(row))
    throw Error('Expected exact private tmpfs mount.');
  const fs = await statfs(storage);
  if (fs.type !== 0x01021994 || fs.bsize * fs.blocks !== 8388608) throw Error('Expected bounded 8MiB tmpfs.');
}
async function upload(operation: string, bytes: Uint8Array, filename: string) {
  const response = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${operation}?filename=${encodeURIComponent(filename)}`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: new Uint8Array(bytes)
  });
  return { status: response.status, data: await response.json() };
}
async function pin(id: string) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${id}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    contentAudit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
    project: (await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    operations: await fixture.db`SELECT * FROM media_upload_operations WHERE project_id=${project} ORDER BY operation_id`,
    projectAudit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${project} ORDER BY id`,
    sessions: await fixture.db`SELECT * FROM capture_sessions WHERE project_id=${project} ORDER BY id`,
    actions: await fixture.db`SELECT * FROM capture_actions WHERE project_id=${project} ORDER BY id`,
    captureOperations: await fixture.db`SELECT * FROM capture_action_operations WHERE project_id=${project} ORDER BY operation_id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${id}`,
    links: await fixture.db`SELECT * FROM document_links WHERE content_id=${id}`
  };
}
async function seed() {
  const bytes = await sharp({ create: { width: 240, height: 180, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const result = await upload(crypto.randomUUID(), bytes, 'protected154.png');
  expect(result.status).toBe(201);
  const asset = result.data.asset.id as string;
  const bootstrap = buildCaptureDraft('document', 'Protected Document154', 'Capacity conservation', [
    { assetId: asset, width: 240, height: 180, instruction: 'Protected Step154', altText: 'Protected original154', sourceUrl: null, click: { x: .3, y: .4 } }
  ]);
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, bootstrap, 'capture', [asset]));
  const id = created.content.id as string;
  const initial = await pin(id), canonical = decodeDraft(new Uint8Array(initial.draft[0].encoded_state));
  const published = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, {
    generation: 1, revision: initial.draft[0].revision, draftDigest: createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
  });
  expect(published.status).toBe(200);
  expect((await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, {
    publicationId: published.data.operation.publication.id, name: 'Protected154', slug: 'protected154', expiresAt: null
  })).status).toBe(200);
  return { id, asset, bytes, before: await pin(id) };
}
async function protectedBytes(asset: string, expected: Uint8Array) {
  for (const path of [`/api/projects/${project}/media/${asset}/original`,
    `/api/public/links/capacity154-organization/capacity154-project/protected154/media/${asset}/original`]) {
    const response = await fetch(server.url.origin + path, path.startsWith('/api/public/') ? {} : { headers: { cookie: owner.client.cookie } });
    expect(response.status).toBe(200);
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual(Array.from(expected));
  }
}
async function focusControl(name: string, phase = name.replaceAll(' ', '-'), refocus = true) {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`button \"${name}\"`))?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error(`Missing native ${name}: ${snapshot}`);
  if (refocus) await browser('focus', `@${ref}`);
  const state = await evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {name:b.getAttribute('aria-label')||b.textContent.trim(),disabled:b.disabled,height:r.height,width:r.width,visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===hit||b.contains(hit),target:hit?.outerHTML,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},pointerEvents:getComputedStyle(b).pointerEvents,toolbar:(()=>{const r=document.querySelector('.capture-toolbar')?.getBoundingClientRect();return r?{top:r.top,bottom:r.bottom,left:r.left,right:r.right}:null})(),scrollTop:document.querySelector('.extension-content')?.scrollTop,owner:(()=>{const o=document.querySelector('.extension-content'),r=o.getBoundingClientRect();return {scrollHeight:o.scrollHeight,clientHeight:o.clientHeight,maxScroll:o.scrollHeight-o.clientHeight,scrollPaddingBottom:getComputedStyle(o).scrollPaddingBottom,rect:{top:r.top,bottom:r.bottom},controlsHeight:document.querySelector('.capture-controls').getBoundingClientRect().height}})()}})()`);
  if (fullShell) await shellBounds(state.rect, phase);
  await Bun.write(join(evidence, `focus-${phase}.json`), JSON.stringify(state));
  if (!state.hit || !state.visible || state.rect.bottom > state.toolbar.top - 2) {
    await shot(`failure-${phase}`);
    await browser('press', 'Shift+Tab'); await browser('press', 'Tab');
    const after = await evaluate(`(()=>{const b=document.activeElement,r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2),t=document.querySelector('.capture-toolbar').getBoundingClientRect();return {name:b.textContent.trim(),rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},hit:b===hit||b.contains(hit),target:hit?.outerHTML,toolbar:{top:t.top,bottom:t.bottom,left:t.left,right:t.right},scrollTop:document.querySelector('.extension-content').scrollTop}})()`);
    await Bun.write(join(evidence, `native-tab-${phase}.json`), JSON.stringify({ before: state, after }, null, 2));
    await shot(`native-tab-${phase}`);
  }
  expect(state).toMatchObject({ name, disabled: false, visible: true, hit: true });
  expect(state.rect.bottom).toBeLessThanOrEqual(state.toolbar.top - 2);
  expect(state.height).toBeGreaterThanOrEqual(44); expect(state.width).toBeGreaterThanOrEqual(44);
  await Bun.write(join(evidence, `focus-${phase}.json`), JSON.stringify(state));
}
async function shellBounds(control: { top: number; bottom: number }, phase: string) {
  const bounds = await evaluate(`(()=>{
    const rect = selector => {
      const r = document.querySelector(selector).getBoundingClientRect();
      return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, height:r.height };
    };
    const change = document.querySelector('[aria-label="Change instance"], [aria-label="Sign out and change instance"]');
    const brand = document.querySelector('.extension-brand :is(img,svg)');
    return { header:rect('.extension-header'),
      content:rect('.extension-content'), width:innerWidth, height:innerHeight,
      scrollWidth:document.documentElement.scrollWidth, changeUnavailable:!change || change.disabled,
      iconReady:brand instanceof SVGElement ? brand.getBoundingClientRect().width > 0 : brand.complete && brand.naturalWidth > 0,
      sidepanel:document.documentElement.classList.contains('extension-sidepanel'),
      popup:document.documentElement.classList.contains('extension-action-popup') };
  })()`);
  await Bun.write(join(evidence, `shell-${phase}.json`), JSON.stringify(bounds, null, 2));
  expect(bounds.changeUnavailable).toBe(true);
  expect(bounds.iconReady).toBe(true);
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width);
  expect(bounds.header.top).toBeGreaterThanOrEqual(0);
  expect(bounds.header.right).toBeLessThanOrEqual(bounds.width);
  expect(bounds.content.bottom).toBeLessThanOrEqual(bounds.height);
  expect(bounds.content.right).toBeLessThanOrEqual(bounds.width);
  expect(control.top).toBeGreaterThanOrEqual(Math.max(bounds.header.bottom, bounds.content.top));
  expect(control.bottom).toBeLessThanOrEqual(bounds.content.bottom);
  expect(bounds.sidepanel || bounds.popup).toBe(true);
}
async function keyboard(name: string) { await focusControl(name); await browser('press', 'Enter'); }
async function shot(name: string) {
  await browser('snapshot', '-i');
  await browser('screenshot', join(evidence, `${name}.png`));
}
async function extension<T = any>(path: string, body?: unknown | FormData): Promise<T> {
  const response = await fetch(server.url.origin + path, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${credential}`,
      ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new CaptureError(data.error, response.status);
  return data;
}
async function prepareCapture(bytes: Uint8Array) {
  credential = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await request('/.well-known/ossie')).data.instance.id;
  expect((await request('/api/extension/authorizations', { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: createHash('sha256').update(credential).digest('hex') })).status).toBe(201);
  await extension('/api/extension/session/exchange', { instanceId, code, codeVerifier: verifier, credential });
  const createOperationId = crypto.randomUUID();
  const result = await extension<{captureSession: ServerCaptureReceipt}>(`/api/extension/projects/${project}/capture-sessions`, { operationId: createOperationId, kind: 'document' });
  scope = { instanceId, origin: server.url.origin, actorId: owner.userId, organizationId: org, projectId: project, kind: 'document',
    instanceLabel: 'Owned local154', organizationName: 'capacity154-organization', projectName: 'Capacity154 Project' };
  let stored: Record<string, unknown> = {};
  // This explicit local adapter models durable pending bytes, not installed Chrome storage.
  const adapter: CaptureStorageAdapter = {
    get: async () => structuredClone(stored), set: async value => { stored = { ...stored, ...structuredClone(value) }; },
    remove: async key => { delete stored[key]; }
  };
  local = new CaptureStorage(adapter);
  const pending: PendingCaptureAction = { operationId: crypto.randomUUID(), pngDataUrl: `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`,
    metadata: { instruction: 'Retained capture154', pageTitle: 'Synthetic acquired page154', sourceUrl: 'https://example.test/capture154',
      viewport: { width: 240, height: 180 }, click: { x: .3, y: .4 }, target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() } };
  await local.save({ version: 1, scope, createOperationId, serverReceipt: result.captureSession, localState: 'interrupted', pendingAction: pending,
    finish: null, saved: null, error: 'A retained screenshot needs its original outcome checked.' }, null);
  // Real Bearer HTTP under the frozen scope; no Chrome permission/acquisition adapter is called.
  const network = { json: async <T>(current: CaptureScope, path: string, body?: unknown | FormData): Promise<T> => {
    expect(current).toEqual(scope);
    expect((await request('/.well-known/ossie')).data.instance.id).toBe(scope.instanceId);
    return extension<T>(path, body);
  } } as CaptureTransport;
  controller = new CaptureController(local, network, async () => { throw Error('Acquisition is excluded.'); });
  expect((await local.read())?.pendingAction).toEqual(pending);
  expect(transport.filter(row => row.method === 'POST').length).toBe(0);
  await buildHarness();
  return { pending, receipt: result.captureSession };
}
function safeConnection() {
  return {
    instance: { id: scope.instanceId, origin: scope.origin, label: scope.instanceLabel, protocolMajor: 1, capture: true },
    user: { id: scope.actorId, name: 'capacity154-author', email: 'capacity154-author@example.test' },
    organization: { id: org, name: scope.organizationName, slug: 'capacity154-organization', role: 'admin', internalTheme: 'ossie-pop', internalFontPair: 'ossie-pop' },
    project: { id: project, organizationId: org, name: scope.projectName, slug: 'capacity154-project', role: 'owner' },
    sessionExpiresAt: '2099-01-01T00:00:00.000Z', pendingSignIn: false, exchangeUnknown: false, signoutUnknown: false
  };
}
async function buildHarness() {
  harness = await mkdtemp('/tmp/ossie-capture-capacity154-harness-');
  await symlink(resolve('apps/extension/node_modules'), join(harness, 'node_modules'));
  const repo = resolve('.');
  const connection = { instance: { id: scope.instanceId, origin: scope.origin }, user: { id: scope.actorId }, sessionExpiresAt: '2099-01-01T00:00:00.000Z' };
  const brokerAdapter = `window.chrome={runtime:{sendMessage:async message=>{const response=await fetch('/__broker',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});return response.json();}},extension:{getViews:()=>[window]}};`;
  // Full-shell mode uses the actual entry and its path/class selection. This
  // synthetic message/view adapter grants no installed permission or storage.
  await Bun.write(join(harness, 'fixture.tsx'), fullShell ? `${brokerAdapter}
await import('${repo}/apps/extension/src/main.tsx');` : `
import React from 'react';import {createRoot} from 'react-dom/client';
import {CaptureControls} from '${repo}/apps/extension/src/CaptureControls.tsx';
import '${repo}/packages/ui/src/styles/globals.css';import '${repo}/apps/extension/src/popup.css';import '${repo}/apps/extension/src/capture.css';
window.chrome={runtime:{sendMessage:async message=>{const response=await fetch('/__broker',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)});return response.json();}}};
createRoot(document.getElementById('root')).render(<main className="extension-content" style={{height:'100%'}}><CaptureControls connection={${JSON.stringify(connection)}} connectionDisabled={false} onBlocked={()=>{}} onHasRecord={()=>{}} onRefreshConnection={()=>{}}/></main>);
`);
  await Bun.write(join(harness, 'index.html'), '<!doctype html><html data-ossie-theme="ossie-pop"><body><div id="root"></div><script type="module" src="/fixture.tsx"></script></body></html>');
  await build({ configFile: false, root: harness, logLevel: 'warn', plugins: [react(), tailwindcss()],
    resolve: { alias: { react: resolve('apps/extension/node_modules/react'), 'react-dom': resolve('apps/extension/node_modules/react-dom') } },
    build: { target: 'esnext', outDir: join(harness, 'dist'), assetsDir: 'harness-assets' } });
}
native('real capture Check preserves pending pixels under ENOSPC and recovers the exact action once', async () => {
  await Bun.write(join(evidence, 'scope.json'), JSON.stringify({ slice: fullShell ? 155 : 154, fullShell, installedChrome: false, schemaPrefix: 'ossie_capture_capacity154' }));
  const s = await seed();
  const bytes = await sharp({ create: { width: 240, height: 180, channels: 4, background: '#098A76' } }).png().toBuffer();
  expect(createHash('sha256').update(bytes).digest('hex')).not.toBe(createHash('sha256').update(s.bytes).digest('hex'));
  const { pending, receipt } = await prepareCapture(bytes), before = await pin(s.id);
  const live = await readdir(storage), baselineFiles = new Map(await Promise.all(live.map(async key => [key, await readFile(join(storage, key))] as const)));
  const filler = join(storage, '.owned-filler154');
  try {
    const file = await openFile(filler, 'wx', 0o600); let written = 0, code = '';
    try {
      while (written <= 8388608) {
        try { written += (await file.write(Buffer.alloc(4096))).bytesWritten; }
        catch (error) { code = (error as NodeJS.ErrnoException).code ?? ''; if (code !== 'ENOSPC') throw error; break; }
      }
    } finally { await file.close(); }
    expect(code).toBe('ENOSPC'); expect(written).toBeLessThanOrEqual(8388608);
    const exhausted = await statfs(storage); expect(exhausted.bavail).toBe(0);
    await Bun.write(join(evidence, 'capacity.json'), JSON.stringify({ code, written, exhausted }, null, 2));
    await protectedBytes(s.asset, s.bytes);
    if (fullShell) {
      // Read-only CSS contract at a synthetic provisional viewport. This does
      // not claim installed Chrome's native popup bootstrap was exercised.
      await browser('set', 'viewport', '100', '100');
      await browser('open', server.url.origin + '/popup.html');
      await browser('wait', '--fn', "document.documentElement.classList.contains('extension-action-popup')");
      const bootstrap = await evaluate(`(()=>{const s=getComputedStyle(document.documentElement);return {width:s.width,minWidth:s.minWidth,height:s.height,viewport:[innerWidth,innerHeight]}})()`);
      await Bun.write(join(evidence, 'synthetic-bootstrap-css.json'), JSON.stringify(bootstrap));
      expect(bootstrap).toMatchObject({width:'380px',minWidth:'380px',height:'600px',viewport:[100,100]});
    }
    await browser('set', 'viewport', '380', '600'); await browser('open', server.url.origin + (fullShell ? '/popup.html' : '/__capture'));
    await browser('wait', '--fn', `!!document.querySelector('button[aria-label="Check capture status"]')`);
    expect(await evaluate(`!!document.querySelector('button[aria-label="Finish & review"]')`)).toBe(false);
    expect(await evaluate(`!!document.querySelector('button[aria-label="Resume capture"]')`)).toBe(false);
    await keyboard('Check capture status');
    await browser('wait', '--text', 'Ossie could not complete this request. Try again.');
    await browser('wait', '--fn', `!Array.from(document.querySelectorAll('button')).find(b=>b.getAttribute('aria-label')==='Check capture status')?.disabled`);
    expect(transport.map(row => [row.method, row.status])).toEqual([['GET', 200], ['POST', 503]]);
    expect(transport[0]?.data.action).toBeNull(); expect(transport[1]?.data).toEqual({ error: 'Ossie could not complete this request. Try again.' });
    expect(transport.every(row => row.operation === pending.operationId)).toBe(true);
    expect((await local.read())?.pendingAction).toEqual(pending); expect((await controller.state())?.status).toBe('interrupted');
    expect(await pin(s.id)).toEqual(before);
    expect(await evaluate("document.querySelector('.capture-counts').textContent")).toContain('0 confirmed actions');
    expect(await evaluate("document.querySelector('.capture-counts').textContent")).toContain('One action awaiting confirmation.');
    const reserved = await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`;
    expect(reserved.length).toBe(2);
    const keys = reserved.map((row: {storage_key: string}) => row.storage_key);
    expect(keys.every((key: string) => !live.includes(key))).toBe(true);
    const partial = (await readdir(storage)).filter(key => key !== '.owned-filler154' && !live.includes(key));
    expect(partial.length).toBeLessThanOrEqual(2); expect(partial.every(key => keys.includes(key))).toBe(true);
    await Bun.write(join(evidence, 'failed-reservations.json'), JSON.stringify({ reserved, partial }));
    const surfaces: Array<[string, number, number]> = fullShell
      ? [['popup', 380, 600], ['popup', 320, 568], ['sidepanel', 420, 800], ['sidepanel', 320, 844]]
      : [['slot', 380, 600], ['slot', 320, 568], ['slot', 320, 844]];
    let currentSurface = fullShell ? 'popup' : 'slot';
    for (const [surface, width, height] of surfaces) {
      if (surface !== currentSurface) {
        await browser('set', 'viewport', String(width), String(height));
        await browser('open', `${server.url.origin}/${surface}.html`);
        await browser('wait', '--fn', `!!document.querySelector('button[aria-label="Check capture status"]')`);
        // An interrupted capture keeps recovery primary; ready-state recent work
        // must not fetch or expose unrelated content while that workflow is open.
        expect(await evaluate(`!!document.querySelector('.extension-recents')`)).toBe(false);
        expect(recentReads).toEqual([]);
        currentSurface = surface;
      }
      await focusControl('Check capture status', `before-resize-${width}-${height}`);
      await browser('set', 'viewport', String(width), String(height));
      await browser('wait', '--fn', 'document.documentElement.scrollWidth<=innerWidth');
      // Resize must preserve the current focused control's clearance without
      // re-entering it. Native Tab is checked separately after that proof.
      await browser('wait', '--fn', `(()=>{const b=document.activeElement;if(b?.getAttribute('aria-label')!=='Check capture status')return false;const r=b.getBoundingClientRect(),t=document.querySelector('.capture-toolbar').getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.top>=0&&r.bottom<=Math.min(innerHeight,t.top-2)&&r.left>=0&&r.right<=innerWidth&&(b===hit||b.contains(hit))})()`);
      await focusControl('Check capture status', `retained-resize-${width}-${height}`, false);
      await browser('press', 'Shift+Tab'); await browser('press', 'Tab');
      await focusControl('Check capture status', `interrupted-${width}-${height}`, false);
      await shot(`interrupted-${width}-${height}`);
    }
    await unlink(filler); expect((await statfs(storage)).bavail).toBeGreaterThan(0);
    await keyboard('Check capture status');
    await browser('wait', '--fn', `document.querySelector('.capture-counts')?.textContent.includes('1 confirmed action')&&!document.querySelector('.capture-counts')?.textContent.includes('awaiting confirmation')`);
    expect(transport.map(row => [row.method, row.status])).toEqual([['GET', 200], ['POST', 503], ['GET', 200], ['POST', 201]]);
    expect(transport.every(row => row.operation === pending.operationId)).toBe(true);
    expect((await local.read())?.pendingAction).toBeNull();
    expect(await controller.state()).toMatchObject({ status: 'paused', pending: false, session: { state: 'paused', confirmedCount: 1 } });
    expect(await evaluate("document.querySelector('.capture-counts').textContent")).toContain('1 confirmed action');
    expect(await evaluate("document.querySelector('.capture-counts').textContent")).not.toContain('awaiting confirmation');
    const after = await pin(s.id);
    for (const key of ['content','draft','history','contentAudit','operations','publications','links'] as const) expect(after[key]).toEqual(before[key]);
    expect(after.project.revision).toBe(before.project.revision + 2);
    expect({ ...after.project, revision: before.project.revision, updated_at: before.project.updated_at }).toEqual(before.project);
    expect(after.sessions.length).toBe(1); expect(after.sessions[0]).toMatchObject({ id: receipt.id, state: 'paused', revision: receipt.revision + 2, confirmed_count: 1 });
    expect(after.actions.length).toBe(1); expect(after.captureOperations.length).toBe(1); expect(after.media.length).toBe(before.media.length + 1);
    expect(after.references.length).toBe(before.references.length + 1);
    for (const row of before.references) expect(after.references.find((item: {asset_id: string;reference_id: string}) => item.asset_id === row.asset_id && item.reference_id === row.reference_id)).toEqual(row);
    for (const row of before.media) expect(after.media.find((item: {id: string}) => item.id === row.id)).toEqual(row);
    const audit = after.projectAudit.filter((row: {id: string}) => !before.projectAudit.some((old: {id: string}) => old.id === row.id));
    expect(audit.map((row: {operation: string}) => row.operation).sort()).toEqual(['capture.action.saved','capture.session.paused','media.captured']);
    expect(audit.every((row: {actor_id: string}) => row.actor_id === owner.userId)).toBe(true);
    for (const row of before.projectAudit) expect(after.projectAudit.find((item: {id: string}) => item.id === row.id)).toEqual(row);
    const action = after.actions[0], added = after.media.find((item: {id: string}) => item.id === action.asset_id)!;
    expect(action).toMatchObject({ session_id: receipt.id, project_id: project, sequence: 1, instruction: pending.metadata.instruction,
      page_title: pending.metadata.pageTitle, source_url: pending.metadata.sourceUrl, viewport_width: 240, viewport_height: 180, click_x: .3, click_y: .4,
      target_tag: pending.metadata.target.tag, target_role: pending.metadata.target.role });
    expect(new Date(action.captured_at).toISOString()).toBe(pending.metadata.capturedAt);
    expect(after.captureOperations[0]).toMatchObject({ actor_id: owner.userId, operation_id: pending.operationId, action_id: action.id });
    expect(after.references.find((row: {asset_id: string}) => row.asset_id === added.id)).toMatchObject({ reference_kind: 'capture', reference_id: receipt.id });
    expect(added.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(Array.from(await readFile(join(storage, added.original_key)))).toEqual(Array.from(bytes));
    expect(await sharp(await readFile(join(storage, added.thumbnail_key))).metadata()).toMatchObject({ format: 'webp', width: 240, height: 180 });
    expect(await fixture.db`SELECT storage_key FROM media_file_cleanup ORDER BY storage_key`).toEqual(reserved);
    expect(await cleanupMediaFiles(fixture.db, mediaStorageConfig({ storageRoot: storage }))).toEqual({ removed: 2, failed: 0 });
    expect((await fixture.db`SELECT * FROM media_file_cleanup`).length).toBe(0);
    await protectedBytes(s.asset, s.bytes);
    for (const [key, original] of baselineFiles) expect(Array.from(await readFile(join(storage, key)))).toEqual(Array.from(original));
    expect((await readdir(storage)).sort()).toEqual([...live, added.original_key, added.thumbnail_key].sort());
    await shot('confirmed-320-844');
    const requestsBefore = transport.length; await controller.check();
    expect(transport.length).toBe(requestsBefore);
    const form = new FormData(); form.set('metadata', JSON.stringify(pending.metadata)); form.set('screenshot', new File([new Uint8Array(bytes)], 'capture.png', { type: 'image/png' }));
    const replay = await extension<{action:{id:string};recovered:boolean}>(`/api/extension/capture-sessions/${receipt.id}/actions/${pending.operationId}`, form);
    expect(replay.action.id).toBe(action.id); expect(replay.recovered).toBe(true);
    expect(transport.at(-1)).toMatchObject({ method: 'POST', operation: pending.operationId, status: 200 });
    expect(await pin(s.id)).toEqual(after); expect((await fixture.db`SELECT * FROM media_file_cleanup`).length).toBe(0);
    await Bun.write(join(evidence, 'transport.json'), JSON.stringify(transport, null, 2));
    await Bun.write(join(evidence, 'final-accounting.json'), JSON.stringify({ operation: pending.operationId, action: action.id, asset: added.id,
      projectRevisionDelta: 2, captureRevisionDelta: 2, audits: audit.map((row: {operation: string}) => row.operation), removedReservations: 2 }, null, 2));
  } catch (error) {
    if (browserStarted) {
      await shot('terminal-failure').catch(() => {});
      await Bun.write(join(evidence, 'terminal-failure.json'), JSON.stringify({
        message: error instanceof Error ? error.message : String(error),
        geometry: await evaluate(`({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,classes:document.documentElement.className,focus:document.activeElement?.outerHTML})`).catch(() => null),
        recentReads
      }, null, 2));
    }
    throw error;
  } finally { await unlink(filler).catch(error => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }); }
}, 180_000);
