import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import sharp from 'sharp';
import { buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import type { Session } from './core';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, writeMediaFile } from './media-storage';
import { purgeExpiredProjects } from './project-maintenance';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 }, fixture = createHttpFixture(storage);
const hash = (input: string | Uint8Array) => createHash('sha256').update(input).digest('hex');
const nonce = () => randomBytes(32).toString('hex');
const day = () => new Date().toISOString().slice(0, 10);
beforeAll(async () => { storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-analytics-077-')); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true }); });
async function setup(label: string, expiresAt: string | null = null) {
  const actor = await fixture.signup(label), organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(project.status).toBe(201); const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s
    JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const assetId = createId(), key = newStorageKey(), thumbnail = newStorageKey();
  const bytes = await sharp({ create: { width: 9, height: 7, channels: 4, background: { r: 53, g: 86, b: 190, alpha: 1 } } }).png().toBuffer();
  await writeMediaFile(storage, key, bytes); await writeMediaFile(storage, thumbnail, await sharp(bytes).webp().toBuffer());
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'private.png','Private image label','image/png',9,7,${bytes.length},${hash(bytes)},${key},${thumbnail})`;
  const seed = buildCaptureDraft('document', 'Measured instructions', '', [1, 2].map(number => ({ assetId, width: 9, height: 7,
    instruction: `Instruction ${number}`, altText: 'A blue square', sourceUrl: null, click: { x: .2, y: .4 } })));
  const doc = new Y.Doc(), headerId = createId();
  try { Y.applyUpdate(doc, seed.state); const draft = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, headerId, 'Read this first', { sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: draft.sections[0]!.blocks[0]!.id }, {});
    seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`, actor.client,
    { generation: 1, revision: 1, draftDigest: hash(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200); const publicationId = published.data.operation.publication.id as string;
  const linked = await fixture.request(`/api/contents/${id}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId, name: 'Reporting label', slug: 'reader', expiresAt });
  expect(linked.status).toBe(200); const linkId = linked.data.operation.link.id as string;
  const steps = (seed.canonical as DocumentDraft).sections.flatMap(section => section.blocks).filter(block => block.type === 'step');
  return { actor, auth, organizationId, projectId, id, publicationId, linkId, headerId, steps, seed, bytes, key,
    public: `/api/public/documents/${label}/${label}/reader`, private: `/api/contents/${id}/links/${linkId}/analytics` };
}
type Setup = Awaited<ReturnType<typeof setup>>;
function ingest(s: Setup, body: object, extra: Record<string, string> = {}) {
  return fetch(`${fixture.origin}${s.public}/analytics`, { method: 'POST', headers: { 'content-type': 'application/json', origin: fixture.origin,
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'user-agent': 'Ossie browser test', ...extra }, body: JSON.stringify(body) });
}
function metrics(s: Setup, client = s.actor.client, from = day(), to = day()) { return fixture.request(`${s.private}?from=${from}&to=${to}`, client); }
async function member(s: Setup, label: string) {
  const actor = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: actor.userId })).status).toBe(200); return actor;
}

test('concurrent anonymous view/progress retries deduplicate, infer final completion and preserve immutable authoring/media', async () => {
  const s = await setup('analytics-idempotent'), visitKey = nonce();
  const staleReview = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(staleReview.status).toBe(200);
  const before = { audit: (await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count,
    refs: await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id` };
  expect((await fixture.request(s.public)).status).toBe(200); expect((await metrics(s)).data.views).toBe(0);
  const opened = await Promise.all(Array.from({ length: 4 }, () => ingest(s, { kind: 'view', visitKey }, { cookie: s.actor.client.cookie })));
  expect(opened.map(response => response.status)).toEqual([204, 204, 204, 204]);
  expect((await ingest(s, { kind: 'reached', visitKey, stepId: s.headerId })).status).toBe(422);
  expect((await ingest(s, { kind: 'reached', visitKey, stepId: createId() })).status).toBe(422);
  const reached = await Promise.all(Array.from({ length: 4 }, () => ingest(s, { kind: 'reached', visitKey, stepId: s.steps[1]!.id })));
  expect(reached.map(response => response.status)).toEqual([204, 204, 204, 204]);
  expect((await ingest(s, { kind: 'reached', visitKey, stepId: s.steps[0]!.id })).status).toBe(204);
  const result = await metrics(s); expect(result.status).toBe(200);
  expect(result.data).toMatchObject({ views: 1, started: 1, completed: 1, completionRate: 1, previousViews: 0,
    dailyViews: [{ date: day(), views: 1 }], steps: s.steps.map((step, index) => ({ id: step.id, title: step.title, position: index + 1, reached: 1 })) });
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_visits WHERE project_id=${s.projectId}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_events WHERE project_id=${s.projectId}`)[0].count).toBe(3);
  const lifecycle = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(lifecycle.data.dependencies.analyticsEvents).toBe(4);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client, { revision: staleReview.data.project.revision, confirmationName: 'analytics-idempotent', dependencies: staleReview.data.dependencies })).status).toBe(409);
  const stored = (await fixture.db`SELECT visit_digest,opened_at,expires_at FROM document_link_visits WHERE link_id=${s.linkId}`)[0];
  expect(stored.visit_digest).toMatch(/^[0-9a-f]{64}$/); expect(stored.visit_digest).not.toBe(visitKey);
  expect(stored.expires_at.getTime() - stored.opened_at.getTime()).toBe(1800000);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE project_id=${s.projectId}`)[0].count).toBe(before.audit);
  expect((await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${s.id}`)[0]).toEqual({ encoded_state: Buffer.from(s.seed.state), generation: 1, revision: 1 });
  expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect((await fixture.db`SELECT count(*)::int AS count FROM document_publications WHERE content_id=${s.id}`)[0].count).toBe(1);
  expect(await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`).toEqual(before.refs);
  expect(hash(await Bun.file(join(storage.storageRoot, s.key)).bytes())).toBe(hash(s.bytes));
});

