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
import { changeDocumentLink } from './document-links';
import { purgeExpiredProjects } from './project-maintenance';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-link-rename-084-'));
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


function renamePath(contentId: string, operationId: string = crypto.randomUUID()) {
  return `/api/contents/${contentId}/link-rename-operations/${operationId}`;
}

async function pinned(s: Setup) {
  return {
    contents: await fixture.db`SELECT * FROM contents WHERE project_id=${s.projectId} ORDER BY id`,
    drafts: await fixture.db`SELECT * FROM content_drafts WHERE project_id=${s.projectId} ORDER BY content_id`,
    history: await fixture.db`SELECT * FROM content_history WHERE project_id=${s.projectId} ORDER BY id`,
    documentPublications: await fixture.db`SELECT * FROM document_publications WHERE project_id=${s.projectId} ORDER BY id`,
    demoPublications: await fixture.db`SELECT * FROM demo_publications WHERE project_id=${s.projectId} ORDER BY id`,
    references: await fixture.db`SELECT * FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
    media: await fixture.db`SELECT * FROM media_assets WHERE project_id=${s.projectId} ORDER BY id`,
    documentVisits: await fixture.db`SELECT * FROM document_link_visits WHERE project_id=${s.projectId} ORDER BY id`,
    documentEvents: await fixture.db`SELECT * FROM document_link_events WHERE project_id=${s.projectId} ORDER BY id`,
    demoVisits: await fixture.db`SELECT * FROM demo_link_visits WHERE project_id=${s.projectId} ORDER BY id`,
    demoEvents: await fixture.db`SELECT * FROM demo_link_events WHERE project_id=${s.projectId} ORDER BY id`,
    paths: await fixture.db`SELECT * FROM public_document_paths WHERE organization_slug=(SELECT slug FROM organizations WHERE id=${s.organizationId}) ORDER BY link_slug`,
    originalSha256: sha(await readMediaFile(storage, s.originalKey)),
  };
}
async function bothTargets(s: Setup) {
  return [{ ...s, kind: 'demo' as const }, { ...await documentPublication(s), kind: 'document' as const }];
}
type Target = Awaited<ReturnType<typeof bothTargets>>[number];
async function newLink(s: Setup, target: Target, slug: string, expiresAt: string | null = null) {
  const path = `/api/contents/${target.contentId}/link-operations/${crypto.randomUUID()}`;
  const result = await fixture.request(path, s.actor.client, { publicationId: target.publicationId,
    name: 'Original internal label', slug, expiresAt });
  expect(result.status).toBe(200);
  return { path, operation: result.data.operation, link: result.data.operation.link };
}
const utc = () => new Date().toISOString().slice(0, 10);
const reportQuery = () => `from=${utc()}&to=${utc()}&status=all&page=1`;
async function authoritySnapshot(s: Setup) {
  return { audit: await fixture.db`SELECT * FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`,
    project: await fixture.db`SELECT revision,updated_at FROM projects WHERE id=${s.projectId}`,
    demo: await fixture.db`SELECT * FROM demo_links WHERE project_id=${s.projectId} ORDER BY id`,
    document: await fixture.db`SELECT * FROM document_links WHERE project_id=${s.projectId} ORDER BY id`,
    demoOps: await fixture.db`SELECT * FROM demo_link_operations WHERE project_id=${s.projectId} ORDER BY id`,
    documentOps: await fixture.db`SELECT * FROM document_link_operations WHERE project_id=${s.projectId} ORDER BY id` };
}
test('both-kind Rename then Revoke then Rename preserves identity, historical outcomes and reader/report integrity', async () => {
  const s = await setup('rename-both-kinds');
  for (const target of await bothTargets(s)) {
    const original = await newLink(s, target, `rename-${target.kind}`), link = original.link;
    const analyticsPath = target.kind === 'demo' ? `/api/public/links/${link.path.organizationSlug}/${link.path.projectSlug}/${link.slug}/analytics`
      : `/api/public/documents/${link.path.organizationSlug}/${link.path.projectSlug}/${link.slug}/analytics`;
    const visitKey = createHash('sha256').update(link.id).digest('hex');
    const event = await fetch(`${fixture.origin}${analyticsPath}`, { method: 'POST', headers: { origin: fixture.origin,
      'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'view', visitKey }) });
    expect(event.status).toBe(204);
    const before = await pinned(s), creation = await fixture.db`SELECT * FROM audit_events WHERE target_id=${link.id} ORDER BY id`;
    const publicPath = `/api/public/links/${link.path.organizationSlug}/${link.path.projectSlug}/${link.slug}`;
    const publicBefore = await fixture.request(publicPath);
    expect(publicBefore.status).toBe(200);
    const renameOnePath = renamePath(target.contentId), renameOneProposal = { linkId: link.id, revision: 1, name: 'Reviewed label' };
    const renameOne = await fixture.request(renameOnePath, s.actor.client, renameOneProposal);
    expect(renameOne.status).toBe(200);
    expect(renameOne.data.operation).toMatchObject({ action: 'rename', link: { ...link, name: 'Reviewed label', revision: 2 } });
    expect((await fixture.request(publicPath)).data).toEqual(publicBefore.data);
    const preview = target.kind === 'demo' ? 'demo-preview' : 'preview';
    expect((await fixture.request(`/api/contents/${target.contentId}/links/${link.id}/${preview}`, s.actor.client)).status).toBe(200);
    expect((await fixture.request(`/api/contents/${target.contentId}/links/${link.id}/analytics?from=${utc()}&to=${utc()}`, s.actor.client)).data.link.name).toBe('Reviewed label');
    const revokePath = `/api/contents/${target.contentId}/link-revoke-operations/${crypto.randomUUID()}`;
    expect((await fixture.request(revokePath, s.actor.client, { linkId: link.id, revision: 1 })).status).toBe(409);
    const revoked = await fixture.request(revokePath, s.actor.client, { linkId: link.id, revision: 2 });
    expect(revoked.status).toBe(200);
    const retained = await fixture.db`SELECT * FROM audit_events WHERE target_id=${link.id} ORDER BY id`;
    const renameTwoPath = renamePath(target.contentId), renameTwo = await fixture.request(renameTwoPath, s.actor.client,
      { linkId: link.id, revision: 3, name: 'Historical report label' });
    expect(renameTwo.status).toBe(200);
    expect(renameTwo.data.operation.link).toEqual({ ...revoked.data.operation.link, name: 'Historical report label', revision: 4 });
    for (const [path, operation] of [[original.path, original.operation], [renameOnePath, renameOne.data.operation],
      [revokePath, revoked.data.operation], [renameTwoPath, renameTwo.data.operation]] as const)
      expect((await fixture.request(path, s.actor.client)).data.operation).toEqual(operation);
    expect((await fixture.request(renameOnePath, s.actor.client, renameOneProposal)).data.operation).toEqual(renameOne.data.operation);
    expect((await fixture.request(`/api/contents/${target.contentId}/links`, s.actor.client)).data.links[0].name).toBe('Historical report label');
    expect((await fixture.request(`/api/projects/${s.projectId}/analytics?${reportQuery()}&kind=all`, s.actor.client)).data.links.find((row: { link: { id: string } }) => row.link.id === link.id).link.name).toBe('Historical report label');
    expect((await fixture.request(`/api/contents/${target.contentId}/analytics?${reportQuery()}`, s.actor.client)).data.links[0].link.name).toBe('Historical report label');
    expect((await fixture.request(publicPath)).status).toBe(404);
    expect((await fixture.request(`/api/contents/${target.contentId}/links/${link.id}/${preview}`, s.actor.client)).status).toBe(404);
    expect((await fixture.db`SELECT * FROM audit_events WHERE id=${creation[0].id}`)[0]).toEqual(creation[0]);
    for (const event of retained) expect((await fixture.db`SELECT * FROM audit_events WHERE id=${event.id}`)[0]).toEqual(event);
    expect(await pinned(s)).toEqual(before);
  }
}, 10000);

test('same UUID converges once, stale peers and unchanged/invalid names leave all writes untouched', async () => {
  const s = await setup('rename-concurrency');
  for (const target of await bothTargets(s)) {
    const original = await newLink(s, target, `concurrent-${target.kind}`), path = renamePath(target.contentId);
    const proposal = { linkId: original.link.id, revision: 1, name: 'Exact concurrent label' };
    const responses = await Promise.all([fixture.request(path, s.actor.client, proposal), fixture.request(path, s.actor.client, proposal)]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(responses[0].data).toEqual(responses[1].data);
    const before = await authoritySnapshot(s);
    expect((await fixture.request(path, s.actor.client, { ...proposal, name: 'Different UUID proposal' })).status).toBe(409);
    expect((await fixture.request(renamePath(target.contentId), s.actor.client, { ...proposal, revision: 2 })).status).toBe(422);
    for (const name of ['', '   ', 'x'.repeat(256)]) expect((await fixture.request(renamePath(target.contentId), s.actor.client, { ...proposal, revision: 2, name })).status).toBe(422);
    expect((await fixture.request(`/api/contents/${target.contentId}/link-revoke-operations/${crypto.randomUUID()}`, s.actor.client, { linkId: original.link.id, revision: 1 })).status).toBe(409);
    expect(await authoritySnapshot(s)).toEqual(before);
    const peers = await Promise.all(['Peer one', 'Peer two'].map(name => fixture.request(renamePath(target.contentId), s.actor.client,
      { linkId: original.link.id, revision: 2, name })));
    expect(peers.map(response => response.status).sort()).toEqual([200, 409]);
    const current = await fixture.request(`/api/contents/${target.contentId}/links`, s.actor.client);
    expect(current.data.links[0].revision).toBe(3);
  }
}, 10000);

test('Member read and own recovery survive management loss; foreign, outsider, extension and origin writes fail closed', async () => {
  const s = await setup('rename-permissions'), targets = await bothTargets(s), member = await addMember(s, 'rename-member');
  const outsider = await fixture.signup('rename-outsider');
  const operations: { target: Target; path: string; proposal: { linkId: string; revision: number; name: string }; data: unknown }[] = [];
  for (const target of targets) {
    const original = await newLink(s, target, `permissions-${target.kind}`), path = renamePath(target.contentId), proposal = { linkId: original.link.id, revision: 1, name: 'Allowed manager label' };
    expect((await fixture.request(path, member.client, proposal)).status).toBe(403);
    expect((await fixture.request(path, outsider.client, proposal)).status).toBe(404);
    expect((await fixture.request(path, member.client)).data.operation).toBeNull();
    expect((await fixture.request(path, s.actor.client, proposal, { origin: 'https://foreign.example' })).status).toBe(403);
    const result = await fixture.request(path, s.actor.client, proposal);
    expect(result.status).toBe(200);
    expect((await fixture.request(renamePath(targets.find(t => t.kind !== target.kind)!.contentId), s.actor.client, { ...proposal, revision: 2 })).status).toBe(404);
    expect((await fixture.request(renamePath(targets.find(t => t.kind !== target.kind)!.contentId, path.split('/').at(-1)), s.actor.client)).data.operation).toBeNull();
    operations.push({ target, path, proposal, data: result.data });
  }
  const authorization = (await fixture.db`INSERT INTO extension_authorizations(actor_id,operation_id,instance_id,origin,code_digest,code_challenge,credential_digest)
    SELECT ${s.actor.userId},${crypto.randomUUID()},id,${fixture.origin},${'a'.repeat(64)},${'A'.repeat(43)},${'b'.repeat(64)} FROM deployment_identity RETURNING id::text`)[0].id;
  await fixture.db`UPDATE sessions SET kind='extension',extension_authorization_id=${authorization} WHERE id=${s.auth.id}`;
  for (const operation of operations) expect((await fixture.request(operation.path, s.actor.client, operation.proposal)).status).toBe(401);
  await fixture.db`UPDATE sessions SET kind='portal',extension_authorization_id=NULL WHERE id=${s.auth.id}`;
  await fixture.db.begin(async tx => {
    await tx`UPDATE projects SET owner_id=${member.userId} WHERE id=${s.projectId}`;
    await tx`UPDATE project_memberships SET role=CASE WHEN user_id=${member.userId} THEN 'owner' ELSE 'member' END WHERE project_id=${s.projectId}`;
    await tx`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.actor.userId}`;
  });
  const before = await authoritySnapshot(s);
  for (const operation of operations) {
    expect((await fixture.request(operation.path, s.actor.client, operation.proposal)).status).toBe(403);
    expect((await fixture.request(operation.path, s.actor.client)).data).toEqual(operation.data);
    expect((await fixture.request(`/api/contents/${operation.target.contentId}/links`, s.actor.client)).data.canManage).toBe(false);
  }
  expect(await authoritySnapshot(s)).toEqual(before);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${s.actor.userId}`;
  for (const operation of operations) expect((await fixture.request(operation.path, s.actor.client)).status).toBe(404);
}, 10000);

