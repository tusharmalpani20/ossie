import { afterAll, beforeAll, expect, test } from 'bun:test';
import { buildBlankDraft } from '@ossie/shared';
import { createContent } from './content-store';
import type { Session } from './core';
import { createHttpFixture } from './http-test-fixture';
import { contentPublicationAppearanceRoutes } from './content-publication-appearance';
import { ApiError } from './core';

const fixture = createHttpFixture();
beforeAll(() => fixture.setup());
afterAll(() => fixture.teardown());
async function setup(label: string, kind: 'document' | 'demo' = 'document') {
  const actor = await fixture.signup(label);
  const organizationId = await fixture.organization(actor.client, label);
  const result = await fixture.request(`/api/organizations/${organizationId}/projects`, actor.client, { name: label, slug: label });
  expect(result.status).toBe(201);
  const projectId = result.data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, buildBlankDraft(kind, 'Private preview', ''), 'blank'));
  return { ...actor, auth, organizationId, projectId, contentId: created.content.id as string };
}
const path = (id: string) => `/api/contents/${id}/publication-appearance`;

test('private current appearance is readable without a Publication or Link', async () => {
  const s = await setup('private-appearance-read');
  const response = await fixture.request(path(s.contentId), s.client);
  expect(response.status).toBe(200);
  expect(response.data).toEqual({ content: { id: s.contentId, projectId: s.projectId, kind: 'document' }, appearance: { preset: 'ossie-pop', fontPair: 'ossie-pop' } });
});

test('Project Member can read either kind; Organization membership alone cannot', async () => {
  const s = await setup('appearance-demo-member', 'demo');
  const member = await fixture.signup('appearance-direct-member');
  const outsider = await fixture.signup('appearance-org-only');
  for (const actor of [member, outsider]) await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES(${s.organizationId},${actor.userId},'member')`;
  await fixture.db`INSERT INTO project_memberships(organization_id,project_id,user_id,role) VALUES(${s.organizationId},${s.projectId},${member.userId},'member')`;
  expect((await fixture.request(path(s.contentId), member.client)).data.content.kind).toBe('demo');
  expect((await fixture.request(path(s.contentId), outsider.client)).status).toBe(404);
  expect((await fixture.request(path(s.contentId))).status).toBe(401);
  await fixture.db`UPDATE organization_memberships SET role='member' WHERE organization_id=${s.organizationId} AND user_id=${s.userId}`;
  expect((await fixture.request(path(s.contentId), s.client)).status).toBe(200);
  await fixture.db`UPDATE contents SET deleted_at=clock_timestamp() WHERE id=${s.contentId}`;
  expect((await fixture.request(path(s.contentId), s.client)).status).toBe(404);
});

test('current font-only changes are read without modifying content or creating Audit/analytics', async () => {
  const s = await setup('appearance-current-only');
  const before = await fixture.db`SELECT row_to_json(c)::text AS value FROM contents c WHERE id=${s.contentId}`;
  const auditBefore = (await fixture.db`SELECT count(*)::int AS count FROM audit_events`)[0].count;
  const analyticsBefore = await fixture.db`SELECT (SELECT count(*)::int FROM document_link_visits) AS visits,
    (SELECT count(*)::int FROM document_link_events) AS events`;
  await fixture.db`UPDATE organizations SET publication_font_pair='atelier' WHERE id=${s.organizationId}`;
  const response = await fetch(`${fixture.origin}${path(s.contentId)}`, { headers: { cookie: s.client.cookie } });
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect((await response.json()).appearance).toEqual({ preset: 'ossie-pop', fontPair: 'atelier' });
  expect(await fixture.db`SELECT row_to_json(c)::text AS value FROM contents c WHERE id=${s.contentId}`).toEqual(before);
  expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events`)[0].count).toBe(auditBefore);
  expect(await fixture.db`SELECT (SELECT count(*)::int FROM document_link_visits) AS visits,
    (SELECT count(*)::int FROM document_link_events) AS events`).toEqual(analyticsBefore);
  expect((await fixture.request(`${path(s.contentId)}?source=draft`, s.client)).status).toBe(422);
  expect((await fixture.request(path(s.contentId), s.client, {})).status).toBe(405);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await fixture.request(path(s.contentId), s.client)).status).toBe(404);
});

for (const mode of ['expiry', 'abort'] as const) test(`appearance withheld after ${mode} during a real Organization lock wait`, async () => {
  const s = await setup(`appearance-lock-${mode}`);
  const controller = new AbortController();
  let acquired!: () => void, release!: () => void, pid = 0;
  const held = new Promise<void>(resolve => { acquired = resolve; });
  const released = new Promise<void>(resolve => { release = resolve; });
  const blocker = fixture.db.begin(async tx => {
    pid = (await tx`SELECT pg_backend_pid() AS pid`)[0].pid;
    await tx`SELECT id FROM organizations WHERE id=${s.organizationId} FOR UPDATE`;
    acquired(); await released;
  });
  await held;
  try {
    if (mode === 'expiry') await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '0.5 seconds' WHERE id=${s.auth.id}`;
    const request = new Request(`${fixture.origin}${path(s.contentId)}`, { signal: controller.signal });
    const pending = contentPublicationAppearanceRoutes(fixture.db, request, s.auth).catch(error => {
      if (!(error instanceof ApiError)) throw error;
      return error;
    });
    let waiting = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      if ((await fixture.db`SELECT count(*)::int AS count FROM pg_stat_activity WHERE ${pid}=ANY(pg_blocking_pids(pid))`)[0].count) { waiting = true; break; }
      await Bun.sleep(10);
    }
    expect(waiting).toBe(true);
    if (mode === 'expiry') await Bun.sleep(550); else controller.abort();
    release(); await blocker;
    const result = await pending;
    expect(result).toBeInstanceOf(ApiError);
    expect((result as ApiError).status).toBe(mode === 'expiry' ? 401 : 408);
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '1 hour' WHERE id=${s.auth.id}`;
    expect((await fixture.request(path(s.contentId), s.client)).status).toBe(200);
  } finally { release(); await blocker; }
});