test('public event admission excludes crawler/prefetch, refuses identity fields and enforces same-origin fetch metadata', async () => {
  const s = await setup('analytics-admission');
  for (const headers of [{ 'user-agent': 'Googlebot/2.1' }, { purpose: 'prefetch' }, { 'sec-purpose': 'prefetch;prerender' }] as Record<string, string>[])
    expect((await ingest(s, { kind: 'view', visitKey: nonce() }, headers)).status).toBe(204);
  for (const field of ['text', 'ip', 'referrer', 'userId']) expect((await ingest(s, { kind: 'view', visitKey: nonce(), [field]: 'unrequested' })).status).toBe(422);
  for (const headers of [{ origin: 'https://external.example' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-mode': 'navigate' }, { 'sec-fetch-dest': 'iframe' }] as Record<string, string>[])
    expect((await ingest(s, { kind: 'view', visitKey: nonce() }, headers)).status).toBe(403);
  expect((await ingest(s, { kind: 'view', visitKey: 'A'.repeat(64) })).status).toBe(422);
  expect((await ingest(s, { kind: 'reached', visitKey: nonce(), stepId: s.steps[0]!.id })).status).toBe(409);
  expect((await metrics(s)).data.views).toBe(0);
  const columns = await fixture.db`SELECT column_name FROM information_schema.columns WHERE table_schema=${fixture.schema} AND table_name IN('document_link_visits','document_link_events')`;
  expect(columns.some((row: { column_name: string }) => /user|agent|ip|referrer|key|cookie/.test(row.column_name))).toBe(false);
});

test('private Member metrics retain revoked history, bind exact scopes and reject invalid dates or lost read permission', async () => {
  const s = await setup('analytics-private'), reader = await member(s, 'analytics-member'), outsider = await fixture.signup('analytics-outsider');
  expect((await ingest(s, { kind: 'view', visitKey: nonce() })).status).toBe(204);
  expect((await metrics(s, reader.client)).data.views).toBe(1); expect((await metrics(s, { cookie: '' })).status).toBe(401);
  expect((await metrics(s, outsider.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${createId()}/links/${s.linkId}/analytics?from=${day()}&to=${day()}`, s.actor.client)).status).toBe(404);
  for (const query of ['from=2026-02-30&to=2026-03-01', 'from=2026-10-02&to=2026-10-01', 'from=2020-01-01&to=2022-01-01', 'from=2026-10-01&to=2026-10-01&from=2026-10-01', 'from=2026-10-01&to=2026-10-01&ip=1'])
    expect((await fixture.request(`${s.private}?${query}`, reader.client)).status).toBe(422);
  expect((await fixture.request(`/api/contents/${s.id}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client, { linkId: s.linkId, revision: 1 })).status).toBe(200);
  expect((await ingest(s, { kind: 'view', visitKey: nonce() })).status).toBe(404);
  expect((await metrics(s, reader.client)).data.views).toBe(1);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${reader.userId}`;
  expect((await metrics(s, reader.client)).status).toBe(404);
});

test('visit expiry never renews a key and view-start UTC cohorts include later progress with previous range counts', async () => {
  const s = await setup('analytics-cohorts'), key = nonce();
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, stepId: s.steps[0]!.id })).status).toBe(204);
  await fixture.db`UPDATE document_link_visits SET opened_at=opened_at-interval '1 day',expires_at=expires_at-interval '1 day' WHERE link_id=${s.linkId}`;
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(410);
  expect((await ingest(s, { kind: 'reached', visitKey: key, stepId: s.steps[1]!.id })).status).toBe(410);
  for (const boundary of ['1970-01-01', '9999-12-31']) {
    const empty = await metrics(s, s.actor.client, boundary, boundary); expect(empty.status).toBe(200);
    expect(empty.data.views).toBe(0); expect(empty.data.dailyViews).toEqual([{ date: boundary, views: 0 }]);
  }
  const current = await metrics(s); expect(current.data).toMatchObject({ views: 0, started: 0, completed: 0, completionRate: null, previousViews: 1 });
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const historical = await metrics(s, s.actor.client, yesterday, yesterday);
  expect(historical.data).toMatchObject({ views: 1, started: 1, completed: 0, completionRate: 0 });
  expect(historical.data.steps.map((step: { reached: number }) => step.reached)).toEqual([1, 0]);
});

test('actual Project purge deletes analytics before private Link/Publication while permanent public reservation survives', async () => {
  const s = await setup('analytics-purge'), key = nonce();
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, stepId: s.steps[1]!.id })).status).toBe(204);
  const review = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(review.status).toBe(200);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client,
    { revision: review.data.project.revision, confirmationName: 'analytics-purge', dependencies: review.data.dependencies })).status).toBe(200);
  expect((await ingest(s, { kind: 'view', visitKey: nonce() })).status).toBe(404);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toEqual({ purged: 1, failed: 0 });
  for (const table of ['document_link_events', 'document_link_visits', 'document_links', 'document_publications'])
    expect((await fixture.db.unsafe(`SELECT count(*)::int AS count FROM ${table} WHERE project_id=$1::ulid`, [s.projectId]))[0].count).toBe(0);
  expect((await fixture.db`SELECT count(*)::int AS count FROM public_document_paths WHERE organization_slug='analytics-purge' AND project_slug='analytics-purge' AND link_slug='reader'`)[0].count).toBe(1);
});

test('private analytics denies session expiry after a dependent Link lock wait', async () => {
  const s = await setup('analytics-final-session');
  expect((await ingest(s, { kind: 'view', visitKey: nonce() })).status).toBe(204);
  let acquired!: () => void, release!: () => void, pid = 0;
  const held = new Promise<void>(resolve => { acquired = resolve; }), resume = new Promise<void>(resolve => { release = resolve; });
  const blocker = fixture.db.begin(async tx => { pid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM document_links WHERE id=${s.linkId} FOR UPDATE`; acquired(); await resume; });
  await held;
  try {
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=${s.auth.id}`;
    const pending = metrics(s);
    let waiting = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if ((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count) { waiting = true; break; }
      await Bun.sleep(25);
    }
    expect(waiting).toBe(true); await Bun.sleep(2100); release(); await blocker;
    expect((await pending).status).toBe(401);
  } finally { release(); await blocker; }
});

test('late public Link expiry rolls back new visit persistence', async () => {
  const s = await setup('analytics-late-expiry', new Date(Date.now() + 2200).toISOString());
  await fixture.db.unsafe(`CREATE FUNCTION delay_analytics_visit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_sleep(2.5); RETURN NEW; END $$;
    CREATE TRIGGER delay_analytics_visit BEFORE INSERT ON document_link_visits FOR EACH ROW EXECUTE FUNCTION delay_analytics_visit()`);
  try {
    expect((await ingest(s, { kind: 'view', visitKey: nonce() })).status).toBe(404);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_visits WHERE link_id=${s.linkId}`)[0].count).toBe(0);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_events WHERE link_id=${s.linkId}`)[0].count).toBe(0);
  } finally { await fixture.db.unsafe('DROP TRIGGER delay_analytics_visit ON document_link_visits; DROP FUNCTION delay_analytics_visit()'); }
});


test('late public Link expiry rolls back reached and inferred completion together', async () => {
  const s = await setup('analytics-progress-expiry', new Date(Date.now() + 2200).toISOString()), key = nonce();
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  await fixture.db.unsafe(`CREATE FUNCTION delay_analytics_completion() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.kind='completed' THEN PERFORM pg_sleep(2.5); END IF; RETURN NEW; END $$;
    CREATE TRIGGER delay_analytics_completion BEFORE INSERT ON document_link_events FOR EACH ROW EXECUTE FUNCTION delay_analytics_completion()`);
  try {
    expect((await ingest(s, { kind: 'reached', visitKey: key, stepId: s.steps[1]!.id })).status).toBe(404);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_visits WHERE link_id=${s.linkId}`)[0].count).toBe(1);
    expect((await fixture.db`SELECT count(*)::int AS count FROM document_link_events WHERE link_id=${s.linkId}`)[0].count).toBe(0);
  } finally { await fixture.db.unsafe('DROP TRIGGER delay_analytics_completion ON document_link_events; DROP FUNCTION delay_analytics_completion()'); }
});


test('same random key has independent Link digests and event scope cannot cross Links', async () => {
  const s = await setup('analytics-link-scope'), key = nonce();
  const second = await fixture.request(`/api/contents/${s.id}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Second reporting label', slug: 'second', expiresAt: null });
  expect(second.status).toBe(200);
  const other = { ...s, linkId: second.data.operation.link.id as string, public: s.public.replace('/reader', '/second'),
    private: `/api/contents/${s.id}/links/${second.data.operation.link.id}/analytics` };
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(other, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, stepId: s.steps[0]!.id })).status).toBe(204);
  const visits = await fixture.db`SELECT visit_digest FROM document_link_visits WHERE content_id=${s.id}`;
  expect(visits.length).toBe(2); expect(visits[0].visit_digest).not.toBe(visits[1].visit_digest);
  await expect((async () => { await fixture.db`UPDATE document_link_events SET link_id=${other.linkId} WHERE link_id=${s.linkId}`; })()).rejects.toMatchObject({ errno: '23503' });
  expect((await metrics(s)).data).toMatchObject({ views: 1, started: 1 });
  expect((await metrics(other)).data).toMatchObject({ views: 1, started: 0 });
});
