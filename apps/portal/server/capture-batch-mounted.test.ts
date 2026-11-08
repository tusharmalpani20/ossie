import { afterAll, beforeAll, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import sharp from 'sharp';
import * as Y from 'yjs';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { decodeDraft, type Draft } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
import { createCollaboration } from './collaboration';
import { authenticatedMutation, type Session } from './core';
import { startCaptureInTransaction } from './capture-start';
import { createApi } from './api';

// Explicit native acceptance: build the portal, then run with
// OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/capture-batch-mounted.test.ts
// Requires agent-browser/Chromium and a disposable local PostgreSQL schema.
const browserAcceptance = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const nativeTest = browserAcceptance ? test : test.skip;

let root: string, fixture: ReturnType<typeof createHttpFixture>;
let mount: { receipt: unknown; actorId: string; cookie: string; full?: boolean } | null = null;
let browserBundle: string;
let stylePath: string;
let service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
async function openService() {
  let api: ReturnType<typeof createApi>;
  // Reserve the real browser origin before constructing its authenticated service.
  const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args),
    message: (...args: any[]) => (service.adapter.websocket.message as any)(...args),
    close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket,
    fetch(req, listener) {
      const path = new URL(req.url).pathname;
      if (path === '/mount') return new Response('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/mount.css"></head><body style="padding:24px"><main id="root"></main><script type="module" src="/mount.js"></script></body></html>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': mount!.cookie } });
      if (path === '/mount.css') return Response.redirect(`/assets/${stylePath.split('/').at(-1)}`, 302);
      if (/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(resolve('apps/portal/dist', path.slice(1))));
      if (/^\/brand\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(resolve('apps/portal/public', path.slice(1))));
      if (path === '/mount.js') return new Response(browserBundle, { headers: { 'Content-Type': 'text/javascript' } });
      if (path === '/mount/bootstrap') return Response.json({ receipt: mount!.receipt, actorId: mount!.actorId, full: mount!.full });
      return path.startsWith('/api/collaboration/')
        ? service.adapter.handleUpgrade(req, listener) : api(req);
    } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: root });
  api = createApi(fixture.db, server.url.origin, { storageRoot: root }, service);
}
beforeAll(async () => {
  if (!browserAcceptance) return;
  root = await mkdtemp('/tmp/ossie-capture-mounted-088-');
  fixture = createHttpFixture({ storageRoot: root }, { schemaPrefix: 'ossie_capture_mount' });
  await fixture.setup(); await buildHarness(); await openService();
});
afterAll(async () => {
  if (!browserAcceptance) return;
  try { await service?.close(); }
  finally {
    server?.stop(true);
    try { await fixture?.teardown(); }
    finally { if (root) await rm(root, { recursive: true, force: true }); }
  }
  console.info('Closed capture room fixture:', JSON.stringify({ schema: fixture?.schema, storageRoot: root }));
});
async function waitFor(check: () => boolean, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) { if (check()) return; await Bun.sleep(10); }
  throw new Error(`Timed out: ${label}`);
}
function connect(client: Client, id: string) {
  let disposing = false, prematureCloses = 0;
  const closed = () => { if (!disposing) prematureCloses++; };
  class AuthSocket extends Socket {
    constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: server.url.origin } }); }
  }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace('http:', 'ws:')}/api/collaboration/${id}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false, onClose: closed });
  const doc = new Y.Doc(), notices: { payload: unknown; unitCount: number }[] = [];
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: '', flushDelay: false, onClose: closed,
    onStateless({ payload }) { notices.push({ payload: JSON.parse(payload), unitCount: units(canonical(doc)).length }); } });
  provider.attach();
  return { doc, provider, notices, prematureCloses: () => prematureCloses, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, 'authenticated room sync'); },
    async close() {
      disposing = true;
      console.info('Intentional capture test provider disposal:', JSON.stringify({ contentId: id, clientId: doc.clientID }));
      provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20);
    } };
}
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
async function extension(path: string, credential: string, body?: object) {
  const response = await fetch(`${fixture.origin}/api/extension${path}`, { method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function upload(sessionId: string, credential: string, count: number) {
  const actions: { actionId: string; instruction: string; altText: string }[] = [];
  for (let index = 0; index < count; index++) {
    const bytes = await sharp({ create: { width: 32 + index, height: 24 + index, channels: 4, background: index ? 'orange' : 'purple' } }).png().toBuffer();
    const form = new FormData();
    form.set('screenshot', new File([bytes], 'synthetic.png', { type: 'image/png' }));
    form.set('metadata', JSON.stringify({ instruction: `Synthetic step ${index + 1}`, pageTitle: 'Synthetic page',
      sourceUrl: 'https://example.test/workflow', viewport: { width: 800, height: 600 }, click: { x: .25, y: .75 },
      target: { tag: 'button', role: 'button' }, capturedAt: new Date().toISOString() }));
    const response = await fetch(`${fixture.origin}/api/extension/capture-sessions/${sessionId}/actions/${crypto.randomUUID()}`,
      { method: 'POST', headers: { Authorization: `Bearer ${credential}` }, body: form });
    expect(response.status).toBe(201);
    const saved = await response.json();
    actions.push({ actionId: saved.action.id, instruction: `Reviewed step ${index + 1}`, altText: `Screenshot ${index + 1}` });
  }
  const current = await extension(`/capture-sessions/${sessionId}`, credential);
  expect(current.status).toBe(200);
  return { revision: current.data.captureSession.revision as number, actions };
}
async function auth(userId: string, kind: 'portal' | 'extension') {
  return (await fixture.db`SELECT s.id::text,s.user_id::text,s.active_organization_id::text,u.name,u.email
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind=${kind}`)[0] as Session;
}
async function setup(kind: 'document' | 'demo', suffix: string) {
  const label = `capture-room-${kind}-${suffix}`, actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const peer = await fixture.signup(`${label}-peer`);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${org},${peer.userId},'member')`;
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const credential = randomBytes(32).toString('base64url'), verifier = randomBytes(32).toString('base64url'), code = randomBytes(32).toString('base64url');
  const instanceId = (await fixture.request('/.well-known/ossie')).data.instance.id as string;
  expect((await fixture.request('/api/extension/authorizations', actor.client, { instanceId, operationId: crypto.randomUUID(), code,
    codeChallenge: createHash('sha256').update(verifier).digest('base64url'), credentialDigest: digest(credential) })).status).toBe(201);
  expect((await extension('/session/exchange', credential, { instanceId, code, codeVerifier: verifier, credential })).status).toBe(201);
  const original = await extension(`/projects/${projectId}/capture-sessions`, credential, { operationId: crypto.randomUUID(), kind });
  expect(original.status).toBe(201); const originalId = original.data.captureSession.id as string;
  const originalActions = await upload(originalId, credential, 1);
  const created = await extension(`/capture-sessions/${originalId}/finish`, credential, { operationId: crypto.randomUUID(), ...originalActions,
    destination: { type: 'new', kind }, title: `Original ${kind}`, summary: 'Retained original summary' });
  expect(created.status).toBe(201); const id = created.data.content.id as string;
  const detail = await fixture.request(`/api/contents/${id}`, actor.client); expect(detail.status).toBe(200);
  const draft = detail.data.draft as Draft;
  const destination = draft.kind === 'document'
    ? { type: 'existing' as const, kind: 'document' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { sectionId: draft.sections[0]!.id, previousBlockId: draft.sections[0]!.blocks[0]!.id, nextBlockId: null } }
    : { type: 'existing' as const, kind: 'demo' as const, contentId: id, expectedGeneration: 1, expectedRevision: 1,
      placement: { chapterId: draft.chapters[0]!.id, previousScreenId: draft.chapters[0]!.screens[0]!.id, nextScreenId: null } };
  const extensionAuth = await auth(actor.userId, 'extension'), portalAuth = await auth(actor.userId, 'portal');
  // Existing Start is deliberately tested at its prepared production command, while HTTP admission remains gated.
  const started = await authenticatedMutation(fixture.db, extensionAuth, tx => startCaptureInTransaction(tx, extensionAuth,
    { projectId, instanceId, origin: fixture.origin }, { operationId: crypto.randomUUID(), destination }, new AbortController().signal));
  const sessionId = started.captureSession.id as string, actions = await upload(sessionId, credential, 2);
  const proposal = { operationId: crypto.randomUUID(), ...actions, destination };
  return { actor, peer, id, projectId, draft, extensionAuth, portalAuth, proposal, scope: { sessionId, instanceId, origin: fixture.origin } };
}
function canonical(doc: Y.Doc) { return decodeDraft(Y.encodeStateAsUpdate(doc)); }
function units(draft: Draft) { return draft.kind === 'document' ? draft.sections.flatMap(section => section.blocks)
  : draft.chapters.flatMap(chapter => chapter.screens); }
const browserSession = `ossie-mounted-${crypto.randomUUID().slice(0, 8)}`;
async function browser(...args: string[]) {
  const process = Bun.spawn(['agent-browser', '--session', browserSession, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [stdout, stderr, code] = await Promise.all([new Response(process.stdout).text(), new Response(process.stderr).text(), process.exited]);
  if (code) throw new Error(`Mounted browser command failed: ${args[0]}: ${stderr || stdout}`);
  return stdout;
}
async function evaluate(code: string) {
  const output = await browser('eval', '-b', Buffer.from(code).toString('base64'));
  return JSON.parse(output);
}
async function mountedWait(code: string, label: string) {
  try { await browser('wait', '--fn', code); }
  catch { throw new Error(`Mounted editor did not reach ${label}: ${await evaluate('window.mountState')}`); }
}
async function buildHarness() {
  const entry = `${root}/mounted.ts`, repo = resolve('.');
  await Bun.write(entry, `
import React, { useState } from '${repo}/apps/portal/node_modules/react/index.js';
import { createRoot } from '${repo}/apps/portal/node_modules/react-dom/client.js';
import { useDraftCollaboration } from '${repo}/apps/portal/src/useDraftCollaboration.ts';
import { DraftEditor } from '${repo}/apps/portal/src/DraftEditor.tsx';
const bootstrap = await (await fetch('/mount/bootstrap')).json();
const nativeFetch = window.fetch.bind(window);
window.mountNetwork = { holdSource: false, releaseSource: null, loseInverse: false, loseSource: false, posts: 0, gets: 0 };
window.fetch = async (input, init) => {
  const path = String(input), response = await nativeFetch(input, init);
  if (path.includes('/capture-batches/') && window.mountNetwork.loseSource && response.ok) {
    window.mountNetwork.loseSource = false;
    throw new TypeError('Synthetic source read response loss');
  }
  if (path.includes('/capture-batches/') && window.mountNetwork.holdSource) {
    await new Promise(resolve => { window.mountNetwork.releaseSource = resolve; });
  }
  if (path.includes('/capture-batch-operations/')) {
    if (init?.method === 'POST') {
      window.mountNetwork.posts++;
      if (window.mountNetwork.loseInverse && response.ok) {
        window.mountNetwork.loseInverse = false;
        throw new TypeError('Synthetic response loss after commit');
      }
    } else window.mountNetwork.gets++;
  }
  return response;
};
function Harness() {
  const [actorId, setActorId] = useState(bootstrap.actorId);
  const room = useDraftCollaboration(bootstrap.receipt, () => { window.mountDenied = true; }, actorId);
  window.mountRoom = room;
  window.mountActor = setActorId;
  const draft = room.draft;
  const count = draft ? (draft.kind === 'document' ? draft.sections.flatMap(s => s.blocks).length : draft.chapters.flatMap(c => c.screens).length) : 0;
  window.mountState = { connected: room.connected, synced: room.synced, ready: room.sourceReady, count,
    undo: room.undo, redo: room.redo, summary: draft?.summary, historyBusy: room.historyBusy,
    captureBatch: room.captureBatch, captureBatchSource: room.captureBatchSource, error: room.error, stale: room.stale };
  return React.createElement('main', null,
    React.createElement('h1', null, 'Mounted capture history acceptance'),
    React.createElement('p', null, count + ' units'),
    ...[['Undo', () => void room.runHistory('undo')], ['Redo', () => void room.runHistory('redo')],
      ['Check exact batch result', () => void room.checkCaptureBatch()], ['Check batch source', () => void room.checkCaptureBatchSource()]]
      .map(([label, onClick]) => React.createElement('button', { key: label, onClick }, label)),
    React.createElement('pre', null, JSON.stringify(window.mountState)));

}
createRoot(document.getElementById('root')).render(bootstrap.full ? React.createElement(DraftEditor, { receipt: bootstrap.receipt, actorUserId: bootstrap.actorId,
  onBack: () => {}, onAccessLost: () => { window.mountDenied = true; } }) : React.createElement(Harness));
`);
  const result = await Bun.build({ entrypoints: [entry], target: 'browser', define: { 'process.env.NODE_ENV': '"development"' } });
  if (!result.success) throw new AggregateError(result.logs, 'Mounted React harness build failed');
  browserBundle = await result.outputs.find(output => output.path.endsWith('.js'))!.text();
  stylePath = [...new Bun.Glob('apps/portal/dist/assets/index-*.css').scanSync('.')][0]!;
  if (!stylePath) throw new Error('Build the portal before running mounted editor acceptance.');
}

for (const kind of ['document', 'demo'] as const) nativeTest(`${kind}: mounted React collaboration reserves capture chronology and recovers one unknown inverse`, async () => {
  const s = await setup(kind, 'mounted');
  mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data,
    actorId: s.actor.userId, cookie: s.actor.client.cookie };
  const peer = connect(s.peer.client, s.id);
  try {
    await peer.ready();
    await browser('open', `${server.url.origin}/mount`);
    await mountedWait('window.mountState?.ready && window.mountState.count === 1', 'initial live room');
    await evaluate('window.mountNetwork.holdSource = true; true');
    const finished = await service.finishExistingCapture(s.extensionAuth, s.scope, s.proposal, new AbortController().signal);
    await mountedWait('window.mountState.count === 3 && window.mountState.undo === 1 && window.mountNetwork.releaseSource !== null', 'synchronous reserved batch');
    expect((await evaluate('window.mountState')).captureBatchSource.pending).toBe(true);
    expect(await evaluate(`window.mountRoom.edit({ type: 'draft', field: 'summary' }, 'Native after batch')`)).toBe(true);
    await mountedWait('window.mountState.undo === 2 && window.mountState.summary === "Native after batch"', 'native edit while source pending');
    await evaluate('window.mountNetwork.holdSource = false; window.mountNetwork.releaseSource(); true');
    await mountedWait('!window.mountState.captureBatchSource.pending && !window.mountState.captureBatchSource.error', 'filled batch source');
    expect((await evaluate('window.mountState')).summary).toBe('Native after batch');
    await browser('find', 'role', 'button', 'click', '--name', 'Undo', '--exact');
    await mountedWait(`window.mountState.summary === ${JSON.stringify(s.draft.summary)} && window.mountState.undo === 1`, 'native Undo before batch');
    await evaluate('window.mountNetwork.loseInverse = true; true');
    await browser('find', 'role', 'button', 'click', '--name', 'Undo', '--exact');
    await mountedWait('window.mountState.captureBatch.unknown && window.mountState.historyBusy && window.mountState.count === 1', 'unknown committed batch Undo');
    expect(await evaluate(`window.mountRoom.edit({ type: 'draft', field: 'summary' }, 'Must stay locked')`)).toBe(false);
    expect((await evaluate('window.mountNetwork')).posts).toBe(1);
    await browser('find', 'role', 'button', 'click', '--name', 'Check exact batch result', '--exact');
    await mountedWait('!window.mountState.historyBusy && !window.mountState.captureBatch.unknown && window.mountState.redo === 2', 'exact receipt recovery');
    expect((await evaluate('window.mountNetwork')).posts).toBe(1);
    expect((await evaluate('window.mountNetwork')).gets).toBe(1);
    await browser('find', 'role', 'button', 'click', '--name', 'Redo', '--exact');
    await mountedWait('window.mountState.count === 3 && window.mountState.redo === 1 && !window.mountState.historyBusy', 'one batch Redo');
    await browser('find', 'role', 'button', 'click', '--name', 'Redo', '--exact');
    await mountedWait('window.mountState.summary === "Native after batch" && window.mountState.redo === 0', 'following native Redo');
    await waitFor(() => units(canonical(peer.doc)).length === 3 && canonical(peer.doc).summary === 'Native after batch', 'real peer receives mounted changes');
    expect(units(canonical(peer.doc)).slice(1).map(unit => unit.id)).toEqual(finished.batchSource.insertedIds);
    const durable = (await fixture.db`SELECT d.encoded_state FROM content_drafts d WHERE d.content_id=${s.id}`)[0];
    expect(decodeDraft(new Uint8Array(durable.encoded_state))).toEqual(canonical(peer.doc));
    expect((await fixture.db`SELECT operation_id FROM capture_batch_operations WHERE content_id=${s.id}`).length).toBe(2);
    expect((await evaluate('window.mountNetwork')).posts).toBe(2);
    expect(peer.prematureCloses()).toBe(0);
    // This changes the actor prop with the original cookie still present: a hook
    // disposal/lifecycle regression, not evidence of an authenticated account switch.
    // Switching actor identity must retire the old actor's private in-memory chronology.
    await evaluate(`window.mountActor(${JSON.stringify(s.peer.userId)}); true`);
    await mountedWait('window.mountState.ready && window.mountState.undo === 0 && window.mountState.redo === 0', 'actor scoped remount');
    expect((await evaluate('window.mountState')).count).toBe(3);
  } finally {
    try { await browser('close'); }
    finally { await peer.close(); mount = null; }
  }
}, 60000);

const evidencePrefix = `/tmp/${browserSession}`;
function buttonPredicate(name: string) {
  return `Array.from(document.querySelectorAll('button')).find(button => (button.getAttribute('aria-label') || button.textContent.trim()) === ${JSON.stringify(name)})`;
}
async function captureWidths(kind: string, phase: string) {
  for (const [width, height, label] of [[1280, 800, 'desktop'], [390, 844, 'narrow']] as const) {
    await browser('set', 'viewport', String(width), String(height));
    await browser('screenshot', `${evidencePrefix}-${kind}-${phase}-${label}.png`, '--full');
    expect(await evaluate('document.documentElement.scrollWidth <= window.innerWidth')).toBe(true);
  }
  await browser('set', 'viewport', '1280', '800');
}
for (const kind of ['document', 'demo'] as const) nativeTest(`${kind}: actual DraftEditor source check and unknown batch history controls work at desktop and narrow widths`, async () => {
  const s = await setup(kind, 'full-editor');
  mount = { receipt: (await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data,
    actorId: s.actor.userId, cookie: s.actor.client.cookie, full: true };
  const peer = connect(s.peer.client, s.id);
  try {
    await peer.ready();
    await browser('open', `${server.url.origin}/mount`);
    await browser('set', 'viewport', '1280', '800');
    await browser('wait', '--text', 'All changes saved');
    await evaluate('window.mountNetwork.loseSource = true; true');
    const finished = await service.finishExistingCapture(s.extensionAuth, s.scope, s.proposal, new AbortController().signal);
    await browser('wait', '--text', 'Check capture Undo availability');
    await captureWidths(kind, 'source-check');
    expect(await evaluate(`document.querySelectorAll('.draft-label-field input,.draft-label-field textarea').length > 0 && Array.from(document.querySelectorAll('.draft-label-field input,.draft-label-field textarea')).every(field => !field.disabled)`)).toBe(true);
    await browser('find', 'role', 'button', 'click', '--name', 'Check capture Undo availability', '--exact');
    await browser('wait', '--fn', `!(${buttonPredicate('Check capture Undo availability')})`);
    const title = `${kind === 'document' ? 'Step' : 'Screen'} 2: Reviewed step 1`;
    await browser('find', 'role', 'button', 'click', '--name', 'Contents', '--exact');
    await browser('find', 'role', 'button', 'click', '--name', title, '--exact');
    const selectedId=finished.batchSource.insertedIds[0];
    await browser('wait', '--fn', kind==='document'
      ? `document.querySelector('[data-document-block-id="${selectedId}"]')?.getAttribute('data-canvas-selected')==='true'`
      : `document.querySelector('#demo-selected-heading')?.textContent.includes('Reviewed step 1')`);
    await captureWidths(kind, 'selected-capture');
    await evaluate('window.mountNetwork.loseInverse = true; true');
    await browser('find', 'role', 'button', 'click', '--name', 'Undo', '--exact');
    await browser('wait', '--text', 'Check capture history status');
    if (kind === 'document') await browser('wait', '--text', 'Capture history awaiting confirmation');
    await waitFor(() => units(canonical(peer.doc)).length === 1, 'actual editor batch Undo reaches peer');
    await captureWidths(kind, 'unknown-undo');
    expect(await evaluate(`(${buttonPredicate('Undo')})?.disabled`)).toBe(true);
    expect(await evaluate(`(${buttonPredicate('Redo')})?.disabled`)).toBe(true);
    expect(await evaluate(`document.querySelectorAll('.draft-label-field input,.draft-label-field textarea').length > 0 && Array.from(document.querySelectorAll('.draft-label-field input,.draft-label-field textarea')).every(field => field.disabled)`)).toBe(true);
    // The removed unit cannot retain a live canvas selection while recovery is locked.
    expect(await evaluate(`!document.querySelector('[data-document-block-id="${selectedId}"]')&& !document.querySelector('#demo-selected-heading')?.textContent.includes('Reviewed step 1')`)).toBe(true);
    expect((await evaluate('window.mountNetwork')).posts).toBe(1);
    await browser('find', 'role', 'button', 'click', '--name', 'Check capture history status', '--exact');
    await browser('wait', '--fn', `!(${buttonPredicate('Check capture history status')}) && !(${buttonPredicate('Redo')})?.disabled`);
    expect((await evaluate('window.mountNetwork')).posts).toBe(1);
    expect((await evaluate('window.mountNetwork')).gets).toBe(1);
    await browser('find', 'role', 'button', 'click', '--name', 'Contents', '--exact');
    const repaired=await evaluate(`(()=>{const selected=document.querySelector('.document-contents-dialog button[aria-current="true"]');return selected?{name:selected.getAttribute('aria-label')||selected.textContent.trim(),visible:selected.getBoundingClientRect().height>0}:null})()`);
    expect(repaired).not.toBeNull();expect(repaired.visible).toBe(true);expect(repaired.name).not.toContain('Reviewed step 1');
    await browser('press','Escape');
    await browser('find', 'role', 'button', 'click', '--name', 'Redo', '--exact');
    await waitFor(() => units(canonical(peer.doc)).length === 3, 'actual editor restores both captured units');
    await browser('wait', '--text', 'All changes saved');
    await captureWidths(kind, 'recovered-redo');
    const durable = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0];
    expect(decodeDraft(new Uint8Array(durable.encoded_state))).toEqual(canonical(peer.doc));
    expect(units(canonical(peer.doc)).slice(1).map(unit => unit.id)).toEqual(finished.batchSource.insertedIds);
    expect((await fixture.db`SELECT operation_id FROM capture_batch_operations WHERE content_id=${s.id}`).length).toBe(2);
    expect(peer.prematureCloses()).toBe(0);
    console.info('Actual mounted editor screenshots:', JSON.stringify({ kind, prefix: evidencePrefix }));
  } finally {
    try { await browser('close'); }
    finally { await peer.close(); mount = null; }
  }
}, 90000);
