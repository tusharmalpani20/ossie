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
import { migrate } from './database';
import { createContent } from './content-store';
import { createHttpFixture } from './http-test-fixture';
import { newStorageKey, readMediaFile, writeMediaFile } from './media-storage';

const storage = { storageRoot: '', maxFileBytes: 1024 * 1024 };
const fixture = createHttpFixture(storage);
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  storage.storageRoot = await mkdtemp(join(tmpdir(), 'ossie-link-rename-migration-084-'));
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



// Build real Publications/Links, then put this owned schema back at the exact pre-056 DDL/payload shapes.
// Only the declared migration fixture is downgraded; the application schema is never touched.
test('populated forward migration preserves both-kind legacy active/expired/revoked facts and exact receipts', async () => {
  const s = await setup('rename-migration-legacy'), document = await documentPublication(s);
  const saved: { kind: 'document'|'demo'; contentId: string; id: string; status: string; createPath: string; createReceipt: unknown; revokePath?: string; revokeReceipt?: unknown }[] = [];
  for (const target of [{ ...s, kind: 'demo' as const }, { ...document, kind: 'document' as const }]) {
    for (const status of ['active','expired','revoked']) {
      const createPath = `/api/contents/${target.contentId}/link-operations/${crypto.randomUUID()}`;
      const created = await fixture.request(createPath, s.actor.client, { publicationId: target.publicationId,
        name: `Legacy ${status} label`, slug: `legacy-${target.kind}-${status}`,
        expiresAt: status==='expired' ? new Date(Date.now()+2000).toISOString() : null });
      expect(created.status).toBe(200);
      const entry: typeof saved[number] = { kind: target.kind, contentId: target.contentId, id: created.data.operation.link.id,
        status, createPath, createReceipt: created.data };
      if (status==='revoked') {
        entry.revokePath = `/api/contents/${target.contentId}/link-revoke-operations/${crypto.randomUUID()}`;
        const revoked = await fixture.request(entry.revokePath, s.actor.client, { linkId: entry.id, revision: 1 });
        expect(revoked.status).toBe(200); entry.revokeReceipt=revoked.data;
      }
      saved.push(entry);
    }
  }
  await fixture.db`UPDATE audit_events SET summary=summary-'name' WHERE project_id=${s.projectId}
    AND operation IN('content.document.link_revoked','content.demo.link_revoked')`;
  for (const kind of ['document','demo']) {
    const original = await Bun.file(new URL(`./migrations/${kind==='document'?'050-document-links':'054-demo-links'}.sql`,import.meta.url)).text();
    const operationCheck = original.slice(original.indexOf(' CHECK((project_id IS NULL'), original.lastIndexOf('\n);'));
    await fixture.db.unsafe(`ALTER TABLE ${kind}_links DROP COLUMN state_audit_id;
      ALTER TABLE ${kind}_links DROP CONSTRAINT ${kind}_links_revision_state;
      ALTER TABLE ${kind}_links ADD CONSTRAINT legacy_${kind}_revision CHECK((revision=1 AND revoked_at IS NULL) OR (revision>=2 AND revoked_at IS NOT NULL));
      ALTER TABLE ${kind}_link_operations DROP CONSTRAINT ${kind}_link_operations_complete;
      ALTER TABLE ${kind}_link_operations ADD CONSTRAINT legacy_${kind}_operations ${operationCheck}`);
  }
  await fixture.db`DELETE FROM schema_migrations WHERE name='056-shared-link-rename.sql'`;
  const pin = async () => ({
    links: await fixture.db`SELECT 'document' kind,to_jsonb(l)-'state_audit_id' facts FROM document_links l WHERE project_id=${s.projectId}
      UNION ALL SELECT 'demo' kind,to_jsonb(l)-'state_audit_id' FROM demo_links l WHERE project_id=${s.projectId}`,
    operations: await fixture.db`SELECT 'document' kind,to_jsonb(o) facts FROM document_link_operations o WHERE project_id=${s.projectId}
      UNION ALL SELECT 'demo' kind,to_jsonb(o) FROM demo_link_operations o WHERE project_id=${s.projectId}`,
    audit: await fixture.db`SELECT id::text,summary::text,operation,actor_id::text,target_id::text FROM audit_events WHERE project_id=${s.projectId} ORDER BY id`,
    paths: await fixture.db`SELECT * FROM public_document_paths WHERE organization_slug='rename-migration-legacy' ORDER BY link_slug`,
    source: await pinSource(s), project: await fixture.db`SELECT * FROM projects WHERE id=${s.projectId}`,
  });
  const before = await pin();
  await Bun.sleep(2100);
  await migrate(fixture.db);
  expect(await pin()).toEqual(before);
  expect((await fixture.db`SELECT count(*)::int n FROM schema_migrations WHERE name='056-shared-link-rename.sql'`)[0].n).toBe(1);
  for (const entry of saved) {
    expect((await fixture.request(entry.createPath,s.actor.client)).data).toEqual(entry.createReceipt);
    if(entry.revokePath) expect((await fixture.request(entry.revokePath,s.actor.client)).data).toEqual(entry.revokeReceipt);
    const row=(await fixture.db.unsafe(`SELECT l.state_audit_id::text,a.operation FROM ${entry.kind}_links l
      JOIN audit_events a ON a.id=l.state_audit_id WHERE l.id=$1`,[entry.id]))[0];
    expect(row.operation).toBe(`content.${entry.kind}.link_${entry.status==='revoked'?'revoked':'created'}`);
    const renamed=await fixture.request(`/api/contents/${entry.contentId}/link-rename-operations/${crypto.randomUUID()}`,s.actor.client,
      {linkId:entry.id,revision:entry.status==='revoked'?2:1,name:`Renamed ${entry.status} metadata`});
    expect(renamed.status).toBe(200);
    expect((await fixture.request(entry.createPath,s.actor.client)).data).toEqual(entry.createReceipt);
    if(entry.revokePath) expect((await fixture.request(entry.revokePath,s.actor.client)).data).toEqual(entry.revokeReceipt);
  }
  await assertSource(s,before.source);
},10000);

