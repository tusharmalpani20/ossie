import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppearancePresetId } from '@ossie/shared';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { runFreshSourceProcess } from './fresh-source-process';
import { ProjectCreationDeliveryFixture, type ProjectCreationDeliveryRecord } from './project-creation-delivery-fixture';
import { observeBrowserZoomProfile, retireBrowserZoomProfile, setBrowserPageZoom, measureBrowserZoom, type BrowserProcessIdentity } from './browser-zoom-fixture';

// Actual built App and authenticated HTTP/SQL. Only delivery holds/refusals are
// controlled; no successful authority or collection payload is fabricated.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const themes: AppearancePresetId[] = ['midnight-signal', 'atelier', 'quiet-current', 'confetti', 'citrus-field', 'ossie-pop'];
const widths: Record<AppearancePresetId, number> = { 'midnight-signal': 1, atelier: 1, 'quiet-current': 1, confetti: 2, 'citrus-field': 2, 'ossie-pop': 2 };
const session = `ossie-collection168-${crypto.randomUUID().slice(0, 8)}`;
const zoomSession = `ossie-zoom175-app-${crypto.randomUUID().slice(0, 8)}`;
let activeSession = session;
let fixture: ReturnType<typeof createHttpFixture>, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, emptyOwner: typeof owner;
let org: string, emptyOrg: string, project: string, emptyProject: string, storage: string, evidence: string;
let cookie = '', browserStarted = false, zoomProfile: string | null = null, zoomProfileRetired = false;
let delivery: { path: string; mode: 'hold' | 'fail'; hits: number; release: () => void; waiting: Promise<void> } | null = null;
const projectCreationDelivery = new ProjectCreationDeliveryFixture();
const lifecycleWrites: { path: string; status: number; body: any; data: any }[] = [];
const collectionReadListeners = new Set<() => void>();
const collectionReads: { query: string; total: number; names: string[] }[] = [];
const operations: { id: string; organization: string; changed: boolean; auditId: string | null; revision: number }[] = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', activeSession, ...args], cwd: process.cwd(),
    env: { PATH: Bun.env.PATH! }, deadlineMs: 30_000, maxBytes: 2 * 1024 * 1024 });
  if (result.exit) throw Error(`Collection168 ${args.join(' ')}: ${result.stderr || result.stdout}`);
  return result.stdout;
}
async function evaluate(code: string): Promise<any> { return JSON.parse(await browser('eval', '-b', Buffer.from(code).toString('base64'))); }
async function wait(code: string) { await browser('wait', '--fn', code); }
async function click(name: string) { await browser('find', 'role', 'button', 'click', '--name', name, '--exact'); }
async function request(actor: typeof owner, path: string, body?: object) {
  const response = await fetch(server.url.origin + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10_000),
    headers: { cookie: actor.client.cookie, ...(body ? { origin: server.url.origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function appearance(actor: typeof owner, organization: string, preset: AppearancePresetId) {
  const current = await request(actor, `/api/organizations/${organization}/appearance`); expect(current.status).toBe(200);
  const choice = (value: { preset: string; fontPair: string }) => ({ preset: value.preset, fontPair: value.fontPair });
  const id = crypto.randomUUID();
  const saved = await request(actor, `/api/organizations/${organization}/appearance-operations/${id}`, {
    expectedRevision: current.data.revision, internal: { preset, fontPair: preset }, publication: choice(current.data.publication) });
  expect(saved.status).toBe(200);
  const receipt = saved.data.receipt, changed = current.data.internal.preset !== preset || current.data.internal.fontPair !== preset;
  expect(receipt.changed).toBe(changed); expect(receipt.revision).toBe(current.data.revision + Number(changed));
  expect(receipt.actor.id).toBe(actor.userId); expect(receipt.publication).toEqual(current.data.publication);
  const operation={ id, organization, changed, auditId: receipt.auditId, revision: receipt.revision };
  operations.push(operation);return operation;
}
async function open(actor: typeof owner, path: string, width: number) {
  cookie = actor.client.cookie;
  await browser('set', 'viewport', String(width), width === 1280 ? '800' : '844');
  await browser('open', server.url.origin + '/__auth'); await browser('open', server.url.origin + path);
}
async function fonts(preset: AppearancePresetId) {
  await wait(`document.documentElement.getAttribute('data-ossie-theme')===${JSON.stringify(preset)}`);
  await evaluate('document.fonts.ready.then(()=>true)');
  const pair = appearanceFontPairs[preset];
  expect(await evaluate(`document.fonts.status==='loaded'&&document.fonts.check(${JSON.stringify(`16px "${pair.display.family}"`)})&&document.fonts.check(${JSON.stringify(`16px "${pair.body.family}"`)})`)).toBe(true);
}
async function capture(preset: AppearancePresetId, width: number, state: string, selectors: string[]) {
  await fonts(preset);
  const measured = await evaluate(`(() => {const selectors=${JSON.stringify(selectors)};return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,token:getComputedStyle(document.documentElement).getPropertyValue('--border-width').trim(),items:selectors.flatMap(selector=>Array.from(document.querySelectorAll(selector)).filter(node=>node.getBoundingClientRect().width>0).map(node=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node);return {selector,borders:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth],rect:r.toJSON(),padding:s.padding,shadow:s.boxShadow}}))};})()`);
  await Bun.write(join(evidence, `${preset}-${width}-${state}.json`), JSON.stringify(measured, null, 2));
  await browser('screenshot', join(evidence, `${preset}-${width}-${state}.png`), '--full');
  // The independent preset table is the oracle, not the implementation token.
  expect(measured.width).toBe(width); expect(measured.overflow).toBe(false);
  expect(measured.token).toBe(`${widths[preset]}px`); expect(measured.items.length).toBeGreaterThan(0);
  for (const selector of selectors) expect(measured.items.some((item: any) => item.selector === selector)).toBe(true);
}
async function reachable(name: string, label: string, keyboardScroll = false) {
  const snapshot = await browser('snapshot', '-i');
  const line = snapshot.split('\n').find(row => row.includes(`- button ${JSON.stringify(name)} [`));
  const ref = line?.match(/ref=(e\d+)/)?.[1];
  if (!ref) throw Error(`Visible native button unavailable: ${name}`);
  await browser('focus', `@${ref}`);
  const measure = () => evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom'),f=footer?.getBoundingClientRect();return {name:b.getAttribute('aria-label')||b.textContent.trim(),rect:r.toJSON(),height:innerHeight,scrollY,footer:!b.closest('[role=dialog],.workspace-compact-bottom')&&f?.height>0?f.top:innerHeight,dialog:!!b.closest('[role=dialog]'),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===b};})()`);
  let value = await measure();
  if (keyboardScroll) {
    await Bun.write(join(evidence, `${label}-before-keyboard-scroll.json`), JSON.stringify(value, null, 2));
    // Actual zoom may leave a fractional nearest-focus clip. Expose it with
    // ordinary keyboard scrolling; preserve the same whole-target oracle.
    for (let attempt = 0; value.rect.top < 0 && attempt < 4; attempt++) {
      expect(value.name).toBe(name); const previousScroll = value.scrollY;
      await browser('press', 'ArrowUp');
      await wait(`scrollY<${previousScroll}&&(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())===${JSON.stringify(name)}`);
      value = await measure();
    }
  }
  await Bun.write(join(evidence, `${label}-focus.json`), JSON.stringify(value, null, 2));
  expect(value.name).toBe(name); expect(value.rect.width).toBeGreaterThanOrEqual(44); expect(value.rect.height).toBeGreaterThanOrEqual(44);
  expect(value.rect.top).toBeGreaterThanOrEqual(0); expect(value.rect.bottom).toBeLessThanOrEqual(Math.min(value.height, value.footer)); expect(value.hit).toBe(true);
}
async function focusFilter(name: string) {
  const snapshot = await browser('snapshot', '-i');
  const line = snapshot.split('\n').find(row => row.includes(`- combobox ${JSON.stringify(name)} [`));
  const ref = line?.match(/ref=(e\d+)/)?.[1];
  if (!ref) throw Error(`Native Project filter unavailable: ${name}`);
  await browser('focus', `@${ref}`);
}
async function filterGeometry(preset: AppearancePresetId, width: number, state: string, expected: Record<string, string>) {
  await fonts(preset);
  const measured = await evaluate(`(() => {
    const footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();
    return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,
      display:getComputedStyle(document.querySelector('.project-search-controls')).display,
      tracks:getComputedStyle(document.querySelector('.project-search-controls')).gridTemplateColumns,
      items:Array.from(document.querySelectorAll('.project-search-controls [role=combobox]')).map(button=>{
        const value=button.querySelector('[data-slot=select-value]'),r=button.getBoundingClientRect(),v=value.getBoundingClientRect();
        return {name:button.getAttribute('aria-labelledby')&&document.getElementById(button.getAttribute('aria-labelledby')).textContent,
          text:value.textContent,client:value.clientWidth,scroll:value.scrollWidth,rect:r.toJSON(),valueRect:v.toJSON(),
          focused:document.activeElement===button,footer:footer?.height>0?footer.top:innerHeight,
          hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[role=combobox]')===button};})};})()`);
  // Save the actual clipping diagnostic before the independent full-label oracle.
  await Bun.write(join(evidence, `${preset}-${width}-filters-${state}.json`), JSON.stringify(measured, null, 2));
  await browser('screenshot', join(evidence, `${preset}-${width}-filters-${state}.png`), '--full');
  expect(measured.width).toBe(width); expect(measured.overflow).toBe(false);
  for (const [name, text] of Object.entries(expected)) {
    const item = measured.items.find((row: any) => row.name === name);
    expect(item).toBeDefined(); expect(item.text).toBe(text); expect(item.scroll).toBeLessThanOrEqual(item.client);
    expect(item.rect.width).toBeGreaterThanOrEqual(44); expect(item.rect.height).toBeGreaterThanOrEqual(44);
    expect(item.valueRect.left).toBeGreaterThanOrEqual(item.rect.left); expect(item.valueRect.right).toBeLessThanOrEqual(item.rect.right);
    if (item.focused) {
      expect(item.rect.top).toBeGreaterThanOrEqual(0); expect(item.rect.bottom).toBeLessThanOrEqual(item.footer); expect(item.hit).toBe(true);
    }
  }
  return measured;
}
async function chooseFilter(name: string, index: number, queryKey: string, value: string, total: number) {
  const before = collectionReads.length;
  const confirmed = () => collectionReads.slice(before).find(read => new URLSearchParams(read.query).get(queryKey) === value);
  await focusFilter(name); await browser('press', 'Space');
  await wait(`document.activeElement?.getAttribute('role')==='option'&&document.activeElement.getBoundingClientRect().height>0`);
  await browser('press', 'Home');
  for (let i = 0; i < index; i++) await browser('press', 'ArrowDown');
  await browser('press', 'Enter');
  // A same-count Sort result must come from the new real GET, not retained rows.
  const read = await new Promise<(typeof collectionReads)[number]>((resolve, reject) => {
    const timer = setTimeout(() => { collectionReadListeners.delete(check); reject(Error('Project filter GET did not settle')); }, 10_000);
    const check = () => { const result = confirmed(); if (result) { clearTimeout(timer); collectionReadListeners.delete(check); resolve(result); } };
    collectionReadListeners.add(check); check();
  });
  await wait(`new URL(location.href).searchParams.get(${JSON.stringify(queryKey)})===${JSON.stringify(value)}&&document.querySelector('.collection-result-status')?.textContent===${JSON.stringify(`${total} matching ${queryKey === 'status' && value === 'deleted' ? 'deleted ' : ''}Project${total === 1 ? '' : 's'} · ${total} on this page`)}`);
  await wait(`document.activeElement?.getAttribute('aria-labelledby')===${JSON.stringify(`project-${queryKey}-label`)}&&document.activeElement.getAttribute('aria-expanded')==='false'`);
  expect(new URLSearchParams(read.query).get(queryKey)).toBe(value); expect(read.total).toBe(total);
  expect(read.names.length).toBe(total);
}
async function phoneFilters(preset: AppearancePresetId, width: number) {
  await open(owner, '/?tab=projects', width); await wait(`document.querySelectorAll('.project-row').length===2&&!document.querySelector('.collection-skeleton')`);
  await focusFilter('Status');
  await filterGeometry(preset, width, 'active', { Status: 'Active Projects', 'Direct project role': 'Any role', Sort: 'Recently updated' });
  await browser('press', 'Space'); await wait(`!!document.querySelector('[role=option]')`); await browser('press', 'Escape');
  await wait(`document.activeElement?.getAttribute('aria-expanded')==='false'&&document.activeElement?.getAttribute('aria-labelledby')==='project-status-label'`);
  await chooseFilter('Status', 1, 'status', 'deleted', 0);
  await filterGeometry(preset, width, 'deleted', { Status: 'Deleted Projects' });
  await chooseFilter('Status', 0, 'status', 'active', 2);
  await chooseFilter('Direct project role', 1, 'role', 'owner', 2);
  await filterGeometry(preset, width, 'owned', { 'Direct project role': 'Owned by me' });
  await chooseFilter('Direct project role', 2, 'role', 'project_admin', 0);
  await chooseFilter('Direct project role', 3, 'role', 'member', 0);
  await filterGeometry(preset, width, 'shared', { 'Direct project role': 'Project Member', Sort: 'Recently updated' });
  await chooseFilter('Direct project role', 0, 'role', 'all', 2);
  await chooseFilter('Sort', 1, 'sort', 'name', 2);
  expect(collectionReads.at(-1)!.names).toEqual(['Other168 Project', 'Saved168 Project']);
  await chooseFilter('Sort', 0, 'sort', 'updated', 2);
  await filterGeometry(preset, width, 'restored', { Status: 'Active Projects', 'Direct project role': 'Any role', Sort: 'Recently updated' });
  await open(owner, '/?tab=home', width); await wait(`!!document.querySelector('.project-row')`);
  await chooseFilter('Direct project role', 3, 'role', 'member', 0);
  await filterGeometry(preset, width, 'embedded', { 'Direct project role': 'Project Member', Sort: 'Recently updated' });
  expect(await evaluate(`!!document.querySelector('#project-status-label')`)).toBe(false);
  await chooseFilter('Direct project role', 0, 'role', 'all', 2);
}
async function readyProject() {
  await wait(`document.querySelector('.project-overview-panel')?.getAttribute('aria-busy')==='false'&&!!document.querySelector('.project-overview-actions button')`);
}
async function projectOverview(preset: AppearancePresetId, width: number) {
  await readyProject();
  await capture(preset, width, 'project-overview-populated', ['.project-overview-card', '.project-overview-totals>div']);
  expect(await evaluate(`document.querySelector('.project-overview-totals dd')?.textContent`)).toBe('1');
  await reachable('Refresh overview', `${preset}-${width}-project-refresh`);
  await click('Refresh overview'); await readyProject();
  // This fixture's saved Document is unpublished; the overview now lists
  // published guides only. Continue to the exact saved content through its library.
  await browser('wait', '--text', 'No published guides yet');
  expect(await evaluate("document.querySelectorAll('.project-overview-published-list li').length")).toBe(0);
  await reachable('Documents', `${preset}-${width}-document-library`); await click('Documents');
  await wait(`!!document.querySelector('.content-library')`);
  await browser('focus', '.content-row');
  const savedDocument=await evaluate(`(() => {const button=document.activeElement,r=button.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return {title:button.querySelector('strong')?.textContent,rect:r.toJSON(),limit:footer?.height?footer.top:innerHeight,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===button};})()`);
  await Bun.write(join(evidence,`${preset}-${width}-saved-document-focus.json`),JSON.stringify(savedDocument));
  expect(savedDocument.title).toBe('Saved168 Document');
  expect(savedDocument.rect.width).toBeGreaterThanOrEqual(44);expect(savedDocument.rect.height).toBeGreaterThanOrEqual(44);
  expect(savedDocument.rect.top>=0&&savedDocument.rect.bottom<=savedDocument.limit&&savedDocument.rect.left>=0&&savedDocument.rect.right<=width&&savedDocument.hit).toBe(true);
  await evaluate("window.savedContentClick=null;document.addEventListener('click',event=>{const button=event.target.closest('button');window.savedContentClick={trusted:event.isTrusted,name:button?.getAttribute('aria-label')||button?.textContent};},{once:true,capture:true});true");
  await browser('click','.content-row');
  expect(await evaluate("window.savedContentClick?.trusted&&window.savedContentClick.name.includes('Saved168 Document')")).toBe(true);
  await wait(`!!document.querySelector('.content-draft')&&document.querySelector('.content-draft h1')?.textContent==='Saved168 Document'`);
  expect(await evaluate(`new URL(location.href).searchParams.get('view')`)).toBe('documents');
  await click('Back to Documents'); await wait(`!document.querySelector('.content-draft')&&!!document.querySelector('.content-library')`);
  await click('Overview'); await readyProject();
  if(width<1050)await click('More Project navigation');
  await reachable('Media Library', `${preset}-${width}-project-resource`); await click('Media Library');
  await wait(`!!document.querySelector('.media-library')`);
  expect(await evaluate(`new URL(location.href).searchParams.get('view')`)).toBe('media');
  await click('Overview'); await readyProject();
  if(width<1050)await click('More Project navigation');
  await click('Back to Projects'); await wait(`!!document.querySelector('.project-row')`);
  await click('Other168 Project'); await readyProject();
  await browser('wait', '--text', 'No published guides yet');
  await capture(preset, width, 'project-overview-empty', ['.project-overview-card', '.project-overview-totals>div']);
  expect(await evaluate(`Array.from(document.querySelectorAll('.project-overview-totals dd')).map(node=>node.textContent)`)).toEqual(['0','0','0','0']);
  expect(await evaluate(`location.pathname`)).toBe(`/projects/${emptyProject}`);
  if(width<1050)await click('More Project navigation');
  await click('Back to Projects');await wait(`!!document.querySelector('.project-row')`);
}
async function projectDeliveryStates(preset: AppearancePresetId, width: number) {
  const path = `/api/projects/${project}/overview`;
  const held = control(path, 'hold');
  try {
    await open(owner, `/projects/${project}`, width);
    await wait(`document.querySelector('.project-overview-panel')?.getAttribute('aria-busy')==='true'&&!!document.querySelector('.project-overview-card')`);
    await capture(preset, width, 'project-overview-loading', ['.project-overview-card', '.project-overview-totals>div']);
    expect(held.hits).toBe(1);
    expect(await evaluate(`!!document.querySelector('.project-overview-published-list')`)).toBe(false);
  } finally { held.release(); delivery = null; }
  await readyProject();
  const failed = control(path, 'fail');
  try {
    await open(owner, `/projects/${project}`, width); await browser('wait', '--text', "We couldn't get the latest overview");
    await capture(preset, width, 'project-overview-failed', ['.project-overview-state']);
    expect(failed.hits).toBe(1);
    expect(await evaluate(`!!document.querySelector('.project-overview-totals')||!!document.querySelector('.project-overview-published-list')`)).toBe(false);
    delivery = null;
    await reachable('Retry loading', `${preset}-${width}-project-retry`); await click('Retry loading'); await readyProject();
    expect(await evaluate(`document.querySelector('.project-overview-totals dd')?.textContent`)).toBe('1');
  } finally { failed.release(); delivery = null; }
}
async function pin() {
  return {
    projects: await fixture.db`SELECT * FROM projects ORDER BY id`, contents: await fixture.db`SELECT * FROM contents ORDER BY id`, drafts: await fixture.db`SELECT * FROM content_drafts ORDER BY content_id`,
    history: await fixture.db`SELECT * FROM content_history ORDER BY id`, members: await fixture.db`SELECT * FROM organization_memberships ORDER BY id`, projectMembers: await fixture.db`SELECT * FROM project_memberships ORDER BY id`,
    media: await fixture.db`SELECT * FROM media_assets ORDER BY id`, references: await fixture.db`SELECT * FROM media_references ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications ORDER BY id`, links: await fixture.db`SELECT * FROM document_links ORDER BY id`, visits: await fixture.db`SELECT * FROM document_link_visits ORDER BY id`, events: await fixture.db`SELECT * FROM document_link_events ORDER BY id`,
    audits: await fixture.db`SELECT * FROM audit_events WHERE operation<>'organization.appearance.changed' ORDER BY id`,
  };
}
function control(path: string, mode: 'hold' | 'fail') {
  delivery?.release(); let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  delivery = { path, mode, hits: 0, waiting, release };
  return delivery;
}
beforeAll(async () => {
  if (!enabled) return;
  const target = new URL(Bun.env.DATABASE_URL ?? 'http://missing');
  if (target.hostname !== '127.0.0.1' || !isDedicatedTestDatabasePort(target.port) || !isDedicatedTestDatabasePath(target.pathname) || target.search || target.hash) throw Error('Use only the authorized local acceptance database.');
  storage = await mkdtemp('/tmp/ossie-collection168-storage-'); evidence = await mkdtemp('/tmp/ossie-collection168-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_collection168' }); await fixture.setup();
  owner = await fixture.signup('collection168-author'); org = await fixture.organization(owner.client, 'collection168-organization');
  for (const [name, slug] of [['Saved168 Project', 'saved168-project'], ['Other168 Project', 'other168-project']]) {
    const created = await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name, slug }); expect(created.status).toBe(201);
    if (!project) project = created.data.project.id; else emptyProject = created.data.project.id;
  }
  const created = await fixture.request(`/api/projects/${project}/contents`, owner.client, { operationId: crypto.randomUUID(), kind: 'document', title: 'Saved168 Document', summary: 'Synthetic saved collection content' });
  expect(created.status).toBe(201);
  emptyOwner = await fixture.signup('collection168-empty'); emptyOrg = await fixture.organization(emptyOwner.client, 'collection168-empty-organization');
  let api: ReturnType<typeof createApi>;
  const websocket = { open: (...args: any[]) => (service.adapter.websocket.open as any)(...args), message: (...args: any[]) => (service.adapter.websocket.message as any)(...args), close: (...args: any[]) => (service.adapter.websocket.close as any)(...args) };
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, websocket, async fetch(req, listener) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic acceptance session installed.', { headers: { 'Set-Cookie': `${cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/collaboration/')) return service.adapter.handleUpgrade(req, listener);
    if (path.startsWith('/api/')) {
      const submitted = req.method === 'POST' && /^\/api\/projects\/[^/]+\/(delete|restore)$/.test(path) ? await req.clone().json() : null;
      const creationBody = projectCreationDelivery.matches(req) && req.method === 'POST' ? await req.clone().json() : null;
      const response = await api(req), held = delivery;
      if (submitted) lifecycleWrites.push({ path, status: response.status, body: submitted, data: await response.clone().json() });
      if (req.method === 'GET' && path === `/api/organizations/${org}/projects` && response.status === 200) {
        const data = await response.clone().json();
        collectionReads.push({ query: new URL(req.url).search, total: data.total, names: data.items.map((item: { name: string }) => item.name) });
        for (const notify of collectionReadListeners) notify();
      }
      if (held && req.method === 'GET' && path === held.path) {
        held.hits++; expect(response.status).toBe(200);
        if (held.mode === 'fail') return Response.json({ error: 'Controlled collection delivery unavailable.' }, { status: 503 });
        // The actual authorized response is withheld, never substituted with data.
        await Promise.race([held.waiting, new Promise<void>(resolve => { if (req.signal.aborted) resolve(); else req.signal.addEventListener('abort', () => resolve(), { once: true }); })]);
      }
      return projectCreationDelivery.deliver(req, response, creationBody);
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: storage }); api = createApi(fixture.db, server.url.origin, { storageRoot: storage }, service);
});
afterAll(async () => {
  if (!enabled) return;
  delivery?.release(); delivery = null; projectCreationDelivery.release();
  try { if (browserStarted) await browser('close'); if (zoomProfile) await profileRetired(zoomProfile); } finally {
    try { await service?.close(); } finally { server?.stop(true); try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); if (zoomProfile && zoomProfileRetired) await rm(zoomProfile, { recursive: true, force: true }); } }
  }
  console.info(JSON.stringify({ schema: fixture?.schema, storage, evidence, session: activeSession, closed: true }));
});

