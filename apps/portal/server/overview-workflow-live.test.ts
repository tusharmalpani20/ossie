import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import * as Y from 'yjs';
import { buildBlankDraft, createDocumentHeader, createId, decodeDraft, type DocumentDraft } from '@ossie/shared';
import { createHttpFixture } from './http-test-fixture';
import { createContent } from './content-store';
import { documentPublicationRoutes } from './document-publication-routes';
import { commitCollaborationUpdate } from './collaboration-store';
import type { Session } from './core';

// Isolated-schema HTTP acceptance without a second collaboration owner. The
// user's running dev server retains its deployment-wide collaboration lease.
let storageRoot: string;
const fixture = createHttpFixture();
beforeAll(async () => { storageRoot = await mkdtemp('/tmp/ossie-overview-workflow-'); await fixture.setup(); });
afterAll(async () => { await fixture.teardown(); if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); });

test('overviews distinguish unpublished changes and distinct shared guides within current Project access', async () => {
  const owner = await fixture.signup('workflow-overview-owner');
  const organizationId = await fixture.organization(owner.client, 'workflow-overview');
  const createProject = async (name: string) => {
    const response = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client, { name, slug: name });
    expect(response.status).toBe(201);
    return response.data.project.id as string;
  };
  const projectId = await createProject('working-project'), privateId = await createProject('private-project');
  const member = await fixture.signup('workflow-overview-member');
  const invite = await fixture.invite(owner.client, organizationId);
  expect((await fixture.request(`/api/invitations/${invite.token}/accept`, member.client, {})).status).toBe(200);
  expect((await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: member.userId })).status).toBe(200);
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${owner.userId} AND kind='portal'`)[0] as Session;
  const seed = buildBlankDraft('document', 'Published instructions', 'Saved source');
  const doc = new Y.Doc();
  Y.applyUpdate(doc, seed.state);
  const initial = decodeDraft(seed.state) as DocumentDraft;
  createDocumentHeader(doc, createId(), 'Read these instructions', { sectionId: initial.sections[0]!.id, previousBlockId: null, nextBlockId: null }, {});
  seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
  const saved = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, 'blank'));
  const documentId = saved.content.id as string;
  const demo = await fixture.request(`/api/projects/${projectId}/contents`, owner.client, { operationId: crypto.randomUUID(), kind: 'demo', title: 'Draft Demo', summary: '' });
  expect(demo.status).toBe(201);
  const publication = await documentPublicationRoutes(fixture.db, { storageRoot, maxFileBytes: 25 * 1024 * 1024 }, new Request(`${fixture.origin}/api/contents/${documentId}/publication-operations/${crypto.randomUUID()}`, {
    method: 'POST', headers: { origin: fixture.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ generation: 1, revision: 1, draftDigest: createHash('sha256').update(JSON.stringify(seed.canonical)).digest('hex') }),
  }), auth, fixture.origin);
  expect(publication?.status).toBe(200);
  const publicationId = (await publication!.json()).operation.publication.id;
  const makeLink = async (slug: string, expiresAt: string | null = null) => {
    const response = await fixture.request(`/api/contents/${documentId}/link-operations/${crypto.randomUUID()}`, owner.client, { publicationId, name: slug, slug, expiresAt });
    expect(response.status).toBe(200);
    return response.data.operation.link;
  };
  await makeLink('public-one'); await makeLink('public-two');
  const expiring = await makeLink('expires-soon', new Date(Date.now() + 2 * 86400000).toISOString());
  const revoked = await makeLink('revoked');
  expect((await fixture.request(`/api/contents/${documentId}/link-revoke-operations/${crypto.randomUUID()}`, owner.client, { linkId: revoked.id, revision: 1 })).status).toBe(200);
  const overviewPath = `/api/projects/${projectId}/overview`;
  const first = await fixture.request(overviewPath, member.client);
  expect(first.status).toBe(200);
  expect(first.data.totals).toMatchObject({ documents: 1, demos: 1, activeLinks: 3 });
  expect(first.data.workflow.publishedGuides).toBe(1);
  expect(first.data.workflow.published).toEqual([{contentId:documentId,publicationId,kind:'document',title:'Published instructions',publishedAt:expect.any(String)}]);
  expect(first.data.workflow.work.map((row: {id: string}) => row.id)).toEqual([demo.data.content.id]);
  expect(first.data.workflow.expiringLinks.map((row: {id: string}) => row.id)).toEqual([expiring.id]);
  const vector = Y.encodeStateVector(doc), summary = doc.getMap('draft').get('summary') as Y.Text;
  summary.insert(summary.length, ' with unpublished updates');
  const title = doc.getMap('draft').get('title') as Y.Text;
  title.delete(0,title.length);title.insert(0,'Unpublished renamed instructions');
  const editedDraft=decodeDraft(Y.encodeStateAsUpdate(doc));
  await commitCollaborationUpdate(fixture.db, auth, documentId, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  doc.destroy();
  const before = await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${documentId}`;
  const changed = await fixture.request(overviewPath, owner.client);
  expect(changed.status).toBe(200);
  expect(changed.data.workflow.published).toEqual(first.data.workflow.published);
  expect(changed.data.workflow.work.find((row: {id: string}) => row.id === documentId)).toMatchObject({ publicationState: 'changes', updatedBy: { id: owner.userId, name: 'workflow-overview-owner' } });
  expect(changed.data.workflow.work.every((row: Record<string, unknown>) => !('state' in row) && !('projection' in row) && !('body' in row))).toBe(true);
  const listPath = `/api/organizations/${organizationId}/projects?overview=1&page=1&pageSize=25`;
  const list = await fixture.request(listPath, member.client);
  expect(list.status).toBe(200);
  expect(list.data.items.map((row: {id: string}) => row.id)).toEqual([projectId]);
  expect(list.data.items[0].overview).toMatchObject({ documents: 1, demos: 1, sharedGuides: 1 });
  const all = await fixture.request(listPath, owner.client);
  expect(all.data.items.find((row: {id: string}) => row.id === privateId).overview).toEqual({ documents: 0, demos: 0, sharedGuides: 0, lastContentUpdatedAt: null });
  expect(await fixture.db`SELECT encoded_state,projection,generation,revision FROM content_drafts WHERE content_id=${documentId}`).toEqual(before);
  const secondPublication=await documentPublicationRoutes(fixture.db,{storageRoot,maxFileBytes:25*1024*1024},new Request(`${fixture.origin}/api/contents/${documentId}/publication-operations/${crypto.randomUUID()}`,{
    method:'POST',headers:{origin:fixture.origin,'content-type':'application/json'},body:JSON.stringify({generation:1,revision:2,draftDigest:createHash('sha256').update(JSON.stringify(editedDraft)).digest('hex')}),
  }),auth,fixture.origin);
  expect(secondPublication?.status).toBe(200);
  const secondId=(await secondPublication!.json()).operation.publication.id;
  const republished=await fixture.request(overviewPath,member.client);
  expect(republished.data.workflow.publishedGuides).toBe(1);
  expect(republished.data.workflow.published).toEqual([{contentId:documentId,publicationId:secondId,kind:'document',title:'Unpublished renamed instructions',publishedAt:expect.any(String)}]);
  expect((await fixture.request(`/api/projects/${projectId}/members/${member.userId}/remove`, owner.client, {})).status).toBe(200);
  expect((await fixture.request(overviewPath, member.client)).status).toBe(404);
  expect((await fixture.request(listPath, member.client)).data.items).toEqual([]);
}, 20_000);