test('missing or ambiguous legacy revocation refuses forward migration and rolls its DDL back', async () => {
  const migration = await Bun.file(new URL('./migrations/056-shared-link-rename.sql', import.meta.url)).text();
  for (const kind of ['document','demo'] as const) {
    const entry=(await fixture.db.unsafe(`SELECT l.id::text,l.project_id::text,a.id::text AS audit_id FROM ${kind}_links l
      JOIN audit_events a ON a.target_id=l.id AND a.project_id=l.project_id AND a.operation='content.${kind}.link_revoked' LIMIT 1`))[0];
    for (const problem of ['missing','ambiguous']) {
      const before = await fixture.db`SELECT id::text,operation,summary::text FROM audit_events ORDER BY id`;
      let status='';
      try { await fixture.db.begin(async tx => {
        await tx.unsafe('ALTER TABLE document_links DROP COLUMN state_audit_id; ALTER TABLE demo_links DROP COLUMN state_audit_id');
        if(problem==='missing') await tx`UPDATE audit_events SET operation='fixture.missing_revocation' WHERE id=${entry.audit_id}`;
        else await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
          SELECT actor_id,organization_id,project_id,target_id,operation,summary FROM audit_events WHERE id=${entry.audit_id}`;
        await tx.unsafe(migration);
      }); } catch(error) { status=(error as { errno:string }).errno; }
      expect(status).toBe(problem==='missing'?'23502':'21000');
      expect(await fixture.db`SELECT id::text,operation,summary::text FROM audit_events ORDER BY id`).toEqual(before);
      expect((await fixture.db.unsafe(`SELECT state_audit_id FROM ${kind}_links WHERE id=$1`,[entry.id]))[0].state_audit_id).toBeTruthy();
    }
  }
});
