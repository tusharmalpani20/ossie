import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AppearancePresetId } from '@ossie/shared';
import { appearanceFontPairs } from '@ossie/ui/lib/appearance';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import { createCollaboration } from './collaboration';
import { runFreshSourceProcess } from './fresh-source-process';

// Actual built App and authenticated HTTP/SQL. Only delivery holds/refusals are
// controlled; no successful authority or collection payload is fabricated.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const themes: AppearancePresetId[] = ['midnight-signal', 'atelier', 'quiet-current', 'confetti', 'citrus-field', 'ossie-pop'];
const widths: Record<AppearancePresetId, number> = { 'midnight-signal': 1, atelier: 1, 'quiet-current': 1, confetti: 2, 'citrus-field': 2, 'ossie-pop': 2 };
const session = `ossie-collection168-${crypto.randomUUID().slice(0, 8)}`;
let fixture: ReturnType<typeof createHttpFixture>, service: Awaited<ReturnType<typeof createCollaboration>>, server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, emptyOwner: typeof owner;
let org: string, emptyOrg: string, project: string, storage: string, evidence: string;
let cookie = '', browserStarted = false;
let delivery: { path: string; mode: 'hold' | 'fail'; hits: number; release: () => void; waiting: Promise<void> } | null = null;
const operations: { id: string; organization: string; changed: boolean; auditId: string | null; revision: number }[] = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const result = await runFreshSourceProcess({ command: ['agent-browser', '--session', session, ...args], cwd: process.cwd(),
    env: { PATH: Bun.env.PATH! }, deadlineMs: 30_000, maxBytes: 2 * 1024 * 1024 });
  if (result.exit) throw Error(`Collection168 ${args[0]}: ${result.stderr || result.stdout}`);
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
  operations.push({ id, organization, changed, auditId: receipt.auditId, revision: receipt.revision });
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
  for (const item of measured.items) expect(item.borders).toEqual(Array(4).fill(`${widths[preset]}px`));
}
async function reachable(name: string, label: string) {
  const snapshot = await browser('snapshot', '-i');
  const line = snapshot.split('\n').find(row => row.includes(`- button ${JSON.stringify(name)} [`));
  const ref = line?.match(/ref=(e\d+)/)?.[1];
  if (!ref) throw Error(`Visible native button unavailable: ${name}`);
  await browser('focus', `@${ref}`);
  const value = await evaluate(`(() => {const b=document.activeElement,r=b.getBoundingClientRect(),footer=document.querySelector('.workspace-compact-bottom'),f=footer?.getBoundingClientRect();return {name:b.getAttribute('aria-label')||b.textContent.trim(),rect:r.toJSON(),height:innerHeight,footer:f?.height>0?f.top:innerHeight,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===b};})()`);
  await Bun.write(join(evidence, `${label}-focus.json`), JSON.stringify(value, null, 2));
  expect(value.name).toBe(name); expect(value.rect.width).toBeGreaterThanOrEqual(44); expect(value.rect.height).toBeGreaterThanOrEqual(44);
  expect(value.rect.top).toBeGreaterThanOrEqual(0); expect(value.rect.bottom).toBeLessThanOrEqual(Math.min(value.height, value.footer)); expect(value.hit).toBe(true);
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
  if (target.hostname !== '127.0.0.1' || target.port !== '5432' || target.pathname !== '/ossie_rebuild' || target.search || target.hash) throw Error('Use only the authorized local acceptance database.');
  storage = await mkdtemp('/tmp/ossie-collection168-storage-'); evidence = await mkdtemp('/tmp/ossie-collection168-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_collection168' }); await fixture.setup();
  owner = await fixture.signup('collection168-author'); org = await fixture.organization(owner.client, 'collection168-organization');
  for (const [name, slug] of [['Saved168 Project', 'saved168-project'], ['Other168 Project', 'other168-project']]) {
    const created = await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name, slug }); expect(created.status).toBe(201);
    if (!project) project = created.data.project.id;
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
      const response = await api(req), held = delivery;
      if (held && req.method === 'GET' && path === held.path) {
        held.hits++; expect(response.status).toBe(200);
        if (held.mode === 'fail') return Response.json({ error: 'Controlled collection delivery unavailable.' }, { status: 503 });
        // The actual authorized response is withheld, never substituted with data.
        await Promise.race([held.waiting, new Promise<void>(resolve => { if (req.signal.aborted) resolve(); else req.signal.addEventListener('abort', () => resolve(), { once: true }); })]);
      }
      return response;
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  service = await createCollaboration(fixture.db, server.url.origin, { storageRoot: storage }); api = createApi(fixture.db, server.url.origin, { storageRoot: storage }, service);
});
afterAll(async () => {
  if (!enabled) return;
  delivery?.release(); delivery = null;
  try { if (browserStarted) await browser('close'); } finally {
    try { await service?.close(); } finally { server?.stop(true); try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); } }
  }
  console.info(JSON.stringify({ schema: fixture?.schema, storage, evidence, session, closed: true }));
});

