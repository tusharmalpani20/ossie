import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildCaptureDraft, createId, type DemoDraft } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { ingestDemoAnalytics } from './demo-analytics-ingestion';
import { purgeExpiredProjects } from './project-maintenance';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-demo-analytics-082-'));
  await fixture.setup();
});

afterAll(async () => {
  await fixture.teardown();
  if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true });
});

async function setup(label: string, expiresAt: string | null = null) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Demo analytics source', slug: 'demo-analytics-source' });
  expect(project.status).toBe(201);
  const projectId = project.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;

  const original = await sharp({ create: { width: 9, height: 7, channels: 4,
    background: { r: 98, g: 61, b: 185, alpha: 1 } } }).png().toBuffer();
  const thumbnail = await sharp(original).webp().toBuffer();
  const assetId = createId(), originalKey = newStorageKey(), thumbnailKey = newStorageKey();
  const originalDigest = sha(original);
  await writeMediaFile(storage, originalKey, original);
  await writeMediaFile(storage, thumbnailKey, thumbnail);
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES(${assetId},${projectId},${actor.userId},'source.png','Protected Demo source','image/png',9,7,${original.length},${originalDigest},${originalKey},${thumbnailKey})`;

  // Two captured Screens distinguish reach from an explicit Finish Guide.
  const seed = buildCaptureDraft('demo', 'Public Demo instructions', 'Immutable Link source', [1, 2].map(number => ({
    assetId, width: 9, height: 7, instruction: `Reference Screen ${number}`, 
    altText: 'A purple reference image', sourceUrl: null, click: { x: .5, y: .5 },
  })));
  const created = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const contentId = created.content.id as string;
  const published = await fixture.request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`,
    actor.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  const publicationId = published.data.operation.publication.id as string;

  const linked = await fixture.request(`/api/contents/${contentId}/link-operations/${crypto.randomUUID()}`, actor.client,
    { publicationId, name: 'Private analytics label', slug: 'reader', expiresAt });
  expect(linked.status).toBe(200);
  const screens = (seed.canonical as DemoDraft).chapters.flatMap(chapter => chapter.screens);
  return { actor, auth, organizationId, projectId, contentId, publicationId, originalKey, originalDigest, seed, screens,
    linkId: linked.data.operation.link.id as string, publicPath: `/api/public/links/${label}/demo-analytics-source/reader` };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function pinSource(s: Setup) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${s.contentId}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.contentId}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${s.contentId} ORDER BY id`,
    publication: await fixture.db`SELECT * FROM demo_publications WHERE id=${s.publicationId}`,
    originalSha256: sha(await readMediaFile(storage, s.originalKey)),
    audit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`,
    project: await fixture.db`SELECT * FROM projects WHERE id=${s.projectId}`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
  };
}
async function assertSource(s: Setup, before: Awaited<ReturnType<typeof pinSource>>) {
  expect(await pinSource(s)).toEqual(before);
  expect(before.originalSha256).toBe(s.originalDigest);
  expect(new Uint8Array(before.draft[0].encoded_state)).toEqual(s.seed.state);
  expect(new Uint8Array(before.history[0].encoded_state)).toEqual(s.seed.state);
}
const visitKey = () => randomBytes(32).toString('hex');
function ingest(s: Setup, body: object, headers: Record<string, string> = {}) {
  return fetch(`${fixture.origin}${s.publicPath}/analytics`, { method: 'POST', headers: {
    'content-type': 'application/json', origin: fixture.origin,
    'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty',
    'user-agent': 'Ossie synthetic browser test', ...headers,
  }, body: JSON.stringify(body) });
}

test('a real published Demo Link accepts an anonymous view without changing authoring or Audit', async () => {
  const s = await setup('demo-analytics-missing');
  const before = await pinSource(s);
  const response = await ingest(s, { kind: 'view', visitKey: visitKey() });
  await assertSource(s, before);
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
}, 10000);

async function counts(s: Setup) {
  return {
    visits: (await fixture.db`SELECT count(*)::int n FROM demo_link_visits WHERE project_id=${s.projectId}`)[0].n,
    reached: (await fixture.db`SELECT count(*)::int n FROM demo_link_events WHERE project_id=${s.projectId} AND kind='reached'`)[0].n,
    completed: (await fixture.db`SELECT count(*)::int n FROM demo_link_events WHERE project_id=${s.projectId} AND kind='completed'`)[0].n,
  };
}

