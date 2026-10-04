import { afterAll, beforeAll, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DemoDraft, createDemoGuide } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import type { Session } from './core';
import { commitCollaborationUpdate } from './collaboration-store';
import { newStorageKey, writeMediaFile, readMediaFile } from './media-storage';
import { ApiError } from './core';
import { readProjectLinkTargets } from './project-link-targets';

const storage = { storageRoot: '', maxFileBytes: 1048576 }, fixture = createHttpFixture(storage);
const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-link-targets-085-')); await fixture.setup(); });
afterAll(async () => {
  await fixture.teardown(); await rm(storage.storageRoot, { recursive: true, force: true });
  const check = new SQL(Bun.env.DATABASE_URL!);
  try { expect((await check`SELECT count(*)::int n FROM pg_namespace WHERE nspname=${fixture.schema}`)[0].n).toBe(0); }
  finally { await check.close(); }
  expect(await access(storage.storageRoot).then(() => false, () => true)).toBe(true);
  console.info('Owned discovery fixture schema and media directory removed; loopback service stopped by teardown.');
});
async function setup(label: string) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const response = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(response.status).toBe(201); const projectId = response.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('document', 'Alpha instructions', ''), native = new Y.Doc();
  try { Y.applyUpdate(native, seed.state); const draft = decodeDraft(seed.state);
    if (draft.kind !== 'document') throw Error();
    createDocumentHeader(native, createId(), 'Instructions', { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
    seed.state = Y.encodeStateAsUpdate(native); seed.canonical = decodeDraft(seed.state);
  } finally { native.destroy(); }
  const content = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'blank', []));
  const id = content.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client, { generation: 1, revision: 1, draftDigest: hash(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  return { actor, organizationId, projectId, auth, id, seed, publicationId: published.data.operation.publication.id as string };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function targets(s: Setup, kind = 'all', q = '', page = 1, client = s.actor.client) {
  return fixture.request(`/api/projects/${s.projectId}/link-targets?kind=${kind}&q=${encodeURIComponent(q)}&page=${page}`, client);
}
async function pin(s: Setup) {
  const tables = ['contents', 'content_drafts', 'content_history', 'document_publications', 'demo_publications',
    'document_publication_operations', 'demo_publication_operations', 'audit_events', 'media_assets', 'media_references',
    'document_links', 'demo_links', 'document_link_operations', 'demo_link_operations', 'document_link_visits', 'demo_link_visits',
    'document_link_events', 'demo_link_events'];
  const rows: Record<string, unknown> = {};
  for (const table of tables) rows[table] = await fixture.db.unsafe(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE project_id=$1::ulid ORDER BY to_jsonb(t)::text`, [s.projectId]);
  rows.project = await fixture.db`SELECT * FROM projects WHERE id=${s.projectId}`;
  return rows;
}

test('Project Link target discovery reads a retained Publication without authoring writes', async () => {
  const s = await setup('target-discovery-red'), before = await pin(s), result = await targets(s);
  expect(await pin(s)).toEqual(before);
  expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ projectId: s.projectId, canManage: true, kind: 'all', q: '', page: 1, pageSize: 25, total: 1,
    items: [{ content: { id: s.id, projectId: s.projectId, kind: 'document', title: 'Alpha instructions' }, publication: { id: s.publicationId } }] });
}, 10000);

async function nextPublication(s: Setup, number: number) {
  const row = (await fixture.db`SELECT encoded_state,revision FROM content_drafts WHERE content_id=${s.id}`)[0];
  const native = new Y.Doc(); let canonical;
  try { Y.applyUpdate(native, new Uint8Array(row.encoded_state)); const vector = Y.encodeStateVector(native);
    (native.getMap('draft').get('summary') as Y.Text).insert(0, `Copy ${number}. `);
    await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(native, vector), row.revision);
    canonical = decodeDraft(Y.encodeStateAsUpdate(native));
  } finally { native.destroy(); }
  const result = await fixture.request(`/api/contents/${s.id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
    { generation: 1, revision: row.revision + 1, draftDigest: hash(JSON.stringify(canonical)) });
  expect(result.status).toBe(200); return result.data.operation.publication.id as string;
}
async function addDemo(s: Setup) {
  const assetId = createId(), key = newStorageKey(), thumbnail = newStorageKey();
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: '#6677ee' } }).png().toBuffer();
  await writeMediaFile(storage, key, bytes); await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${s.projectId},${s.actor.userId},'private.png','Private image','image/png',9,7,${bytes.length},${hash(bytes)},${key},${thumbnail})`;
  const seed = buildCaptureDraft('demo', 'Beta Demo', '', [{ assetId, width: 9, height: 7, instruction: 'Only Screen', altText: 'Blue reference', sourceUrl: null, click: { x: .2, y: .4 } }]);
  const native = new Y.Doc();
  try { Y.applyUpdate(native, seed.state); const screen = (seed.canonical as DemoDraft).chapters[0]!.screens[0]!;
    createDemoGuide(native, createId(), { title: 'Finish', accessibleText: 'Finish this Demo', point: { x: .1, y: .2 }, destination: { type: 'finish' } },
      { screenId: screen.id, previousGuideId: screen.overlays[0]!.id, nextGuideId: null }, {});
    seed.state = Y.encodeStateAsUpdate(native); seed.canonical = decodeDraft(seed.state);
  } finally { native.destroy(); }
  const content = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.organizationId }, seed, 'capture', [assetId]));
  const id = content.content.id as string;
  const result = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, s.actor.client,
    { generation: 1, revision: 1, draftDigest: hash(JSON.stringify(seed.canonical)) });
  expect(result.status).toBe(200); return { id, publicationId: result.data.operation.publication.id as string, key, bytes };
}

test('mixed retained targets preserve older copies, current labels, exact scope and full search counts', async () => {
  const s = await setup('target-mixed'), second = await nextPublication(s, 2), demo = await addDemo(s);
  const foreign = await setup('target-foreign');
  await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.organizationId }, buildBlankDraft('demo', 'Unpublished', ''), 'blank', []));
  await fixture.db`UPDATE contents SET title='Current Alpha name' WHERE id=${s.id}`;
  const before = await pin(s), result = await targets(s);
  expect(result.status).toBe(200); expect(result.data.total).toBe(3);
  expect(new Set(result.data.items.map((item: { publication: { id: string } }) => item.publication.id))).toEqual(new Set([s.publicationId, second, demo.publicationId]));
  expect(JSON.stringify(result.data)).not.toContain(foreign.publicationId);
  for (const item of result.data.items) {
    expect(Object.keys(item).sort()).toEqual(['content', 'publication']);
    expect(Object.keys(item.publication).sort()).toEqual(['id', 'publishedAt']);
    expect(item.content.projectId).toBe(s.projectId);
    if (item.content.kind === 'document') expect(item.content.title).toBe('Current Alpha name');
  }
  expect((await targets(s, 'document', 'ALPHA')).data.total).toBe(2);
  expect((await targets(s, 'demo')).data.items[0].publication.id).toBe(demo.publicationId);
  expect((await targets(s, 'all', 'no matches')).data).toMatchObject({ total: 0, items: [] });
  expect((await targets(s, 'all', ' Alpha  ')).data).toMatchObject({ q: ' Alpha  ', total: 0 });
  expect(await pin(s)).toEqual(before); expect(hash(await readMediaFile(storage, demo.key))).toBe(hash(demo.bytes));
}, 10000);

test('Publication pages include unlinked older copies with stable tie ordering and empty high pages', async () => {
  const s = await setup('target-pages');
  for (let index = 0; index < 26; index++) await nextPublication(s, index);
  await fixture.db`UPDATE document_publications SET published_at='2026-10-01T12:00:00Z' WHERE project_id=${s.projectId}`;
  const pair = await fixture.db`SELECT id::text FROM document_publications WHERE project_id=${s.projectId} ORDER BY id DESC LIMIT 2`;
  // Raw microseconds deliberately oppose IDs within one protocol millisecond.
  await fixture.db`UPDATE document_publications SET published_at='2026-10-01T12:00:00.123001Z' WHERE id=${pair[0].id}`;
  await fixture.db`UPDATE document_publications SET published_at='2026-10-01T12:00:00.123999Z' WHERE id=${pair[1].id}`;
  const before = await pin(s), first = await targets(s), second = await targets(s, 'all', '', 2), high = await targets(s, 'all', '', 1000000);
  expect(first.status).toBe(200); expect(second.status).toBe(200); expect(high.status).toBe(200);
  expect(first.data).toMatchObject({ total: 27, page: 1, pageSize: 25 }); expect(first.data.items).toHaveLength(25);
  expect(second.data).toMatchObject({ total: 27, page: 2 }); expect(second.data.items).toHaveLength(2);
  expect(high.data).toMatchObject({ total: 27, page: 1000000, items: [] });
  const expected = await fixture.db`SELECT id::text FROM document_publications WHERE project_id=${s.projectId} ORDER BY date_trunc('milliseconds',published_at) DESC,id DESC`;
  expect(first.data.items.slice(0, 2).map((item: { publication: { id: string } }) => item.publication.id)).toEqual(pair.map((row: { id: string }) => row.id));
  expect([...first.data.items, ...second.data.items].map((item: { publication: { id: string } }) => item.publication.id)).toEqual(expected.map((row: { id: string }) => row.id));
  expect(await pin(s)).toEqual(before);
}, 10000);

test('Member reads, deleted gates and strict query/portal boundaries do not broaden target access', async () => {
  const s = await setup('target-access'), demo = await addDemo(s), member = await fixture.signup('target-member'), outsider = await fixture.signup('target-outsider');
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId })).status).toBe(200);
  const before = await pin(s);
  expect((await targets(s, 'all', '', 1, member.client)).data).toMatchObject({ canManage: false, total: 2 });
  expect((await targets(s, 'all', '', 1, outsider.client)).status).toBe(404);
  expect((await fixture.request(`/api/projects/${s.projectId}/link-targets?kind=all&q=&page=1`)).status).toBe(401);
  for (const query of ['kind=all&q=&page=1&extra=x', 'kind=all&q=&page=1&page=1', 'kind=all&page=1', 'kind=other&q=&page=1', 'kind=all&q=&page=01', 'kind=all&q=&page=1000001', 'kind=all&q=%00&page=1'])
    expect((await fixture.request(`/api/projects/${s.projectId}/link-targets?${query}`, s.actor.client)).status).toBe(422);
  expect((await fixture.request(`/api/projects/${s.projectId}/link-targets?kind=all&q=&page=1`, s.actor.client, {})).status).toBe(405);
  const authorization = (await fixture.db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest)
    SELECT ${s.actor.userId},${crypto.randomUUID()},id,${fixture.origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id;
  await fixture.db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;
  expect((await targets(s)).status).toBe(401);
  await fixture.db`UPDATE sessions SET kind='portal',extension_authorization_id=NULL WHERE id=${s.auth.id}`;
  expect(await pin(s)).toEqual(before);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${demo.id}`;
  expect((await targets(s)).data.total).toBe(1);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${demo.id}`;
  expect((await targets(s)).data.total).toBe(2);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
  expect((await targets(s, 'all', '', 1, member.client)).status).toBe(404);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await targets(s)).status).toBe(404);
}, 10000);

async function hold(s: Setup) {
  let acquired!: () => void, release!: () => void, pid = 0;
  const ready = new Promise<void>(resolve => { acquired = resolve; }), resume = new Promise<void>(resolve => { release = resolve; });
  const blocker = fixture.db.begin(async tx => { pid = (await tx`SELECT pg_backend_pid() pid`)[0].pid;
    await tx`SELECT id FROM projects WHERE id=${s.projectId} FOR UPDATE`; acquired(); await resume; });
  await ready; return { pid, release, blocker };
}
async function observed(pid: number) {
  for (let attempt = 0; attempt < 40; attempt++) {
    if ((await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n) return true;
    await Bun.sleep(25);
  } return false;
}
test('HTTP read withholds targets when session expires during an observed Project lock wait', async () => {
  const s = await setup('target-late-session'), before = await pin(s), lock = await hold(s);
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending = targets(s); expect(await observed(lock.pid)).toBe(true); await Bun.sleep(2100);
    lock.release(); await lock.blocker; const result = await pending;
    expect(result.status).toBe(401); expect(result.data.items).toBeUndefined(); expect(await pin(s)).toEqual(before);
  } finally { lock.release(); await lock.blocker; }
}, 10000);
test('active read abort after an observed lock wait withholds targets and allows retry', async () => {
  const s = await setup('target-abort'), before = await pin(s), lock = await hold(s), abort = new AbortController();
  try {
    const pending = readProjectLinkTargets(fixture.db, s.auth, s.projectId, { kind: 'all', q: '', page: 1 }, abort.signal)
      .then(() => 0, error => error instanceof ApiError ? error.status : 500);
    expect(await observed(lock.pid)).toBe(true); abort.abort(); lock.release(); await lock.blocker;
    expect(await pending).toBe(408); expect((await targets(s)).status).toBe(200); expect(await pin(s)).toEqual(before);
  } finally { lock.release(); await lock.blocker; }
}, 10000);
