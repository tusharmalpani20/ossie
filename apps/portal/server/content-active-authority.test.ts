import { afterAll, beforeAll, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { createHash } from 'node:crypto';
import { access, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeDraft, type DraftKind } from '@ossie/shared';
import { createApi } from './api';
import { migrate } from './database';
import { ApiError, type Session } from './core';
import { lockedDraft, loadCollaborationDraft } from './collaboration-store';
import { reviewContentRestore } from './document-restore';

// Retain this suite's exact resources pending explicit cleanup authorization.
// It exercises a future deletion gate using declared fixture-only SQL markers;
// it does not implement or claim a real Delete/Restore UI or collaboration room.
const schema = `ossie_content_gate_087_${crypto.randomUUID().replaceAll('-', '')}`;
const ownership = `/tmp/${schema}-ownership.json`;
const storage = { storageRoot: '', maxFileBytes: 1048576 };
let admin: SQL, db: SQL, server: ReturnType<typeof Bun.serve>, origin: string;
type Client = { cookie: string };
type Actor = { client: Client; userId: string; auth: Session };
type Saved = { id: string; kind: DraftKind; historyId: string; proposal: {
  operationId: string; kind: DraftKind; title: string; summary: string;
}; nativeDigest: string; draftDigest: string };
let owner: Actor, member: Actor, organizationId: string, projectId: string;
let targets: Saved[], controls: Saved[];
let baseline: Awaited<ReturnType<typeof pin>>;
const hash = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

async function request(path: string, client: Client, body?: object) {
  const response = await fetch(`${origin}${path}`, { method: body ? 'POST' : 'GET',
    headers: { cookie: client.cookie, ...(body ? { origin, 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const cookie = response.headers.get('set-cookie');
  if (cookie) client.cookie = cookie.split(';')[0]!;
  return { status: response.status, data: await response.json() };
}
async function signup(label: string): Promise<Actor> {
  const client = { cookie: '' };
  const result = await request('/api/auth/signup', client, { name: label, email: `${label}@example.test`,
    password: 'test-password-123', confirmation: 'test-password-123' });
  expect(result.status).toBe(201);
  const userId = result.data.user.id as string;
  return { client, userId, auth: await session(userId) };
}
async function session(userId: string): Promise<Session> {
  return (await db`SELECT s.id::text,s.user_id::text,u.name,u.email,s.active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.user_id=${userId} AND s.kind='portal'`)[0] as Session;
}
async function create(kind: DraftKind, title: string): Promise<Saved> {
  const proposal = { operationId: crypto.randomUUID(), kind, title, summary: 'Private synthetic saved Draft.' };
  const result = await request(`/api/projects/${projectId}/contents`, owner.client, proposal);
  expect(result.status).toBe(201);
  const id = result.data.content.id as string;
  const row = (await db`SELECT d.encoded_state,h.id::text AS history_id FROM content_drafts d
    JOIN content_history h ON h.content_id=d.content_id WHERE d.content_id=${id}`)[0];
  const state = new Uint8Array(row.encoded_state);
  expect(hash(JSON.stringify(decodeDraft(state)))).toBe(hash(JSON.stringify(result.data.draft)));
  return { id, kind, historyId: row.history_id, proposal, nativeDigest: hash(state),
    draftDigest: hash(JSON.stringify(result.data.draft)) };
}
async function pin() {
  const result: Record<string, { count: number; digest: string }> = {};
  for (const table of ['contents', 'content_drafts', 'content_history', 'content_create_operations',
    'document_restore_operations', 'document_publications', 'demo_publications', 'media_assets', 'media_references']) {
    const rows = await db.unsafe(`SELECT ${table === 'contents' ? "to_jsonb(t)-'deleted_at'" : 'to_jsonb(t)'} AS row
      FROM ${table} t WHERE project_id=$1::ulid ORDER BY to_jsonb(t)::text`, [projectId]);
    result[table] = { count: rows.length, digest: hash(JSON.stringify(rows)) };
  }
  // Hashes keep raw native states, receipts and private snapshots out of logs.
  for (const [name, rows] of [
    ['audit', await db`SELECT to_jsonb(a) AS row FROM audit_events a ORDER BY id`],
    ['project', await db`SELECT to_jsonb(p) AS row FROM projects p WHERE id=${projectId}`],
  ] as const) result[name] = { count: rows.length, digest: hash(JSON.stringify(rows)) };
  return result;
}
async function marked(work: () => Promise<void>) {
  expect(await pin()).toEqual(baseline);
  const stamp = '2026-10-05T00:00:00.000Z';
  try {
    for (const target of targets) await db`UPDATE contents SET deleted_at=${stamp}::timestamptz WHERE id=${target.id}`;
    expect((await db`SELECT count(*)::int n FROM contents WHERE project_id=${projectId} AND deleted_at IS NOT NULL`)[0].n).toBe(2);
    await work();
  } finally {
    // Only the declared fixture markers are cleared; no production lifecycle writes.
    for (const target of targets) await db`UPDATE contents SET deleted_at=NULL WHERE id=${target.id}`;
    expect(await pin()).toEqual(baseline);
  }
}
async function unavailable(pending: Promise<unknown>) {
  let failure: unknown;
  try { await pending; } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(ApiError);
  if (!(failure instanceof ApiError)) throw Error('Deleted Content must reject before returning private state.');
  expect(failure.status).toBe(404);
}

beforeAll(async () => {
  if (!Bun.env.DATABASE_URL) throw Error('Configure test PostgreSQL with --env-file=.env.local.');
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-content-gate-087-'));
  admin = new SQL(Bun.env.DATABASE_URL);
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const url = new URL(Bun.env.DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema},public`);
  db = new SQL({ url: url.toString(), max: 4 });
  await migrate(db);
  server = Bun.serve({ port: 0, fetch: createApi(db, undefined, storage) });
  origin = server.url.origin;
  await writeFile(ownership, JSON.stringify({ schema, media: storage.storageRoot, origin, pid: process.pid,
    qualification: 'Private synthetic HTTP tests; no public Links; retained pending cleanup authorization.' }, null, 2), { mode: 0o600 });
  owner = await signup('content-gate-admin');
  const org = await request('/api/organizations', owner.client, { name: 'Private Content gate', slug: 'private-content-gate' });
  expect(org.status).toBe(201); organizationId = org.data.activeOrganizationId;
  const project = await request(`/api/organizations/${organizationId}/projects`, owner.client,
    { name: 'Private active gate', slug: 'private-active-gate' });
  expect(project.status).toBe(201); projectId = project.data.project.id;
  member = await signup('content-gate-member');
  const invitation = await request(`/api/organizations/${organizationId}/invitations`, owner.client, { role: 'member' });
  expect(invitation.status).toBe(201);
  const token = new URL(invitation.data.url).pathname.split('/')[2]!;
  expect((await request(`/api/invitations/${token}/accept`, member.client, {})).status).toBe(200);
  expect((await request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  owner.auth = await session(owner.userId); member.auth = await session(member.userId);
  targets = [await create('document', 'Deleted private Document'), await create('demo', 'Deleted private Demo')];
  controls = [await create('document', 'Active private Document'), await create('demo', 'Active private Demo')];
  baseline = await pin();
  expect(baseline.contents!.count).toBe(4); expect(baseline.content_history!.count).toBe(4);
  expect(baseline.content_create_operations!.count).toBe(4);
  await writeFile(ownership, JSON.stringify({ schema, media: storage.storageRoot, origin, pid: process.pid,
    organizationId, projectId, targetIds: targets.map(x => x.id), controlIds: controls.map(x => x.id),
    counts: { contents: 4, history: 4, creationReceipts: 4, publications: 0, media: 0 },
    qualification: 'Private HTTP/SQL fixture; direct deleted_at markers only; no live collaboration room.' }, null, 2), { mode: 0o600 });
  console.info('Owned active-Content test fixture:', JSON.stringify({ schema, media: storage.storageRoot, origin,
    ownership, projectId, targets: targets.map(x => ({ id: x.id, kind: x.kind })), counts: baseline.contents!.count }));
}, 20000);
afterAll(async () => {
  await server?.stop(true); await db?.close();
  if (admin) {
    expect((await admin`SELECT count(*)::int n FROM pg_namespace WHERE nspname=${schema}`)[0].n).toBe(1);
    await admin.close();
  }
  expect(await access(storage.storageRoot).then(() => true, () => false)).toBe(true);
  expect((await stat(ownership)).mode & 0o777).toBe(0o600);
  expect(await fetch(origin).then(() => false, () => true)).toBe(true);
  console.info('Listener stopped, DB handles closed; owned schema/media/0600locator retained:', schema, storage.storageRoot, ownership);
});

test('Admin and Member libraries exclude marked Content from items, search and whole-kind counts', async () => {
  await marked(async () => {
    for (const actor of [owner, member]) for (const kind of ['document', 'demo'] as const) {
      const active = controls.find(x => x.kind === kind)!;
      const result = await request(`/api/projects/${projectId}/contents?kind=${kind}`, actor.client);
      expect(result.status).toBe(200);
      expect(result.data).toMatchObject({ total: 1, totalAll: 1 });
      expect(result.data.items.map((x: { id: string }) => x.id)).toEqual([active.id]);
      const searched = await request(`/api/projects/${projectId}/contents?kind=${kind}&q=Deleted`, actor.client);
      expect(searched.data).toMatchObject({ total: 0, totalAll: 1, items: [] });
    }
  });
});

test('marked Content denies HTTP detail, all History reads and own creation recovery/replay without erasing receipts', async () => {
  await marked(async () => {
    for (const target of targets) {
      for (const actor of [owner, member]) for (const suffix of ['', '/history', '/history/actors', `/history/${target.historyId}`]) {
        expect((await request(`/api/contents/${target.id}${suffix}`, actor.client)).status).toBe(404);
      }
      expect((await request(`/api/projects/${projectId}/content-operations/${target.proposal.operationId}`, owner.client)).status).toBe(404);
      expect((await request(`/api/projects/${projectId}/contents`, owner.client, target.proposal)).status).toBe(404);
    }
    for (const control of controls) {
      expect((await request(`/api/contents/${control.id}`, member.client)).status).toBe(200);
      expect((await request(`/api/contents/${control.id}/history`, member.client)).status).toBe(200);
      expect((await request(`/api/projects/${projectId}/content-operations/${control.proposal.operationId}`, owner.client)).status).toBe(200);
      expect((await request(`/api/projects/${projectId}/contents`, owner.client, control.proposal)).status).toBe(200);
    }
  });
  for (const target of targets) {
    const restored = await request(`/api/contents/${target.id}`, member.client);
    expect(restored.status).toBe(200); expect(hash(JSON.stringify(restored.data.draft))).toBe(target.draftDigest);
    expect((await request(`/api/projects/${projectId}/content-operations/${target.proposal.operationId}`, owner.client)).data.content.id).toBe(target.id);
  }
  expect(await pin()).toEqual(baseline);
});

test('collaboration locked/store loads deny both marked kinds before owner callback; cleared markers recover exact native source', async () => {
  await marked(async () => {
    for (const target of targets) for (const actor of [owner, member]) {
      await unavailable(db.begin(tx => lockedDraft(tx, actor.auth, target.id, 1)));
      let ownerChecks = 0;
      await unavailable(loadCollaborationDraft(db, actor.auth, target.id, 1, async () => { ownerChecks++; }));
      expect(ownerChecks).toBe(0);
    }
    for (const control of controls) {
      const result = await loadCollaborationDraft(db, member.auth, control.id, 1);
      expect(hash(result.state)).toBe(control.nativeDigest);
    }
  });
  for (const target of targets) {
    const restored = await loadCollaborationDraft(db, member.auth, target.id, 1);
    expect(hash(restored.state)).toBe(target.nativeDigest);
    expect(hash(JSON.stringify(restored.draft))).toBe(target.draftDigest);
  }
  expect(await pin()).toEqual(baseline);
});

test('independent whole-Draft Restore review denies marked kinds before lease callback and conserves retained History', async () => {
  await marked(async () => {
    for (const target of targets) {
      let ownerChecks = 0;
      await unavailable(reviewContentRestore(db, storage, owner.auth, target.id, target.historyId,
        async () => { ownerChecks++; }, target.kind));
      expect(ownerChecks).toBe(0);
    }
    for (const control of controls) {
      const result = await reviewContentRestore(db, storage, owner.auth, control.id, control.historyId, async () => {}, control.kind);
      expect(hash(JSON.stringify(result.requested))).toBe(control.draftDigest);
    }
  });
  for (const target of targets) {
    const result = await reviewContentRestore(db, storage, owner.auth, target.id, target.historyId, async () => {}, target.kind);
    expect(hash(JSON.stringify(result.requested))).toBe(target.draftDigest);
  }
  expect(await pin()).toEqual(baseline);
});
