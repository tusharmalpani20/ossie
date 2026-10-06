import { afterAll, beforeAll, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { access, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import {
  buildCaptureDraft, createDemoGuide, createId, decodeDraft,
  type DemoDraft, type DocumentDraft,
} from '@ossie/shared';
import { createApi } from './api';
import { migrate } from './database';
import { createContent } from './content-store';
import { ApiError, type Session } from './core';
import { commitCollaborationUpdate } from './collaboration-store';
import { readProjectSharedLinks } from './project-shared-links';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

// This suite deliberately retains its exact synthetic schema/media pending cleanup
// authorization. It never uses createHttpFixture's automatic DROP/rm teardown.
const schema = `ossie_shared_links_086_${crypto.randomUUID().replaceAll('-', '')}`;
const storage = { storageRoot: '', maxFileBytes: 1048576 };
const ownership = `/tmp/${schema}-ownership.json`;
let admin: SQL, db: SQL, server: ReturnType<typeof Bun.serve>, origin: string;
type Client = { cookie: string };
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');

beforeAll(async () => {
  if (!Bun.env.DATABASE_URL) throw Error('Configure the existing test PostgreSQL with --env-file=.env.local.');
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-shared-links-086-'));
  admin = new SQL(Bun.env.DATABASE_URL);
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const url = new URL(Bun.env.DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema},public`);
  db = new SQL({ url: url.toString(), max: 4 });
  await migrate(db);
  server = Bun.serve({ port: 0, fetch: createApi(db, undefined, storage) });
  origin = server.url.origin;
  await writeFile(ownership, JSON.stringify({ schema, media: storage.storageRoot, origin, pid: process.pid,
    qualification: 'Synthetic HTTP suite only; cleanup retained pending authorization.' }, null, 2), { mode: 0o600 });
  console.info('Owned Shared Links test resources:', JSON.stringify({ schema, media: storage.storageRoot, origin, ownership }));
});
afterAll(async () => {
  await server?.stop(true);
  await db?.close();
  if (admin) {
    expect((await admin`SELECT count(*)::int n FROM pg_namespace WHERE nspname=${schema}`)[0].n).toBe(1);
    await admin.close();
  }
  expect(await access(storage.storageRoot).then(() => true, () => false)).toBe(true);
  expect(await fetch(origin).then(() => false, () => true)).toBe(true);
  console.info('Owned server stopped and DB handles closed; exact synthetic schema/media retained:', schema, storage.storageRoot);
});
async function request(path: string, client: Client = { cookie: '' }, body?: object) {
  const response = await fetch(`${origin}${path}`, { method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { 'content-type': 'application/json', origin } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const cookie = response.headers.get('set-cookie');
  if (cookie) client.cookie = cookie.split(';')[0]!;
  return { status: response.status, data: await response.json(), headers: response.headers };
}
async function signup(label: string) {
  const client = { cookie: '' };
  const result = await request('/api/auth/signup', client, { name: label, email: `${label}@example.test`,
    password: 'test-password-123', confirmation: 'test-password-123' });
  expect(result.status).toBe(201);
  return { client, userId: result.data.user.id as string };
}
async function setup(label: string) {
  const actor = await signup(label);
  const organization = await request('/api/organizations', actor.client, { name: label, slug: label });
  expect(organization.status).toBe(201);
  const organizationId = organization.data.activeOrganizationId as string;
  const project = await request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const assetId = createId(), key = newStorageKey(), thumbnail = newStorageKey();
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#6677ee' } }).png().toBuffer();
  await writeMediaFile(storage, key, bytes);
  await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
  await db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'private.png','Private image','image/png',9,7,${bytes.length},${hash(bytes)},${key},${thumbnail})`;
  return { actor, organizationId, projectId, auth, assetId, key, bytes, label };
}
type Setup = Awaited<ReturnType<typeof setup>>;
async function publish(s: Setup, kind: 'document' | 'demo', title: string) {
  const seed = buildCaptureDraft(kind, title, '', [{ assetId: s.assetId, width: 9, height: 7,
    instruction: 'Only item', altText: 'Blue reference', sourceUrl: null, click: { x: .2, y: .4 } }]);
  if (kind === 'demo') {
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, seed.state);
      const screen = (seed.canonical as DemoDraft).chapters[0]!.screens[0]!;
      createDemoGuide(doc, createId(), { title: 'Finish', accessibleText: 'Finish this Demo', point: { x: .1, y: .2 },
        destination: { type: 'finish' } }, { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null }, {});
      seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
    } finally { doc.destroy(); }
  }
  const created = await db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.organizationId }, seed, 'capture', [s.assetId]));
  const id = created.content.id as string;
  const result = await request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
    { generation: 1, revision: 1, draftDigest: hash(JSON.stringify(seed.canonical)) });
  expect(result.status).toBe(200);
  return { ...s, id, kind, seed, publicationId: result.data.operation.publication.id as string };
}
type Published = Awaited<ReturnType<typeof publish>>;
async function link(s: Published, slug: string, name = slug, expiresAt: string | null = null) {
  const result = await request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name, slug, expiresAt });
  expect(result.status).toBe(200);
  return result.data.operation.link as { id: string; revision: number; kind: string; createdAt: string; publicationId: string };
}
function collection(s: Setup, query: Partial<{ q: string; kind: string; status: string; sort: string; page: number; pageSize: number }> = {}, client = s.actor.client) {
  const params = new URLSearchParams({ q: '', kind: 'all', status: 'all', sort: 'newest', page: '1', pageSize: '25' });
  for (const [key, value] of Object.entries(query)) params.set(key, String(value));
  return request(`/api/projects/${s.projectId}/shared-links?${params}`, client);
}
async function pin(s: Setup) {
  const tables = ['contents', 'content_drafts', 'content_history', 'document_publications', 'demo_publications',
    'document_publication_operations', 'demo_publication_operations', 'audit_events', 'media_assets', 'media_references',
    'document_links', 'demo_links', 'document_link_operations', 'demo_link_operations', 'document_link_visits', 'demo_link_visits',
    'document_link_events', 'demo_link_events'];
  const rows: Record<string, unknown> = {};
  for (const table of tables) rows[table] = await db.unsafe(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE project_id=$1::ulid ORDER BY to_jsonb(t)::text`, [s.projectId]);
  rows.project = await db`SELECT * FROM projects WHERE id=${s.projectId}`;
  rows.original = hash(await readMediaFile(storage, s.key));
  return rows;
}

test('Project Shared Links lists an existing immutable Link without authoring writes', async () => {
  const s = await setup('shared-links-red'), document = await publish(s, 'document', 'Saved instructions');
  const created = await link(document, 'reader', 'Internal label'), before = await pin(s);
  const result = await collection(s);
  expect(await pin(s)).toEqual(before);
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ projectId: s.projectId, canManage: true, total: 1,
    counts: { total: 1, active: 1, expired: 0, revoked: 0 },
    items: [{ link: { id: created.id, kind: 'document', publicationId: document.publicationId }, contentTitle: 'Saved instructions', views: 0 }] });
}, 10000);

async function ingest(s: Published, slug: string, body: object) {
  return fetch(`${origin}/api/public/${s.kind === 'document' ? 'documents' : 'links'}/${s.label}/${s.label}/${slug}/analytics`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin,
      'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty',
      'user-agent': 'Ossie synthetic browser test' }, body: JSON.stringify(body),
  });
}
async function nextPublication(s: Published) {
  const row = (await db`SELECT encoded_state,revision FROM content_drafts WHERE content_id=${s.id}`)[0];
  const native = new Y.Doc(); let canonical;
  try {
    Y.applyUpdate(native, new Uint8Array(row.encoded_state));
    const vector = Y.encodeStateVector(native);
    (native.getMap('draft').get('summary') as Y.Text).insert(0, 'Later saved copy. ');
    await commitCollaborationUpdate(db, s.auth, s.id, 1, Y.encodeStateAsUpdate(native, vector), row.revision);
    canonical = decodeDraft(Y.encodeStateAsUpdate(native));
  } finally { native.destroy(); }
  const result = await request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
    { generation: 1, revision: row.revision + 1, draftDigest: hash(JSON.stringify(canonical)) });
  expect(result.status).toBe(200);
  return { ...s, publicationId: result.data.operation.publication.id as string };
}

test('mixed collection keeps exact immutable targets, current titles, whole counts and literal search', async () => {
  const s = await setup('shared-mixed'), document = await publish(s, 'document', 'Historical title');
  const old = await link(document, 'original', 'Launch %_ reference');
  const later = await nextPublication(document), current = await link(later, 'later', 'Later label');
  const demo = await publish(s, 'demo', 'Demo title');
  const deadline = new Date(Date.now() + 1000).toISOString();
  const expired = await link(demo, 'expired', 'Expired label', deadline);
  const revoked = await link(demo, 'revoked', 'Revoked label', deadline);
  expect((await request(`/api/contents/${demo.id}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client,
    { linkId: revoked.id, revision: 1 })).status).toBe(200);
  await db`UPDATE contents SET title='Current Alpha title' WHERE id=${document.id}`;
  const foreign = await setup('shared-foreign'), foreignDoc = await publish(foreign, 'document', 'Foreign secret');
  await link(foreignDoc, 'foreign-reader');
  await Bun.sleep(1050);
  const before = await pin(s), all = await collection(s);
  expect(all.status).toBe(200);
  expect(all.data).toMatchObject({ total: 4, counts: { total: 4, active: 2, expired: 1, revoked: 1 }, publicBaseUrl: origin });
  const rows = all.data.items as Array<{ link: { id: string; kind: string; publicationId: string }; contentTitle: string; publishedAt: string }>;
  expect(rows.find(row => row.link.id === old.id)).toMatchObject({ contentTitle: 'Current Alpha title', link: { publicationId: document.publicationId } });
  expect(rows.find(row => row.link.id === current.id)?.link.publicationId).toBe(later.publicationId);
  expect(new Set(rows.map(row => row.link.kind))).toEqual(new Set(['document', 'demo']));
  expect(JSON.stringify(all.data)).not.toContain('Foreign secret');
  expect((await collection(s, { q: 'ALPHA' })).data.total).toBe(2);
  expect((await collection(s, { q: '%_' })).data.items.map((row: { link: { id: string } }) => row.link.id)).toEqual([old.id]);
  expect((await collection(s, { q: 'Historical title' })).data.total).toBe(0);
  expect((await collection(s, { q: ' Alpha ' })).data.total).toBe(2);
  expect((await collection(s, { q: 'no match' })).data).toMatchObject({ total: 0, counts: all.data.counts, items: [] });
  for (const [status, id] of [['expired', expired.id], ['revoked', revoked.id]]) {
    const filtered = await collection(s, { kind: 'demo', status });
    expect(filtered.status).toBe(200);
    expect(filtered.data).toMatchObject({ total: 1, counts: all.data.counts, items: [{ link: { id } }] });
  }
  expect(all.headers.get('cache-control')).toBe('no-store');
  expect(all.headers.get('referrer-policy')).toBe('no-referrer');
  expect(all.headers.get('x-content-type-options')).toBe('nosniff');
  expect(await pin(s)).toEqual(before);
}, 10000);