native('empty Projects actions have accessible custom icons', async () => {
  for (const width of [1280, 320]) {
    await open(emptyOwner, '/?tab=projects', width);
    await browser('wait', '--text', 'Create your first Project');
    const actions = await evaluate(`(() => {
      const page = document.querySelector('.projects-library-full');
      return { create: page.querySelectorAll('button[aria-label="Create Project"] svg[aria-hidden="true"]').length,
        search: !!page.querySelector('button[aria-label="Search"] svg[aria-hidden="true"]'),
        emptyStatusHidden: document.querySelector('.collection-result-status')?.classList.contains('sr-only') };
    })()`);
    expect(actions).toEqual({ create: 2, search: true, emptyStatusHidden: true });
  }
}, 120_000);

type AppearanceOperation = Awaited<ReturnType<typeof appearance>>;
async function appearanceBaseline() {
  return { organizations: await fixture.db`SELECT * FROM organizations ORDER BY id`,
    receipts: await fixture.db`SELECT operation_id,audit_event_id,changed FROM organization_appearance_operations ORDER BY operation_id`,
    audits: await fixture.db`SELECT id::text,actor_id::text,organization_id::text,operation FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id` };
}
async function expectAppearanceChanges(before: Awaited<ReturnType<typeof appearanceBaseline>>, expected: AppearanceOperation[]) {
  const after=await appearanceBaseline();
  const allowed=['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
  const stripped=(row:Record<string,any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!allowed.includes(key)));
  expect(after.organizations).toHaveLength(before.organizations.length);
  for(const original of before.organizations as Record<string,any>[]) {
    const current=after.organizations.find((row:any)=>row.id===original.id)!;
    expect(stripped(current)).toEqual(stripped(original));
    expect(Number(current.appearance_revision)).toBe(Number(original.appearance_revision)+expected.filter(op=>op.organization===original.id&&op.changed).length);
  }
  const oldReceipts=new Set(before.receipts.map((row:any)=>row.operation_id));
  expect(after.receipts.filter((row:any)=>oldReceipts.has(row.operation_id))).toEqual(before.receipts);
  expect(after.receipts.filter((row:any)=>!oldReceipts.has(row.operation_id))).toEqual(expected.map(op=>({operation_id:op.id,audit_event_id:op.auditId,changed:op.changed})).sort((a,b)=>a.operation_id.localeCompare(b.operation_id)));
  const oldAudits=new Set(before.audits.map((row:any)=>row.id));
  expect(after.audits.filter((row:any)=>oldAudits.has(row.id))).toEqual(before.audits);
  const added=after.audits.filter((row:any)=>!oldAudits.has(row.id));
  expect(added).toHaveLength(expected.filter(op=>op.changed).length);
  for(const op of expected.filter(op=>op.changed))expect(added.find((row:any)=>row.id===op.auditId)).toEqual({id:op.auditId,actor_id:op.organization===org?owner.userId:emptyOwner.userId,organization_id:op.organization,operation:'organization.appearance.changed'});
}

