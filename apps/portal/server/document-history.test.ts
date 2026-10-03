import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { createHash, randomBytes } from "node:crypto";
import type { Session } from "./core";
import { createContent } from "./content-store";
import { commitCollaborationUpdate } from "./collaboration-store";
import { buildBlankDraft, buildCaptureDraft, getDocumentBody, createDocumentSection, createDocumentText, createId, decodeDraft, documentSectionPlacement, removeDocumentSection, removeDocumentText } from "@ossie/shared";
import { createHttpFixture } from "./http-test-fixture";
const fixture = createHttpFixture();
beforeAll(() => fixture.setup());
afterAll(() => fixture.teardown());
async function setup(label: string, kind = "document") {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project;
  const created = await fixture.request(`/api/projects/${project.id}/contents`, actor.client, { operationId: crypto.randomUUID(), kind, title: "Saved Guide", summary: "" });
  expect(created.status).toBe(201);
  return { actor, org, projectId: project.id as string, id: created.data.content.id as string };
}
type Scope = Awaited<ReturnType<typeof setup>>;
async function append(s: Scope, operation: string, summary: object = {}, actorId = s.actor.userId, title = "Older Guide", state?: Uint8Array) {
  const encoded = state ?? buildBlankDraft("document", title, "").state;
  const draft = decodeDraft(encoded), db = fixture.db;
  return db.begin(async (tx) => {
    const revision = (await tx `SELECT max(revision)::int+1 AS revision FROM content_history WHERE content_id=${s.id}`)[0].revision as number;
    const audit = (await tx `INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary) VALUES (${actorId},${s.org},${s.projectId},${s.id},${operation},${JSON.stringify({ kind: "document", ...summary })}::text::jsonb) RETURNING id::text`)[0].id as string;
    const history = (await tx `INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection) VALUES (${s.id},${s.projectId},${actorId},${audit},1,1,${revision},${Buffer.from(encoded)},${JSON.stringify(draft)}::text::jsonb) RETURNING id::text`)[0].id as string;
    return { id: history, audit, revision, draft };
  });
}
const history = (s: Scope, query = "") => fixture.request(`/api/contents/${s.id}/history${query}`, s.actor.client);
test("authorized Document saved history lists creation without encoded state", async () => {
  const s = await setup("history-entry"), response = await history(s);
  expect(response.status).toBe(200);
  expect(response.data.content).toEqual({ id: s.id, projectId: s.projectId, kind: "document", title: "Saved Guide", revision: 1, generation: 1 });
  expect(response.data.items).toHaveLength(1);
  expect(response.data.items[0]).toMatchObject({ operation: "content.draft.created", type: "creation", actor: { id: s.actor.userId, name: "history-entry" }, documentTitle: "Saved Guide", revision: 1, generation: 1 });
  expect(typeof response.data.items[0].summary).toBe("string");
  expect(JSON.stringify(response.data)).not.toContain("encoded_state");
  expect(JSON.stringify(response.data)).not.toContain("stateBase64");
  const raw = await fetch(`${fixture.origin}/api/contents/${s.id}/history`, { headers: { cookie: s.actor.client.cookie } });
  expect(raw.headers.get("cache-control")).toBe("no-store");
  const detail = await fixture.request(`/api/contents/${s.id}/history/${response.data.items[0].id}`, s.actor.client);
  expect(detail.status).toBe(200);
  expect(detail.data.before).toBeNull();
  expect(detail.data.after.title).toBe("Saved Guide");
  expect((await fixture.db `SELECT name FROM schema_migrations WHERE name='013-document-history.sql'`)).toHaveLength(1);
});
test("complete search and families filter recorded human changes rather than zero keys or body prose", async () => {
  const s = await setup("human-query");
  const body = await append(s, "content.draft.edited", { changes: { bodies: 2, sectionLabels: 0, title: false } });
  const section = await append(s, "content.draft.edited", { changes: { bodies: 0, sectionLabels: 1 } });
  await append(s, "future.private_name", { secret: "not searchable" });
  await append(s, "content.draft.block_moved", { changes: { fromPosition: 2, toPosition: 1 } });
  await append(s, "content.draft.text_removed");
  await append(s, "content.draft.section_moved");
  await append(s, "content.draft.section_created");
  for (const [query, ids] of [["Section title edited", [section.id]], ["2 explanatory bodies edited", [body.id]], ["not searchable", []], ["private_name", []]] as const) {
    const response = await history(s, `?q=${encodeURIComponent(query)}&type=editing`);
    expect(response.status).toBe(200);
    expect(response.data.items.map((item: {
      id: string;
    }) => item.id)).toEqual(ids);
  }
  for (const [type, count] of [["creation", 1], ["editing", 2], ["block-order", 1], ["text-insertion", 1], ["section-order", 1], ["section-insertion", 1], ["other", 1]] as const) {
    const response = await history(s, `?type=${type}&actorId=${s.actor.userId}`);
    expect(response.data.total).toBe(count);
    expect(response.data.totalAll).toBe(8);
  }
  expect((await history(s, "?q=Older%20Guide")).data.total).toBe(7);
  expect((await history(s, "?q=human-query")).data.total).toBe(8);
  expect((await history(s, "?q=%25_%")).data.total).toBe(0);
  for (const query of ["?page=0", "?pageSize=26", "?type=unknown", "?actorId=not-an-id", "?actorId=8" + "0".repeat(25), "?q=" + "x".repeat(2001), "?q=%00", "?page=1&page=2"])
    expect((await history(s, query)).status).toBe(422);
});
test("pagination searches all saved rows, clamps pages and orders timestamp ties by ID", async () => {
  const s = await setup("history-pages");
  for (let i = 0; i < 31; i++)
    await append(s, "content.draft.edited", { changes: { title: true } }, s.actor.userId, i === 0 ? "Unique oldest title" : "Other title");
  await fixture.db `UPDATE content_history SET created_at='2026-01-01T00:00:00Z' WHERE content_id=${s.id}`;
  const expected = await fixture.db `SELECT id::text FROM content_history WHERE content_id=${s.id} ORDER BY id DESC`;
  const first = await history(s), last = await history(s, "?page=999"), search = await history(s, "?q=Unique%20oldest");
  expect(first.data.total).toBe(32);
  expect(first.data.items.map((item: {
    id: string;
  }) => item.id)).toEqual(expected.slice(0, 25).map((row: {
    id: string;
  }) => row.id));
  expect(last.data.page).toBe(2);
  expect(last.data.items.map((item: {
    id: string;
  }) => item.id)).toEqual(expected.slice(25).map((row: {
    id: string;
  }) => row.id));
  expect(search.data.total).toBe(1);
  expect(search.data.items[0].documentTitle).toBe("Unique oldest title");
  expect((await history(s, "?pageSize=50")).data.items).toHaveLength(32);
  const selected = first.data.items[0], detail = await fixture.request(`/api/contents/${s.id}/history/${selected.id}`, s.actor.client);
  const preceding = (await fixture.db `SELECT projection FROM content_history WHERE id=${expected[1]!.id}`)[0].projection;
  expect(detail.status).toBe(200);
  expect(detail.data.before).toEqual(preceding);
});
test("actor collection is bounded, complete and retains former collaborators", async () => {
  const s = await setup("actor-collection");
  const actors: string[] = [];
  for (let i = 0; i < 28; i++) {
    const name = `Former ${String(i).padStart(2, "0")}`, id = createId();
    await fixture.db `INSERT INTO users(id,name,email,password_hash) VALUES (${id},${name},${`historical-${id}@example.test`},'synthetic-unused')`;
    actors.push(id);
    await append(s, "content.draft.edited", {}, id);
  }
  await append(s, "content.draft.edited", {}, actors[0]!);
  const path = `/api/contents/${s.id}/history/actors`;
  const first = await fixture.request(path, s.actor.client), last = await fixture.request(path + "?page=999", s.actor.client);
  expect(first.status).toBe(200);
  expect(first.data.total).toBe(29);
  expect(first.data.items).toHaveLength(25);
  expect(first.data.items[1]).toEqual({ id: actors[0], name: "Former 00", count: 2 });
  expect(last.data.page).toBe(2);
  expect(last.data.items).toHaveLength(4);
  const selected = await fixture.request(path + "?q=Former%2027", s.actor.client);
  expect(selected.data.items).toEqual([{ id: actors[27], name: "Former 27", count: 1 }]);
  const filtered = await history(s, `?actorId=${actors[27]}&type=editing&q=Former`);
  expect(filtered.data.total).toBe(1);
  expect(filtered.data.items[0].actor.id).toBe(actors[27]);
});
test("detail decodes authoritative retained state including hidden record projection and never changes current data", async () => {
  const s = await setup("history-snapshot"), doc = new Y.Doc();
  const bootstrap = buildBlankDraft("document", "Historical", "Recorded summary");
  Y.applyUpdate(doc, bootstrap.state);
  const sectionId = bootstrap.canonical.kind === "document" ? bootstrap.canonical.sections[0]!.id : "";
  const textId = createId(), inactiveSection = createId();
  const gap = { sectionId, previousBlockId: null, nextBlockId: null };
  createDocumentText(doc, textId, gap, {});
  removeDocumentText(doc, textId, gap, {});
  createDocumentSection(doc, inactiveSection, "Retained hidden title", { previousSectionId: sectionId, nextSectionId: null }, {});
  removeDocumentSection(doc, inactiveSection, documentSectionPlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as import("@ossie/shared").DocumentDraft, inactiveSection), {});
  const saved = await append(s, "content.draft.section_removed", {}, s.actor.userId, "unused", Y.encodeStateAsUpdate(doc));
  doc.destroy();
  await fixture.db `UPDATE content_history SET projection='{"title":"Wrong cache"}'::jsonb WHERE id=${saved.id}`;
  const counts = async () => ({ content: await fixture.db `SELECT revision,generation,title FROM contents WHERE id=${s.id}`, draft: await fixture.db `SELECT encoded_state,revision FROM content_drafts WHERE content_id=${s.id}`, history: await fixture.db `SELECT count(*)::int AS n FROM content_history`, audit: await fixture.db `SELECT count(*)::int AS n FROM audit_events`, media: await fixture.db `SELECT count(*)::int AS n FROM media_references` });
  const before = await counts();
  const detail = await fixture.request(`/api/contents/${s.id}/history/${saved.id}`, s.actor.client);
  expect(detail.status).toBe(200);
  expect(detail.data.after).toEqual(saved.draft);
  expect(detail.data.event.documentTitle).toBe("Historical");
  expect(detail.data.after.sections).toHaveLength(1);
  expect(detail.data.after.sections[0].blocks).toEqual([]);
  expect(detail.data.content.title).toBe("Saved Guide");
  expect(JSON.stringify(detail.data)).not.toContain("Retained hidden title");
  expect(JSON.stringify(detail.data)).not.toContain("encodedState");
  await history(s);
  await fixture.request(`/api/contents/${s.id}/history/actors`, s.actor.client);
  expect(await counts()).toEqual(before);
});
test("invalid selected bytes or predecessor audit linkage fails generically without comparing an older state", async () => {
  const s = await setup("history-invalid"), previous = await append(s, "content.draft.edited"), selected = await append(s, "content.draft.edited");
  await fixture.db `UPDATE audit_events SET target_id=${createId()} WHERE id=${previous.audit}`;
  expect((await fixture.request(`/api/contents/${s.id}/history/${selected.id}`, s.actor.client)).status).toBe(404);
  await fixture.db `UPDATE audit_events SET target_id=${s.id} WHERE id=${previous.audit}`;
  await fixture.db `UPDATE content_history SET encoded_state=${Buffer.from([1, 2, 3])} WHERE id=${selected.id}`;
  const response = await fixture.request(`/api/contents/${s.id}/history/${selected.id}`, s.actor.client);
  expect(response.status).toBe(404);
  expect(response.data.error).toBe("This saved Draft is unavailable.");
});
test("fresh Owner, inherited Admin and direct Member can inspect; unrelated, removed, foreign, Demo and deleted scopes cannot", async () => {
  const s = await setup("history-authority"), member = await fixture.signup("history-direct"), admin = await fixture.signup("history-admin"), unrelated = await fixture.signup("history-unrelated"), foreign = await fixture.signup("history-foreign");
  for (const [user, role] of [[member, "member"], [admin, "admin"], [unrelated, "member"]] as const)
    await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${user.userId},${role})`;
  await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId });
  const eventId = (await history(s)).data.items[0].id as string;
  for (const suffix of ["", "/actors", `/${eventId}`]) {
    const path = `/api/contents/${s.id}/history${suffix}`;
    for (const client of [s.actor.client, admin.client, member.client])
      expect((await fixture.request(path, client)).status).toBe(200);
    for (const client of [unrelated.client, foreign.client])
      expect((await fixture.request(path, client)).status).toBe(404);
    expect((await fixture.request(path)).status).toBe(401);
    expect((await fixture.request(path, { cookie: "" }, undefined, { Authorization: "Bearer synthetic-extension" })).status).toBe(401);
  }
  const other = await fixture.request(`/api/projects/${s.projectId}/contents`, s.actor.client, { operationId: crypto.randomUUID(), kind: "document", title: "Other", summary: "" });
  expect((await fixture.request(`/api/contents/${other.data.content.id}/history/${eventId}`, s.actor.client)).status).toBe(404);
  await fixture.request(`/api/projects/${s.projectId}/members/${member.userId}/remove`, s.actor.client, {});
  expect((await fixture.request(`/api/contents/${s.id}/history`, member.client)).status).toBe(404);
  const demo = await setup("history-demo", "demo");
  expect((await history(demo)).status).toBe(404);
  await fixture.db `UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  expect((await history(s)).status).toBe(404);
});
test("dependent Organization lock waits cannot return history after portal session expiry", async () => {
  const s = await setup("history-expiry"), db = fixture.db;
  await db `UPDATE sessions SET expires_at=clock_timestamp()+interval '300 milliseconds' WHERE user_id=${s.actor.userId}`;
  let response: ReturnType<typeof history> | undefined;
  await db.begin(async (tx) => {
    await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
    response = history(s);
    await tx `SELECT pg_sleep(0.5)`;
  });
  expect((await response!).status).toBe(401);
});
test("predecessor resolution retains PostgreSQL sub-millisecond chronology", async () => {
  const s = await setup("history-precision");
  const previous = await append(s, "content.draft.edited", {}, s.actor.userId, "Immediate Before");
  const selected = await append(s, "content.draft.edited", {}, s.actor.userId, "Selected After");
  await fixture.db `UPDATE content_history SET created_at='2026-01-01T00:00:00Z' WHERE content_id=${s.id}`;
  await fixture.db `UPDATE content_history SET created_at='2026-01-01T00:00:01.000800Z' WHERE id=${previous.id}`;
  await fixture.db `UPDATE content_history SET created_at='2026-01-01T00:00:01.000900Z' WHERE id=${selected.id}`;
  const response = await fixture.request(`/api/contents/${s.id}/history/${selected.id}`, s.actor.client);
  expect(response.status).toBe(200);
  expect(response.data.before.title).toBe("Immediate Before");
  expect(response.data.after.title).toBe("Selected After");
});
test("membership removed during a dependent lock wait denies the pending private read", async () => {
  const s = await setup("history-revoke-wait"), member = await fixture.signup("history-revoke-target");
  await fixture.db `INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${member.userId},'member')`;
  await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId });
  let pending: ReturnType<typeof fixture.request> | undefined;
  await fixture.db.begin(async (tx) => {
    await tx `SELECT id FROM organizations WHERE id=${s.org} FOR UPDATE`;
    pending = fixture.request(`/api/contents/${s.id}/history/actors`, member.client);
    await tx `SELECT pg_sleep(0.1)`;
    await tx `DELETE FROM project_memberships WHERE project_id=${s.projectId} AND user_id=${member.userId}`;
  });
  expect((await pending!).status).toBe(404);
});
test("real extension authorization cannot inspect portal history through bearer or cookie crossover", async () => {
  const s = await setup("history-extension");
  const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
  const code = randomBytes(32).toString("base64url"), verifier = randomBytes(32).toString("base64url"), credential = randomBytes(32).toString("base64url");
  const approved = await fixture.request("/api/extension/authorizations", s.actor.client, { operationId: crypto.randomUUID(), instanceId, code, codeChallenge: createHash("sha256").update(verifier).digest("base64url"), credentialDigest: createHash("sha256").update(credential).digest("hex") });
  expect(approved.status).toBe(201);
  const exchange = await fetch(`${fixture.origin}/api/extension/session/exchange`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instanceId, code, codeVerifier: verifier, credential }) });
  expect(exchange.status).toBe(201);
  for (const suffix of ["", "/actors"]) {
    const path = `/api/contents/${s.id}/history${suffix}`;
    expect((await fixture.request(path, { cookie: "" }, undefined, { Authorization: `Bearer ${credential}` })).status).toBe(401);
    expect((await fixture.request(path, { cookie: `ossie_session=${credential}` })).status).toBe(401);
  }
});
test("actual captured creation and native rich-body commit retain exact assets and preceding state", async () => {
  const s = await setup("history-real-save"), db = fixture.db;
  const auth = (await db `SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.actor.userId} AND kind='portal'`)[0] as Session;
  const assetId = (await db `INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key) VALUES (${s.projectId},${s.actor.userId},'fixture.png','Saved image','image/png',800,600,10,${"a".repeat(64)},${"b".repeat(48)},${"c".repeat(48)}) RETURNING id::text`)[0].id as string;
  const bootstrap = buildCaptureDraft("document", "Captured guide", "", [{ assetId, width: 800, height: 600, instruction: "Captured instruction", altText: "Recorded accessible image", sourceUrl: "https://example.test/recorded", click: { x: .5, y: .5 } }]);
  const created = await db.begin(tx => createContent(tx, auth, { id: s.projectId, organizationId: s.org }, bootstrap, "capture", [assetId]));
  const id = created.content.id as string, doc = new Y.Doc();
  Y.applyUpdate(doc, bootstrap.state);
  const vector = Y.encodeStateVector(doc), draft = decodeDraft(bootstrap.state) as import("@ossie/shared").DocumentDraft;
  const blockId = draft.sections[0]!.blocks[0]!.id, fragment = getDocumentBody(doc, blockId), paragraph = fragment.get(0) as Y.XmlElement, text = new Y.XmlText();
  text.insert(0, "historical formatted explanation");
  text.format(0, 10, { bold: {} });
  paragraph.insert(0, [text]);
  const committed = await commitCollaborationUpdate(db, auth, id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  expect(committed.changed).toBe(true);
  doc.destroy();
  const list = await fixture.request(`/api/contents/${id}/history`, s.actor.client);
  expect(list.data.total).toBe(2);
  expect(list.data.items[0].summary).toBe("explanatory body edited.");
  const detail = await fixture.request(`/api/contents/${id}/history/${list.data.items[0].id}`, s.actor.client);
  expect(detail.status).toBe(200);
  expect(detail.data.after).toEqual(committed.draft);
  expect(detail.data.before).toEqual(bootstrap.canonical);
  expect(detail.data.after.sections[0].blocks[0]).toMatchObject({ assetId, sourceUrl: "https://example.test/recorded", altText: "Recorded accessible image" });
  expect(detail.data.after.sections[0].blocks[0].body.content[0].content[0].marks).toEqual([{ type: "bold" }]);
  expect((await db `SELECT count(*)::int AS n FROM media_references WHERE asset_id=${assetId}`)[0].n).toBe(3);
  expect((await db `SELECT revision FROM contents WHERE id=${id}`)[0].revision).toBe(2);
});
test("retained Highlight counts and new mixed annotation counts remain readable and searchable",async()=>{
  const s=await setup("history-annotation-counts");
  await append(s,"content.draft.annotations_saved",{changes:{highlightsAdded:1}});
  await append(s,"content.draft.annotations_saved",{changes:{annotationsChanged:1}});
  const legacy=await fixture.request(`/api/contents/${s.id}/history?type=annotations&q=Highlight`,s.actor.client);
  expect(legacy.data.total).toBe(1);expect(legacy.data.items[0].summary).toBe("Highlight added.");
  const current=await fixture.request(`/api/contents/${s.id}/history?type=annotations&q=Annotation%20edited`,s.actor.client);
  expect(current.data.total).toBe(1);expect(current.data.items[0].label).toBe("Screenshot annotations saved");expect(current.data.items[0].summary).toBe("Annotation edited.");
});
test("annotation inverse history searches actual changes as well as Undo and Redo direction", async () => {
  const s = await setup("history-annotation-inverse");
  await append(s, "content.draft.annotations-undone", { changes: { annotationsRemoved: 2, crop: true } });
  await append(s, "content.draft.annotations-redone", { changes: { annotationsAdded: 2, altText: true } });
  const undone = await history(s, "?type=annotations&q=2%20Annotations%20removed");
  expect(undone.status).toBe(200);
  expect(undone.data.total).toBe(1);
  expect(undone.data.items[0]).toMatchObject({ label: "Screenshot annotations undone", summary: "2 Annotations removed; Screenshot crop changed." });
  const redone = await history(s, "?type=annotations&q=Screenshot%20alt%20text%20edited");
  expect(redone.data.total).toBe(1);
  expect(redone.data.items[0].label).toBe("Screenshot annotations redone");
  expect((await history(s, "?type=annotations&q=undone")).data.total).toBe(1);
});
test("True Redaction history is separately filtered and searchable by its pixel-removal meaning", async () => {
  const s = await setup("history-redaction");
  await append(s, "content.draft.redacted", { changes: { sourceAssetId: "private-source", derivativeAssetId: "private-copy", annotationsRemoved: 2 } });
  const result = await fixture.request(`/api/contents/${s.id}/history?type=redaction&q=Selected%20pixels`, s.actor.client);
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(1);
  expect(result.data.items[0]).toMatchObject({ type: "redaction", label: "Screenshot redacted", summary: "Selected pixels removed in a derivative; original screenshot remains stored." });
});
test("screenshot replacement history is separately searchable by its reference-switch meaning", async () => {
  const s = await setup("history-replacement");
  await append(s, "content.draft.screenshot-replaced", { changes: { sourceAssetId: "private-source", replacementAssetId: "private-target", annotationsRemoved: 2, cropRemoved: true } });
  const result = await fixture.request(`/api/contents/${s.id}/history?type=screenshot-replacement&q=earlier%20saved%20states`, s.actor.client);
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(1);
  expect(result.data.items[0]).toMatchObject({ type: "screenshot-replacement", label: "Screenshot replaced", summary: "Step screenshot switched to a Project Media Asset; earlier saved states remain unchanged." });
});
test("replacement inverses search their prior-state and reapply meaning within the replacement family", async () => {
  const s = await setup("history-replacement-inverse");
  await append(s, "content.draft.screenshot-replacement-undone", { changes: { sourceAssetId: "private", assetId: "private" } });
  await append(s, "content.draft.screenshot-replacement-redone");
  const undone = await history(s, "?type=screenshot-replacement&q=state%20before%20replacement");
  expect(undone.status).toBe(200);
  expect(undone.data.total).toBe(1);
  expect(undone.data.items[0].label).toBe("Screenshot replacement undone");
  expect(undone.data.items[0].summary).toBe("Step screenshot, marks, crop and description returned to their state before replacement; original files remain unchanged.");
  const redone = await history(s, "?type=screenshot-replacement&q=reapplied");
  expect(redone.data.total).toBe(1);
  expect(redone.data.items[0].label).toBe("Screenshot replacement redone");
  expect((await history(s, "?type=screenshot-replacement")).data.total).toBe(2);
});

test("removal inverses search restoring and screenshot-less meaning within the removal family", async () => {
  const s = await setup("history-removal-inverse");
  await append(s, "content.draft.screenshot-removal-undone", { changes: { assetId: "private" } });
  await append(s, "content.draft.screenshot-removal-redone");
  const undone = await history(s, "?type=screenshot-removal&q=state%20before%20removal");
  expect(undone.status).toBe(200);
  expect(undone.data.total).toBe(1);
  expect(undone.data.items[0]).toMatchObject({ label: "Screenshot removal undone",
    summary: "Step screenshot, marks, crop and description restored to their state before removal; original files remain unchanged." });
  const redone = await history(s, "?type=screenshot-removal&q=screenshot-less");
  expect(redone.data.total).toBe(1);
  expect(redone.data.items[0]).toMatchObject({ label: "Screenshot removal redone",
    summary: "Step returned to its screenshot-less state; its text, original files and earlier saved states remain unchanged." });
  expect((await history(s, "?type=screenshot-removal")).data.total).toBe(2);
});

test("screenshot removal history is searchable without claiming physical asset deletion", async () => {
  const s = await setup("history-removal");
  await append(s, "content.draft.screenshot-removed", { changes: { sourceAssetId: "private-source", annotationsRemoved: 2, cropRemoved: true } });
  const result = await fixture.request(`/api/contents/${s.id}/history?type=screenshot-removal&q=its%20text`, s.actor.client);
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(1);
  expect(result.data.items[0]).toMatchObject({ type: "screenshot-removal", label: "Screenshot removed", summary: "Step screenshot removed; its text and earlier saved states remain unchanged." });
});

test("screenshot attachment history is searchable by its Library reuse meaning", async () => {
  const s = await setup("history-attachment");
  await append(s, "content.draft.screenshot-attached", { changes: { attachmentAssetId: "private-target", stepTitle: "private title" } });
  const result = await fixture.request(`/api/contents/${s.id}/history?type=screenshot-attachment&q=Project%20Library%20screenshot`, s.actor.client);
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(1);
  expect(result.data.items[0]).toMatchObject({ type: "screenshot-attachment", label: "Screenshot attached", summary: "Project Library screenshot attached to a Step; its text and earlier saved states remain unchanged." });
});


test("attachment inverses search prior empty state and restored Library meaning within the attachment family", async () => {
  const s = await setup("history-attachment-inverse");
  await append(s, "content.draft.screenshot-attachment-undone", { changes: { assetId: "private", hiddenAlt: "private prose" } });
  await append(s, "content.draft.screenshot-attachment-redone");
  const undone = await history(s, "?type=screenshot-attachment&q=state%20before%20attachment");
  expect(undone.status).toBe(200);
  expect(undone.data.total).toBe(1);
  expect(undone.data.items[0]).toMatchObject({ label: "Screenshot attachment undone",
    summary: "Step returned to its state before attachment, without a screenshot; original files and earlier saved states remain unchanged." });
  const redone = await history(s, "?type=screenshot-attachment&q=Library%20screenshot%20and%20description%20restored");
  expect(redone.data.total).toBe(1);
  expect(redone.data.items[0]).toMatchObject({ label: "Screenshot attachment redone",
    summary: "Reviewed Library screenshot and description restored to the Step; original files and earlier saved states remain unchanged." });
  expect((await history(s, "?type=screenshot-attachment")).data.total).toBe(2);
});

test("redaction inverses search restored source pixels and reused derivative without private metadata", async () => {
  const s = await setup("history-redaction-inverse");
  await append(s, "content.draft.redaction-undone", { changes: { assetId: "private-source", region: "private" } });
  await append(s, "content.draft.redaction-redone");
  const undone = await history(s, "?type=redaction&q=original%20pixels%20are%20available%20again");
  expect(undone.status).toBe(200);
  expect(undone.data.total).toBe(1);
  expect(undone.data.items[0]).toMatchObject({ label: "True Redaction undone",
    summary: "Step source screenshot, marks, crop and description restored; its original pixels are available again. Stored files remain unchanged." });
  const redone = await history(s, "?type=redaction&q=no%20new%20image%20was%20created");
  expect(redone.data.total).toBe(1);
  expect(redone.data.items[0]).toMatchObject({ label: "True Redaction redone",
    summary: "Saved redacted derivative restored to the Step; no new image was created. Original files and earlier saved states remain unchanged." });
  expect((await history(s, "?type=redaction")).data.total).toBe(2);
});

test("manual Step lifecycle history searches and filters its readable meaning", async () => {
  const s = await setup("history-step-lifecycle");
  for (const action of ["created", "removed", "restored"])
    await append(s, `content.draft.step_${action}`, { changes: { stepId: "private-step", title: "private Step title" } });
  const result = await history(s, "?type=step-insertion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual([
    "Step insertion restored.", "Step insertion undone.", "Step added.",
  ]);
  expect((await history(s, "?type=step-insertion&q=insertion%20undone")).data.total).toBe(1);
  expect((await history(s, "?type=step-insertion&q=private%20Step%20title")).data.total).toBe(0);
});

