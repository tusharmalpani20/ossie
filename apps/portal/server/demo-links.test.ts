import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as Y from 'yjs';
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { changeDemoLink } from './demo-links';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-demo-links-082-'));
  await fixture.setup();
});

afterAll(async () => {
  await fixture.teardown();
  if (storage.storageRoot) await rm(storage.storageRoot, { recursive: true, force: true });
});

async function setup(label: string) {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client,
    { name: 'Demo Link source', slug: 'demo-link-source' });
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

  // A one-Screen captured Demo has an explicit Finish Guide, making it publishable.
  const seed = buildCaptureDraft('demo', 'Public Demo instructions', 'Immutable Link source', [{
    assetId, width: 9, height: 7, instruction: 'Finish the reference check',
    altText: 'A purple reference image', sourceUrl: null, click: { x: .5, y: .5 },
  }]);
  const created = await fixture.db.begin(tx => createContent(tx, auth,
    { id: projectId, organizationId }, seed, 'capture', [assetId]));
  const contentId = created.content.id as string;
  const published = await fixture.request(`/api/contents/${contentId}/publication-operations/${crypto.randomUUID()}`,
    actor.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  const publicationId = published.data.operation.publication.id as string;

  return { actor, auth, organizationId, projectId, contentId, publicationId, originalKey, originalDigest, seed };
}
type Setup = Awaited<ReturnType<typeof setup>>;

async function pinSource(s: Setup) {
  return {
    content: await fixture.db`SELECT * FROM contents WHERE id=${s.contentId}`,
    draft: await fixture.db`SELECT * FROM content_drafts WHERE content_id=${s.contentId}`,
    history: await fixture.db`SELECT * FROM content_history WHERE content_id=${s.contentId} ORDER BY id`,
    publication: await fixture.db`SELECT * FROM demo_publications WHERE id=${s.publicationId}`,
    originalSha256: sha(await readMediaFile(storage, s.originalKey)),
  };
}
async function assertSource(s: Setup, before: Awaited<ReturnType<typeof pinSource>>) {
  expect(await pinSource(s)).toEqual(before);
  expect(before.originalSha256).toBe(s.originalDigest);
  expect(new Uint8Array(before.draft[0].encoded_state)).toEqual(s.seed.state);
  expect(new Uint8Array(before.history[0].encoded_state)).toEqual(s.seed.state);
}
function proposal(s: Setup, slug = 'reference-check') {
  return { publicationId: s.publicationId, name: 'Reference check', slug, expiresAt: null };
}
function createPath(s: Setup, operationId = crypto.randomUUID()) {
  return `/api/contents/${s.contentId}/link-operations/${operationId}`;
}
function revokePath(s: Setup, operationId = crypto.randomUUID()) {
  return `/api/contents/${s.contentId}/link-revoke-operations/${operationId}`;
}
async function addMember(s: Setup, label: string) {
  const member = await fixture.signup(label);
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)
    VALUES(${s.organizationId},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client,
    { userId: member.userId })).status).toBe(200);
  return member;
}
async function documentPublication(s: Setup) {
  const seed = buildBlankDraft('document', 'Cross-kind instructions', 'Shared Project slug namespace');
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, seed.state);
    const draft = decodeDraft(seed.state) as DocumentDraft;
    createDocumentHeader(doc, createId(), 'Read the reference', {
      sectionId: draft.sections[0]!.id, previousBlockId: null, nextBlockId: null,
    }, {});
    seed.state = Y.encodeStateAsUpdate(doc);
    seed.canonical = decodeDraft(seed.state);
  } finally { doc.destroy(); }
  const created = await fixture.db.begin(tx => createContent(tx, s.auth,
    { id: s.projectId, organizationId: s.organizationId }, seed, 'blank'));
  const id = created.content.id as string;
  const published = await fixture.request(`/api/contents/${id}/publication-operations/${crypto.randomUUID()}`,
    s.actor.client, { generation: 1, revision: 1, draftDigest: sha(JSON.stringify(seed.canonical)) });
  expect(published.status).toBe(200);
  return { contentId: id, publicationId: published.data.operation.publication.id as string };
}

