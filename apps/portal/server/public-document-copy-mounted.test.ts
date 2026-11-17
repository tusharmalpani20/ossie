import {isDedicatedTestDatabasePath,isDedicatedTestDatabasePort} from './test-database-target';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { buildCaptureDraft, decodeDraft, documentPreviewPath } from '@ossie/shared';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { createApi } from './api';
import type { Session } from './core';

// Actual built App/public immutable Document reader and real HTTP/SQL. Clipboard
// success/refusal is a controlled in-page adapter; the system clipboard is never
// written. Normal public analytics are accounted separately from read-only Copy.
const enabled = Bun.env.OSSIE_BROWSER_ACCEPTANCE === '1';
const native = enabled ? test : test.skip;
const session = `ossie-document-copy156-${crypto.randomUUID().slice(0, 8)}`;
let storage: string, evidence: string, browserStarted = false;
let fixture: ReturnType<typeof createHttpFixture>;
let server: ReturnType<typeof Bun.serve>;
let owner: Awaited<ReturnType<typeof fixture.signup>>, org: string, project: string;
const analytics: Array<{ status: number; body: unknown }> = [];

async function browser(...args: string[]) {
  browserStarted = true;
  const child = Bun.spawn(['agent-browser', '--session', session, ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code) throw Error(`Copy156 ${args[0]}: ${err || out}`);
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
  storage = await mkdtemp('/tmp/ossie-document-copy156-storage-');
  evidence = await mkdtemp('/tmp/ossie-document-copy156-evidence-');
  fixture = createHttpFixture({ storageRoot: storage }, { schemaPrefix: 'ossie_document_copy156' });
  await fixture.setup();
  owner = await fixture.signup('copy156-author'); org = await fixture.organization(owner.client, 'copy156-organization');
  project = (await fixture.request(`/api/organizations/${org}/projects`, owner.client,
    { name: 'Copy156 Project', slug: 'copy156-project' })).data.project.id;
  let api: ReturnType<typeof createApi>;
  const dist = resolve('apps/portal/dist');
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/__auth') return new Response('Synthetic session installed.',
      { headers: { 'Set-Cookie': `${owner.client.cookie}; Path=/; HttpOnly; SameSite=Lax` } });
    if (path.startsWith('/api/')) {
      const body = req.method === 'POST' && path.endsWith('/analytics') ? await req.clone().json() : undefined;
      const response = await api(req);
      if (body) analytics.push({ body, status: response.status });
      return response;
    }
    if (/^\/(assets|brand)\/[a-zA-Z0-9_.-]+$/.test(path)) return new Response(Bun.file(dist + path));
    return new Response(Bun.file(join(dist, 'index.html')), { headers: { 'Content-Type': 'text/html' } });
  } });
  api = createApi(fixture.db, server.url.origin, { storageRoot: storage });
});
afterAll(async () => {
  if (!enabled) return;
  try { if (browserStarted) await browser('close'); } finally {
    server?.stop(true);
    try { await fixture?.teardown(); } finally { if (storage) await rm(storage, { recursive: true, force: true }); }
  }
  console.info('Closed copy156 fixture', JSON.stringify({ schema: fixture?.schema, storage, evidence, session }));
});