test('25/50/100 pages share full counts and order at canonical milliseconds before durable IDs', async () => {
  const s = await setup('shared-pages'), document = await publish(s, 'document', 'Page instructions');
  for (let index = 0; index < 26; index++) await link(document, `page-${index}`, `Name ${index}`);
  const rows = await db`SELECT id::text,create_audit_id::text FROM document_links WHERE project_id=${s.projectId} ORDER BY id DESC`;
  for (let index = 0; index < rows.length; index++) {
    // Deliberately invert sub-millisecond time against the two largest IDs.
    const instant = index === 0 ? '2026-10-01T12:00:00.123001Z' : index === 1 ? '2026-10-01T12:00:00.123999Z' : '2026-10-01T12:00:00.000Z';
    await db`UPDATE document_links SET created_at=${instant}::timestamptz WHERE id=${rows[index].id}`;
    await db`UPDATE audit_events SET summary=jsonb_set(summary,'{createdAt}',to_jsonb(${new Date(instant).toISOString()}::text)) WHERE id=${rows[index].create_audit_id}`;
  }
  const before = await pin(s), first = await collection(s), second = await collection(s, { page: 2 });
  expect(first.status).toBe(200); expect(second.status).toBe(200);
  expect(first.data.items).toHaveLength(25); expect(second.data.items).toHaveLength(1);
  expect(first.data.total).toBe(26); expect(second.data.counts).toEqual(first.data.counts);
  const expected = await db`SELECT id::text FROM document_links WHERE project_id=${s.projectId} ORDER BY date_trunc('milliseconds',created_at) DESC,id DESC`;
  expect([...first.data.items, ...second.data.items].map((row: { link: { id: string } }) => row.link.id)).toEqual(expected.map((row: { id: string }) => row.id));
  expect(first.data.items.slice(0, 2).map((row: { link: { id: string } }) => row.link.id)).toEqual(rows.slice(0, 2).map((row: { id: string }) => row.id));
  const oldest = await collection(s, { sort: 'oldest', pageSize: 50 });
  expect(oldest.status).toBe(200);
  expect(oldest.data.items.map((row: { link: { id: string } }) => row.link.id)).toEqual(expected.map((row: { id: string }) => row.id).reverse());
  for (const pageSize of [50, 100]) {
    const result = await collection(s, { pageSize });
    expect(result.status).toBe(200); expect(result.data.items).toHaveLength(26);
    expect(result.data.counts).toEqual(first.data.counts);
  }
  expect((await collection(s, { page: 1000000 })).data).toMatchObject({ total: 26, items: [] });
  expect(await pin(s)).toEqual(before);
}, 10000);