test('latest-state and sealed historical corruption fail closed without rewriting valid outcomes', async () => {
  const s = await setup('rename-corruption');
  for (const target of await bothTargets(s)) {
    const original = await newLink(s, target, `corrupt-${target.kind}`), path = renamePath(target.contentId);
    const renamed = await fixture.request(path, s.actor.client, { linkId: original.link.id, revision: 1, name: 'Verified label' });
    expect(renamed.status).toBe(200);
    const table = `${target.kind}_links`, operations = `${target.kind}_link_operations`;
    const state = (await fixture.db.unsafe(`SELECT state_audit_id::text FROM ${table} WHERE id=$1`, [original.link.id]))[0].state_audit_id;
    const event = (await fixture.db`SELECT * FROM audit_events WHERE id=${state}`)[0];
    await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{previousName}','"Valid but false previous label"'::jsonb) WHERE id=${state}`;
    expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(409);
    expect((await fixture.request(path,s.actor.client)).status).toBe(409);
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(event.summary)}::text::jsonb WHERE id=${state}`;

    for (const [column, value] of [['state_audit_id', original.operation.link.id], ['name','Unbound label'], ['revision',3], ['revoked_at',new Date().toISOString()]] as const) {
      if (column==='state_audit_id') {
        const creationId=(await fixture.db.unsafe(`SELECT create_audit_id::text FROM ${table} WHERE id=$1`,[original.link.id]))[0].create_audit_id;
        await fixture.db.unsafe(`UPDATE ${table} SET state_audit_id=$1 WHERE id=$2`,[creationId,original.link.id]);
        expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(409);
        await fixture.db.unsafe(`UPDATE ${table} SET state_audit_id=$1 WHERE id=$2`,[state,original.link.id]);
      } else {
        await fixture.db.unsafe(`UPDATE ${table} SET ${column}=$1 WHERE id=$2`,[value,original.link.id]);
        expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(409);
        await fixture.db.unsafe(`UPDATE ${table} SET ${column}=$1 WHERE id=$2`,[column==='name'?'Verified label':column==='revision'?2:null,original.link.id]);
      }
    }
    const creation=(await fixture.db.unsafe(`SELECT a.id::text,a.summary FROM ${table} l JOIN audit_events a ON a.id=l.create_audit_id WHERE l.id=$1`,[original.link.id]))[0];
    await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{slug}','"forged-address"'::jsonb) WHERE id=${creation.id}`;
    expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(409);
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(creation.summary)}::text::jsonb WHERE id=${creation.id}`;

    await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{name}','"Forged label"'::jsonb) WHERE id=${state}`;
    expect((await fixture.request(`/api/contents/${target.contentId}/links`, s.actor.client)).status).toBe(409);
    expect((await fixture.request(`/api/projects/${s.projectId}/analytics?${reportQuery()}&kind=all`, s.actor.client)).status).toBe(409);
    expect((await fixture.request(path, s.actor.client)).status).toBe(409);
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(event.summary)}::text::jsonb WHERE id=${state}`;
    const foreignAudit=(await fixture.db`SELECT id::text FROM audit_events WHERE project_id=${s.projectId} AND target_id<>${original.link.id} LIMIT 1`)[0].id;
    for(const value of [foreignAudit,'not-an-audit-id']) {
      await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{previousStateAuditId}',${JSON.stringify(value)}::text::jsonb) WHERE id=${state}`;
      expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(409);
      expect((await fixture.request(`/api/projects/${s.projectId}/analytics?${reportQuery()}&kind=all`,s.actor.client)).status).toBe(409);
      expect((await fixture.request(path,s.actor.client)).status).toBe(409);
    }
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(event.summary)}::text::jsonb WHERE id=${state}`;
    const operation = (await fixture.db.unsafe(`SELECT * FROM ${operations} WHERE operation_id=$1::uuid AND actor_id=$2`, [path.split('/').at(-1)!, s.actor.userId]))[0];
    const falseReceipt = structuredClone(renamed.data.operation); falseReceipt.link.name = 'Forged historical receipt';
    const falseText = JSON.stringify(falseReceipt);
    await fixture.db.unsafe(`UPDATE ${operations} SET receipt_text=$1,receipt_digest=$2 WHERE id=$3`, [falseText, sha(falseText), operation.id]);
    expect((await fixture.request(path, s.actor.client)).status).toBe(409);
    // Corrupt historical outcomes cannot be reconciled; current metadata still comes from its valid latest Audit.
    expect((await fixture.request(`/api/contents/${target.contentId}/links`, s.actor.client)).status).toBe(200);
    await fixture.db.unsafe(`UPDATE ${operations} SET receipt_text=$1,receipt_digest=$2 WHERE id=$3`, [operation.receipt_text, operation.receipt_digest, operation.id]);
    await fixture.db.unsafe(`UPDATE ${operations} SET proposal_digest=$1 WHERE id=$2`, ['f'.repeat(64), operation.id]);
    expect((await fixture.request(path, s.actor.client)).status).toBe(409);
    await fixture.db.unsafe(`UPDATE ${operations} SET proposal_digest=$1 WHERE id=$2`, [operation.proposal_digest, operation.id]);
    expect((await fixture.request(path, s.actor.client)).data).toEqual(renamed.data);
    const newer=await fixture.request(renamePath(target.contentId),s.actor.client,{linkId:original.link.id,revision:2,name:'Later verified label'});
    expect(newer.status).toBe(200);
    await fixture.db`UPDATE audit_events SET summary=jsonb_set(summary,'{previousName}','"False historical before state"'::jsonb) WHERE id=${state}`;
    // Current verification is bounded to the latest transition and its predecessor's resulting state.
    expect((await fixture.request(`/api/contents/${target.contentId}/links`,s.actor.client)).status).toBe(200);
    expect((await fixture.request(path,s.actor.client)).status).toBe(409);
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify(event.summary)}::text::jsonb WHERE id=${state}`;
    const foreignActor=await fixture.signup(`rename-audit-actor-${target.kind}`);
    await fixture.db`UPDATE audit_events SET actor_id=${foreignActor.userId} WHERE id=${state}`;
    expect((await fixture.request(path,s.actor.client)).status).toBe(409);
    await fixture.db`UPDATE audit_events SET actor_id=${event.actor_id} WHERE id=${state}`;
    expect((await fixture.request(path,s.actor.client)).data).toEqual(renamed.data);
  }
}, 10000);
async function observed(predicate: () => Promise<boolean>) {
  for (let attempt=0;attempt<80;attempt++) { if (await predicate()) return; await Bun.sleep(25); }
  throw new Error('Expected PostgreSQL wait/persistence boundary was not observed.');
}
test('real HTTP session expiry after an Organization lock wait leaves both-kind Rename entirely unapplied', async () => {
  for (const kind of ['demo','document'] as const) {
    const s = await setup(`rename-expiry-${kind}`), target = (await bothTargets(s)).find(target => target.kind === kind)!;
    const original = await newLink(s, target, `expiry-${kind}`), before = await authoritySnapshot(s), source = await pinned(s);
    let release!: () => void, acquired!: () => void, pid=0;
    const resume = new Promise<void>(resolve => release=resolve), held = new Promise<void>(resolve => acquired=resolve);
    const blocker = fixture.db.begin(async tx => { pid=(await tx`SELECT pg_backend_pid() pid`)[0].pid;
      await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`; acquired(); await resume; });
    await held;
    try {
      await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '1 second' WHERE id=${s.auth.id}`;
      const pending = fixture.request(renamePath(target.contentId), s.actor.client, { linkId: original.link.id, revision: 1, name: 'Must not commit' });
      await observed(async () => (await fixture.db`SELECT count(*)::int n FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].n>0);
      await Bun.sleep(1100); release(); await blocker;
      expect((await pending).status).toBe(401);
      expect(await authoritySnapshot(s)).toEqual(before); expect(await pinned(s)).toEqual(source);
    } finally { release(); await blocker; }
  }
}, 10000);
test('active signal cancellation during Rename receipt persistence rolls back label, pointer, Audit and Project revision', async () => {
  const s = await setup('rename-active-abort');
  for (const target of await bothTargets(s)) {
    const original = await newLink(s, target, `abort-${target.kind}`), before = await authoritySnapshot(s), source = await pinned(s);
    await fixture.db.unsafe(`CREATE SEQUENCE rename_abort_reached;
      CREATE FUNCTION pause_rename_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM nextval('rename_abort_reached'); PERFORM pg_sleep(0.2); RETURN NEW; END $$;
      CREATE TRIGGER pause_rename_receipt BEFORE INSERT ON ${target.kind}_link_operations FOR EACH ROW EXECUTE FUNCTION pause_rename_receipt()`);
    try {
      const controller = new AbortController(), change = target.kind === 'demo' ? changeDemoLink : changeDocumentLink;
      const outcome = change(fixture.db, s.auth, target.contentId, crypto.randomUUID(), 'rename',
        { linkId: original.link.id, revision: 1, name: 'Cancelled label' }, controller.signal).then(() => 200, error => {
          if (!(error instanceof ApiError)) throw error; return error.status;
        });
      await observed(async () => (await fixture.db`SELECT is_called FROM rename_abort_reached`)[0].is_called);
      controller.abort(); expect(await outcome).toBe(408);
      expect(await authoritySnapshot(s)).toEqual(before); expect(await pinned(s)).toEqual(source);
    } finally { await fixture.db.unsafe(`DROP TRIGGER pause_rename_receipt ON ${target.kind}_link_operations; DROP FUNCTION pause_rename_receipt(); DROP SEQUENCE rename_abort_reached`); }
    expect((await fixture.request(renamePath(target.contentId), s.actor.client, { linkId: original.link.id, revision: 1, name: 'Explicit retry label' })).status).toBe(200);
  }
}, 10000);
test('Project purge scrubs Rename outcomes and latest-state links while retaining only permanent public paths', async () => {
  const s = await setup('rename-purge');
  for (const target of await bothTargets(s)) {
    const original = await newLink(s, target, `purge-${target.kind}`);
    expect((await fixture.request(renamePath(target.contentId), s.actor.client, { linkId: original.link.id, revision: 1, name: 'Purge private label' })).status).toBe(200);
  }
  const paths = await fixture.db`SELECT * FROM public_document_paths WHERE organization_slug='rename-purge' ORDER BY link_slug`;
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp()-interval '31 days',recovery_deadline=clock_timestamp()-interval '1 day' WHERE id=${s.projectId}`;
  expect(await purgeExpiredProjects(fixture.db)).toEqual({ purged: 1, failed: 0 });
  for (const kind of ['document','demo']) {
    expect((await fixture.db.unsafe(`SELECT count(*)::int n FROM ${kind}_links WHERE project_id=$1`, [s.projectId]))[0].n).toBe(0);
    const operations = await fixture.db.unsafe(`SELECT project_id,content_id,link_id,action,proposal_digest,receipt_text,receipt_digest,audit_event_id FROM ${kind}_link_operations WHERE actor_id=$1`, [s.actor.userId]);
    expect(operations).toHaveLength(2);
    for (const operation of operations) expect(Object.values(operation).every(value=>value===null)).toBe(true);
  }
  expect(await fixture.db`SELECT * FROM public_document_paths WHERE organization_slug='rename-purge' ORDER BY link_slug`).toEqual(paths);
}, 10000);
