import { afterAll, beforeAll, expect, test } from "bun:test";
import { buildBlankDraft, buildCaptureDraft, createId, decodeDraft } from "@ossie/shared";
import { createHttpFixture } from "./http-test-fixture";
import { newStorageKey } from "./media-storage";

const fixture = createHttpFixture();
beforeAll(() => fixture.setup());
afterAll(() => fixture.teardown());
async function setup(label: string, kind = "demo") {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client,
    { name: label, slug: label })).data.project.id as string;
  const created = await fixture.request(`/api/projects/${projectId}/contents`, actor.client,
    { operationId: crypto.randomUUID(), kind, title: "Current saved title", summary: "Current summary" });
  expect(created.status).toBe(201);
  const id = created.data.content.id as string;
  const historyId = (await fixture.request(`/api/contents/${id}/history`, actor.client)).data.items[0].id as string;
  return { actor, org, projectId, id, historyId };
}
type Scope = Awaited<ReturnType<typeof setup>>;
const path = (s: Scope, historyId = s.historyId) => `/api/contents/${s.id}/history/${historyId}/preview`;
async function retained(s: Scope) {
  const assetId = createId();
  await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${assetId},${s.projectId},${s.actor.userId},'recorded.png','Recorded image','image/png',120,80,1,${"0".repeat(64)},${newStorageKey()},${newStorageKey()})`;
  // Playback snapshot reads must not require original bytes: unavailable media is
  // a separate named player state, not a reason to lose historical text.
  const bootstrap = buildCaptureDraft("demo", "Recorded Demo", "Recorded summary", [{
    assetId, width: 120, height: 80, instruction: "Recorded instruction", altText: "Recorded image",
    sourceUrl: null, click: { x: .25, y: .75 },
  }]);
  const draft = decodeDraft(bootstrap.state);
  const audit = (await fixture.db`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
    VALUES (${s.actor.userId},${s.org},${s.projectId},${s.id},'content.draft.edited',${JSON.stringify({ kind: "demo", generation: 1, revision: 2, changes: { title: true } })}::text::jsonb) RETURNING id::text`)[0].id as string;
  const historyId = (await fixture.db`INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection)
    VALUES (${s.id},${s.projectId},${s.actor.userId},${audit},1,1,2,${Buffer.from(bootstrap.state)},${JSON.stringify(draft)}::text::jsonb) RETURNING id::text`)[0].id as string;
  await fixture.db`INSERT INTO media_references(asset_id,project_id,reference_kind,reference_id) VALUES (${assetId},${s.projectId},'history',${historyId})`;
  return { historyId, audit, draft, bytes: Buffer.from(bootstrap.state) };
}
async function durable(s: Scope) {
  return {
    content: await fixture.db`SELECT to_jsonb(c) AS row FROM contents c WHERE id=${s.id}`,
    draft: await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`,
    histories: await fixture.db`SELECT to_jsonb(h) AS row FROM content_history h WHERE content_id=${s.id} ORDER BY id`,
    audits: await fixture.db`SELECT to_jsonb(a) AS row FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
    restores: await fixture.db`SELECT to_jsonb(r) AS row FROM document_restore_operations r WHERE content_id=${s.id} ORDER BY id`,
    assets: await fixture.db`SELECT to_jsonb(a) AS row FROM media_assets a WHERE project_id=${s.projectId} ORDER BY id`,
    claims: await fixture.db`SELECT to_jsonb(r) AS row FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id`,
    project: await fixture.db`SELECT to_jsonb(p) AS row FROM projects p WHERE id=${s.projectId}`,
  };
}
test("historical Demo playback reads exact selected state across current generations, without predecessor dependency or writes", async () => {
  const s = await setup("demo-preview-retained"), selected = await retained(s);
  const current = buildBlankDraft("demo", "New generation", "New summary");
  await fixture.db`UPDATE contents SET generation=4,revision=9,title='New generation',summary='New summary' WHERE id=${s.id}`;
  await fixture.db`UPDATE content_drafts SET generation=4,revision=9,encoded_state=${Buffer.from(current.state)},projection=${JSON.stringify(current.canonical)}::text::jsonb WHERE content_id=${s.id}`;
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from([255])} WHERE id=${s.historyId}`;
  const before = await durable(s);
  const result = await fixture.request(path(s, selected.historyId), s.actor.client);
  expect(result.status).toBe(200);
  expect(result.data.content).toEqual({ id: s.id, projectId: s.projectId, kind: "demo", title: "New generation", generation: 4, revision: 9 });
  expect(result.data.event).toMatchObject({ id: selected.historyId, auditEventId: selected.audit, contentTitle: "Recorded Demo", generation: 1, revision: 2, actor: { id: s.actor.userId } });
  expect(result.data.draft).toEqual(selected.draft);
  expect(Object.keys(result.data).sort()).toEqual(["content", "draft", "event"]);
  expect(JSON.stringify(result.data)).not.toMatch(/encodedState|encoded_state|original_key|thumbnail_key/);
  const raw = await fetch(`${fixture.origin}${path(s, selected.historyId)}`, { headers: { cookie: s.actor.client.cookie } });
  expect(raw.status).toBe(200); expect(raw.headers.get("cache-control")).toBe("no-store");
  expect(await durable(s)).toEqual(before);
  expect((await fixture.db`SELECT encoded_state FROM content_history WHERE id=${selected.historyId}`)[0].encoded_state).toEqual(selected.bytes);
});
test("historical playback reauthorizes Owner, inherited Admin and Member and rejects removed or foreign access", async () => {
  const s = await setup("demo-preview-access"), member = await fixture.signup("demo-preview-member"),
    admin = await fixture.signup("demo-preview-admin"), unrelated = await fixture.signup("demo-preview-unrelated"), foreign = await fixture.signup("demo-preview-foreign");
  for (const [actor, role] of [[member, "member"], [admin, "admin"], [unrelated, "member"]] as const)
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${actor.userId},${role})`;
  await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId });
  for (const actor of [s.actor, member, admin]) expect((await fixture.request(path(s), actor.client)).status).toBe(200);
  for (const actor of [unrelated, foreign]) expect((await fixture.request(path(s), actor.client)).status).toBe(404);
  expect((await fixture.request(path(s))).status).toBe(401);
  expect((await fixture.request(path(s), { cookie: "" }, undefined, { Authorization: "Bearer synthetic-extension" })).status).toBe(401);
  await fixture.request(`/api/projects/${s.projectId}/members/${member.userId}/remove`, s.actor.client, {});
  expect((await fixture.request(path(s), member.client)).status).toBe(404);
  expect((await fixture.request(`/api/contents/${createId()}/history/${s.historyId}/preview`, s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await fixture.request(path(s), admin.client)).status).toBe(404);
});
test("historical Demo playback rejects wrong content, kind, schema, bytes and History/Audit linkage", async () => {
  const s = await setup("demo-preview-source"), other = await setup("demo-preview-other"), document = await setup("demo-preview-document", "document");
  expect((await fixture.request(path(other, s.historyId), other.actor.client)).status).toBe(404);
  expect((await fixture.request(path(document), document.actor.client)).status).toBe(404);
  const selected = await retained(s);
  await fixture.db`UPDATE audit_events SET target_id=${other.id} WHERE id=${selected.audit}`;
  expect((await fixture.request(path(s, selected.historyId), s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE audit_events SET target_id=${s.id} WHERE id=${selected.audit}`;
  // Bypass only the owned fixture constraint to exercise retained corrupt schema.
  await fixture.db.unsafe("ALTER TABLE content_history DROP CONSTRAINT content_history_schema_version_check");
  await fixture.db`UPDATE content_history SET schema_version=2 WHERE id=${selected.historyId}`;
  expect((await fixture.request(path(s, selected.historyId), s.actor.client)).status).toBe(404);
  await fixture.db`UPDATE content_history SET schema_version=1,encoded_state=${Buffer.from(buildBlankDraft("document", "Wrong kind", "").state)} WHERE id=${selected.historyId}`;
  expect((await fixture.request(path(s, selected.historyId), s.actor.client)).status).toBe(404);
  await fixture.db.unsafe("ALTER TABLE content_history ADD CONSTRAINT content_history_schema_version_check CHECK(schema_version=1)");
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from([255])} WHERE id=${selected.historyId}`;
  expect((await fixture.request(path(s, selected.historyId), s.actor.client)).status).toBe(404);
});
test("historical playback has a strict GET-only query-free identity route", async () => {
  const s = await setup("demo-preview-route");
  for (const query of ["?q=title", "?historyId=other", "?page=1&page=2"])
    expect((await fixture.request(path(s) + query, s.actor.client)).status).toBe(422);
  expect((await fixture.request(path(s), s.actor.client, {})).status).toBe(404);
  expect((await fixture.request(`/api/contents/${s.id}/history/invalid/preview`, s.actor.client)).status).toBe(404);
});
test("historical playback rechecks session expiry after authority lock waits", async () => {
  const s = await setup("demo-preview-expiry");
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE user_id=${s.actor.userId}`;
  let pending: ReturnType<typeof fixture.request> | undefined;
  await fixture.db.begin(async tx => {
    await tx`SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
    pending = fixture.request(path(s), s.actor.client);
    await tx`SELECT pg_sleep(0.5)`;
  });
  expect((await pending!).status).toBe(401);
});
