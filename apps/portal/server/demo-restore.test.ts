import { afterAll, beforeAll, expect, test } from "bun:test";
import { createId, buildBlankDraft, buildCaptureDraft, decodeDraft, editDraftLabel, createDemoChapter, deleteDemoChapter, demoChapterPlacement, demoScreenRecords, demoChapterRecords } from "@ossie/shared";
import * as Y from "yjs";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createContent } from "./content-store";
import { newStorageKey, writeMediaFile } from "./media-storage";
import { commitContentRestore } from "./document-restore";
import { commitCollaborationUpdate, loadCollaborationDraft } from "./collaboration-store";
import type { Session } from "./core";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";

const fixture = createHttpFixture();
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
let storageRoot: string;
beforeAll(async () => {
  await fixture.setup();
  storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-restore-"));
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
  server = Bun.serve({ port: 0, fetch: createApi(fixture.db, fixture.origin, { storageRoot }, service) });
});
afterAll(async () => { await service?.close(); server?.stop(true); await fixture.teardown(); if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); });
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(`${server.url.origin}${path}`, { method: body ? "POST" : "GET",
    headers: { cookie: client.cookie, ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, data: await response.json() };
}
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const created = await fixture.request(`/api/projects/${projectId}/contents`, actor.client,
    { operationId: crypto.randomUUID(), kind: "demo", title: "Restorable Demo", summary: "" });
  expect(created.status).toBe(201);
  const id = created.data.content.id as string;
  const historyId = (await fixture.request(`/api/contents/${id}/history`, actor.client)).data.items[0].id as string;
  return { actor, org, projectId, id, historyId };
}
type Scope = Awaited<ReturnType<typeof setup>>;
const proposal = (s: Scope, generation = 1, revision = 1) => ({ historyId: s.historyId, expectedGeneration: generation, expectedRevision: revision, confirmation: true as const });
const path = (s: Scope, op: string) => `/api/contents/${s.id}/restore-operations/${op}`;
const query = (s: Scope) => `?historyId=${s.historyId}&expectedGeneration=1&expectedRevision=1`;
async function authFor(s: Scope) {
  return (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${s.actor.userId} AND kind='portal'`)[0] as Session;
}
async function durable(s: Scope) {
  return {
    current: await fixture.db`SELECT to_jsonb(c) AS row FROM contents c WHERE id=${s.id}`,
    draft: await fixture.db`SELECT to_jsonb(d) AS row FROM content_drafts d WHERE content_id=${s.id}`,
    history: await fixture.db`SELECT to_jsonb(h) AS row FROM content_history h WHERE content_id=${s.id} ORDER BY id`,
    audit: await fixture.db`SELECT to_jsonb(a) AS row FROM audit_events a WHERE target_id=${s.id} ORDER BY id`,
    receipt: await fixture.db`SELECT to_jsonb(r) AS row FROM document_restore_operations r WHERE content_id=${s.id} ORDER BY id`,
    media: await fixture.db`SELECT to_jsonb(r) AS row FROM media_references r WHERE project_id=${s.projectId} ORDER BY reference_kind,reference_id,asset_id`,
    project: await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`,
  };
}
async function captured(label: string, hidden = false) {
  const s = await setup(label), auth = await authFor(s), assets: { id: string; key: string; bytes: Buffer }[] = [];
  for (const background of ["#771199", "#eecc33"]) {
    const bytes = await sharp({ create: { width: 8, height: 6, channels: 4, background } }).png().toBuffer(), key = newStorageKey();
    await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
    const id = (await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES (${s.projectId},${s.actor.userId},'retained.png','Retained original','image/png',8,6,${bytes.length},${createHash('sha256').update(bytes).digest('hex')},${key},${newStorageKey()}) RETURNING id::text`)[0].id as string;
    assets.push({ id, key, bytes });
  }
  const bootstrap = buildCaptureDraft("demo", "Retained captured Demo", "",
    assets.map((asset, index) => ({ assetId: asset.id, width: 8, height: 6, instruction: `Retained Screen ${index + 1}`, altText: `Screenshot ${index + 1}`, sourceUrl: null, click: { x: .5, y: .5 } })));
  if (hidden) {
    const doc = new Y.Doc({ gc: false });
    try {
      Y.applyUpdate(doc, bootstrap.state);
      const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      if (draft.kind !== "demo") throw Error("Demo fixture required");
      createDemoChapter(doc, createId(), { title: "Empty surviving Chapter" }, { previousChapterId: draft.chapters[0]!.id, nextChapterId: null }, {});
      const populated = draft.chapters[0]!.id;
      deleteDemoChapter(doc, populated, demoChapterPlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as typeof draft, populated), {});
      bootstrap.state = Y.encodeStateAsUpdate(doc);
    } finally { doc.destroy(); }
  }
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: s.projectId, organizationId: s.org }, bootstrap, "capture", assets.map(asset => asset.id)));
  s.id = created.content.id as string;
  s.historyId = (await fixture.request(`/api/contents/${s.id}/history`, s.actor.client)).data.items[0].id;
  return { ...s, auth, assets, state: Buffer.from(bootstrap.state) };
}
test("Demo Owner reviews and restores the exact same-visible saved state as a new audited generation", async () => {
  const s = await setup("demo-restore-cold"), op = crypto.randomUUID();
  const before = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
  const review = await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client);
  expect(review.status).toBe(200);
  expect(review.data.content.kind).toBe("demo"); expect(review.data.current).toEqual(review.data.requested);
  expect(review.data.media).toEqual({ required: 0, available: 0, missing: [] });
  const absent = await request(path(s, op) + query(s), s.actor.client);
  expect(absent.status).toBe(200); expect(absent.data.operation).toBeNull();
  const restored = await request(path(s, op), s.actor.client, proposal(s));
  expect(restored.status).toBe(200); expect(restored.data.recovered).toBe(false);
  expect(restored.data.content).toMatchObject({ id: s.id, kind: "demo", generation: 2, revision: 2 });
  expect(restored.data.operation).toMatchObject({ operationId: op, sourceHistoryId: s.historyId, previousGeneration: 1, previousRevision: 1, generation: 2, revision: 2 });
  expect((await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state).toEqual(before);
  const replay = await request(path(s, op), s.actor.client, proposal(s));
  expect(replay.status).toBe(200); expect(replay.data.recovered).toBe(true); expect(replay.data.operation).toEqual(restored.data.operation);
  expect((await request(path(s, op) + query(s), s.actor.client)).data.operation).toEqual(restored.data.operation);
  const second = await request(path(s, crypto.randomUUID()), s.actor.client, proposal(s, 2, 2));
  expect(second.status).toBe(200);
  const old = await request(path(s, op) + query(s), s.actor.client);
  expect(old.data.operation.generation).toBe(2); expect(old.data.content.generation).toBe(3);
  expect((await request(path(s, crypto.randomUUID()), s.actor.client, proposal(s))).status).toBe(409);
  const history = await fixture.request(`/api/contents/${s.id}/history?type=restoration`, s.actor.client);
  expect(history.status).toBe(200); expect(history.data.total).toBe(2); expect(history.data.items[0].label).toBe("Draft restored");
  expect((await fixture.db`SELECT count(*)::int AS n FROM content_history WHERE content_id=${s.id}`)[0].n).toBe(3);
});
test("Demo Restore review, commit and exact status require current Owner/Admin authority", async () => {
  const s = await setup("demo-restore-authority"), member = await fixture.signup("demo-restore-member"), admin = await fixture.signup("demo-restore-admin"), foreign = await fixture.signup("demo-restore-foreign");
  await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${s.org},${member.userId},'member'),(${s.org},${admin.userId},'admin')`;
  await fixture.request(`/api/projects/${s.projectId}/members`, s.actor.client, { userId: member.userId });
  for (const [actor, status] of [[member,403],[foreign,404],[admin,200]] as const) {
    expect((await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, actor.client)).status).toBe(status);
    expect((await request(path(s, crypto.randomUUID()) + query(s), actor.client)).status).toBe(status);
    if (status !== 200) expect((await request(path(s, crypto.randomUUID()), actor.client, proposal(s))).status).toBe(status);
  }
  expect((await request(`/api/contents/${s.id}/history/${createId()}/restore-review`, s.actor.client)).status).toBe(404);
  const wrong = buildBlankDraft("document", "Wrong kind", "");
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from(wrong.state)} WHERE id=${s.historyId}`;
  expect((await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client)).status).toBe(404);
});
test("Demo Restore retains exact encoded hidden Chapter/Screen/Guide state and every historical original claim", async () => {
  const s = await captured("demo-restore-hidden", true), before = await durable(s);
  const review = await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client);
  expect(review.status).toBe(200); expect(review.data.requested.chapters).toHaveLength(1);
  expect(review.data.requested.chapters[0].screens).toEqual([]);
  expect(review.data.media).toEqual({ required: 2, available: 2, missing: [] });
  const result = await request(path(s, crypto.randomUUID()), s.actor.client, proposal(s));
  expect(result.status).toBe(200);
  const current = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
  expect(current).toEqual(s.state);
  const selected = (await fixture.db`SELECT encoded_state FROM content_history WHERE id=${s.historyId}`)[0].encoded_state;
  const saved = (await fixture.db`SELECT encoded_state FROM content_history WHERE id=${result.data.operation.historyId}`)[0].encoded_state;
  expect(saved).toEqual(selected); expect(saved).toEqual(s.state);
  const doc = new Y.Doc({ gc: false });
  try { Y.applyUpdate(doc, current); expect(demoScreenRecords(doc).filter(record => record.deleted)).toHaveLength(2); expect(demoChapterRecords(doc).filter(record => record.deleted)[0]!.chapter.screens).toHaveLength(2); }
  finally { doc.destroy(); }
  const after = await durable(s);
  expect(after.history.slice(0,1)).toEqual(before.history); expect(after.audit.slice(0,1)).toEqual(before.audit);
  const claims = await fixture.db`SELECT reference_kind,count(*)::int AS count FROM media_references WHERE project_id=${s.projectId} AND reference_id IN(${s.id},${s.historyId},${result.data.operation.historyId}) GROUP BY reference_kind ORDER BY reference_kind`;
  expect(claims).toEqual([{reference_kind:"draft",count:2},{reference_kind:"history",count:4}]);
  // The new room may prepare legacy bodies; immutable selected/new history may not change.
  const loaded = await loadCollaborationDraft(fixture.db, s.auth, s.id, 2, async () => {}, true);
  expect(loaded.draft).toEqual(result.data.draft);
  expect((await fixture.db`SELECT encoded_state FROM content_history WHERE id=${result.data.operation.historyId}`)[0].encoded_state).toEqual(s.state);
});
test("Demo Restore verifies hidden original size/hash/full decode/recorded geometry and rejects atomically", async () => {
  const s = await captured("demo-restore-media", true), asset = s.assets[1]!;
  const source = new Y.Doc();
  let chapterRecord: number;
  try {
    Y.applyUpdate(source, s.state);
    const chapters = source.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
    const workflowId = [...chapters].find(([, chapter]) => (chapter.get('title') as Y.Text).toString() === 'Workflow')![0];
    // Record labels use sorted retained IDs, whose order is independent of creation time.
    chapterRecord = [...chapters.keys()].sort().indexOf(workflowId) + 1;
  } finally { source.destroy(); }
  const reviewPath = `/api/contents/${s.id}/history/${s.historyId}/restore-review`;
  const verifyBlocked = async () => {
    const before = await durable(s), review = await request(reviewPath, s.actor.client);
    expect(review.status).toBe(200); expect(review.data.media).toEqual({required:2,available:1,missing:[{assetId:asset.id,screenTitles:[`Chapter “Workflow” (record ${chapterRecord}) · Screen 2: “Retained Screen 2” · retained hidden`]}]});
    expect(JSON.stringify(review.data)).not.toContain(asset.key);
    expect((await request(path(s,crypto.randomUUID()),s.actor.client,proposal(s))).status).toBe(409);
    expect(await durable(s)).toEqual(before);
  };
  await writeFile(join(storageRoot,asset.key),asset.bytes.subarray(1)); await verifyBlocked();
  await writeFile(join(storageRoot,asset.key),Buffer.alloc(asset.bytes.length,120)); await verifyBlocked();
  // Matching metadata/hash of invalid bytes must still fail complete decoding.
  const invalid = Buffer.from("not an image even with a matching retained SHA");
  await writeFile(join(storageRoot,asset.key),invalid);
  await fixture.db`UPDATE media_assets SET byte_size=${invalid.length},sha256=${createHash('sha256').update(invalid).digest('hex')} WHERE id=${asset.id}`;
  await verifyBlocked();
  await writeFile(join(storageRoot,asset.key),asset.bytes);
  await fixture.db`UPDATE media_assets SET byte_size=${asset.bytes.length},sha256=${createHash('sha256').update(asset.bytes).digest('hex')},width=9 WHERE id=${asset.id}`;
  await verifyBlocked();
  await fixture.db`UPDATE media_assets SET width=8 WHERE id=${asset.id}`;
  await fixture.db`DELETE FROM media_references WHERE asset_id=${asset.id} AND reference_kind='history' AND reference_id=${s.historyId}`;
  await verifyBlocked();
});
test("Demo Restore deduplicates an original but verifies each retained geometry and distinguishes duplicate Screen titles", async () => {
  const s = await captured("demo-restore-geometry",true), first = s.assets[0]!;
  const doc = new Y.Doc({gc:false}); let state!: Buffer;
  try {
    Y.applyUpdate(doc,s.state);
    const maps = doc.getMap('draft').get('screens') as Y.Map<Y.Map<unknown>>;
    // Retained record IDs must not determine the human-facing Screen order.
    const chapters = doc.getMap('draft').get('chapters') as Y.Map<Y.Map<unknown>>;
    const populated = [...chapters.values()].find(chapter => (chapter.get('screenOrder') as Y.Array<string>).length > 0)!;
    const order = populated.get('screenOrder') as Y.Array<string>;
    order.delete(0, order.length); order.push([...maps.keys()].sort().reverse());
    const screens = [...maps.values()];
    for (const screen of screens) {
      screen.set('assetId',first.id);
      const title = screen.get('title') as Y.Text;
      title.delete(0,title.length); title.insert(0,'Duplicate Screen');
    }
    screens[1]!.set('width',9);
    state=Buffer.from(Y.encodeStateAsUpdate(doc));
  } finally { doc.destroy(); }
  const projection=JSON.stringify(decodeDraft(state));
  await fixture.db`UPDATE content_drafts SET encoded_state=${state},projection=${projection}::text::jsonb WHERE content_id=${s.id}`;
  await fixture.db`UPDATE content_history SET encoded_state=${state},projection=${projection}::text::jsonb WHERE id=${s.historyId}`;
  await fixture.db`DELETE FROM media_references WHERE asset_id=${s.assets[1]!.id}`;
  const before=await durable(s), review=await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`,s.actor.client);
  expect(review.status).toBe(200);
  expect(review.data.media).toEqual({required:1,available:0,missing:[{assetId:first.id,screenTitles:[
    'Chapter “Workflow” (record 1) · Screen 1: “Duplicate Screen” · retained hidden',
    'Chapter “Workflow” (record 1) · Screen 2: “Duplicate Screen” · retained hidden',
  ]}]});
  expect((await request(path(s,crypto.randomUUID()),s.actor.client,proposal(s))).status).toBe(409);
  expect(await durable(s)).toEqual(before);
});
test("Demo Restore final lease loss and expiry roll back all durable changes", async () => {
  const s = await setup("demo-restore-final"), auth = await authFor(s), before = await durable(s);
  await expect(commitContentRestore(fixture.db,{storageRoot,maxFileBytes:1},auth,s.id,crypto.randomUUID(),proposal(s),async()=>{throw Error("Synthetic lease loss");})).rejects.toThrow("Synthetic lease loss");
  expect(await durable(s)).toEqual(before);
  await fixture.db`UPDATE sessions SET expires_at=clock_timestamp()+interval '200 milliseconds' WHERE id=${auth.id}`;
  await expect(commitContentRestore(fixture.db,{storageRoot,maxFileBytes:1},auth,s.id,crypto.randomUUID(),proposal(s),async()=>{await Bun.sleep(300);})).rejects.toMatchObject({status:401});
  expect(await durable(s)).toEqual(before);
});
test("Demo Restore reads the exact valid source independently of a corrupt predecessor and searches readable restoration summaries", async () => {
  const s = await setup("demo-restore-selected"), auth = await authFor(s);
  const state = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc,state); const vector = Y.encodeStateVector(doc);
    editDraftLabel(doc,{type:"draft",field:"title"},"Selected exact Demo",{});
    await commitCollaborationUpdate(fixture.db,auth,s.id,1,Y.encodeStateAsUpdate(doc,vector),1);
  } finally { doc.destroy(); }
  const source = (await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE content_id=${s.id} AND revision=2`)[0];
  await fixture.db`UPDATE content_history SET encoded_state=${Buffer.from([255,0,255])} WHERE id=${s.historyId}`;
  expect((await fixture.request(`/api/contents/${s.id}/history/${source.id}`,s.actor.client)).status).toBe(404);
  expect((await request(`/api/contents/${s.id}/history/${source.id}/restore-review`,s.actor.client)).status).toBe(200);
  const result = await request(path(s,crypto.randomUUID()),s.actor.client,{...proposal(s,1,2),historyId:source.id});
  expect(result.status).toBe(200); expect(result.data.draft.title).toBe("Selected exact Demo");
  expect((await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state).toEqual(source.encoded_state);
  const summary = "Working Draft restored from saved revision 2.";
  expect((await fixture.request(`/api/contents/${s.id}/history?q=${encodeURIComponent(summary)}`,s.actor.client)).data.total).toBe(1);
  const auditId = (await fixture.db`SELECT audit_event_id::text AS id FROM content_history WHERE id=${result.data.operation.historyId}`)[0].id;
  // Malformed retained metadata must have the same generic display/search fallback.
  for (const sourceRevision of ["2",0,1.5,9007199254740992]) {
    await fixture.db`UPDATE audit_events SET summary=${JSON.stringify({kind:"demo",sourceRevision})}::text::jsonb WHERE id=${auditId}`;
    const searched = await fixture.request(`/api/contents/${s.id}/history?q=Working%20Draft%20restored%20from%20saved%20history.`,s.actor.client);
    expect(searched.status).toBe(200); expect(searched.data.total).toBe(1); expect(searched.data.items[0].summary).toBe("Working Draft restored from saved history.");
  }
});
