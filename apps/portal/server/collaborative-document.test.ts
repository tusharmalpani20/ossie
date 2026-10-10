import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { ActorDraftUndo, createId, buildBlankDraft, buildCaptureDraft, decodeDraft, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import type { Session } from "./core";
import { createHttpFixture } from "./http-test-fixture";
import { createContent } from "./content-store";
import { commitCollaborationUpdate, loadCollaborationDraft } from "./collaboration-store";

const fixture = createHttpFixture();
const syntheticHex = (length: number) => (crypto.randomUUID() + crypto.randomUUID()).replaceAll("-", "").slice(0, length);
beforeAll(fixture.setup); afterAll(fixture.teardown);
async function auth(userId: string): Promise<Session> {
  return (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${userId} AND kind='portal'`)[0] as Session;
}
function load(state: Uint8Array) { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; }
function canonical(doc: Y.Doc): DocumentDraft { const draft = decodeDraft(Y.encodeStateAsUpdate(doc)); if (draft.kind !== "document") throw new Error(); return draft; }
function bodyText(doc: Y.Doc, id: string, value: string, origin: object) {
  const body = getDocumentBody(doc, id), paragraph = body.get(0) as Y.XmlElement;
  const text = new Y.XmlText();
  doc.transact(() => { text.insert(0, value); paragraph.insert(0, [text]); }, origin);
}
function change(state: Uint8Array, mutate: (doc: Y.Doc) => void) {
  const doc = load(state), vector = Y.encodeStateVector(doc);
  try { mutate(doc); return Y.encodeStateAsUpdate(doc, vector); } finally { doc.destroy(); }
}
async function setup(label: string, capture = false, structured = false) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const session = await auth(actor.userId), assets: string[] = [];
  if (capture) for (let index = 0; index < 2; index++) {
    const asset = (await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES (${projectId},${actor.userId},'synthetic.png','Synthetic','image/png',800,600,10,${syntheticHex(64)},${syntheticHex(48)},${syntheticHex(48)}) RETURNING id::text`)[0].id as string;
    assets.push(asset);
  }
  const bootstrap = capture ? buildCaptureDraft("document", "Document", "", assets.map((assetId, index) => ({ assetId, width: 800, height: 600, instruction: `Step ${index + 1}`, altText: `Synthetic image ${index + 1}`, sourceUrl: null, click: { x: .5, y: .5 } }))) : buildBlankDraft("document", "Document", "");
  if (structured) {
    const doc = load(bootstrap.state), first = canonical(doc).sections[0]!;
    insertDocumentText(doc, { sectionId: first.id, beforeBlockId: first.blocks[0]!.id }, {});
    insertDocumentText(doc, { sectionId: first.id, beforeBlockId: null }, {});
    const root = doc.getMap("draft"), sections = root.get("sections") as Y.Map<unknown>, sectionOrder = root.get("sectionOrder") as Y.Array<string>, id = createId();
    const title = new Y.Text(); title.insert(0, "Second section");
    sections.set(id, new Y.Map<unknown>([["id", id], ["title", title], ["blockOrder", new Y.Array<string>()]])); sectionOrder.push([id]);
    bootstrap.state = Y.encodeStateAsUpdate(doc); bootstrap.canonical = canonical(doc); doc.destroy();
  }
  const created = await fixture.db.begin(tx => createContent(tx, session, { id: projectId, organizationId: org }, bootstrap, capture ? "capture" : "blank", assets));
  const id = created.content.id as string;
  return { actor, org, projectId, auth: session, id, assets, initial: await loadCollaborationDraft(fixture.db, session, id, 1) };
}
async function counts(id: string) {
  return { audits: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${id}`).length, history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${id}`).length };
}