test('anonymous concurrent view retries deduplicate by key and isolate the same key across Links', async () => {
  const s = await setup('demo-analytics-dedupe');
  const second = await fixture.request(`/api/contents/${s.contentId}/link-operations/${crypto.randomUUID()}`, s.actor.client,
    { publicationId: s.publicationId, name: 'Second private label', slug: 'other-reader', expiresAt: null });
  expect(second.status).toBe(200);
  const before = await pinSource(s), key = visitKey();
  const retries = await Promise.all(Array.from({ length: 4 }, () => ingest(s, { kind: 'view', visitKey: key })));
  expect(retries.map(response => response.status)).toEqual([204, 204, 204, 204]);
  const other = { ...s, publicPath: s.publicPath.replace('/reader', '/other-reader') };
  expect((await ingest(other, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'view', visitKey: visitKey() })).status).toBe(204);
  expect(await counts(s)).toEqual({ visits: 3, reached: 0, completed: 0 });
  const stored = await fixture.db`SELECT link_id::text,visit_digest,opened_at,expires_at FROM demo_link_visits
    WHERE project_id=${s.projectId} ORDER BY id`;
  expect(stored.some((row: { link_id: string; visit_digest: string }) => row.link_id === s.linkId
    && row.visit_digest === sha(`ossie:demo-link-visit:${s.linkId}:${key}`))).toBe(true);
  expect(stored.some((row: { link_id: string; visit_digest: string }) => row.link_id === second.data.operation.link.id
    && row.visit_digest === sha(`ossie:demo-link-visit:${second.data.operation.link.id}:${key}`))).toBe(true);
  for (const row of stored) expect(row.expires_at.getTime() - row.opened_at.getTime()).toBe(30 * 60 * 1000);
  const identity = await fixture.db`SELECT row_to_json(v) value FROM demo_link_visits v WHERE project_id=${s.projectId}`;
  expect(JSON.stringify(identity)).not.toContain(key);
  expect(JSON.stringify(identity)).not.toContain(s.actor.userId);
  expect(JSON.stringify(identity)).not.toContain('Private analytics label');
  await assertSource(s, before);
}, 10000);

test('last Screen reach never completes; only its explicit Finish Guide after reach can complete once', async () => {
  const s = await setup('demo-analytics-finish'), key = visitKey();
  const before = await pinSource(s), first = s.screens[0]!, last = s.screens[1]!;
  const finish = { kind: 'finish', visitKey: key, screenId: last.id, guideId: last.overlays[0]!.id };
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: first.id })).status).toBe(409);
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, finish)).status).toBe(409);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: createId() })).status).toBe(422);
  expect((await ingest(s, { ...finish, guideId: createId() })).status).toBe(422);
  expect((await ingest(s, { ...finish, guideId: first.overlays[0]!.id })).status).toBe(422);
  expect((await ingest(s, { ...finish, screenId: first.id, guideId: first.overlays[0]!.id })).status).toBe(422);
  const reached = await Promise.all(Array.from({ length: 4 }, () => ingest(s,
    { kind: 'reached', visitKey: key, screenId: last.id })));
  expect(reached.map(response => response.status)).toEqual([204, 204, 204, 204]);
  expect(await counts(s)).toEqual({ visits: 1, reached: 1, completed: 0 });
  const finished = await Promise.all(Array.from({ length: 4 }, () => ingest(s, finish)));
  expect(finished.map(response => response.status)).toEqual([204, 204, 204, 204]);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: first.id })).status).toBe(204);
  expect(await counts(s)).toEqual({ visits: 1, reached: 2, completed: 1 });
  const event = (await fixture.db`SELECT screen_id::text,guide_id::text,position FROM demo_link_events
    WHERE project_id=${s.projectId} AND kind='completed'`)[0];
  expect(event).toEqual({ screen_id: last.id, guide_id: last.overlays[0]!.id, position: 2 });
  await assertSource(s, before);
}, 10000);