test("Tip and Alert lifecycle history searches fixed readable kinds without private metadata", async () => {
  const s = await setup("history-callout-lifecycle");
  for (const kind of ["tip", "alert"])
    for (const action of ["created", "removed", "restored"])
      await append(s, `content.draft.${kind}_${action}`, { changes: { blockId: "private-block", body: "private callout prose", blockDigest: "private digest" } });
  const result = await history(s, "?type=callout-insertion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(6);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual([
    "Alert insertion restored.", "Alert insertion undone.", "Alert added.",
    "Tip insertion restored.", "Tip insertion undone.", "Tip added.",
  ]);
  const tips = await history(s, "?type=callout-insertion&q=Tip");
  expect(tips.status).toBe(200);
  expect(tips.data.total).toBe(3);
  expect((await history(s, "?type=callout-insertion&q=Alert%20insertion%20undone")).data.total).toBe(1);
  expect((await history(s, "?type=callout-insertion&q=private%20callout%20prose")).data.total).toBe(0);
});

test("Header history searches lifecycle and native title summaries without private metadata", async () => {
  const s = await setup("history-header-lifecycle");
  for (const action of ["created", "removed", "restored"])
    await append(s, `content.draft.header_${action}`, { changes: { headerId: "private-header", title: "private Header text", headerDigest: "private digest" } });
  await append(s, "content.draft.edited", { changes: { headerLabels: 1, titleText: "private Header text" } });
  const result = await history(s, "?type=header-insertion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["Header insertion restored.", "Header insertion undone.", "Header added."]);
  const native = await history(s, "?type=editing&q=Header%20text%20edited");
  expect(native.status).toBe(200);
  expect(native.data.total).toBe(1);
  expect(native.data.items[0].summary).toBe("Header text edited.");
  expect((await history(s, "?q=private%20Header%20text")).data.total).toBe(0);
});

test("Divider history searches fixed lifecycle summaries without private IDs or digest", async () => {
  const s = await setup("history-divider-lifecycle");
  for (const action of ["created", "removed", "restored"])
    await append(s, `content.draft.divider_${action}`, { changes: { dividerId: "private-divider", dividerDigest: "private-digest", placement: "private-gap" } });
  const result = await history(s, "?type=divider-insertion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["Divider insertion restored.", "Divider insertion undone.", "Divider added."]);
  expect((await history(s, "?type=divider-insertion&q=insertion%20undone")).data.total).toBe(1);
  for (const query of ["private-divider", "private-digest", "private-gap"])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test("Divider deletion history is separate from insertion and searches readable outcomes only", async () => {
  const s = await setup("history-divider-deletion");
  await append(s, "content.draft.divider_created");
  for (const operation of ["content.draft.divider_deleted", "content.draft.divider_deletion_undone", "content.draft.divider_deletion_redone"])
    await append(s, operation, { changes: { dividerId: "private-deletion-divider", sourceOperationId: "private-deletion-source", placement: "private-deletion-gap" } });
  const result = await history(s, "?type=divider-deletion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["Divider deletion redone.", "Divider deletion undone.", "Divider deleted."]);
  expect(result.data.items.every((item: { type: string }) => item.type === "divider-deletion")).toBe(true);
  expect((await history(s, "?type=divider-insertion")).data.total).toBe(1);
  expect((await history(s, "?type=divider-deletion&q=deletion%20undone")).data.total).toBe(1);
  for (const query of ["private-deletion-divider", "private-deletion-source", "private-deletion-gap"])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test("GIF history filters and searches lifecycle meaning without private media payload", async () => {
  const s = await setup("history-gif-lifecycle");
  for (const action of ["created", "removed", "restored"])
    await append(s, `content.draft.gif_${action}`, { changes: { gifId: "private-gif", assetId: "private-asset", altText: "private-description", gifDigest: "private-digest" } });
  const result = await history(s, "?type=gif-insertion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["GIF insertion restored.", "GIF insertion undone.", "GIF added."]);
  expect((await history(s, "?type=gif-insertion&q=insertion%20undone")).data.total).toBe(1);
  for (const query of ["private-gif", "private-asset", "private-description", "private-digest"])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test("GIF deletion history filters and searches outcomes without exposing retained media payload", async () => {
  const s = await setup("history-gif-deletion");
  await append(s, "content.draft.gif_created", {});
  for (const operation of ["content.draft.gif_deleted", "content.draft.gif_deletion_undone", "content.draft.gif_deletion_redone"])
    await append(s, operation, { changes: { gifId: "private-deleted-gif", assetId: "private-retained-asset", altText: "private-animation-description", sourceOperationId: "private-gif-source", placement: "private-gif-gap" } });
  const result = await history(s, "?type=gif-deletion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["GIF deletion redone.", "GIF deletion undone.", "GIF deleted."]);
  expect(result.data.items.every((item: { type: string }) => item.type === "gif-deletion")).toBe(true);
  expect((await history(s, "?type=gif-insertion")).data.total).toBe(1);
  expect((await history(s, "?type=gif-deletion&q=deletion%20undone")).data.total).toBe(1);
  for (const query of ["private-deleted-gif", "private-retained-asset", "private-animation-description", "private-gif-source", "private-gif-gap"])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test("Header deletion history filters and searches outcomes without exposing the retained native title", async () => {
  const s = await setup("history-header-deletion");
  await append(s, "content.draft.header_created", {});
  for (const operation of ["content.draft.header_deleted", "content.draft.header_deletion_undone", "content.draft.header_deletion_redone"])
    await append(s, operation, { changes: { headerId: "private-deleted-header", title: "private-retained-native-title", sourceOperationId: "private-header-source", placement: "private-header-gap" } });
  const result = await history(s, "?type=header-deletion");
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(["Header deletion redone.", "Header deletion undone.", "Header deleted."]);
  expect(result.data.items.every((item: { type: string }) => item.type === "header-deletion")).toBe(true);
  expect((await history(s, "?type=header-insertion")).data.total).toBe(1);
  expect((await history(s, "?type=header-deletion&q=deletion%20undone")).data.total).toBe(1);
  for (const query of ["private-deleted-header", "private-retained-native-title", "private-header-source", "private-header-gap"])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test('Tip and Alert deletion history separates readable outcomes from insertion and private rich payload', async () => {
  const s = await setup('history-callout-deletion');
  for (const kind of ['tip', 'alert']) {
    await append(s, `content.draft.${kind}_created`, {});
    for (const suffix of ['deleted', 'deletion_undone', 'deletion_redone'])
      await append(s, `content.draft.${kind}_${suffix}`, { changes: { blockId: 'private-deleted-callout', body: 'private-retained-rich-body', sourceOperationId: 'private-callout-source', placement: 'private-callout-gap' } });
  }
  const result = await history(s, '?type=callout-deletion');
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(6);
  expect(result.data.items.map((item: { summary: string }) => item.summary)).toEqual(['Alert deletion redone.', 'Alert deletion undone.', 'Alert deleted.', 'Tip deletion redone.', 'Tip deletion undone.', 'Tip deleted.']);
  expect(result.data.items.every((item: { type: string }) => item.type === 'callout-deletion')).toBe(true);
  expect((await history(s, '?type=callout-insertion')).data.total).toBe(2);
  expect((await history(s, '?type=callout-deletion&q=Tip')).data.total).toBe(3);
  expect((await history(s, '?type=callout-deletion&q=Alert%20deletion%20undone')).data.total).toBe(1);
  for (const query of ['private-deleted-callout', 'private-retained-rich-body', 'private-callout-source', 'private-callout-gap'])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test('Text deletion history separately filters outcomes without searching retained rich bodies', async () => {
  const s = await setup('history-text-deletion');
  await append(s, 'content.draft.text_created', {});
  for (const operation of ['content.draft.text_deleted', 'content.draft.text_deletion_undone', 'content.draft.text_deletion_redone'])
    await append(s, operation, { changes: { blockId: 'private-deleted-text', body: 'private-retained-text-body', sourceOperationId: 'private-text-source', placement: 'private-text-gap' } });
  const result = await history(s, '?type=text-deletion');
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: {summary:string}) => item.summary)).toEqual(['Text deletion redone.', 'Text deletion undone.', 'Text deleted.']);
  expect((await history(s, '?type=text-insertion')).data.total).toBe(1);
  expect((await history(s, '?type=text-deletion&q=deletion%20undone')).data.total).toBe(1);
  for (const query of ['private-deleted-text','private-retained-text-body','private-text-source','private-text-gap'])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test('Step deletion history separately filters outcomes without searching retained full screenshot/body payload', async () => {
  const s = await setup('history-step-deletion');
  await append(s, 'content.draft.step_created', {});
  for (const operation of ['content.draft.step_deleted', 'content.draft.step_deletion_undone', 'content.draft.step_deletion_redone'])
    await append(s, operation, { changes: { stepId: 'private-deleted-step', body: 'private-retained-step-body', sourceOperationId: 'private-step-source', placement: 'private-step-gap' } });
  const result = await history(s, '?type=step-deletion');
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: {summary:string}) => item.summary)).toEqual(['Step deletion redone.', 'Step deletion undone.', 'Step deleted.']);
  expect((await history(s, '?type=step-insertion')).data.total).toBe(1);
  expect((await history(s, '?type=step-deletion&q=deletion%20undone')).data.total).toBe(1);
  for (const query of ['private-deleted-step','private-retained-step-body','private-step-source','private-step-gap'])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});

test('Section deletion history separately filters outcomes without searching retained full screenshot/body payload', async () => {
  const s = await setup('history-section-deletion');
  await append(s, 'content.draft.section_created', {});
  for (const operation of ['content.draft.section_deleted', 'content.draft.section_deletion_undone', 'content.draft.section_deletion_redone'])
    await append(s, operation, { changes: { stepId: 'private-deleted-step', body: 'private-retained-step-body', sourceOperationId: 'private-step-source', placement: 'private-step-gap' } });
  const result = await history(s, '?type=section-deletion');
  expect(result.status).toBe(200);
  expect(result.data.total).toBe(3);
  expect(result.data.items.map((item: {summary:string}) => item.summary)).toEqual(['Section deletion redone.', 'Section deletion undone.', 'Section deleted.']);
  expect((await history(s, '?type=section-insertion')).data.total).toBe(1);
  expect((await history(s, '?type=section-deletion&q=deletion%20undone')).data.total).toBe(1);
  for (const query of ['private-deleted-step','private-retained-step-body','private-step-source','private-step-gap'])
    expect((await history(s, `?q=${query}`)).data.total).toBe(0);
});