async function capturedDocument() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 4, background: '#6C4DF6' } }).png().toBuffer();
  const response = await fetch(`${server.url.origin}/api/projects/${project}/media/uploads/${crypto.randomUUID()}?filename=copy156.png`, {
    method: 'POST', headers: { cookie: owner.client.cookie, origin: server.url.origin, 'content-type': 'image/png' }, body: new Uint8Array(bytes)
  });
  expect(response.status).toBe(201);
  const asset = (await response.json()).asset.id as string;
  const bootstrap = buildCaptureDraft('document', 'Shared Document156', 'Immutable Copy acceptance', [
    { assetId: asset, width: 800, height: 600, instruction: 'Public Step156', altText: 'Protected original156', sourceUrl: null, click: { x: .2, y: .3 } }
  ]);
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: project, organizationId: org }, bootstrap, 'capture', [asset]));
  const id = created.content.id as string;
  const draft = (await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`)[0];
  const canonical = decodeDraft(new Uint8Array(draft.encoded_state));
  const publication = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, {
    generation: 1, revision: draft.revision, draftDigest: createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
  });
  expect(publication.status).toBe(200);
  const link = await request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, {
    publicationId: publication.data.operation.publication.id, name: 'Copy156 Link', slug: 'reader156', expiresAt: null
  });
  expect(link.status).toBe(200);
  const media = (await fixture.db`SELECT original_key,thumbnail_key FROM media_assets WHERE id=${asset}`)[0];
  return { id, asset, bytes, link: link.data.operation.link,
    original: join(storage, media.original_key), thumbnail: join(storage, media.thumbnail_key),
    thumbnailBytes: await readFile(join(storage, media.thumbnail_key)) };
}
async function pin(id: string) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${id}`,
    project: (await fixture.db`SELECT * FROM projects WHERE id=${project}`)[0],
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${id}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${id} ORDER BY revision`,
    audit: await fixture.db`SELECT * FROM audit_events WHERE target_id=${id} ORDER BY id`,
    projectAudit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${project} ORDER BY id`,
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${project} ORDER BY id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${project} ORDER BY asset_id,reference_kind,reference_id`,
    publications: await fixture.db`SELECT * FROM document_publications WHERE content_id=${id} ORDER BY id`,
    links: await fixture.db`SELECT * FROM document_links WHERE content_id=${id} ORDER BY id`
  };
}
async function focus(name: string, phase: string, role = 'button') {
  const snapshot = await browser('snapshot', '-i');
  const ref = snapshot.split('\n').find(line => line.includes(`${role} "${name}"`))?.match(/\bref=(\w+)/)?.[1];
  if (!ref) throw Error(`Missing native ${name}: ${snapshot}`);
  await browser('focus', `@${ref}`);
  const state = await evaluate(`(()=>{
    const b=document.activeElement,r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {name:b.getAttribute('aria-label')||b.textContent.trim(),disabled:b.disabled,height:r.height,width:r.width,
      visible:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth,hit:b===hit||b.contains(hit),
      rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},viewport:[innerWidth,innerHeight],scrollWidth:document.documentElement.scrollWidth};
  })()`);
  await Bun.write(join(evidence, `focus-${phase}.json`), JSON.stringify(state, null, 2));
  expect(state).toMatchObject({ disabled: false, visible: true, hit: true });
  expect(state.height).toBeGreaterThanOrEqual(44);
  expect(state.width).toBeGreaterThanOrEqual(44);
  expect(state.scrollWidth).toBeLessThanOrEqual(state.viewport[0]);
}
async function clipboard(mode: 'success' | 'refuse') {
  // This controls only the clipboard API outcome. Copy's native activation and
  // its authorization HTTP request still use the production reader/component.
  await evaluate(`window.__copy156=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{
    window.__copy156.push(value);${mode === 'refuse' ? "throw Error('Controlled clipboard refusal');" : ''}
  }}});true`);
}
async function screenshot(name: string) {
  await browser('snapshot', '-i');
  await browser('screenshot', join(evidence, `${name}.png`));
}
async function until(check: () => Promise<boolean>, name: string) {
  const deadline = Date.now() + 7000;
  while (!await check()) { if (Date.now() > deadline) throw Error(`Timed out: ${name}`); await Bun.sleep(15); }
}

native('actual public Document Copy confirms canonical URL, exposes selectable fallback and clears revoked context', async () => {
  const saved = await capturedDocument(), before = await pin(saved.id);
  const address = '/copy156-organization/copy156-project/share/reader156';
  const canonical = server.url.origin + address;
  try {
    for (const width of [1280, 390, 320]) {
      await browser('set', 'viewport', String(width), width === 1280 ? '900' : '844');
      await open(address);
      await browser('wait', '--text', 'Shared Document156');
      await browser('wait', '--fn', "Array.from(document.querySelectorAll('.document-reader img')).some(img=>img.complete&&img.naturalWidth===800&&img.naturalHeight===600)");
      await evaluate('document.fonts.ready.then(()=>true)');
      // Progress requires a genuinely exposed Step, not just a loaded screenshot.
      await browser('scrollintoview', '[data-reader-step]');
      await until(async () => analytics.some(row => (row.body as {kind:string}).kind === 'reached'), 'visible public Step progress');
      const font = await evaluate(`({status:document.fonts.status,family:getComputedStyle(document.querySelector('.public-document-header')).fontFamily})`);
      expect(font.status).toBe('loaded');
      expect(font.family.length).toBeGreaterThan(0);
      await Bun.write(join(evidence, `font-${width}.json`), JSON.stringify(font));
      await clipboard('success');
      await focus('Copy link', `copy-${width}`);
      await browser('press', 'Enter');
      await browser('wait', '--text', 'Link copied.');
      expect(await evaluate('window.__copy156')).toEqual([canonical]);
      expect(await evaluate("!!document.querySelector('#public-document-copy-url')")).toBe(false);
      await screenshot(`copied-${width}`);
      expect(await pin(saved.id)).toEqual(before);

      await clipboard('refuse');
      await focus('Copy link', `fallback-${width}`);
      await browser('press', 'Enter');
      await browser('wait', '--text', 'Copy was not allowed. Select the full URL and copy it manually.');
      await focus('Public Link URL', `selectable-${width}`, 'textbox');
      expect(await evaluate(`(()=>{const b=document.activeElement;return {value:b.value,readOnly:b.readOnly,start:b.selectionStart,end:b.selectionEnd}})()`))
        .toEqual({ value: canonical, readOnly: true, start: 0, end: canonical.length });
      await screenshot(`fallback-${width}`);
      expect(await pin(saved.id)).toEqual(before);
    }
    // Direct compact-mode route, not an iframe or browser-framing acceptance.
    await open(address + '?embed=1');
    await browser('wait', '--text', 'Shared Document156');
    await clipboard('success');
    await focus('Copy link', 'public-embed');
    await browser('press', 'Enter');
    await browser('wait', '--text', 'Link copied.');
    expect(await evaluate('window.__copy156')).toEqual([canonical]);
    await screenshot('public-embed');
    expect(await pin(saved.id)).toEqual(before);

    await open(documentPreviewPath({ contentId: saved.id, linkId: saved.link.id }));
    await browser('wait', '--text', 'Shared Document156');
    expect(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>(b.ariaLabel||b.textContent.trim())==='Copy link')")).toBe(false);
    await screenshot('private-preview-no-copy');
    expect(await pin(saved.id)).toEqual(before);

    await open(address);
    await browser('wait', '--text', 'Shared Document156');
    await clipboard('refuse');
    await focus('Copy link', 'before-revoke'); await browser('press', 'Enter');
    await browser('wait', '--text', 'Public Link URL');
    expect((await request(`/api/contents/${saved.id}/link-revoke-operations/${crypto.randomUUID()}`, {
      linkId: saved.link.id, revision: saved.link.revision
    })).status).toBe(200);
    const revoked = await pin(saved.id);
    for (const key of ['content', 'draft', 'history', 'media', 'references', 'publications'] as const)
      expect(revoked[key]).toEqual(before[key]);
    expect(revoked.project).toEqual({...before.project,revision:before.project.revision+1,updated_at:revoked.project.updated_at});
    expect(revoked.audit).toEqual(before.audit);
    expect(revoked.projectAudit.length).toBe(before.projectAudit.length + 1);
    expect(revoked.projectAudit.filter((row:{id:string})=>!before.projectAudit.some((prior:{id:string})=>prior.id===row.id)))
      .toMatchObject([{operation:'content.document.link_revoked',target_id:saved.link.id,actor_id:owner.userId}]);
    await focus('Copy link', 'fresh-denial'); await browser('press', 'Enter');
    await browser('wait', '--text', 'This shared page isn’t available');
    const cleared = await evaluate(`({body:document.body.textContent,reader:!!document.querySelector('.document-reader'),url:!!document.querySelector('#public-document-copy-url')})`);
    expect(cleared.reader).toBe(false); expect(cleared.url).toBe(false);
    expect(cleared.body).not.toContain('Shared Document156');
    expect(cleared.body).not.toContain('Public Step156');
    expect(cleared.body).not.toContain(canonical);
    await screenshot('fresh-denial-cleared');
    expect(await pin(saved.id)).toEqual(revoked);
    expect(await readFile(saved.original)).toEqual(saved.bytes);
    expect(await readFile(saved.thumbnail)).toEqual(saved.thumbnailBytes);

    await until(async () => analytics.some(row => (row.body as {kind:string}).kind === 'view') &&
      analytics.some(row => (row.body as {kind:string}).kind === 'reached'), 'actual public view/progress');
    expect(analytics.every(row => row.status === 204)).toBe(true);
    const visits = await fixture.db`SELECT * FROM document_link_visits WHERE content_id=${saved.id}`;
    const events = await fixture.db`SELECT e.*,v.visit_digest FROM document_link_events e
      JOIN document_link_visits v ON v.id=e.visit_id WHERE e.content_id=${saved.id}`;
    const views = analytics.filter(row => (row.body as {kind:string}).kind === 'view');
    const reached = analytics.filter(row => (row.body as {kind:string}).kind === 'reached');
    const digest = (visitKey: string) => createHash('sha256')
      .update(`ossie:document-link-visit:${saved.link.id}:${visitKey}`).digest('hex');
    const expectedVisits = [...new Set(views.map(row => digest((row.body as {visitKey:string}).visitKey)))].sort();
    expect(visits.map((row:{visit_digest:string}) => row.visit_digest).sort()).toEqual(expectedVisits);
    // This canonical fixture has exactly one final Step. Every accepted reached
    // event therefore creates both reached and completed, independently per visit.
    const expectedEvents = [...new Set(reached.flatMap(row => {
      const body = row.body as {visitKey:string;stepId:string};
      return ['reached', 'completed'].map(kind => `${digest(body.visitKey)}/${body.stepId}/${kind}`);
    }))].sort();
    expect(events.map((row:{visit_digest:string;step_id:string;kind:string}) =>
      `${row.visit_digest}/${row.step_id}/${row.kind}`).sort()).toEqual(expectedEvents);
    await Bun.write(join(evidence, 'analytics.json'), JSON.stringify({ analytics, visits, events }, null, 2));
  } catch (error) {
    await screenshot('terminal-failure').catch(() => {});
    throw error;
  }
}, 120000);