native('saved six-theme collection navigation and filters preserve actual data', async () => {
  const baseline=await pin(),appearanceBefore=await appearanceBaseline();
  const expectedOperations:AppearanceOperation[]=[];
  for(const rows of [baseline.media,baseline.references,baseline.publications,baseline.links,baseline.visits,baseline.events])expect(rows).toEqual([]);
  try {
    for (const preset of themes) {
      expectedOperations.push(await appearance(owner, org, preset));
      for (const width of [1280, 320]) {
        await open(owner, '/?tab=home', width);
        await wait(`!!document.querySelector('.organization-overview .project-row')`);
        await capture(preset, width, 'overview-populated', ['.organization-overview-total', '.organization-overview .projects-library', '.collection-card']);
        await roleContrast(preset, width, 'overview', []);
        await reachable('Refresh overview', `${preset}-${width}-overview`);
        await click('Projects'); await wait(`!!document.querySelector('.project-row')`);
        await capture(preset, width, 'projects-populated', ['.collection-card']);
        await reachable('Search', `${preset}-${width}-projects`);
        await click('Saved168 Project'); await projectOverview(preset, width);
        await click('Overview'); await wait(`!!document.querySelector('.organization-overview .projects-library')`);
        expect(await pin()).toEqual(baseline);
      }
      for (const width of [320, 390]) { await phoneFilters(preset, width); expect(await pin()).toEqual(baseline); }
    }
    await expectAppearanceChanges(appearanceBefore,expectedOperations);
    expect(await pin()).toEqual(baseline);
    await Bun.write(join(evidence,'collections-proof.json'),JSON.stringify({expectedOperations,collectionReads,scope:'real App/HTTP/SQL; unchanged source/media/copies and exact Appearance receipts/Audit'},null,2));
  } catch(error) {
    delivery?.release();delivery=null;
    await Bun.write(join(evidence,'collections-failure-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Snapshot unavailable'));
    await browser('screenshot',join(evidence,'collections-failure.png'),'--full').catch(()=>{});throw error;
  }
},600_000);

native('collection breakpoints and controlled loading, refusal and empty states preserve actual data', async () => {
  const baseline=await pin(),appearanceBefore=await appearanceBaseline();
  const expectedOperations:AppearanceOperation[]=[];
  for(const rows of [baseline.media,baseline.references,baseline.publications,baseline.links,baseline.visits,baseline.events])expect(rows).toEqual([]);
  try {
    expectedOperations.push(await appearance(owner,org,'ossie-pop'));
    for (const width of [420, 421, 640, 1280]) {
      await open(owner, '/?tab=projects', width); await wait(`!!document.querySelector('.project-row')`);
      const geometry = await filterGeometry('ossie-pop', width, 'breakpoint', width === 420 ? { Status: 'Active Projects', Sort: 'Recently updated' } : {});
      // Grid and flex both satisfy the desktop arrangement. The measured
      // controls, keyboard reachability and no-overflow checks own the contract.
      if (width !== 1280) expect(geometry.tracks.split(' ').length).toBe(width <= 420 ? 1 : 2);
      expect(await pin()).toEqual(baseline);
    }
    for (const preset of ['midnight-signal', 'ossie-pop'] as const) {
      expectedOperations.push(await appearance(owner, org, preset),await appearance(emptyOwner, emptyOrg, preset));
      for (const width of [1280, 320]) {
        await projectDeliveryStates(preset, width); expect(await pin()).toEqual(baseline);
        for (const [path, selector, route, state] of [
          [`/api/organizations/${org}/overview`, '.organization-overview-loading', '/?tab=home', 'overview'],
          [`/api/organizations/${org}/projects`, '.collection-skeleton', '/?tab=projects', 'projects'],
        ] as const) {
          const held = control(path, 'hold');
          try {
            await open(owner, route, width); await wait(`!!document.querySelector(${JSON.stringify(selector)})`);
            await capture(preset, width, `${state}-loading`, state === 'overview' ? ['.organization-overview-total', '.organization-overview-loading'] : ['.collection-card']);
            expect(held.hits).toBe(1);
          } finally { held.release(); delivery = null; }
          await wait(`!!document.querySelector('.project-row')`);
          const failed = control(path, 'fail');
          try {
            await open(owner, route, width); await browser('wait', '--text', state === 'overview' ? "We couldn't get the latest overview" : "We couldn't load your Projects");
            await capture(preset, width, `${state}-failed`, state === 'overview' ? ['.organization-overview-state'] : ['.collection-card']);
            expect(failed.hits).toBe(1);
            delivery = null; await reachable('Retry loading', `${preset}-${width}-${state}-retry`); await click('Retry loading');
            await wait(`!!document.querySelector('.project-row')`);
          } finally { failed.release(); delivery = null; }
        }
        await open(emptyOwner, '/?tab=home', width); await browser('wait', '--text', 'Create your first Project');
        await capture(preset, width, 'overview-empty', ['.organization-overview-total', '.organization-overview .projects-library', '.collection-card']);
        await click('Projects'); await browser('wait', '--text', 'Create your first Project');
        await capture(preset, width, 'projects-empty', ['.collection-card']);
        expect(await pin()).toEqual(baseline);
      }
    }
    await expectAppearanceChanges(appearanceBefore,expectedOperations);
    expect(await pin()).toEqual(baseline);
    await Bun.write(join(evidence,'delivery-proof.json'),JSON.stringify({expectedOperations,collectionReads,scope:'real App/HTTP/SQL; unchanged source/media/copies and exact Appearance receipts/Audit'},null,2));
  } catch(error) {
    delivery?.release();delivery=null;
    await Bun.write(join(evidence,'delivery-failure-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Snapshot unavailable'));
    await browser('screenshot',join(evidence,'delivery-failure.png'),'--full').catch(()=>{});throw error;
  }
},600_000);


