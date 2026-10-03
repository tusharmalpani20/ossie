import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { DRAFT_MAX_STATE_BYTES, decodeDraft } from "@ossie/shared";
import type { Session } from "./core";
import { createHttpFixture } from "./http-test-fixture";
import { loadCollaborationDraft, commitCollaborationUpdate } from "./collaboration-store";

const fixture = createHttpFixture();
beforeAll(fixture.setup); afterAll(fixture.teardown);
async function setup(label: string, kind = "document") {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const project = await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label });
  const created = await fixture.request(`/api/projects/${project.data.project.id}/contents`, actor.client, { operationId: crypto.randomUUID(), kind, title: "Original", summary: "Initial" });
  expect(created.status).toBe(201);
  return { actor, org, projectId: project.data.project.id as string, id: created.data.content.id as string, auth: await auth(actor.userId) };
}
async function auth(userId: string): Promise<Session> {
  return (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${userId} AND kind='portal'`)[0] as Session;
}
function edit(state: Uint8Array, field: string, text: string) {
  const doc = new Y.Doc(); Y.applyUpdate(doc, state); const vector = Y.encodeStateVector(doc);
  const label = doc.getMap("draft").get(field) as Y.Text;
  doc.transact(() => { label.delete(0, label.length); label.insert(0, text); });
  const update = Y.encodeStateAsUpdate(doc, vector); doc.destroy(); return update;
}
async function counts(id: string) {
  return { audits: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length, history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length };
}
test("committed edits atomically persist Yjs/projection/metadata and actor-attributed history without private audit text", async () => {
  const s = await setup("collab-save"); const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  expect(loaded).toMatchObject({ revision: 1, changed: false, identity: { user: { id: s.actor.userId, name: "collab-save" } } });
  const result = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, edit(loaded.state, "title", "Private revised title"), 1);
  expect(result).toMatchObject({ revision: 2, changed: true, draft: { title: "Private revised title" } });
  const detail = await fixture.request(`/api/contents/${s.id}`, s.actor.client);
  expect(detail.data.content.title).toBe("Private revised title"); expect(detail.data.content.updatedBy.id).toBe(s.actor.userId);
  expect(detail.data.draft).toEqual(decodeDraft(result.state)); expect(await counts(s.id)).toEqual({ audits: 2, history: 2 });
  const history = (await fixture.db`SELECT h.*,a.summary FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE content_id=${s.id} ORDER BY revision DESC`)[0];
  expect(history.actor_id.toString()).toBe(s.actor.userId); expect(history.projection).toEqual(result.draft);
  expect(JSON.stringify(history.summary)).not.toContain("Private revised title"); expect(Buffer.from(history.encoded_state)).toEqual(Buffer.from(result.state));
  expect(history.summary.changes).toEqual({ title: true, summary: false, sectionLabels: 0, headerLabels: 0, stepLabels: 0, chapterLabels: 0, screenLabels: 0, guideLabels: 0, guidePositions: 0, bodies: 0, addedText: [], removedText: [] });
});
test("independent authorized actors merge their Yjs edits with revision fencing and exact replay deduplication", async () => {
  const s = await setup("collab-actors", "demo"); const member = await fixture.signup("collab-member");
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${member.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId })).status).toBe(200);
  const other = await auth(member.userId); const original = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const a = edit(original.state, "title", "Actor A"), b = edit(original.state, "summary", "Actor B");
  await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, a, 1);
  await expect(commitCollaborationUpdate(fixture.db, other, s.id, 1, b, 1)).rejects.toMatchObject({ status: 409 });
  const merged = await commitCollaborationUpdate(fixture.db, other, s.id, 1, b, 2);
  expect(merged.draft).toMatchObject({ title: "Actor A", summary: "Actor B" }); expect(merged.revision).toBe(3);
  const replay = await commitCollaborationUpdate(fixture.db, other, s.id, 1, b, 3);
  expect(replay.changed).toBe(false); expect(replay.revision).toBe(3); expect(await counts(s.id)).toEqual({ audits: 3, history: 3 });
});
test("canonical no-op CRDT changes retain bytes without inventing audit/history or content revision", async () => {
  const s = await setup("collab-noop"); const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const doc = new Y.Doc(); Y.applyUpdate(doc, loaded.state); const vector = Y.encodeStateVector(doc), title = doc.getMap("draft").get("title") as Y.Text;
  doc.transact(() => { title.insert(title.length, "x"); title.delete(title.length - 1, 1); });
  const result = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, vector), 1); doc.destroy();
  expect(result.changed).toBe(false); expect(result.revision).toBe(1); expect(Buffer.from(result.state).equals(Buffer.from(loaded.state))).toBe(false);
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
  expect(Buffer.from((await loadCollaborationDraft(fixture.db, s.auth, s.id, 1)).state)).toEqual(Buffer.from(result.state));
});
test("audit rejection rolls back the Draft, metadata, revision and retained state", async () => {
  const s = await setup("collab-rollback"); const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  await fixture.db.unsafe(`CREATE FUNCTION fail_collab_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.edited' THEN RAISE EXCEPTION 'Synthetic audit failure'; END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe(`CREATE TRIGGER fail_collab_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION fail_collab_audit()`);
  try { await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, edit(loaded.state, "title", "Rollback"), 1)).rejects.toThrow(); }
  finally { await fixture.db.unsafe(`DROP TRIGGER fail_collab_audit ON audit_events`); await fixture.db.unsafe(`DROP FUNCTION fail_collab_audit()`); }
  expect(Buffer.from((await loadCollaborationDraft(fixture.db, s.auth, s.id, 1)).state)).toEqual(Buffer.from(loaded.state)); expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
});