test("blank first Text/body commits and exact replay is deduplicated; actor Undo removes its insertion", async () => {
  const s = await setup("rich-first-text"), doc = load(s.initial.state), undo = new ActorDraftUndo(doc);
  try {
    const vector = Y.encodeStateVector(doc), sectionId = canonical(doc).sections[0]!.id;
    const id = insertDocumentText(doc, { sectionId, beforeBlockId: null }, undo.origin);
    bodyText(doc, id, "Private explanatory prose", undo.origin);
    const update = Y.encodeStateAsUpdate(doc, vector);
    const saved = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 1);
    expect(saved.revision).toBe(2); expect(saved.draft).toEqual(canonical(doc));
    expect(await counts(s.id)).toEqual({ audits: 2, history: 2 });
    const audit = (await fixture.db`SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`)[0].summary;
    expect(audit.changes.addedText).toEqual([{ id, sectionId, position: 0 }]);
    expect(JSON.stringify(audit)).not.toContain("Private explanatory prose");
    expect((await fixture.request(`/api/contents/${s.id}`, s.actor.client)).data.content.stepCount).toBe(0);
    const replay = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 2);
    expect(replay.changed).toBe(false); expect(replay.revision).toBe(2);
    expect(Buffer.from(replay.state)).toEqual(Buffer.from(saved.state)); expect(await counts(s.id)).toEqual({ audits: 2, history: 2 });
    const beforeUndo = Y.encodeStateVector(doc); undo.undo();
    const removed = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(doc, beforeUndo), 2);
    expect(removed.revision).toBe(3); expect(removed.draft).toMatchObject({ sections: [{ blocks: [] }] });
    expect((await fixture.db`SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited' ORDER BY created_at DESC,id DESC LIMIT 1`)[0].summary.changes.removedText).toEqual([{ id, sectionId, position: 0 }]);
  } finally { undo.destroy(); doc.destroy(); }
});

test("two independent actors' Text insertions merge and retain separate actor/revision histories", async () => {
  const s = await setup("rich-two-actors"), other = await fixture.signup("rich-other-actor");
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${other.userId},'member')`;
  expect((await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: other.userId })).status).toBe(200);
  const otherAuth = await auth(other.userId), sectionId = (s.initial.draft as DocumentDraft).sections[0]!.id;
  let aId = "", bId = "";
  const first = change(s.initial.state, doc => { aId = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {}); bodyText(doc, aId, "Actor A body", {}); });
  const second = change(s.initial.state, doc => { bId = insertDocumentText(doc, { sectionId, beforeBlockId: null }, {}); bodyText(doc, bId, "Actor B body", {}); });
  await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, first, 1);
  await expect(commitCollaborationUpdate(fixture.db, otherAuth, s.id, 1, second, 1)).rejects.toMatchObject({ status: 409 });
  const merged = await commitCollaborationUpdate(fixture.db, otherAuth, s.id, 1, second, 2);
  expect(merged.revision).toBe(3);
  expect((merged.draft as DocumentDraft).sections[0]!.blocks.map(block => block.id).sort()).toEqual([aId, bId].sort());
  const history = await fixture.db`SELECT actor_id::text,revision,projection FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
  expect(history.map((row: { actor_id: string }) => row.actor_id)).toEqual([s.actor.userId, s.actor.userId, other.userId]);
  expect(history[2].projection).toEqual(merged.draft);
  const audits = await fixture.db`SELECT actor_id::text,summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited' ORDER BY created_at,id`;
  expect(audits[0].summary.changes.addedText[0].id).toBe(aId); expect(audits[1].summary.changes.addedText[0].id).toBe(bId);
  expect(JSON.stringify(audits)).not.toContain("Actor A body"); expect(JSON.stringify(audits)).not.toContain("Actor B body");
});

test("captured Step body edits preserve immutable assets, Draft protection and historical projection", async () => {
  const s = await setup("rich-step-media", true), draft = s.initial.draft as DocumentDraft, step = draft.sections[0]!.blocks[0]!;
  const update = change(s.initial.state, doc => bodyText(doc, step.id, "Sensitive Step instructions", {}));
  const saved = await commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 1), current = saved.draft as DocumentDraft;
  expect(current.sections[0]!.blocks[0]).toMatchObject({ type: "step", assetId: s.assets[0], sourceUrl: null, title: "Step 1", altText: "Synthetic image 1", annotations: [] });
  for (const asset of s.assets) {
    const refs = await fixture.db`SELECT reference_kind FROM media_references WHERE asset_id=${asset}`;
    expect(refs.filter((row: { reference_kind: string }) => row.reference_kind === "draft")).toHaveLength(1);
    expect(refs.filter((row: { reference_kind: string }) => row.reference_kind === "history")).toHaveLength(2);
  }
  const history = await fixture.db`SELECT projection FROM content_history WHERE content_id=${s.id} ORDER BY revision`;
  expect(history[0].projection).toEqual(s.initial.draft); expect(history[1].projection).toEqual(saved.draft);
  const audit = (await fixture.db`SELECT summary FROM audit_events WHERE target_id=${s.id} AND operation='content.draft.edited'`)[0].summary;
  expect(audit.changes).toMatchObject({ bodies: 1, addedText: [], removedText: [] }); expect(JSON.stringify(audit)).not.toContain("Sensitive Step instructions");
});