function opaqueRgb(value: string) {
  const matched = /^rgba?\((.*)\)$/.exec(value);
  if (!matched) return null;
  const parts = matched[1]!.trim().split(/[,\s/]+/).map(Number);
  if (parts.length < 3 || parts.length > 4 || parts.some(channel=>!Number.isFinite(channel))) return null;
  return { channels: parts.slice(0,3), alpha: parts[3] ?? 1 };
}
function relativeLuminance(channels: number[]) {
  const linear = channels.map(channel=>{const value=channel/255;return value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4;});
  return 0.2126*linear[0]!+0.7152*linear[1]!+0.0722*linear[2]!;
}
async function roleContrast(preset: AppearancePresetId, width: number, state: string, labels: string[]) {
  const rendered = await evaluate(`Array.from(document.querySelectorAll('.role-badge')).filter(node=>node.getBoundingClientRect().width>0&&node.getBoundingClientRect().height>0).map(node=>{
    const style=getComputedStyle(node),ancestors=[];for(let parent=node;parent;parent=parent.parentElement)ancestors.push(getComputedStyle(parent).opacity);
    return {label:node.textContent.trim(),heading:!!node.closest('.organization-heading'),foreground:style.color,background:style.backgroundColor,fontSize:style.fontSize,fontWeight:style.fontWeight,opacity:style.opacity,ancestors,rect:node.getBoundingClientRect().toJSON()};})`);
  const measured = rendered.map((row: any)=>{
    const foreground=opaqueRgb(row.foreground),background=opaqueRgb(row.background);
    const light=foreground&&background?[relativeLuminance(foreground.channels),relativeLuminance(background.channels)]:null;
    return {...row,foregroundRgb:foreground,backgroundRgb:background,contrast:light?(Math.max(...light)+0.05)/(Math.min(...light)+0.05):null};
  });
  // These are actual rendered opaque colors; the theme token is not the oracle.
  await Bun.write(join(evidence, `${preset}-${width}-${state}-role-contrast172.json`),JSON.stringify(measured,null,2));
  expect(measured.map((row: any)=>row.label).sort()).toEqual([...labels].sort());
  for(const row of measured) {
    expect(row.foregroundRgb).not.toBeNull(); expect(row.backgroundRgb).not.toBeNull();
    expect(row.foregroundRgb.alpha).toBe(1); expect(row.backgroundRgb.alpha).toBe(1);
    expect(row.opacity).toBe('1'); expect(row.ancestors.every((opacity: string)=>opacity==='1')).toBe(true);
    expect(row.contrast).toBeGreaterThanOrEqual(4.5);
  }
}
async function thinManagement(label: string, selectors: string[], policy = false) {
  const result = await evaluate(`(() => {const selectors=${JSON.stringify(selectors)};return selectors.flatMap(selector=>Array.from(document.querySelectorAll(selector)).filter(node=>node.getBoundingClientRect().width>0).map(node=>({selector,width:getComputedStyle(node).borderTopWidth})));})()`);
  await Bun.write(join(evidence, `${label}-insets.json`), JSON.stringify(result, null, 2));
  for (const selector of selectors) expect(result.some((item: any) => item.selector === selector)).toBe(true);
  // Borders are theme presentation; retain visible content and semantic policy.
  if (policy) expect(await evaluate(`!!document.querySelector('.project-lifecycle-policy')?.textContent.trim()`)).toBe(true);
}
async function managementReview(name: string, label: string, cancel = true) {
  await reachable(name, `${label}-trigger`); await click(name);
  await wait(`Array.from(document.querySelectorAll('[role=dialog]')).filter(node=>node.getBoundingClientRect().width>0).length===1&&!!document.querySelector('[role=dialog] .project-lifecycle-counts')&&!document.getAnimations().some(animation=>animation.playState==='running'||animation.pending)`);
  await thinManagement(label, ['[role=dialog] .project-lifecycle-counts>div'], true);
  await browser('screenshot', join(evidence, `${label}-review.png`), '--full');
  if (!cancel) return;
  await click('Cancel');
  await wait(`!Array.from(document.querySelectorAll('[role=dialog]')).some(node=>node.getBoundingClientRect().width>0)&&(document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim())===${JSON.stringify(name)}`);
  const returned = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect(),f=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();return {name:b.getAttribute('aria-label')||b.textContent.trim(),rect:r.toJSON(),limit:f?.height>0?f.top:innerHeight,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===b};})()`);
  await Bun.write(join(evidence, `${label}-cancel-focus.json`), JSON.stringify(returned, null, 2));
  expect(returned.name).toBe(name); expect(returned.rect.width).toBeGreaterThanOrEqual(44); expect(returned.rect.height).toBeGreaterThanOrEqual(44);
  expect(returned.rect.top).toBeGreaterThanOrEqual(0); expect(returned.rect.bottom).toBeLessThanOrEqual(returned.limit); expect(returned.hit).toBe(true);
}

native('six-theme Project settings and genuine deleted recovery retain review Cancel and exact lifecycle writes', async () => {
  const original = await pin();
  const seedOperation = crypto.randomUUID();
  const seeded = await request(owner, `/api/organizations/${org}/projects`, { name: 'Managed171 Project', slug: 'managed171-project', operationId: seedOperation });
  expect(seeded.status).toBe(201); const managed = seeded.data.project.id;
  const baseline = await pin(), initial = baseline.projects.find((row: any) => row.id === managed)!;
  expect(baseline.projects.filter((row: any) => row.id !== managed)).toEqual(original.projects);
  expect(baseline.projectMembers.filter((row: any) => row.project_id !== managed)).toEqual(original.projectMembers);
  const seedAudits = baseline.audits.filter((row: any) => !original.audits.some((before: any) => before.id === row.id));
  expect(seedAudits.length).toBe(1); expect(seedAudits[0]).toMatchObject({ operation: 'project.created', actor_id: owner.userId, organization_id: org, project_id: managed });
  for (const key of ['contents','drafts','history','members','media','references','publications','links','visits','events'] as const) expect(baseline[key]).toEqual(original[key]);
  const orgBefore = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
  const operationStart = operations.length;
  try {
    for (const preset of themes) {
      await appearance(owner, org, preset);
      for (const width of [1280,320]) {
        await open(owner, `/projects/${managed}?view=settings`, width);
        await wait(`!!document.querySelector('.project-settings-card')&&!!document.querySelector('.project-lifecycle-danger button:not(:disabled)')`);
        await capture(preset, width, 'settings171', ['.project-settings-card', '.project-lifecycle-danger']);
        await roleContrast(preset, width, 'settings', ['Owner']);
        await thinManagement(`${preset}-${width}-settings171`, ['.project-settings-owner','.project-settings-url']);
        await managementReview('Delete Project', `${preset}-${width}-delete171`);
        expect(await pin()).toEqual(baseline); expect(lifecycleWrites).toEqual([]);
      }
    }
    await open(owner, `/projects/${managed}?view=settings`, 1280);
    await wait(`!!document.querySelector('.project-lifecycle-danger button:not(:disabled)')`);
    await managementReview('Delete Project', 'confirmed-delete171', false);
    await browser('find', 'label', 'Type the current Project name', 'fill', 'Managed171 Project');
    await wait(`Array.from(document.querySelectorAll('[role=dialog] button')).some(button=>(button.getAttribute('aria-label')||button.textContent.trim())==='Delete Project'&&!button.disabled)`);
    const dialogSnapshot = await browser('snapshot', '-i', '-s', '[role=dialog]');
    const deleteRef = dialogSnapshot.split('\n').find(row=>row.includes('- button \"Delete Project\" ['))?.match(/ref=(e\d+)/)?.[1];
    if (!deleteRef) throw Error('Enabled native Delete Project review action unavailable');
    await browser('click', `@${deleteRef}`);
    await wait(`!!document.querySelector('.project-lifecycle-card .project-lifecycle-icon')&&!document.querySelector('[role=dialog]')`);
    expect(lifecycleWrites.length).toBe(1);
    const written = lifecycleWrites[0]!;
    expect(written.path).toBe(`/api/projects/${managed}/delete`); expect(written.status).toBe(200);
    expect(written.body.revision).toBe(initial.revision); expect(written.body.confirmationName).toBe('Managed171 Project');
    expect(written.data.state).toBe('deleted'); expect(written.data.canRestore).toBe(true);
    expect(written.data.project.id).toBe(managed); expect(written.data.project.revision).toBe(Number(initial.revision)+1);
    const deleted = await pin(), current = deleted.projects.find((row: any) => row.id === managed)!;
    const permitted = ['revision','updated_at','deleted_at','recovery_deadline'];
    const stable = (row: Record<string, any>) => Object.fromEntries(Object.entries(row).filter(([key])=>!permitted.includes(key)));
    expect(stable(current)).toEqual(stable(initial)); expect(current.revision).toBe(Number(initial.revision)+1);
    expect(new Date(current.deleted_at).toISOString()).toBe(written.data.project.deletedAt);
    expect(new Date(current.recovery_deadline).getTime()-new Date(current.deleted_at).getTime()).toBe(30*24*60*60*1000);
    expect(new Date(current.updated_at).getTime()).toBe(new Date(current.deleted_at).getTime());
    expect(deleted.projects.filter((row: any)=>row.id!==managed)).toEqual(original.projects);
    const added = deleted.audits.filter((row: any)=>!baseline.audits.some((before: any)=>before.id===row.id));
    expect(added.length).toBe(1); expect(added[0]).toMatchObject({ operation:'project.deleted',actor_id:owner.userId,organization_id:org,project_id:managed });
    expect(deleted.audits.filter((row: any)=>row.id!==added[0].id)).toEqual(baseline.audits);
    for (const key of Object.keys(baseline).filter(key=>key!=='projects'&&key!=='audits') as (keyof typeof baseline)[]) expect(deleted[key]).toEqual(baseline[key]);
    for (const preset of themes) {
      await appearance(owner, org, preset);
      for (const width of [1280,320]) {
        await open(owner, `/projects/${managed}`, width);
        await wait(`!!document.querySelector('.project-lifecycle-icon')&&!!document.querySelector('.project-lifecycle-card button:not(:disabled)')`);
        await capture(preset, width, 'recovery171', ['.project-lifecycle-card','.project-lifecycle-icon']);
        await thinManagement(`${preset}-${width}-recovery171`, ['.project-lifecycle-note']);
        await managementReview('Restore Project', `${preset}-${width}-restore171`);
        expect(await pin()).toEqual(deleted); expect(lifecycleWrites.length).toBe(1);
      }
    }
    const organization = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const appearanceKeys=['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
    const unchanged = (row: Record<string, any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!appearanceKeys.includes(key)));
    expect(unchanged(organization)).toEqual(unchanged(orgBefore));
    const changedOperations=operations.slice(operationStart);
    expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision)+changedOperations.filter(op=>op.changed).length);
    const appearanceAudits=await fixture.db`SELECT id::text,actor_id::text,organization_id::text FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id`;
    for (const op of changedOperations.filter(op=>op.changed)) expect(appearanceAudits.find((row: any)=>row.id===op.auditId)).toMatchObject({actor_id:owner.userId,organization_id:org});
    await Bun.write(join(evidence,'proof171.json'),JSON.stringify({managed,seedOperation,lifecycleWrites,deleteAudit:added[0],appearanceOperations:changedOperations,themes,widths:[1280,320],scope:'real settings/delete/recovery; Restore Cancel only; conflict/denial source-only; media/copies empty/no creation'},null,2));
  } catch(error) {
    await Bun.write(join(evidence,'failure171-snapshot.txt'),await browser('snapshot','-i').catch(()=>'Snapshot unavailable'));
    await browser('screenshot',join(evidence,'failure171.png'),'--full').catch(()=>{}); throw error;
  } finally {
    // A failed review must not leave this test's setup Project in later filter
    // scenarios. Cleanup uses the real lifecycle API after all behavior proofs.
    const row=(await fixture.db`SELECT revision,deleted_at FROM projects WHERE id=${managed}`)[0];
    if(row&&!row.deleted_at){
      const review=await request(owner,`/api/projects/${managed}/lifecycle`);expect(review.status).toBe(200);
      expect((await request(owner,`/api/projects/${managed}/delete`,{revision:review.data.project.revision,confirmationName:'Managed171 Project',dependencies:review.data.dependencies})).status).toBe(200);
    }
  }
},600_000);


async function mediaReady() {
  await wait(`!!document.querySelector('.media-card button:not(:disabled)')`);
  await wait(`Array.from(document.querySelectorAll('.media-card img')).every(image=>image.complete&&image.naturalWidth>0)`);
}
async function downloadReachable(path: string, label: string) {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(row=>row.includes('- link "Download original" ['))?.match(/ref=(e\d+)/)?.[1];
  if (!ref) throw Error('Native Download original link unavailable');
  await browser('focus', `@${ref}`);
  const value = await evaluate(`(() => {
    const a=document.activeElement,r=a.getBoundingClientRect(),modal=a.closest('[role=dialog]'),f=document.querySelector('.workspace-compact-bottom')?.getBoundingClientRect();
    const hit=(x,y)=>document.elementFromPoint(x,y)?.closest('a')===a;
    return {name:a.textContent.trim(),href:a.getAttribute('href'),rect:r.toJSON(),width:innerWidth,height:innerHeight,footer:f?.height>0?f.top:innerHeight,
      modal:!!modal,modalRect:modal?.getBoundingClientRect().toJSON(),hit:hit(r.left+r.width/2,r.top+r.height/2),
      edges:[hit(r.left+r.width/2,r.top+1),hit(r.left+r.width/2,r.bottom-1),hit(r.left+1,r.top+r.height/2),hit(r.right-1,r.top+r.height/2)]};
  })()`);
  await Bun.write(join(evidence, `${label}-download-focus.json`),JSON.stringify(value,null,2));
  expect(value.name).toBe('Download original'); expect(value.href).toBe(path);
  expect(value.rect.width).toBeGreaterThanOrEqual(44); expect(value.rect.height).toBeGreaterThanOrEqual(44);
  // The modal owns this target; the obscured workspace footer is diagnostic only.
  expect(value.modal).toBe(true);expect(value.rect.top).toBeGreaterThanOrEqual(0);expect(value.rect.left).toBeGreaterThanOrEqual(0);
  expect(value.rect.bottom).toBeLessThanOrEqual(value.height);expect(value.rect.right).toBeLessThanOrEqual(value.width);
  expect(value.hit).toBe(true);expect(value.edges).toEqual([true,true,true,true]);
}
async function closeMedia(returnTitle?: string, label='media-return') {
  const tooltipSelector='[data-slot="tooltip-content"][data-open]';
  const before=await evaluate(`({tooltips:Array.from(document.querySelectorAll(${JSON.stringify(tooltipSelector)})).filter(node=>node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})).map(node=>node.textContent),tooltipNodes:Array.from(document.querySelectorAll('[data-slot="tooltip-content"]')).map(node=>({text:node.textContent,role:node.getAttribute('role'),open:node.hasAttribute('data-open'),visible:node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})})),dialogs:document.querySelectorAll('[role=dialog]').length,active:document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent.trim()})`);
  await Bun.write(join(evidence,`${label}-before-escape.json`),JSON.stringify(before,null,2));
  // Escape dismisses the innermost open popup. Only dismiss an observed tooltip;
  // without one, the dialog must still close after the original single Escape.
  if(before.tooltips.length){
    expect(before.dialogs).toBe(1);
    await browser('press','Escape');
    await wait(`!Array.from(document.querySelectorAll(${JSON.stringify(tooltipSelector)})).some(node=>node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))`);
    expect(await evaluate(`document.querySelectorAll('[role=dialog]').length`)).toBe(1);
  }
  await browser('press','Escape');
  await wait(`!document.querySelector('[role=dialog]')`);
  if(returnTitle){
    await wait(`document.activeElement?.closest('.media-card')&&(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim())===${JSON.stringify(returnTitle)}`);
    const returned=await evaluate(`(() => {const a=document.activeElement,r=a.getBoundingClientRect();return {name:a.getAttribute('aria-label')||a.textContent.trim(),rect:r.toJSON(),card:!!a.closest('.media-card'),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===a};})()`);
    await Bun.write(join(evidence,`${label}-dismissal-focus.json`),JSON.stringify(returned,null,2));expect(returned.name).toBe(returnTitle);expect(returned.card).toBe(true);expect(returned.hit).toBe(true);
  }
}
async function mediaDelivery(preset: AppearancePresetId, width: number, assetId: string) {
  for (const [path,detail] of [[`/api/projects/${project}/media`,false],[`/api/projects/${project}/media/${assetId}`,true]] as const) {
    const route=`/projects/${project}?view=media${detail?`&mediaAsset=${assetId}`:''}`;
    const held=control(path,'hold');
    try {
      await open(owner,route,width);
      await wait(`!!document.querySelector('[aria-label="Loading ${detail?'media details':'Project media'}"]')`);
      await fonts(preset); await browser('screenshot',join(evidence,`${preset}-${width}-media-${detail?'detail':'library'}-loading.png`),'--full');
      expect(held.hits).toBe(1);
    } finally {held.release();delivery=null;}
    if(detail) {await wait(`!!document.querySelector('.media-download')`);await closeMedia();} else await mediaReady();
    const failed=control(path,'fail');
    try {
      await open(owner,route,width);
      if (detail) await wait(`!!document.querySelector('button[aria-label="Retry details"]')`);
      else await browser('wait','--text','Retry loading');
      if(detail) {await fonts(preset);await browser('screenshot',join(evidence,`${preset}-${width}-media-detail-failed.png`),'--full');}
      else await capture(preset,width,'media-library-failed',['.media-state']);
      expect(failed.hits).toBe(1); delivery=null;
      await reachable(detail?'Retry details':'Retry loading',`${preset}-${width}-media-retry-${detail}`);
      await click(detail?'Retry details':'Retry loading');
      if(detail) {await wait(`!!document.querySelector('.media-download')`);await closeMedia();} else await mediaReady();
    } finally {failed.release();delivery=null;}
  }
}

native('six-theme Media Library and original download preserve uploaded bytes and metadata',async()=>{
  const orgBefore=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0],operationStart=operations.length;
  const before=await pin(), operationId=crypto.randomUUID(),filename='Original173.png';
  const bytes=await sharp({create:{width:80,height:48,channels:4,background:'#7851a9'}}).png().toBuffer();
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const response=await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${operationId}?filename=${filename}`,{
    method:'POST',signal:AbortSignal.timeout(10_000),headers:{cookie:owner.client.cookie,origin:server.url.origin,'Content-Type':'image/png'},body:Buffer.from(bytes)});
  expect(response.status).toBe(201);const uploaded=await response.json(),asset=uploaded.asset;
  expect(uploaded.duplicate).toBe(false);expect(asset).toMatchObject({filename,title:filename,width:80,height:48,sourceType:'upload',revision:1,usageCount:0});
  const baseline=await pin(),added=baseline.media.filter((row:any)=>!before.media.some((old:any)=>old.id===row.id));
  expect(added.length).toBe(1);expect(baseline.media.filter((row:any)=>row.id!==asset.id)).toEqual(before.media);expect(added[0]).toMatchObject({id:asset.id,sha256,project_id:project});expect(Number(added[0].byte_size)).toBe(bytes.length);
  const audits=baseline.audits.filter((row:any)=>!before.audits.some((old:any)=>old.id===row.id));
  expect(audits.length).toBe(1);expect(audits[0]).toMatchObject({operation:'media.uploaded',actor_id:owner.userId,project_id:project,organization_id:org});
  expect(baseline.audits.filter((row:any)=>row.id!==audits[0].id)).toEqual(before.audits);
  const projectBefore=before.projects.find((row:any)=>row.id===project)!,projectAfter=baseline.projects.find((row:any)=>row.id===project)!;
  expect(Number(projectAfter.revision)).toBe(Number(projectBefore.revision)+1);
  const stable=(row:Record<string,any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!['revision','updated_at'].includes(key)));
  expect(stable(projectAfter)).toEqual(stable(projectBefore));expect(baseline.projects.filter((row:any)=>row.id!==project)).toEqual(before.projects.filter((row:any)=>row.id!==project));
  for(const key of Object.keys(before).filter(key=>!['projects','media','audits'].includes(key)) as (keyof typeof before)[])expect(baseline[key]).toEqual(before[key]);
  const receipts=await fixture.db`SELECT * FROM media_upload_operations WHERE actor_id=${owner.userId} AND operation_id=${operationId}`;
  expect(receipts.length).toBe(1);expect(receipts[0]).toMatchObject({project_id:project,asset_id:asset.id,sha256,filename,duplicate:false});
  const originalPath=`/api/projects/${project}/media/${asset.id}/original?download=1`,thumbnailPath=`/api/projects/${project}/media/${asset.id}/thumbnail`;
  async function protectedBytes(path:string){const r=await fetch(server.url.origin+path,{headers:{cookie:owner.client.cookie},signal:AbortSignal.timeout(10_000)});expect(r.status).toBe(200);return {bytes:new Uint8Array(await r.arrayBuffer()),mime:r.headers.get('content-type'),disposition:r.headers.get('content-disposition'),cache:r.headers.get('cache-control'),nosniff:r.headers.get('x-content-type-options'),frame:r.headers.get('x-frame-options'),csp:r.headers.get('content-security-policy'),referrer:r.headers.get('referrer-policy')};}
  const original=await protectedBytes(originalPath),thumbnail=await protectedBytes(thumbnailPath);
  expect(Array.from(original.bytes)).toEqual(Array.from(bytes));expect(original.mime).toBe('image/png');expect(original.disposition).toContain(filename);expect(original.cache).toBe('no-store');expect(original.nosniff).toBe('nosniff');expect(original.frame).toBe('DENY');expect(original.csp).toBe("frame-ancestors 'none'");expect(original.referrer).toBe('no-referrer');expect(original.disposition).toBe(`attachment; filename="${filename}"; filename*=UTF-8''${filename}`);
  for(const cookie of ['',emptyOwner.client.cookie]){const denied=await fetch(server.url.origin+originalPath,{headers:cookie?{cookie}:{},signal:AbortSignal.timeout(10_000)});expect(denied.status).toBe(cookie?404:401);}
  expect(thumbnail.mime).toBe('image/webp');const dimensions=await sharp(thumbnail.bytes).metadata();expect(Number.isFinite(dimensions.width)).toBe(true);expect(Number.isFinite(dimensions.height)).toBe(true);expect(dimensions.width!).toBeGreaterThan(0);expect(dimensions.height!).toBeGreaterThan(0);expect(dimensions.width!).toBeLessThanOrEqual(480);expect(dimensions.height!).toBeLessThanOrEqual(360);
  try{
    for(const preset of themes){await appearance(owner,org,preset);for(const width of [1280,320]){
      await open(owner,`/projects/${project}?view=media`,width);await mediaReady();
      await click(filename);
      await wait(`!!document.querySelector('.media-download')&&document.querySelector('.media-detail-preview img')?.complete&&document.querySelector('.media-detail-preview img')?.naturalWidth>0&&document.getAnimations().every(a=>a.playState!=='running'&&!a.pending)`);
      const downloadGeometry=await evaluate(`(() => {const a=document.querySelector('.media-download'),r=a.getBoundingClientRect(),s=getComputedStyle(a);return {rect:r.toJSON(),font:s.font,padding:s.padding,border:s.borderWidth,viewport:{width:innerWidth,height:innerHeight}};})()`);
      await Bun.write(join(evidence,`${preset}-${width}-media173-download-raw.json`),JSON.stringify(downloadGeometry,null,2));
      await capture(preset,width,'media173-detail',['.media-card','.media-download']);
      const thin=await evaluate(`Array.from(document.querySelectorAll('.media-card-preview,.media-detail-preview,.media-metadata div')).filter(n=>n.getBoundingClientRect().width>0).map(n=>getComputedStyle(n).borderTopWidth)`);expect(thin.length).toBeGreaterThan(0);for(const border of thin)expect(border).toBe('1px');
      await downloadReachable(originalPath,`${preset}-${width}-media173`);
      await browser('screenshot',join(evidence,`${preset}-${width}-media173-download-visible.png`),'--full');await closeMedia(filename,`${preset}-${width}-media173`);
      await capture(preset,width,'media173-populated',['.media-card']);
      await reachable(filename,`${preset}-${width}-media173-open`);
      await open(owner,`/projects/${emptyProject}?view=media`,width);await wait(`!!document.querySelector('.media-true-empty')`);
      await capture(preset,width,'media173-empty',['.media-state']);
      await click('Upload files');await wait(`!!document.querySelector('.media-drop-zone')`);
      expect(await evaluate(`getComputedStyle(document.querySelector('.media-drop-zone')).borderTopWidth`)).toBe('2px');
      expect(await evaluate(`getComputedStyle(document.querySelector('.media-drop-zone')).borderTopStyle`)).toBe('dashed');await closeMedia();
      expect(await pin()).toEqual(baseline);expect(await protectedBytes(originalPath)).toEqual(original);expect(await protectedBytes(thumbnailPath)).toEqual(thumbnail);
      if(preset==='midnight-signal'||preset==='ossie-pop')await mediaDelivery(preset,width,asset.id);
    }}
    expect(await pin()).toEqual(baseline);expect(await fixture.db`SELECT * FROM media_upload_operations WHERE actor_id=${owner.userId} AND operation_id=${operationId}`).toEqual(receipts);
    const organization=(await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const appearanceKeys=['internal_theme','internal_font_pair','internal_appearance_saved_at','internal_appearance_actor_id','internal_appearance_actor_name','appearance_revision'];
    const unchanged=(row:Record<string,any>)=>Object.fromEntries(Object.entries(row).filter(([key])=>!appearanceKeys.includes(key)));
    expect(unchanged(organization)).toEqual(unchanged(orgBefore));
    const changedOperations=operations.slice(operationStart);expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision)+changedOperations.filter(op=>op.changed).length);
    const appearanceAudits=await fixture.db`SELECT id::text,actor_id::text,organization_id::text FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id`;
    for(const op of changedOperations.filter(op=>op.changed))expect(appearanceAudits.find((row:any)=>row.id===op.auditId)).toMatchObject({actor_id:owner.userId,organization_id:org});
    await Bun.write(join(evidence,'proof173.json'),JSON.stringify({operationId,assetId:asset.id,sha256,byteSize:bytes.length,thumbnail:dimensions,uploadAudit:audits[0],appearanceOperations:changedOperations,themes,widths:[1280,320],scope:'actual App/HTTP/SQL; Download focus and exact protected HTTP delivery, no native filesystem download; controlled 200 holds/503 refusals; existing media/copies empty before seed'},null,2));
  }catch(error){await Bun.write(join(evidence,'failure173-snapshot.txt'),await browser('snapshot','-i').catch(()=>''));await browser('screenshot',join(evidence,'failure173.png'),'--full').catch(()=>{});throw error;}
},600_000);