test("owner loss at the final transaction guard rejects reads and rolls back already executed writes", async () => {
  const s = await setup("collab-owner-loss"), loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  let checks = 0, owned = false;
  const assertOwner = async () => { checks++; if (!owned) throw new Error("Synthetic collaboration ownership lost"); };
  await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 1, assertOwner)).rejects.toThrow("ownership lost");
  owned = true;
  let release!: () => void, acquired!: () => void;
  const ready = new Promise<void>(resolve => { acquired = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  const holder = fixture.db.begin(async tx => { await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`; acquired(); await gate; });
  await ready;
  const pending = commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, edit(loaded.state,"title","Must roll back on owner loss"), 1, assertOwner)
    .then(value => ({value,error:null}), error => ({value:null,error}));
  try {
    expect(await Promise.race([pending.then(()=>"returned"),Bun.sleep(30).then(()=>"waiting")])).toBe("waiting");
    // A check before waiting would see ownership. Only the final guard catches
    // loss while the transaction waits and rolls back its subsequent writes.
    owned = false;
  } finally { release(); await holder; }
  const outcome = await pending; expect(outcome.value).toBeNull(); expect(outcome.error.message).toContain("ownership lost");
  expect(checks).toBe(2);
  const current = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  expect(current.revision).toBe(1); expect(current.draft).toEqual(loaded.draft);
  expect(Buffer.from(current.state)).toEqual(Buffer.from(loaded.state));
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
  expect((await fixture.request(`/api/contents/${s.id}`,s.actor.client)).data.content).toMatchObject({title:"Original",revision:1});
});
test("missing/foreign/Organization-only/deleted content and stale generation never disclose Drafts or mutate", async () => {
  const s = await setup("collab-scope"); const outsider = await fixture.signup("collab-outsider"); const outsiderAuth = await auth(outsider.userId);
  await expect(loadCollaborationDraft(fixture.db, outsiderAuth, s.id, 1)).rejects.toMatchObject({ status: 404 });
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${outsider.userId},'member')`;
  await expect(loadCollaborationDraft(fixture.db, outsiderAuth, s.id, 1)).rejects.toMatchObject({ status: 404 });
  await expect(loadCollaborationDraft(fixture.db, s.auth, "not-an-id", 1)).rejects.toMatchObject({ status: 404 });
  await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 2)).rejects.toMatchObject({ status: 409 });
  await fixture.db`UPDATE projects SET deleted_at=clock_timestamp(),recovery_deadline=clock_timestamp()+interval '30 days' WHERE id=${s.projectId}`;
  await expect(loadCollaborationDraft(fixture.db, s.auth, s.id, 1)).rejects.toMatchObject({ status: 404 });
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
});
test("invalid structure, oversized and unresolved dependency/delete updates reject without persistent changes", async () => {
  const s = await setup("collab-invalid"); const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const bad = new Y.Doc(); Y.applyUpdate(bad, loaded.state); const v = Y.encodeStateVector(bad); bad.getMap("draft").set("cover", "unexpected");
  await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(bad, v), 1)).rejects.toMatchObject({ status: 422 }); bad.destroy();
  await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, new Uint8Array(DRAFT_MAX_STATE_BYTES + 1), 1)).rejects.toMatchObject({ status: 413 });
  for (const deletion of [false, true]) {
    const pending = new Y.Doc(); const text = pending.getText("future"); text.insert(0, "first"); const vector = Y.encodeStateVector(pending);
    if (deletion) text.delete(0, 1); else text.insert(5, "second");
    const delta = Y.encodeStateAsUpdate(pending, vector); pending.destroy();
    await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, delta, 1)).rejects.toMatchObject({ status: 422 });
  }
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
  expect(Buffer.from((await loadCollaborationDraft(fixture.db, s.auth, s.id, 1)).state)).toEqual(Buffer.from(loaded.state));
});