test('crawler and prefetch events are excluded; extra identity and cross-origin metadata are rejected', async () => {
  const s = await setup('demo-analytics-excluded'), before = await pinSource(s);
  for (const headers of [{ 'user-agent': 'Googlebot/2.1' }, { purpose: 'prefetch' },
    { 'sec-purpose': 'prefetch;prerender' }] as Record<string, string>[]) {
    expect((await ingest(s, { kind: 'view', visitKey: visitKey() }, headers)).status).toBe(204);
  }
  for (const extra of [{ userId: s.actor.userId }, { typedInput: 'Never retain input' }, { completed: true }]) {
    expect((await ingest(s, { kind: 'view', visitKey: visitKey(), ...extra })).status).toBe(422);
  }
  for (const headers of [{ origin: 'https://external.example' }, { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-mode': 'navigate' }, { 'sec-fetch-dest': 'iframe' }] as Record<string, string>[]) {
    expect((await ingest(s, { kind: 'view', visitKey: visitKey() }, headers)).status).toBe(403);
  }
  expect(await counts(s)).toEqual({ visits: 0, reached: 0, completed: 0 });
  await assertSource(s, before);
}, 10000);

test('public ingestion is independent of an expired portal session and persists no request identity', async () => {
  const s = await setup('demo-analytics-no-identity'), before = await pinSource(s), key = visitKey();
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${s.auth.id}`;
  expect((await ingest(s, { kind: 'view', visitKey: key }, {
    cookie: s.actor.client.cookie, 'x-forwarded-for': '192.0.2.15', referer: 'https://external.example/private',
  })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: s.screens[0]!.id })).status).toBe(204);
  const persisted = JSON.stringify({
    visits: await fixture.db`SELECT row_to_json(v) value FROM demo_link_visits v WHERE project_id=${s.projectId}`,
    events: await fixture.db`SELECT row_to_json(e) value FROM demo_link_events e WHERE project_id=${s.projectId}`,
  });
  for (const value of [key, s.actor.userId, s.actor.client.cookie, '192.0.2.15', 'external.example', 'Ossie synthetic browser test'])
    expect(persisted).not.toContain(value);
  const columns = await fixture.db`SELECT column_name FROM information_schema.columns WHERE table_schema=${fixture.schema}
    AND table_name IN('demo_link_visits','demo_link_events')`;
  expect(columns.some((row: { column_name: string }) => /(?:raw_key|user_id|cookie|user_agent|ip_address|referrer|typed)/.test(row.column_name))).toBe(false);
  await assertSource(s, before);
}, 10000);

test('fixed visit expiry never renews an old key or admits new progress', async () => {
  const s = await setup('demo-analytics-visit-expiry'), key = visitKey(), before = await pinSource(s);
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  const original = (await fixture.db`SELECT opened_at,expires_at FROM demo_link_visits WHERE link_id=${s.linkId}`)[0];
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await fixture.db`SELECT opened_at,expires_at FROM demo_link_visits WHERE link_id=${s.linkId}`)[0]).toEqual(original);
  await fixture.db`UPDATE demo_link_visits SET opened_at=opened_at-interval '1 day',expires_at=expires_at-interval '1 day'
    WHERE link_id=${s.linkId}`;
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(410);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: s.screens[1]!.id })).status).toBe(410);
  expect((await ingest(s, { kind: 'finish', visitKey: key, screenId: s.screens[1]!.id,
    guideId: s.screens[1]!.overlays[0]!.id })).status).toBe(410);
  expect(await counts(s)).toEqual({ visits: 1, reached: 0, completed: 0 });
  expect((await ingest(s, { kind: 'view', visitKey: visitKey() })).status).toBe(204);
  expect(await counts(s)).toEqual({ visits: 2, reached: 0, completed: 0 });
  await assertSource(s, before);
}, 10000);

test('missing, deleted and revoked public scope cannot retain events, including excluded crawlers', async () => {
  const s = await setup('demo-analytics-unavailable');
  const unknown = { ...s, publicPath: s.publicPath.replace('/reader', '/missing-reader') };
  const missing = await ingest(unknown, { kind: 'view', visitKey: visitKey() });
  expect(missing.status).toBe(404);
  const generic = await missing.json();
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.contentId}`;
  const deleted = await ingest(s, { kind: 'view', visitKey: visitKey() });
  expect(deleted.status).toBe(404);
  expect(await deleted.json()).toEqual(generic);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.contentId}`;
  const revoked = await fixture.request(`/api/contents/${s.contentId}/link-revoke-operations/${crypto.randomUUID()}`,
    s.actor.client, { linkId: s.linkId, revision: 1 });
  expect(revoked.status).toBe(200);
  const before = await pinSource(s);
  for (const headers of [{}, { 'user-agent': 'Googlebot/2.1' }] as Record<string, string>[]) {
    const response = await ingest(s, { kind: 'view', visitKey: visitKey() }, headers);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual(generic);
  }
  expect(await counts(s)).toEqual({ visits: 0, reached: 0, completed: 0 });
  await assertSource(s, before);
}, 10000);

test('Link expiry while a new visit is being persisted rolls back the visit', async () => {
  const s = await setup('demo-analytics-late-link', new Date(Date.now() + 2200).toISOString());
  const before = await pinSource(s);
  await fixture.db.unsafe(`CREATE FUNCTION delay_demo_analytics_visit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM pg_sleep(2.5); RETURN NEW; END $$;
    CREATE TRIGGER delay_demo_analytics_visit BEFORE INSERT ON demo_link_visits FOR EACH ROW EXECUTE FUNCTION delay_demo_analytics_visit()`);
  try {
    expect((await ingest(s, { kind: 'view', visitKey: visitKey() })).status).toBe(404);
    expect(await counts(s)).toEqual({ visits: 0, reached: 0, completed: 0 });
    await assertSource(s, before);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER delay_demo_analytics_visit ON demo_link_visits; DROP FUNCTION delay_demo_analytics_visit()');
  }
}, 10000);

test('visit expiry during Finish persistence rejects completion while retaining prior reach', async () => {
  const s = await setup('demo-analytics-late-visit'), key = visitKey(), last = s.screens[1]!;
  const before = await pinSource(s);
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: last.id })).status).toBe(204);
  await fixture.db.unsafe(`CREATE FUNCTION delay_demo_analytics_finish() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.kind='completed' THEN PERFORM pg_sleep(0.8); END IF; RETURN NEW; END $$;
    CREATE TRIGGER delay_demo_analytics_finish BEFORE INSERT ON demo_link_events FOR EACH ROW EXECUTE FUNCTION delay_demo_analytics_finish()`);
  try {
    await fixture.db`WITH deadline AS (SELECT clock_timestamp()+interval '600 milliseconds' AS at)
      UPDATE demo_link_visits SET opened_at=deadline.at-interval '30 minutes',expires_at=deadline.at
      FROM deadline WHERE link_id=${s.linkId}`;
    expect((await ingest(s, { kind: 'finish', visitKey: key, screenId: last.id, guideId: last.overlays[0]!.id })).status).toBe(410);
    expect(await counts(s)).toEqual({ visits: 1, reached: 1, completed: 0 });
    await assertSource(s, before);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER delay_demo_analytics_finish ON demo_link_events; DROP FUNCTION delay_demo_analytics_finish()');
  }
}, 10000);

test('abort during active visit persistence rolls back the ingestion transaction', async () => {
  const s = await setup('demo-analytics-active-abort'), before = await pinSource(s);
  await fixture.db.unsafe(`CREATE SEQUENCE demo_analytics_abort_reached;
    CREATE FUNCTION pause_demo_analytics_visit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM nextval('demo_analytics_abort_reached'); PERFORM pg_sleep(0.2); RETURN NEW; END $$;
    CREATE TRIGGER pause_demo_analytics_visit BEFORE INSERT ON demo_link_visits FOR EACH ROW EXECUTE FUNCTION pause_demo_analytics_visit()`);
  try {
    const controller = new AbortController();
    // This is the actual transaction/signal boundary; a fetch disconnect alone
    // would not prove whether the server committed its visit after cancellation.
    const outcome = ingestDemoAnalytics(fixture.db, { organizationSlug: 'demo-analytics-active-abort',
      projectSlug: 'demo-analytics-source', linkSlug: 'reader' }, { kind: 'view', visitKey: visitKey() },
    false, controller.signal).then(() => 204, error => {
      if (!(error instanceof ApiError)) throw error;
      return error.status;
    });
    const deadline = Date.now() + 2000;
    while (!(await fixture.db`SELECT is_called FROM demo_analytics_abort_reached`)[0].is_called) {
      if (Date.now() >= deadline) throw new Error('Visit persistence boundary was not reached.');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    controller.abort();
    expect(await outcome).toBe(408);
    expect(await counts(s)).toEqual({ visits: 0, reached: 0, completed: 0 });
    await assertSource(s, before);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER pause_demo_analytics_visit ON demo_link_visits; DROP FUNCTION pause_demo_analytics_visit(); DROP SEQUENCE demo_analytics_abort_reached');
  }
}, 10000);

test('actual Project purge removes Demo analytics before copies and keeps the permanent public path', async () => {
  const s = await setup('demo-analytics-purge'), key = visitKey(), last = s.screens[1]!;
  expect((await ingest(s, { kind: 'view', visitKey: key })).status).toBe(204);
  expect((await ingest(s, { kind: 'reached', visitKey: key, screenId: last.id })).status).toBe(204);
  expect((await ingest(s, { kind: 'finish', visitKey: key, screenId: last.id, guideId: last.overlays[0]!.id })).status).toBe(204);
  const review = await fixture.request(`/api/projects/${s.projectId}/lifecycle`, s.actor.client);
  expect(review.status).toBe(200);
  expect(review.data.dependencies.analyticsEvents).toBe(3);
  expect((await fixture.request(`/api/projects/${s.projectId}/delete`, s.actor.client, {
    revision: review.data.project.revision, confirmationName: 'Demo analytics source', dependencies: review.data.dependencies,
  })).status).toBe(200);
  expect((await ingest(s, { kind: 'view', visitKey: visitKey() })).status).toBe(404);
  // Declared maintenance clock fixture: the Project's recovery period has elapsed.
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',
    recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toEqual({ purged: 1, failed: 0 });
  for (const table of ['demo_link_events', 'demo_link_visits', 'demo_links', 'demo_publications']) {
    expect((await fixture.db.unsafe(`SELECT count(*)::int n FROM ${table} WHERE project_id=$1::ulid`, [s.projectId]))[0].n).toBe(0);
  }
  expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths WHERE organization_slug='demo-analytics-purge'
    AND project_slug='demo-analytics-source' AND link_slug='reader'`)[0].n).toBe(1);
}, 10000);