let zoomBrowserIdentity: BrowserProcessIdentity[] = [], zoomBrowserPrefix = 'zoom175';
async function observeZoomBrowser(profile: string, prefix = 'zoom175') {
  zoomBrowserPrefix = prefix;
  zoomBrowserIdentity = await observeBrowserZoomProfile(profile, evidence, prefix);
}
async function profileRetired(profile: string) {
  await retireBrowserZoomProfile(profile, zoomBrowserIdentity, evidence, zoomBrowserPrefix); zoomProfileRetired = true;
}
async function actualPageZoom(percent: 100 | 200) {
  await setBrowserPageZoom({ browser, evaluate }, evidence, 'zoom175', percent);
}
async function zoomMetrics(label: string, expectedWidth: 1280 | 640) {
  return measureBrowserZoom({ browser, evaluate }, evidence, label, expectedWidth);
}
async function tabToDownload(label: string) {
  // Native Tab traverses the actual modal; no script focus or download activation.
  for (let i = 0; i < 30; i++) {
    if (await evaluate(`document.activeElement?.matches('.media-download')`)) break;
    await browser('press', 'Tab');
  }
  expect(await evaluate(`document.activeElement?.matches('.media-download')`)).toBe(true);
  await Bun.write(join(evidence, `${label}-keyboard.json`), JSON.stringify(await evaluate(`(() => {
    const a=document.activeElement,r=a.getBoundingClientRect(),modal=a.closest('[role=dialog]');
    const hit=(x,y)=>document.elementFromPoint(x,y)?.closest('a')===a;
    return {name:a.textContent.trim(),rect:r.toJSON(),modal:!!modal,viewport:{width:innerWidth,height:innerHeight},scrollY,
      hit:hit(r.left+r.width/2,r.top+r.height/2),edges:[hit(r.left+r.width/2,r.top+1),hit(r.left+r.width/2,r.bottom-1),hit(r.left+1,r.top+r.height/2),hit(r.right-1,r.top+r.height/2)]};})()`), null, 2));
  const measured = await evaluate(`(() => {const a=document.activeElement,r=a.getBoundingClientRect();return {rect:r.toJSON(),height:innerHeight,width:innerWidth,
    modal:!!a.closest('[role=dialog]'),hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('a')===a};})()`);
  expect(measured.modal).toBe(true); expect(measured.rect.width).toBeGreaterThanOrEqual(44); expect(measured.rect.height).toBeGreaterThanOrEqual(44);
  expect(measured.rect.top).toBeGreaterThanOrEqual(0); expect(measured.rect.left).toBeGreaterThanOrEqual(0);
  expect(measured.rect.bottom).toBeLessThanOrEqual(measured.height); expect(measured.rect.right).toBeLessThanOrEqual(measured.width); expect(measured.hit).toBe(true);
}