test('views count retained visits through asOf, never multiplied by progress or shared with other Links', async () => {
  const s = await setup('shared-views'), document = await publish(s, 'document', 'Viewed instructions'), demo = await publish(s, 'demo', 'Viewed Demo');
  const docLink = await link(document, 'doc-view'), demoLink = await link(demo, 'demo-view'), zero = await link(demo, 'zero-view');
  const key = Buffer.alloc(32, 1).toString('hex'), futureKey = Buffer.alloc(32, 2).toString('hex');
  expect((await ingest(document, 'doc-view', { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(document, 'doc-view', { kind: 'view', visitKey: key })).status).toBe(204);
  const step = (document.seed.canonical as DocumentDraft).sections.flatMap(section => section.blocks).find(block => block.type === 'step')!;
  expect((await ingest(document, 'doc-view', { kind: 'reached', visitKey: key, stepId: step.id })).status).toBe(204);
  expect((await ingest(document, 'doc-view', { kind: 'view', visitKey: futureKey })).status).toBe(204);
  const tomorrow = new Date(Date.now() + 86400000), tomorrowExpiry = new Date(tomorrow.getTime() + 1800000);
  await db`UPDATE document_link_visits SET opened_at=${tomorrow},expires_at=${tomorrowExpiry}
    WHERE link_id=${docLink.id} AND id=(SELECT id FROM document_link_visits WHERE link_id=${docLink.id} ORDER BY opened_at DESC,id DESC LIMIT 1)`;
  const screen = (demo.seed.canonical as DemoDraft).chapters[0]!.screens[0]!;
  const finish = screen.overlays.find(guide => guide.type === 'guide' && guide.destination.type === 'finish')!;
  expect((await ingest(demo, 'demo-view', { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(demo, 'demo-view', { kind: 'reached', visitKey: key, screenId: screen.id })).status).toBe(204);
  expect((await ingest(demo, 'demo-view', { kind: 'finish', visitKey: key, screenId: screen.id, guideId: finish.id })).status).toBe(204);
  // An old opening remains in the lifetime count despite its short-lived visit expiry.
  const yesterday = new Date(Date.now() - 86400000), yesterdayExpiry = new Date(yesterday.getTime() + 1800000);
  await db`UPDATE demo_link_visits SET opened_at=${yesterday},expires_at=${yesterdayExpiry} WHERE link_id=${demoLink.id}`;
  const before = await pin(s), result = await collection(s);
  expect(result.status).toBe(200);
  for (const [id, views] of [[docLink.id, 1], [demoLink.id, 1], [zero.id, 0]])
    expect(result.data.items.find((row: { link: { id: string } }) => row.link.id === id).views).toBe(views);
  expect((await db`SELECT count(*)::int n FROM document_link_events WHERE link_id=${docLink.id}`)[0].n).toBe(2);
  expect((await db`SELECT count(*)::int n FROM demo_link_events WHERE link_id=${demoLink.id}`)[0].n).toBe(2);
  expect(await pin(s)).toEqual(before);
}, 10000);

test('Member reads, deleted gates and malformed queries preserve active-Content private scope', async () => {
  const s = await setup('shared-access'), document = await publish(s, 'document', 'Private instructions');
  await link(document, 'private-link');
  const member = await signup('shared-member'), outsider = await signup('shared-outsider'), orgOnly = await signup('shared-org-only');
  await db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${member.userId},'member'),(${s.organizationId},${orgOnly.userId},'member')`;
  expect((await request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId })).status).toBe(200);
  const before = await pin(s);
  expect((await collection(s, {}, member.client)).data).toMatchObject({ canManage: false, total: 1 });
  for (const client of [outsider.client, orgOnly.client]) {
    const result = await collection(s, {}, client);
    expect(result.status).toBe(404); expect(JSON.stringify(result.data)).not.toContain('Private instructions');
  }
  expect((await collection(s, {}, { cookie: '' })).status).toBe(401);
  const base = 'q=&kind=all&status=all&sort=newest&page=1&pageSize=25';
  for (const query of [base + '&extra=x', base + '&q=x', base.replace('page=1', 'page=01'),
    base.replace('pageSize=25', 'pageSize=75'), base.replace('kind=all', 'kind=other'),
    base.replace('q=', 'q=%00'), base.replace('page=1', 'page=1000001')])
    expect((await request(`/api/projects/${s.projectId}/shared-links?${query}`, s.actor.client)).status).toBe(422);
  expect((await request(`/api/projects/${s.projectId}/shared-links?${base}`, s.actor.client, {})).status).toBe(405);
  await db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${document.id}`;
  expect((await collection(s)).data).toMatchObject({ total: 0, counts: { total: 0, active: 0, expired: 0, revoked: 0 }, items: [] });
  await db`UPDATE contents SET deleted_at=NULL WHERE id=${document.id}`;
  expect((await collection(s)).data.total).toBe(1); expect(await pin(s)).toEqual(before);
  await db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await collection(s)).status).toBe(404);
  await db`UPDATE projects SET deleted_at=NULL,recovery_deadline=NULL WHERE id=${s.projectId}`;
  expect(await pin(s)).toEqual(before);
  const authorization = (await db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest)
    SELECT ${s.actor.userId},${crypto.randomUUID()},id,${origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id;
  await db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;
  expect((await collection(s)).status).toBe(401);
}, 10000);

test('current Rename/revocation Audit binding is verified before metadata delivery', async () => {
  const s = await setup('shared-integrity'), demo = await publish(s, 'demo', 'Saved Demo');
  const original = await link(demo, 'verified', 'Initial label');
  const renamed = await request(`/api/contents/${demo.id}/link-rename-operations/${crypto.randomUUID()}`, s.actor.client,
    { linkId: original.id, revision: 1, name: 'Current label' });
  expect(renamed.status).toBe(200);
  const before = await pin(s), valid = await collection(s);
  expect(valid.status).toBe(200); expect(valid.data.items[0].link).toMatchObject({ name: 'Current label', revision: 2 });
  const audit = (await db`SELECT id::text,summary FROM audit_events WHERE id=(SELECT state_audit_id FROM demo_links WHERE id=${original.id})`)[0];
  await db`UPDATE audit_events SET summary=jsonb_set(summary,'{previousName}','"Foreign label"'::jsonb) WHERE id=${audit.id}`;
  const bad = await collection(s);
  expect(bad.status).toBe(503); expect(bad.data.items).toBeUndefined(); expect(JSON.stringify(bad.data)).not.toContain('Current label');
  await db`UPDATE audit_events SET summary=${JSON.stringify(audit.summary)}::text::jsonb WHERE id=${audit.id}`;
  expect((await collection(s)).status).toBe(200); expect(await pin(s)).toEqual(before);
}, 10000);

async function hold(s: Setup) {
  let acquired!: () => void, release!: () => void, pid = 0;
  const ready = new Promise<void>(resolve => { acquired = resolve; }), resume = new Promise<void>(resolve => { release = resolve; });
  const blocker = db.begin(async tx => {
    pid = (await tx`SELECT pg_backend_pid() pid`)[0].pid;
    await tx`SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`;
    acquired(); await resume;
  });
  await ready; return { pid, release, blocker };
}
async function observed(pid: number) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if ((await db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n) return true;
    await Bun.sleep(25);
  }
  return false;
}
test('HTTP session expiry after an observed Project lock wait withholds private rows', async () => {
  const s = await setup('shared-late-session'), document = await publish(s, 'document', 'Private after wait');
  await link(document, 'wait-link');
  const before = await pin(s), lock = await hold(s);
  try {
    await db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending = collection(s);
    expect(await observed(lock.pid)).toBe(true); await Bun.sleep(2100);
    lock.release(); await lock.blocker;
    const result = await pending;
    expect(result.status).toBe(401); expect(result.data.items).toBeUndefined(); expect(await pin(s)).toEqual(before);
  } finally { lock.release(); await lock.blocker; }
}, 10000);

test('active request abort after an observed lock wait releases read scope for retry', async () => {
  const s = await setup('shared-abort'), document = await publish(s, 'document', 'Read cancellation');
  await link(document, 'abort-link');
  const before = await pin(s), lock = await hold(s), abort = new AbortController();
  try {
    const pending = readProjectSharedLinks(db, s.auth, s.projectId,
      { q: '', kind: 'all', status: 'all', sort: 'newest', page: 1, pageSize: 25 }, origin, abort.signal)
      .then(() => 0, error => error instanceof ApiError ? error.status : 500);
    expect(await observed(lock.pid)).toBe(true); abort.abort(); lock.release(); await lock.blocker;
    expect(await pending).toBe(408); expect((await collection(s)).status).toBe(200); expect(await pin(s)).toEqual(before);
  } finally { lock.release(); await lock.blocker; }
}, 10000);
