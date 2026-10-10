import { afterAll, beforeAll, expect, test } from 'bun:test';
import { buildCaptureDraft, createId } from '@ossie/shared';
import { createHttpFixture, type Client } from './http-test-fixture';
let fixture: ReturnType<typeof createHttpFixture>;
beforeAll(async () => { fixture = createHttpFixture(undefined, { schemaPrefix: 'ossie_scoped_search' }); await fixture.setup(); });
afterAll(async () => { await fixture?.teardown(); });
async function project(client: Client, organizationId: string, name: string) {
  const response = await fixture.request(`/api/organizations/${organizationId}/projects`, client, { name, slug: name.toLowerCase().replaceAll(' ', '-') });
  expect(response.status).toBe(201); return response.data.project.id as string;
}
async function content(client: Client, projectId: string, kind: 'document' | 'demo', title: string, summary = '') {
  const response = await fixture.request(`/api/projects/${projectId}/contents`, client, { operationId: crypto.randomUUID(), kind, title, summary });
  expect(response.status).toBe(201); return response.data.content.id as string;
}
const search = (scope: string, id: string, q: string, client: Client, page = 1) => fixture.request(`/api/${scope}/${id}/search?q=${encodeURIComponent(q)}&page=${page}`, client);

test('Organization search filters every Project by permission and Project search cannot expand its scope', async () => {
  const owner = await fixture.signup('search-owner'), member = await fixture.signup('search-member');
  const org = await fixture.organization(owner.client, 'search-org'), otherOrg = await fixture.organization(owner.client, 'other-search-org');
  const visible = await project(owner.client, org, 'Needle Accessible'), privateProject = await project(owner.client, org, 'Needle Private'), foreign = await project(owner.client, otherOrg, 'Needle Foreign');
  const invited = await fixture.invite(owner.client, org);
  expect((await fixture.request(`/api/invitations/${invited.token}/accept`, member.client, {})).status).toBe(200);
  await fixture.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${visible},${org},${member.userId},'member')`;
  const doc = await content(owner.client, visible, 'document', 'Needle Document');
  await content(owner.client, privateProject, 'document', 'Needle Secret'); await content(owner.client, foreign, 'demo', 'Needle Foreign Demo');
  const organization = await search('organizations', org, 'needle', member.client);
  expect(organization.status).toBe(200); expect(organization.data.items.map((item: { id: string }) => item.id)).toEqual([visible, doc]);
  const local = await search('projects', visible, 'needle', owner.client);
  expect(local.status).toBe(200); expect(local.data.items.map((item: { id: string }) => item.id)).toEqual([doc]);
  expect((await search('projects', privateProject, 'needle', member.client)).status).toBe(404);
  expect((await search('organizations', otherOrg, 'needle', member.client)).status).toBe(403);
  expect((await fixture.request(`/api/projects/${visible}/search?q=needle&organizationId=${otherOrg}`, member.client)).status).toBe(422);
  await fixture.db`DELETE FROM project_memberships WHERE project_id=${visible} AND user_id=${member.userId}`;
  expect((await search('organizations', org, 'needle', member.client)).data.total).toBe(0);
  expect((await search('projects', visible, 'needle', member.client)).status).toBe(404);
}, 30000);

test('Search matches visible authored text, treats wildcard characters literally and excludes metadata, retained units and deleted rows', async () => {
  const actor = await fixture.signup('search-text'), org = await fixture.organization(actor.client, 'search-text-org'), pid = await project(actor.client, org, 'Text Project');
  const document = await content(actor.client, pid, 'document', 'Document'), demo = await content(actor.client, pid, 'demo', 'Demo');
  for (const [id, kind] of [[document, 'document'], [demo, 'demo']] as const) {
    const bootstrap = buildCaptureDraft(kind, kind, '', [{ assetId: createId(), width: 100, height: 100, instruction: 'Visible unique phrase', altText: 'Image', sourceUrl: 'https://private-metadata.example.test', click: { x: .5, y: .5 } }]);
    // Persist a realistic visible projection beside retained encoded bytes: search
    // must select authored fields, not opaque state/history or URL attributes.
    const projection = bootstrap.canonical;
    if (projection.kind === 'document') projection.sections[0]!.blocks.push({ id: createId(), type: 'text', body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Paragraph needle', marks: [{ type: 'link', attrs: { href: 'https://secret-link.example.test', target: '_blank', rel: 'noopener noreferrer nofollow', class: null, title: null } }] }] }] } });
    else projection.chapters[0]!.screens[0]!.overlays[0]!.title = 'Guide needle';
    await fixture.db`UPDATE content_drafts SET encoded_state=${bootstrap.state},projection=${JSON.stringify(projection)}::text::jsonb WHERE content_id=${id}`;
  }
  expect((await search('projects', pid, 'visible unique phrase', actor.client)).data.items.map((item: { id: string }) => item.id)).toEqual([document, demo]);
  expect((await search('projects', pid, 'paragraph needle', actor.client)).data.items[0].id).toBe(document);
  expect((await search('projects', pid, 'guide needle', actor.client)).data.items[0].id).toBe(demo);
  for (const q of ['private-metadata', 'secret-link', document]) expect((await search('projects', pid, q, actor.client)).data.total).toBe(0);
  await fixture.db`UPDATE content_drafts SET projection=jsonb_set(projection,'{sections,0,blocks}','[]'::jsonb) WHERE content_id=${document}`;
  expect((await search('projects', pid, 'paragraph needle', actor.client)).data.total).toBe(0);
  await fixture.db`UPDATE contents SET deleted_at=now() WHERE id=${demo}`;
  expect((await search('projects', pid, 'guide needle', actor.client)).data.total).toBe(0);
  const percent = await content(actor.client, pid, 'document', '100% literal');
  expect((await search('projects', pid, '%', actor.client)).data.items.map((item: { id: string }) => item.id)).toEqual([percent]);
  await fixture.db`UPDATE projects SET deleted_at=now(),recovery_deadline=now()+interval '30 days' WHERE id=${pid}`;
  expect((await search('organizations', org, 'literal', actor.client)).data.total).toBe(0);
  expect((await search('projects', pid, 'literal', actor.client)).status).toBe(404);
}, 30000);

test('Search uses bounded deterministic pages and rejects invalid queries and unauthenticated callers', async () => {
  const actor = await fixture.signup('search-pages'), org = await fixture.organization(actor.client, 'search-pages-org'), pid = await project(actor.client, org, 'Paging Project');
  for (let index = 0; index < 27; index++) await content(actor.client, pid, 'document', `Paged item ${String(index).padStart(2, '0')}`);
  const first = await search('projects', pid, 'Paged', actor.client), second = await search('projects', pid, 'Paged', actor.client, 2), last = await search('projects', pid, 'Paged', actor.client, 999);
  expect(first.data.total).toBe(27); expect(first.data.items).toHaveLength(25); expect(second.data.items).toHaveLength(2); expect(last.data.page).toBe(2);
  expect(first.data.items.at(-1).title).toBe('Paged item 24'); expect(second.data.items[0].title).toBe('Paged item 25');
  for (const q of ['', ' '.repeat(4), 'a'.repeat(201), '\0']) expect((await search('projects', pid, q, actor.client)).status).toBe(422);
  expect((await fixture.request(`/api/projects/${pid}/search?q=Paged&q=Other`, actor.client)).status).toBe(422);
  expect((await search('projects', pid, 'Paged', { cookie: '' })).status).toBe(401);
}, 30000);