native('actual 200% browser zoom retains keyboard Project filters and original Media download', async () => {
  const before = await pin(), operationId = crypto.randomUUID(), filename = 'Original175.png';
  const bytes = await sharp({ create: { width: 80, height: 48, channels: 4, background: '#217b89' } }).png().toBuffer();
  const uploaded = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${operationId}?filename=${filename}`, {
    method: 'POST', signal: AbortSignal.timeout(10_000), headers: { cookie: owner.client.cookie, origin: server.url.origin, 'Content-Type': 'image/png' }, body: Buffer.from(bytes) });
  expect(uploaded.status).toBe(201); const receipt = await uploaded.json(), asset = receipt.asset;
  expect(receipt.duplicate).toBe(false); expect(asset).toMatchObject({ filename, width: 80, height: 48, sourceType: 'upload', revision: 1 });
  const baseline = await pin(), media = baseline.media.filter((row: any) => !before.media.some((old: any) => old.id === row.id));
  const audits = baseline.audits.filter((row: any) => !before.audits.some((old: any) => old.id === row.id));
  expect(media.length).toBe(1); expect(media[0]).toMatchObject({ id: asset.id, sha256: createHash('sha256').update(bytes).digest('hex'), project_id: project });
  expect(Number(media[0].byte_size)).toBe(bytes.length); expect(audits.length).toBe(1);
  expect(audits[0]).toMatchObject({ operation: 'media.uploaded', actor_id: owner.userId, project_id: project, organization_id: org });
  expect(baseline.media.filter((row: any) => row.id !== asset.id)).toEqual(before.media);
  expect(baseline.audits.filter((row: any) => row.id !== audits[0].id)).toEqual(before.audits);
  const priorProject = before.projects.find((row: any) => row.id === project)!, seededProject = baseline.projects.find((row: any) => row.id === project)!;
  const stableProject = (row: Record<string, any>) => Object.fromEntries(Object.entries(row).filter(([key]) => !['revision', 'updated_at'].includes(key)));
  expect(Number(seededProject.revision)).toBe(Number(priorProject.revision) + 1); expect(stableProject(seededProject)).toEqual(stableProject(priorProject));
  expect(baseline.projects.filter((row: any) => row.id !== project)).toEqual(before.projects.filter((row: any) => row.id !== project));
  for (const key of Object.keys(before).filter(key => !['projects', 'media', 'audits'].includes(key)) as (keyof typeof before)[]) expect(baseline[key]).toEqual(before[key]);
  const uploadRows = await fixture.db`SELECT * FROM media_upload_operations WHERE actor_id=${owner.userId} AND operation_id=${operationId}`;
  expect(uploadRows.length).toBe(1); expect(uploadRows[0]).toMatchObject({ asset_id: asset.id, project_id: project, duplicate: false });
  const originalPath = `/api/projects/${project}/media/${asset.id}/original?download=1`;
  async function assetBytes(path: string) {
    const response = await fetch(server.url.origin + path, { headers: { cookie: owner.client.cookie }, signal: AbortSignal.timeout(10_000) });
    expect(response.status).toBe(200); return { bytes: Array.from(new Uint8Array(await response.arrayBuffer())), mime: response.headers.get('content-type') };
  }
  const original = await assetBytes(originalPath), thumbnailPath = `/api/projects/${project}/media/${asset.id}/thumbnail`, thumbnail = await assetBytes(thumbnailPath);
  expect(original.bytes).toEqual(Array.from(bytes)); expect(original.mime).toBe('image/png'); expect(thumbnail.mime).toBe('image/webp');
  const activeNames=baseline.projects.filter((row:any)=>row.organization_id===org&&row.deleted_at===null).map((row:any)=>row.name).sort();
  expect(activeNames).toEqual(['Other168 Project','Saved168 Project']);
  const activeCount = 2;
  const deletedNames = baseline.projects.filter((row: any) => row.organization_id === org && row.deleted_at !== null).map((row: any) => row.name).sort();
  const orgBefore = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0], operationStart = operations.length;
  let zoomChanged = false;
  try {
    // Close any earlier fixture session before allocating this disposable profile.
    if (browserStarted) await browser('close');
    activeSession = zoomSession;
    zoomProfile = await mkdtemp('/tmp/ossie-zoom175-app-profile-');
    cookie = owner.client.cookie;
    await browser('--profile', zoomProfile, 'open', server.url.origin + '/__auth');
    await observeZoomBrowser(zoomProfile);
    await browser('set', 'viewport', '1280', '800');
    await browser('open', server.url.origin + '/?tab=projects');
    await wait(`document.querySelectorAll('.project-row').length===${activeCount}&&!document.querySelector('.collection-skeleton')`);
    const baselineZoom = await zoomMetrics('zoom175-baseline100', 1280);
    await browser('screenshot', join(evidence, 'zoom175-baseline100.png'), '--full');
    await actualPageZoom(200); zoomChanged = true;
    for (const preset of ['midnight-signal', 'ossie-pop'] as const) {
      await appearance(owner, org, preset);
      await browser('open', server.url.origin + '/?tab=projects');
      await wait(`document.querySelectorAll('.project-row').length===${activeCount}&&!document.querySelector('.collection-skeleton')`);
      await fonts(preset);
      const zoomed = await zoomMetrics(`${preset}-zoom175-projects`, 640); expect(zoomed.outerHeight).toBe(baselineZoom.outerHeight);
      await focusFilter('Status');
      await filterGeometry(preset, 640, 'zoom175-active', { Status: 'Active Projects', 'Direct project role': 'Any role', Sort: 'Recently updated' });
      await browser('press', 'Space'); await wait(`document.activeElement?.getAttribute('role')==='option'`); await browser('press', 'Escape');
      await wait(`document.activeElement?.getAttribute('aria-labelledby')==='project-status-label'&&document.activeElement.getAttribute('aria-expanded')==='false'`);
      await chooseFilter('Status', 1, 'status', 'deleted', deletedNames.length);
      expect([...collectionReads.at(-1)!.names].sort()).toEqual(deletedNames);
      await filterGeometry(preset, 640, 'zoom175-deleted', { Status: 'Deleted Projects' });
      await chooseFilter('Status', 0, 'status', 'active', activeCount);
      await chooseFilter('Direct project role', 3, 'role', 'member', 0); await filterGeometry(preset, 640, 'zoom175-shared', { 'Direct project role': 'Project Member' });
      await chooseFilter('Direct project role', 0, 'role', 'all', 2); await chooseFilter('Sort', 1, 'sort', 'name', 2);
      expect(collectionReads.at(-1)!.names).toEqual(['Other168 Project', 'Saved168 Project']);
      await chooseFilter('Sort', 0, 'sort', 'updated', 2); await filterGeometry(preset, 640, 'zoom175-restored', { Sort: 'Recently updated' });
      await reachable('Saved168 Project', `${preset}-zoom175-project`); await browser('press', 'Enter'); await readyProject();
      await zoomMetrics(`${preset}-zoom175-overview`, 640); await reachable('Refresh overview', `${preset}-zoom175-refresh`);
      await browser('screenshot', join(evidence, `${preset}-zoom175-overview.png`), '--full');
      await click('More Project navigation');await reachable('Media Library', `${preset}-zoom175-media-navigation`, true); await browser('press', 'Enter'); await mediaReady();
      await fonts(preset); await reachable(filename, `${preset}-zoom175-media-card`); await browser('press', 'Enter');
      await wait(`!!document.querySelector('.media-download')&&document.querySelector('.media-detail-preview img')?.complete&&document.querySelector('.media-detail-preview img')?.naturalWidth>0&&document.getAnimations().every(a=>a.playState!=='running'&&!a.pending)`);
      await tabToDownload(`${preset}-zoom175`); expect(await evaluate(`document.activeElement.getAttribute('href')`)).toBe(originalPath);
      await zoomMetrics(`${preset}-zoom175-detail`, 640); await browser('screenshot', join(evidence, `${preset}-zoom175-download.png`));
      await closeMedia(filename, `${preset}-zoom175`); await zoomMetrics(`${preset}-zoom175-dismissed`, 640);
      expect(await pin()).toEqual(baseline); expect(await assetBytes(originalPath)).toEqual(original); expect(await assetBytes(thumbnailPath)).toEqual(thumbnail);
      expect(await fixture.db`SELECT * FROM media_upload_operations WHERE actor_id=${owner.userId} AND operation_id=${operationId}`).toEqual(uploadRows);
    }
    const organization = (await fixture.db`SELECT * FROM organizations WHERE id=${org}`)[0];
    const appearanceKeys = ['internal_theme', 'internal_font_pair', 'internal_appearance_saved_at', 'internal_appearance_actor_id', 'internal_appearance_actor_name', 'appearance_revision'];
    const unchanged = (row: Record<string, any>) => Object.fromEntries(Object.entries(row).filter(([key]) => !appearanceKeys.includes(key)));
    expect(unchanged(organization)).toEqual(unchanged(orgBefore));
    const changedOperations = operations.slice(operationStart);
    expect(Number(organization.appearance_revision)).toBe(Number(orgBefore.appearance_revision) + changedOperations.filter(op => op.changed).length);
    const appearanceAudits = await fixture.db`SELECT id::text,actor_id::text,organization_id::text FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id`;
    for (const op of changedOperations.filter(op=>op.changed)) expect(appearanceAudits.find((row: any) => row.id === op.auditId)).toMatchObject({ actor_id: owner.userId, organization_id: org });
    await Bun.write(join(evidence, 'proof175.json'), JSON.stringify({ operationId, assetId: asset.id, uploadAudit: audits[0], baselineZoom, appearanceOperations: changedOperations,
      scope: 'Actual Chrome Settings200%, App/HTTP/isolated SQL; keyboard filters/new GETs, navigation, modal Download focus without filesystem download; Midnight/Pop only' }, null, 2));
  } catch (error) {
    await Bun.write(join(evidence, 'failure175-snapshot.txt'), await browser('snapshot', '-i').catch(() => 'Snapshot unavailable'));
    await browser('screenshot', join(evidence, 'failure175.png'), '--full').catch(() => {}); throw error;
  } finally {
    if (zoomChanged) {
      await actualPageZoom(100);
      await browser('open', server.url.origin + '/?tab=projects'); await zoomMetrics('zoom175-restored100', 1280);
    }
  }
}, 300_000);

native('Project creation responses stay with their actual App and form owner', async () => {
  const completePin = async () => ({ ...await pin(), audits: await fixture.db`SELECT * FROM audit_events ORDER BY id`, creationOperations: await fixture.db`SELECT * FROM project_create_operations ORDER BY actor_id,operation_id`, organizations: await fixture.db`SELECT * FROM organizations ORDER BY id` });
  let baseline = await completePin();
  projectCreationDelivery.organization = org;
  const untilRecord = async (check: () => boolean, label: string) => {
    const deadline = Date.now() + 7000;
    while (!check()) { if (Date.now() >= deadline) throw Error(`Creation182 ${label} did not settle`); await Bun.sleep(15); }
  };
  const settled = async () => { await browser('wait', '--load', 'networkidle'); await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))'); };
  const captureOwner = async (label: string) => {
    const state = await evaluate(`({path:location.pathname,search:location.search,dialog:document.querySelector('[role=dialog] [data-slot=dialog-title]')?.textContent,active:{id:document.activeElement.id,text:document.activeElement.textContent},fields:Object.fromEntries(Array.from(document.querySelectorAll('[id^=create-project-]')).filter(node=>'value' in node).map(node=>[node.id,node.value])),error:document.querySelector('[role=dialog] [role=alert]')?.textContent})`);
    await Bun.write(join(evidence, `${label}.json`), JSON.stringify({ state, records: projectCreationDelivery.records }, null, 2));
    await browser('screenshot', join(evidence, `${label}.png`)); return state;
  };
  const formAction = async (name: string, label: string) => {
    const snapshot = await browser('snapshot', '-i'), row = snapshot.split('\n').filter(row => row.includes(`button ${JSON.stringify(name)} [`)&&!row.includes('[disabled')).at(-1), ref = row?.match(/ref=(e\d+)/)?.[1];
    if (!ref) throw Error(`Live creation action unavailable: ${name}`); await browser('focus', `@${ref}`);
    const geometry = await evaluate(`(()=>{const node=document.activeElement,r=node.getBoundingClientRect(),dialog=node.closest('[role=dialog]');return {name:node.getAttribute('aria-label')||node.textContent.trim(),rect:r.toJSON(),dialog:!!dialog,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===node,width:innerWidth,height:innerHeight}})()`);
    await Bun.write(join(evidence, `${label}-focus.json`), JSON.stringify(geometry,null,2));
    expect(geometry.name).toBe(name); expect(geometry.dialog).toBe(true); expect(geometry.hit).toBe(true); expect(geometry.rect.width).toBeGreaterThanOrEqual(44); expect(geometry.rect.height).toBeGreaterThanOrEqual(44);
    expect(geometry.rect.left).toBeGreaterThanOrEqual(0); expect(geometry.rect.right).toBeLessThanOrEqual(geometry.width); expect(geometry.rect.top).toBeGreaterThanOrEqual(0); expect(geometry.rect.bottom).toBeLessThanOrEqual(geometry.height); await browser('press','Enter');
  };
  const begin = async (width: number) => {
    await open(owner, '/?tab=home', width); await wait(`!!document.querySelector('.organization-overview .projects-library')`);
    await click('Projects'); await wait(`new URL(location.href).searchParams.get('tab')==='projects'&&!!document.querySelector('.project-row')`);
    await click('Create Project'); await wait(`!!document.querySelector('[role=dialog] #create-project-name')`);
  };
  const pendingLocked = async () => {
    expect(await evaluate(`(()=>{const dialog=document.querySelector('[role=dialog]');return {name:dialog.querySelector('#create-project-name').readOnly,cancel:Array.from(dialog.querySelectorAll('button')).find(node=>(node.getAttribute('aria-label')||node.textContent.trim())==='Cancel').disabled,close:!!dialog.querySelector('[data-slot=dialog-close]')}})()`)).toEqual({name:true,cancel:true,close:false});
    await browser('press','Escape'); expect(await evaluate(`!!document.querySelector('[role=dialog] #create-project-name')`)).toBe(true);
  };
  const back = async () => { await browser('back'); await wait(`new URL(location.href).searchParams.get('tab')==='home'&&!document.querySelector('[role=dialog]')&&!!document.querySelector('.organization-overview .projects-library')`); };
  const committed = async (record: ProjectCreationDeliveryRecord) => {
    expect(record.status).toBe(201); expect(record.body.operationId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const current = await completePin(), id = record.data.project.id;
    const created = current.projects.filter((row:any)=>!baseline.projects.some((old:any)=>old.id===row.id)); expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({id,organization_id:org,owner_id:owner.userId,name:record.body.name,slug:record.body.slug,description:record.body.description,revision:1,deleted_at:null});
    const members=current.projectMembers.filter((row:any)=>!baseline.projectMembers.some((old:any)=>old.id===row.id)); expect(members).toHaveLength(1); expect(members[0]).toMatchObject({project_id:id,organization_id:org,user_id:owner.userId,role:'owner'});
    const audits=current.audits.filter((row:any)=>!baseline.audits.some((old:any)=>old.id===row.id)); expect(audits).toHaveLength(1); expect(audits[0]).toMatchObject({operation:'project.created',target_id:id,actor_id:owner.userId,project_id:id,organization_id:org,summary:{name:record.body.name,slug:record.body.slug,ownerId:owner.userId}});
    const receipts=current.creationOperations.filter((row:any)=>!baseline.creationOperations.some((old:any)=>old.actor_id===row.actor_id&&old.operation_id===row.operation_id)); expect(receipts).toHaveLength(1); expect(receipts[0]).toMatchObject({actor_id:owner.userId,operation_id:record.body.operationId,project_id:id,proposal:{organizationId:org,name:record.body.name,slug:record.body.slug,description:record.body.description}});
    expect(current.projects.filter((row:any)=>row.id!==id)).toEqual(baseline.projects); expect(current.projectMembers.filter((row:any)=>row.id!==members[0].id)).toEqual(baseline.projectMembers); expect(current.audits.filter((row:any)=>row.id!==audits[0].id)).toEqual(baseline.audits);
    expect(current.creationOperations.filter((row:any)=>row!==receipts[0])).toEqual(baseline.creationOperations);
    for(const key of Object.keys(baseline).filter(key=>!['projects','projectMembers','audits','creationOperations'].includes(key)) as (keyof typeof baseline)[])expect(current[key]).toEqual(baseline[key]);
    baseline=current; return id;
  };
  try {
    if(browserStarted)await browser('close');
    if(zoomProfile){await profileRetired(zoomProfile);await rm(zoomProfile,{recursive:true,force:true});zoomProfile=null;zoomBrowserIdentity=[];zoomProfileRetired=false;}
    activeSession=`ossie-project-owner182-${crypto.randomUUID().slice(0,8)}`;
    zoomProfile=await mkdtemp('/tmp/ossie-project-owner182-profile-'); zoomProfileRetired=false; cookie=owner.client.cookie;
    await browser('--profile',zoomProfile,'open',server.url.origin+'/__auth'); await observeZoomBrowser(zoomProfile,'creation182');
    for(const width of [1280,390]) {
      await begin(width); await browser('find','label','Project name','fill',`Late182 ${width}`);
      const start=projectCreationDelivery.records.length,held=projectCreationDelivery.control('POST','hold'); await formAction('Create Project',`creation182-${width}-submit`); await untilRecord(()=>held.entered,'actual committed201 held');
      const record=projectCreationDelivery.records[start]!; expect(projectCreationDelivery.records.slice(start)).toHaveLength(1);expect(record).toMatchObject({path:`/api/organizations/${org}/projects`,method:'POST',status:201,delivered:0,body:{name:`Late182 ${width}`,slug:`late182-${width}`,description:''}});const id=await committed(record); await pendingLocked(); await back();
      await reachable('Refresh overview',`creation182-${width}-retired-owner`); await evaluate('(()=>{globalThis.creation182Focus=document.activeElement;return true})()');
      const before=await captureOwner(`creation182-${width}-before-late201`); held.release(); projectCreationDelivery.release(); await settled();
      const after=await captureOwner(`creation182-${width}-after-late201`); expect(after).toEqual(before); expect(await evaluate('document.activeElement===globalThis.creation182Focus')).toBe(true); expect(await completePin()).toEqual(baseline); expect(await evaluate('location.pathname')).not.toBe(`/projects/${id}`);

      await begin(width); await browser('find','label','Project URL slug','fill',`invalid182-${width}`);
      const invalidStart=projectCreationDelivery.records.length,invalid=projectCreationDelivery.control('POST','hold'); await formAction('Create Project',`creation182-${width}-invalid-submit`); await untilRecord(()=>invalid.entered,'actual422 held');
      const rejected=projectCreationDelivery.records[invalidStart]!;expect(projectCreationDelivery.records.slice(invalidStart)).toHaveLength(1);expect(rejected).toMatchObject({path:`/api/organizations/${org}/projects`,method:'POST',status:422,delivered:0,body:{name:'',slug:`invalid182-${width}`,description:''}});expect(rejected.body.operationId).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/); expect(rejected.data.fields.name).toBeTruthy(); expect(await completePin()).toEqual(baseline); await pendingLocked(); await back();
      await click('Projects'); await wait(`new URL(location.href).searchParams.get('tab')==='projects'`); await click('Create Project'); await wait(`!!document.querySelector('[role=dialog] #create-project-name')`);
      await browser('find','label','Project name','fill',`Fresh182 ${width}`); await browser('find','label','Project URL slug','fill',`fresh182-${width}`); await evaluate('(()=>{globalThis.creation182Input=document.activeElement;return true})()');
      const fresh=await captureOwner(`creation182-${width}-before-late422`); invalid.release(); projectCreationDelivery.release(); await settled();
      const retained=await captureOwner(`creation182-${width}-after-late422`); expect(retained).toEqual(fresh); expect(await evaluate('document.activeElement===globalThis.creation182Input')).toBe(true); expect(await completePin()).toEqual(baseline);
      // The replacement form's own live validation still focuses its first invalid field.
      const nameRow=(await browser('snapshot','-i')).split('\n').find(row=>row.includes('textbox "Project name" [')),nameRef=nameRow?.match(/ref=(e\d+)/)?.[1];
      if(!nameRef)throw Error('Replacement Project name input unavailable');await browser('focus',`@${nameRef}`);await browser('press','Control+a');await browser('press','Backspace');
      expect(await evaluate(`({name:document.querySelector('#create-project-name').value,slug:document.querySelector('#create-project-slug').value})`)).toEqual({name:'',slug:`fresh182-${width}`});expect(await completePin()).toEqual(baseline);
      const liveInvalidStart=projectCreationDelivery.records.length;await formAction('Create Project',`creation182-${width}-live-invalid`); await wait(`document.querySelector('#create-project-name')?.getAttribute('aria-invalid')==='true'&&document.activeElement.id==='create-project-name'`);
      expect(projectCreationDelivery.records.slice(liveInvalidStart)).toHaveLength(1);expect(projectCreationDelivery.records[liveInvalidStart]).toMatchObject({path:`/api/organizations/${org}/projects`,method:'POST',status:422,delivered:422,body:{name:'',slug:`fresh182-${width}`,description:''}});
      expect(await evaluate('document.querySelector("#create-project-slug").value')).toBe(`fresh182-${width}`); expect(await completePin()).toEqual(baseline); await captureOwner(`creation182-${width}-live-invalid`); await formAction('Cancel',`creation182-${width}-cancel`); await wait(`!document.querySelector('[role=dialog]')`);

      await begin(width); await browser('find','label','Project name','fill',`Unknown182 ${width}`);
      const unknownStart=projectCreationDelivery.records.length; projectCreationDelivery.control('POST','lost'); await formAction('Create Project',`creation182-${width}-unknown-submit`); await wait(`Array.from(document.querySelectorAll('[role=dialog] button')).some(node=>(node.getAttribute('aria-label')||node.textContent)==='Check creation status'&&!node.disabled)`);
      const unknown=projectCreationDelivery.records[unknownStart]!;expect(projectCreationDelivery.records.slice(unknownStart)).toHaveLength(1);expect(unknown).toMatchObject({path:`/api/organizations/${org}/projects`,method:'POST',status:201,body:{name:`Unknown182 ${width}`,slug:`unknown182-${width}`,description:''}});const unknownId=await committed(unknown); expect(unknown.delivered).toBe(503); projectCreationDelivery.release(); await pendingLocked();
      const check=width===390?projectCreationDelivery.control('GET','hold',unknown.body.operationId):null; await formAction('Check creation status',`creation182-${width}-check`);
      if(check){await untilRecord(()=>check.entered,'actual Check200 held');const heldRead=projectCreationDelivery.records.slice(unknownStart).filter(row=>row.method==='GET');expect(heldRead).toHaveLength(1);expect(heldRead[0]).toMatchObject({path:`/api/organizations/${org}/project-operations/${unknown.body.operationId}`,status:200,delivered:0});expect(heldRead[0].data.project.id).toBe(unknownId);expect(await completePin()).toEqual(baseline);await back();await reachable('Refresh overview',`creation182-${width}-check-retired`);await evaluate('(()=>{globalThis.creation182Focus=document.activeElement;return true})()');const old=await captureOwner(`creation182-${width}-before-late-check`);check.release();projectCreationDelivery.release();await settled();const current=await captureOwner(`creation182-${width}-after-late-check`);expect(current).toEqual(old);expect(await evaluate('document.activeElement===globalThis.creation182Focus')).toBe(true);}
      else await wait(`location.pathname===${JSON.stringify('/projects/')}+${JSON.stringify(unknownId)}`);
      const recovery=projectCreationDelivery.records.slice(unknownStart).filter(row=>row.method==='GET');expect(recovery).toHaveLength(1);expect(recovery[0]).toMatchObject({path:`/api/organizations/${org}/project-operations/${unknown.body.operationId}`,status:200,delivered:200});expect(recovery[0].data.project.id).toBe(unknownId);expect(projectCreationDelivery.records.slice(unknownStart).filter(row=>row.method==='POST')).toHaveLength(1);expect(await completePin()).toEqual(baseline);
    }
    await Bun.write(join(evidence,'proof182.json'),JSON.stringify({records:projectCreationDelivery.records,widths:[1280,390],scope:'actual App/HTTP/SQL; real201/422 held after processing; lost delivery after real201; native browser Back; live and retired Check200; four declared Project/Owner/Audit/operation commits; prior seeded rows conserved'},null,2));
  }catch(error){await Bun.write(join(evidence,'failure182-state.json'),JSON.stringify({pin:await completePin(),records:projectCreationDelivery.records},null,2));await Bun.write(join(evidence,'failure182-snapshot.txt'),await browser('snapshot','-i').catch(()=>''));await browser('screenshot',join(evidence,'failure182.png'),'--full').catch(()=>{});throw error;}
  finally{projectCreationDelivery.release();projectCreationDelivery.organization=null;}
},240_000);