test('Owner creates a Demo Link to a real immutable playable Publication without changing its source', async () => {
  const s = await setup('demo-links-owner');
  const before = await pinSource(s);
  expect(before.history).toHaveLength(1);
  const operationId = crypto.randomUUID();
  const linked = await fixture.request(createPath(s, operationId), s.actor.client, proposal(s));
  // These checks still execute when the missing route returns404.
  await assertSource(s, before);
  expect(linked.status).toBe(200);
  expect(linked.data.operation).toMatchObject({ operationId, action: 'create', link: {
    publicationId: s.publicationId, name: 'Reference check', slug: 'reference-check', revision: 1,
  } });
}, 10000);

test('exact UUID replay and actor recovery survive management loss, while Members cannot write', async () => {
  const s = await setup('demo-links-replay');
  const before = await pinSource(s);
  const member = await addMember(s, 'demo-links-member');
  expect((await fixture.request(`/api/contents/${s.contentId}/links`, member.client)).status).toBe(200);
  expect((await fixture.request(createPath(s), member.client, proposal(s))).status).toBe(403);
  const route = createPath(s);
  const results = await Promise.all([
    fixture.request(route, s.actor.client, proposal(s)),
    fixture.request(route, s.actor.client, proposal(s)),
  ]);
  expect(results.map(result => result.status)).toEqual([200, 200]);
  expect(results[1]!.data).toEqual(results[0]!.data);
  expect((await fixture.request(route, s.actor.client)).data).toEqual(results[0]!.data);
  expect((await fixture.request(route, s.actor.client, { ...proposal(s), name: 'Conflicting label' })).status).toBe(409);
  expect((await fixture.request(route, member.client)).data.operation).toBeNull();
  const link = results[0]!.data.operation.link;
  expect((await fixture.request(revokePath(s), member.client, { linkId: link.id, revision: 1 })).status).toBe(403);
  const outsider = await fixture.signup('demo-links-outsider');
  expect((await fixture.request(`/api/contents/${s.contentId}/links`, outsider.client)).status).toBe(404);
  expect((await fixture.request(route, outsider.client)).status).toBe(404);

  await fixture.db.begin(async tx => {
    await tx`UPDATE projects SET owner_id=${member.userId} WHERE id=${s.projectId}`;
    await tx`UPDATE project_memberships SET role=CASE WHEN user_id=${member.userId} THEN 'owner' ELSE 'member' END
      WHERE project_id=${s.projectId} AND user_id IN(${s.actor.userId},${member.userId})`;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  });
  expect((await fixture.request(route, s.actor.client, proposal(s))).status).toBe(403);
  expect((await fixture.request(route, s.actor.client)).data).toEqual(results[0]!.data);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_links WHERE content_id=${s.contentId}`)[0].n).toBe(1);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(1);
  await assertSource(s, before);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.actor.userId}`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(404);
}, 10000);