test("valid but unsupported Step identity/assets/type/removal/order and common Text/section moves reject atomically", async () => {
  const s = await setup("rich-frozen-structure", true, true), before = s.initial.draft as DocumentDraft, first = before.sections[0]!, second = before.sections[1]!;
  const steps = first.blocks.filter(block => block.type === "step"), texts = first.blocks.filter(block => block.type === "text");
  const mutations: ((doc: Y.Doc) => void)[] = [
    doc => ((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(steps[0]!.id)!).set("assetId", s.assets[1]),
    // Source URLs are editable; Crop still requires its guarded Save boundary.
    doc => ((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(steps[0]!.id)!).set("crop", { x: 0, y: 0, width: .5, height: .5 }),
    doc => { const block = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(steps[0]!.id)!; for (const field of ["title", "sourceUrl", "assetId", "altText", "annotations"]) block.delete(field); block.set("type", "text"); },
    doc => { const root = doc.getMap("draft"), order = ((root.get("sections") as Y.Map<Y.Map<unknown>>).get(first.id)!).get("blockOrder") as Y.Array<string>; order.delete(order.toArray().indexOf(steps[0]!.id), 1); (root.get("blocks") as Y.Map<unknown>).delete(steps[0]!.id); },
    doc => { const order = (((doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(first.id)!).get("blockOrder")) as Y.Array<string>; const ids = order.toArray(), left = ids.indexOf(steps[0]!.id), right = ids.indexOf(steps[1]!.id); [ids[left], ids[right]] = [ids[right]!, ids[left]!]; order.delete(0, order.length); order.insert(0, ids); },
    doc => { const order = (((doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>).get(first.id)!).get("blockOrder")) as Y.Array<string>; const index = order.toArray().indexOf(texts[0]!.id); order.delete(index, 1); order.push([texts[0]!.id]); },
    doc => { const sections = doc.getMap("draft").get("sections") as Y.Map<Y.Map<unknown>>, source = sections.get(first.id)!.get("blockOrder") as Y.Array<string>, target = sections.get(second.id)!.get("blockOrder") as Y.Array<string>; source.delete(source.toArray().indexOf(texts[0]!.id), 1); target.push([texts[0]!.id]); },
    doc => { const order = doc.getMap("draft").get("sectionOrder") as Y.Array<string>; order.delete(0, 1); order.push([first.id]); },
  ];
  for (const mutate of mutations) {
    const update = change(s.initial.state, doc => { mutate(doc); canonical(doc); }); // Every proposal is individually schema-valid.
    await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, update, 1)).rejects.toMatchObject({ status: 422 });
    const unchanged = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
    expect(unchanged.revision).toBe(1); expect(Buffer.from(unchanged.state)).toEqual(Buffer.from(s.initial.state));
  }
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
});

test("invalid rich bodies and audit rejection leave Text records, order, metadata and history unchanged", async () => {
  const s = await setup("rich-invalid-rollback");
  const invalid = change(s.initial.state, doc => {
    const id = insertDocumentText(doc, { sectionId: canonical(doc).sections[0]!.id, beforeBlockId: null }, {});
    (getDocumentBody(doc, id).get(0) as Y.XmlElement).setAttribute("onclick", "unsupported");
  });
  await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, invalid, 1)).rejects.toMatchObject({ status: 422 });
  const proposed = change(s.initial.state, doc => {
    const id = insertDocumentText(doc, { sectionId: canonical(doc).sections[0]!.id, beforeBlockId: null }, {}); bodyText(doc, id, "Rollback prose", {});
  });
  await fixture.db.unsafe(`CREATE FUNCTION reject_document_body_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation='content.draft.edited' THEN RAISE EXCEPTION 'Synthetic rejection'; END IF; RETURN NEW; END $$`);
  await fixture.db.unsafe(`CREATE TRIGGER reject_document_body_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_document_body_audit()`);
  try { await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, proposed, 1)).rejects.toThrow(); }
  finally { await fixture.db.unsafe("DROP TRIGGER reject_document_body_audit ON audit_events"); await fixture.db.unsafe("DROP FUNCTION reject_document_body_audit()"); }
  const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 1);
  expect(loaded.draft).toEqual(s.initial.draft); expect(loaded.revision).toBe(1); expect(Buffer.from(loaded.state)).toEqual(Buffer.from(s.initial.state));
  expect(await counts(s.id)).toEqual({ audits: 1, history: 1 });
});