test("screenshot label and Guide position edits retain protection and final rollback; image geometry changes reject", async () => {
  const s = await setup("collab-media", "demo");
  // Synthetic DB asset: this persistence boundary performs no filesystem I/O.
  const asset = (await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${s.projectId},${s.actor.userId},'synthetic.png','Synthetic','image/png',800,600,10,${'a'.repeat(64)},${'1'.repeat(48)},${'2'.repeat(48)}) RETURNING id::text`)[0].id as string;
  const { buildCaptureDraft } = await import("@ossie/shared"), { createContent } = await import("./content-store");
  const created = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, buildCaptureDraft("demo", "Captured", "", [{ assetId: asset, width: 800, height: 600, instruction: "Open", altText: "Synthetic image", sourceUrl: null, click: { x: .5, y: .5 } }]), "capture", [asset]));
  const id = created.content.id as string, loaded = await loadCollaborationDraft(fixture.db, s.auth, id, 1);
  const doc = new Y.Doc(); Y.applyUpdate(doc, loaded.state); const screens = doc.getMap("draft").get("screens") as Y.Map<Y.Map<unknown>>;
  const screen = [...screens.values()][0]!, vector = Y.encodeStateVector(doc), label = screen.get("title") as Y.Text;
  doc.transact(() => { label.delete(0, label.length); label.insert(0, "Reviewed screen"); });
  const saved = await commitCollaborationUpdate(fixture.db, s.auth, id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
  expect(saved.changed).toBe(true);
  const refs = await fixture.db`SELECT reference_kind FROM media_references WHERE asset_id=${asset}`;
  expect(refs.filter((row: { reference_kind: string }) => row.reference_kind === "draft")).toHaveLength(1);
  expect(refs.filter((row: { reference_kind: string }) => row.reference_kind === "history")).toHaveLength(2);
  expect((await fixture.db`SELECT summary FROM audit_events WHERE target_id=${id} AND operation='content.draft.edited'`)[0].summary.changes).toMatchObject({ title: false, summary: false, screenLabels: 1, guideLabels: 0 });
  const positionVector = Y.encodeStateVector(doc), point = ([...(doc.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>).values()][0]!.get("point") as Y.Map<number>);
  const pointBefore = Buffer.from(saved.state), causalBefore = await fixture.db`SELECT screen_id::text,actor_id::text,sequence::text FROM demo_screen_watermarks WHERE content_id=${id}`;
  doc.transact(() => { point.set("x", .25); point.set("y", .75); });
  const pointUpdate = Y.encodeStateAsUpdate(doc, positionVector); let finalReached = false;
  await expect(commitCollaborationUpdate(fixture.db, s.auth, id, 1, pointUpdate, 2, async () => { finalReached = true; throw Error("Synthetic point lease lost"); })).rejects.toThrow("Synthetic point lease lost");
  expect(finalReached).toBe(true); expect(Buffer.from((await loadCollaborationDraft(fixture.db, s.auth, id, 1)).state)).toEqual(pointBefore);
  expect(await counts(id)).toEqual({ audits: 2, history: 2 });
  expect(await fixture.db`SELECT screen_id::text,actor_id::text,sequence::text FROM demo_screen_watermarks WHERE content_id=${id}`).toEqual(causalBefore);
  const positioned = await commitCollaborationUpdate(fixture.db, s.auth, id, 1, pointUpdate, 2);
  expect(positioned.revision).toBe(3);
  expect((await fixture.db`SELECT summary FROM audit_events WHERE target_id=${id} AND operation='content.draft.edited' ORDER BY created_at DESC LIMIT 1`)[0].summary.changes.guidePositions).toBe(1);
  const nextVector = Y.encodeStateVector(doc); screen.set("width", 799);
  await expect(commitCollaborationUpdate(fixture.db, s.auth, id, 1, Y.encodeStateAsUpdate(doc, nextVector), 3)).rejects.toMatchObject({ status: 422 });
  doc.destroy(); expect(await counts(id)).toEqual({ audits: 3, history: 3 });
});

test("simultaneous stale proposals serialize and exactly one revision wins", async () => {
  const s = await setup("collab-race"), second = await fixture.signup("collab-racer");
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${second.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: second.userId })).status).toBe(200);
  const original = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  const results = await Promise.allSettled([commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, edit(original.state, "title", "First"), 1), commitCollaborationUpdate(fixture.db, await auth(second.userId), s.id, 1, edit(original.state, "summary", "Second"), 1)]);
  expect(results.filter(item => item.status === "fulfilled")).toHaveLength(1);
  expect((results.find(item => item.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ status: 409 });
  expect(await counts(s.id)).toEqual({ audits: 2, history: 2 });
});

test("session expiry during Content row lock waits rejects reads and writes without new history", async () => {
  for (const write of [false, true]) {
    const s = await setup(`collab-expiry-${write}`), loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
    await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '250 milliseconds' WHERE id=${s.auth.id}`;
    let release!: () => void, acquired!: () => void;
    const ready = new Promise<void>(resolve => { acquired = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
    const holder = fixture.db.begin(async tx => { await tx`SELECT id FROM contents WHERE id=${s.id} FOR UPDATE`; acquired(); await gate; });
    await ready;
    const pending = (write ? commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, edit(loaded.state, "title", "Expired"), 1) : loadCollaborationDraft(fixture.db, s.auth, s.id, 1)).then(value => ({ value, error: null }), error => ({ value: null, error }));
    expect(await Promise.race([pending.then(() => "returned"), Bun.sleep(30).then(() => "waiting")])).toBe("waiting");
    await Bun.sleep(270); release(); await holder;
    const result = await pending; expect(result.value).toBeNull(); expect(result.error).toMatchObject({ status: 401 });
    expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
  }
});