test('Document and Demo concurrent creates share one permanent Project slug reservation', async () => {
  const s = await setup('demo-links-namespace');
  const document = await documentPublication(s);
  const before = await pinSource(s);
  const slug = 'same-reader';
  const documentRoute = `/api/contents/${document.contentId}/link-operations/${crypto.randomUUID()}`;
  const results = await Promise.all([
    fixture.request(createPath(s), s.actor.client, proposal(s, slug)),
    fixture.request(documentRoute, s.actor.client, { publicationId: document.publicationId,
      name: 'Document reference', slug, expiresAt: null }),
  ]);
  expect(results.map(result => result.status).sort()).toEqual([200, 409]);
  const winnerIndex = results[0]!.status === 200 ? 0 : 1;
  const winner = results[winnerIndex]!.data.operation.link;
  const winnerContentId = winnerIndex === 0 ? s.contentId : document.contentId;
  expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths
    WHERE organization_slug='demo-links-namespace' AND project_slug='demo-link-source' AND link_slug=${slug}`)[0].n).toBe(1);
  expect((await fixture.request(`/api/contents/${winnerContentId}/link-revoke-operations/${crypto.randomUUID()}`,
    s.actor.client, { linkId: winner.id, revision: winner.revision })).status).toBe(200);
  expect((await fixture.request(createPath(s), s.actor.client, proposal(s, slug))).status).toBe(409);
  expect((await fixture.request(`/api/contents/${document.contentId}/link-operations/${crypto.randomUUID()}`,
    s.actor.client, { publicationId: document.publicationId, name: 'Reused URL', slug, expiresAt: null })).status).toBe(409);
  await assertSource(s, before);
}, 10000);

test('Link creation refuses another Content or kind Publication without reserving its URL', async () => {
  const s = await setup('demo-links-publication-scope');
  const document = await documentPublication(s);
  const foreign = await setup('demo-links-foreign-publication');
  const before = await pinSource(s);
  const projectBefore = await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`;
  for (const publicationId of [document.publicationId, foreign.publicationId]) {
    expect((await fixture.request(createPath(s), s.actor.client,
      { ...proposal(s), publicationId })).status).toBe(404);
  }
  expect((await fixture.db`SELECT count(*)::int n FROM demo_links WHERE content_id=${s.contentId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths WHERE organization_slug='demo-links-publication-scope'`)[0].n).toBe(0);
  expect(await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`).toEqual(projectBefore);
  await assertSource(s, before);
}, 10000);

test('create and revision-bound revoke commit one Audit each and preserve their exact receipts', async () => {
  const s = await setup('demo-links-revoke');
  const before = await pinSource(s);
  const initialRevision = (await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision;
  const createRoute = createPath(s);
  const created = await fixture.request(createRoute, s.actor.client, proposal(s));
  expect(created.status).toBe(200);
  const link = created.data.operation.link;
  expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision).toBe(initialRevision + 1);
  expect((await fixture.request(revokePath(s), s.actor.client, { linkId: link.id, revision: 2 })).status).toBe(409);
  expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision).toBe(initialRevision + 1);
  const route = revokePath(s), revokeProposal = { linkId: link.id, revision: 1 };
  const revoked = await fixture.request(route, s.actor.client, revokeProposal);
  expect(revoked.status).toBe(200);
  expect(revoked.data.operation.link).toMatchObject({ id: link.id, revision: 2 });
  expect(revoked.data.operation.link.revokedAt).not.toBeNull();
  expect((await fixture.request(route, s.actor.client, revokeProposal)).data).toEqual(revoked.data);
  expect((await fixture.request(route, s.actor.client)).data).toEqual(revoked.data);
  expect((await fixture.request(revokePath(s), s.actor.client, revokeProposal)).status).toBe(409);
  expect((await fixture.request(createRoute, s.actor.client)).data).toEqual(created.data);
  expect((await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision).toBe(initialRevision + 2);
  expect((await fixture.db`SELECT operation FROM audit_events WHERE target_id=${link.id} ORDER BY operation`)
    .map((row: { operation: string }) => row.operation)).toEqual(['content.demo.link_created', 'content.demo.link_revoked']);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(2);
  await assertSource(s, before);
}, 10000);

test('expired Links retain receipts and URL reservations; deleted scope and expired sessions deny private reads', async () => {
  const s = await setup('demo-links-expiry');
  const before = await pinSource(s);
  const route = createPath(s);
  const expiresAt = new Date(Date.now() + 500).toISOString();
  const created = await fixture.request(route, s.actor.client, { ...proposal(s), expiresAt });
  expect(created.status).toBe(200);
  await new Promise(resolve => setTimeout(resolve, 550));
  expect((await fixture.request(route, s.actor.client)).data).toEqual(created.data);
  expect((await fixture.request(createPath(s), s.actor.client, proposal(s))).status).toBe(409);
  expect((await fixture.request(createPath(s), s.actor.client,
    { ...proposal(s, 'already-expired'), expiresAt: '2020-01-01T00:00:00.000Z' })).status).toBe(422);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.contentId}`;
  expect((await fixture.request(`/api/contents/${s.contentId}/links`, s.actor.client)).status).toBe(404);
  expect((await fixture.request(route, s.actor.client)).status).toBe(404);
  expect((await fixture.request(createPath(s), s.actor.client, proposal(s, 'deleted-content'))).status).toBe(404);
  await fixture.db`UPDATE contents SET deleted_at=NULL WHERE id=${s.contentId}`;
  await assertSource(s, before);
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()-interval '1 second' WHERE id=${s.auth.id}`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(401);
  expect((await fixture.request(createPath(s), s.actor.client, proposal(s, 'expired-session'))).status).toBe(401);
}, 10000);

test('an Audit persistence failure rolls back Link, receipt, path and Project revision together', async () => {
  const s = await setup('demo-links-atomic');
  const before = await pinSource(s);
  const projectBefore = await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`;
  const auditBefore = await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`;
  await fixture.db.unsafe(`CREATE FUNCTION reject_demo_link_audit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.operation='content.demo.link_created' THEN RAISE EXCEPTION 'synthetic Demo Link Audit failure'; END IF;
    RETURN NEW; END $$;
    CREATE TRIGGER reject_demo_link_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_demo_link_audit()`);
  try {
    expect((await fixture.request(createPath(s), s.actor.client, proposal(s))).status).toBe(503);
    expect((await fixture.db`SELECT count(*)::int n FROM demo_links WHERE content_id=${s.contentId}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths WHERE organization_slug='demo-links-atomic'`)[0].n).toBe(0);
    expect(await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`).toEqual(projectBefore);
    expect(await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`).toEqual(auditBefore);
    await assertSource(s, before);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER reject_demo_link_audit ON audit_events; DROP FUNCTION reject_demo_link_audit()');
  }
}, 10000);

async function waitForDatabase(check: () => Promise<boolean>) {
  const deadline = Date.now() + 2000;
  while (!await check()) {
    if (Date.now() >= deadline) throw new Error('Expected database boundary was not reached.');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('a real HTTP session expiring during the Organization lock wait cannot create a Link', async () => {
  const s = await setup('demo-links-wait-expiry');
  const before = await pinSource(s);
  const projectBefore = await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`;
  let response!: ReturnType<typeof fixture.request>;
  await fixture.db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;
    const blockerPid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid as number;
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '800 milliseconds' WHERE id=${s.auth.id}`;
    response = fixture.request(createPath(s), s.actor.client, proposal(s));
    await waitForDatabase(async () => (await fixture.db`SELECT count(*)::int n FROM pg_stat_activity a
      WHERE ${blockerPid}=ANY(pg_blocking_pids(a.pid)) AND a.query LIKE '%organizations%FOR UPDATE%'`)[0].n > 0);
    // The request is proven to be waiting, then the DB clock passes its session deadline.
    await tx`SELECT pg_sleep(0.85)`;
  });
  expect((await response).status).toBe(401);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_links WHERE content_id=${s.contentId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(0);
  expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths WHERE organization_slug='demo-links-wait-expiry'`)[0].n).toBe(0);
  expect(await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`).toEqual(projectBefore);
  await assertSource(s, before);
}, 10000);

test('abort during receipt persistence rolls back the transaction boundary, not merely the response', async () => {
  const s = await setup('demo-links-active-abort');
  const before = await pinSource(s);
  const projectBefore = await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`;
  const auditBefore = await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`;
  await fixture.db.unsafe(`CREATE SEQUENCE demo_link_abort_reached;
    CREATE FUNCTION pause_demo_link_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM nextval('demo_link_abort_reached'); PERFORM pg_sleep(0.2); RETURN NEW; END $$;
    CREATE TRIGGER pause_demo_link_receipt BEFORE INSERT ON demo_link_operations FOR EACH ROW EXECUTE FUNCTION pause_demo_link_receipt()`);
  try {
    const controller = new AbortController();
    // Direct transaction call retains a signal while PostgreSQL is actively persisting;
    // a cancelled fetch alone would not prove whether a server transaction committed.
    const outcome = changeDemoLink(fixture.db, s.auth, s.contentId, crypto.randomUUID(), 'create',
      proposal(s), controller.signal).then(() => 200, error => {
      if (!(error instanceof ApiError)) throw error;
      return error.status;
    });
    await waitForDatabase(async () => (await fixture.db`SELECT is_called FROM demo_link_abort_reached`)[0].is_called);
    controller.abort();
    expect(await outcome).toBe(408);
    expect((await fixture.db`SELECT count(*)::int n FROM demo_links WHERE content_id=${s.contentId}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int n FROM demo_link_operations WHERE content_id=${s.contentId}`)[0].n).toBe(0);
    expect((await fixture.db`SELECT count(*)::int n FROM public_document_paths WHERE organization_slug='demo-links-active-abort'`)[0].n).toBe(0);
    expect(await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`).toEqual(projectBefore);
    expect(await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`).toEqual(auditBefore);
    await assertSource(s, before);
  } finally {
    await fixture.db.unsafe('DROP TRIGGER pause_demo_link_receipt ON demo_link_operations; DROP FUNCTION pause_demo_link_receipt(); DROP SEQUENCE demo_link_abort_reached');
  }
}, 10000);

test('exact GET recovery rejects corrupt proposal, receipt, Audit and immutable source bindings', async () => {
  const s = await setup('demo-links-corrupt-recovery');
  const before = await pinSource(s);
  const operationId = crypto.randomUUID(), route = createPath(s, operationId);
  const created = await fixture.request(route, s.actor.client, proposal(s));
  expect(created.status).toBe(200);
  const stored = (await fixture.db`SELECT * FROM demo_link_operations WHERE operation_id=${operationId}::uuid`)[0];
  const event = (await fixture.db`SELECT * FROM audit_events WHERE id=${stored.audit_event_id}`)[0];
  const publication = before.publication[0];
  await fixture.db`UPDATE demo_link_operations SET proposal_digest=${'0'.repeat(64)} WHERE operation_id=${operationId}::uuid`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE demo_link_operations SET proposal_digest=${stored.proposal_digest} WHERE operation_id=${operationId}::uuid`;

  // A matching byte digest does not make a receipt for another UUID authoritative.
  const wrongReceipt = JSON.stringify({ ...created.data.operation, operationId: crypto.randomUUID() });
  await fixture.db`UPDATE demo_link_operations SET receipt_text=${wrongReceipt},receipt_digest=${sha(wrongReceipt)}
    WHERE operation_id=${operationId}::uuid`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE demo_link_operations SET receipt_text=${stored.receipt_text},receipt_digest=${stored.receipt_digest}
    WHERE operation_id=${operationId}::uuid`;

  await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{name}','"Different Audit label"'::jsonb) WHERE id=${event.id}`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(event.summary)}::text::jsonb WHERE id=${event.id}`;
  const changedCopy = JSON.stringify({ ...JSON.parse(publication.canonical_text), title: 'Corrupted saved copy' });
  await fixture.db`UPDATE demo_publications SET canonical_text=${changedCopy} WHERE id=${s.publicationId}`;
  expect((await fixture.request(route, s.actor.client)).status).toBe(409);
  await fixture.db`UPDATE demo_publications SET canonical_text=${publication.canonical_text} WHERE id=${s.publicationId}`;
  expect((await fixture.request(route, s.actor.client)).data).toEqual(created.data);
  await assertSource(s, before);
}, 10000);