native('saved six-theme collections, loading/refusal and empty pages retain native navigation and data', async () => {
  const baseline = await pin(), orgBefore = await fixture.db`SELECT * FROM organizations ORDER BY id`;
  for (const rows of [baseline.media, baseline.references, baseline.publications, baseline.links, baseline.visits, baseline.events]) expect(rows).toEqual([]);
  try {
    for (const preset of themes) {
      await appearance(owner, org, preset);
      for (const width of [1280, 320]) {
        await open(owner, '/?tab=home', width);
        await wait(`!!document.querySelector('.organization-overview-recents button')&&!!document.querySelector('.project-row')`);
        await capture(preset, width, 'overview-populated', ['.organization-overview-total', '.organization-overview-recents', '.collection-card']);
        await reachable('Refresh overview', `${preset}-${width}-overview`);
        await click('Projects'); await wait(`!!document.querySelector('.project-row')`);
        await capture(preset, width, 'projects-populated', ['.collection-card']);
        const thin = await evaluate(`({row:getComputedStyle(document.querySelector('.project-row')).borderBottomWidth,role:getComputedStyle(document.querySelector('.project-role-badge')).borderTopWidth})`);
        expect(thin).toEqual({ row: '1px', role: '1px' });
        await reachable('Search', `${preset}-${width}-projects`);
        await click('Saved168 Project'); await wait(`!!document.querySelector('.project-overview-panel')`);
        await click('Overview'); await wait(`!!document.querySelector('.organization-overview-recents')`);
        expect(await pin()).toEqual(baseline);
      }
    }
    for (const preset of ['midnight-signal', 'ossie-pop'] as const) {
      await appearance(owner, org, preset); await appearance(emptyOwner, emptyOrg, preset);
      for (const width of [1280, 320]) {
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
        await open(emptyOwner, '/?tab=home', width); await browser('wait', '--text', 'No recent work yet.');
        await capture(preset, width, 'overview-empty', ['.organization-overview-total', '.organization-overview-recents', '.collection-card']);
        expect(await evaluate(`getComputedStyle(document.querySelector('.organization-overview-empty')).borderTopWidth`)).toBe('1px');
        await click('Projects'); await browser('wait', '--text', 'Create your first Project');
        await capture(preset, width, 'projects-empty', ['.collection-card']);
        expect(await pin()).toEqual(baseline);
      }
    }
    const finalOrgs: Record<string, any>[] = await fixture.db`SELECT * FROM organizations ORDER BY id`;
    const allowed = ['internal_theme', 'internal_font_pair', 'internal_appearance_saved_at', 'internal_appearance_actor_id', 'internal_appearance_actor_name', 'appearance_revision'];
    for (const original of orgBefore as Record<string, any>[]) {
      const current = finalOrgs.find(row => row.id === original.id)!;
      const stripped = (row: Record<string, any>) => Object.fromEntries(Object.entries(row).filter(([key]) => !allowed.includes(key)));
      expect(stripped(current)).toEqual(stripped(original));
      expect(Number(current.appearance_revision)).toBe(Number(original.appearance_revision) + operations.filter(op => op.organization === original.id && op.changed).length);
    }
    const savedOps: { operation_id: string; audit_event_id: string | null; changed: boolean }[] = await fixture.db`SELECT operation_id,audit_event_id,changed FROM organization_appearance_operations ORDER BY operation_id`;
    expect(savedOps).toEqual(operations.map(op => ({ operation_id: op.id, audit_event_id: op.auditId, changed: op.changed })).sort((a, b) => a.operation_id.localeCompare(b.operation_id)));
    const audits = await fixture.db`SELECT id::text,actor_id::text,organization_id::text,operation FROM audit_events WHERE operation='organization.appearance.changed' ORDER BY id`;
    expect(audits.length).toBe(operations.filter(op => op.changed).length);
    for (const op of operations.filter(op => op.changed)) expect(audits.find((row: any) => row.id === op.auditId)).toMatchObject({ actor_id: op.organization === org ? owner.userId : emptyOwner.userId, organization_id: op.organization, operation: 'organization.appearance.changed' });
    expect(await pin()).toEqual(baseline);
    await Bun.write(join(evidence, 'proof.json'), JSON.stringify({ themes, widths, operations, mediaPublicationLinks: 'empty/no creation only', scope: 'built App collections; controlled loading/refusal; no all-surface or device claim' }, null, 2));
  } catch (error) {
    delivery?.release(); delivery = null;
    await Bun.write(join(evidence, 'failure-snapshot.txt'), await browser('snapshot', '-i').catch(() => 'Snapshot unavailable'));
    await browser('screenshot', join(evidence, 'failure.png'), '--full').catch(() => {});
    throw error;
  }
}, 600_000);
