import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";
import { createHash } from "node:crypto";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import {
  buildBlankDraft, buildCaptureDraft, createId, decodeDraft, createDocumentText, createDocumentCallout,
  createDocumentHeader, createDocumentDivider, createDocumentGif, createDocumentSection,
  editDraftLabel, documentBlockPlacement, type DocumentDraft, type DocumentBlock,
  type DocumentBlockPlacement,
} from "@ossie/shared";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createApi } from "./api";
import { createCollaboration } from "./collaboration";
import { createContent } from "./content-store";
import { extensionDigest } from "./extension-protocol";
import type { Session } from "./core";

// Keep the reviewed duplication boundary, plus the independent email tables required by current invitation setup.
// Content lifecycle and capture-destination migrations remain deliberately excluded.
const migrationFiles = [
  "001-entry.sql",
  "002-projects.sql",
  "003-invitation-operations.sql",
  "004-project-lifecycle.sql",
  "005-project-media.sql",
  "006-extension-auth.sql",
  "007-capture.sql",
  "008-drafts.sql",
  "009-document-moves.sql",
  "010-text-operations.sql",
  "011-section-moves.sql",
  "012-section-operations.sql",
  "013-document-history.sql",
  "014-document-restore.sql",
  "015-document-annotations.sql",
  "016-document-redactions.sql",
  "017-document-replacements.sql",
  "018-document-removals.sql",
  "019-document-attachments.sql",
  "020-document-annotation-history.sql",
  "021-document-replacement-history.sql",
  "022-document-removal-history.sql",
  "023-document-attachment-history.sql",
  "024-document-redaction-history.sql",
  "025-document-step-operations.sql",
  "026-document-callout-operations.sql",
  "027-document-header-operations.sql",
  "028-document-divider-operations.sql",
  "029-document-gif-operations.sql",
  "030-document-divider-deletion.sql",
  "031-document-gif-deletion.sql",
  "032-document-header-deletion.sql",
  "033-document-callout-deletion.sql",
  "034-document-text-deletion.sql",
  "035-document-step-deletion.sql",
  "036-document-section-deletion.sql",
  "037-demo-screen-operations.sql",
  "038-demo-chapter-operations.sql",
  "039-demo-screen-moves.sql",
  "040-demo-chapter-moves.sql",
  "041-demo-screen-deletion.sql",
  "042-demo-chapter-deletion.sql",
  "043-demo-guide-destinations.sql",
  "044-demo-guide-operations.sql",
  "045-demo-guide-deletion.sql",
  "046-demo-screen-duplication.sql",
  "047-demo-screen-replacements.sql",
  "048-demo-screen-replacement-crops.sql",
  "049-document-publications.sql",
  "050-document-links.sql",
  "051-document-link-analytics.sql",
  "052-organization-appearance.sql",
  "053-demo-publications.sql",
  "054-demo-links.sql",
  "055-demo-link-analytics.sql",
  "056-shared-link-rename.sql",
  "059-document-block-duplication.sql",
  "074-email-delivery.sql",
  "075-invitation-email.sql",
] as const;
const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_block_duplicate_094", migrationFiles });
let storageRoot: string;
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  await fixture.setup();
  storageRoot = await mkdtemp(join(tmpdir(), "ossie-block-duplicate-094-"));
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot });
  const api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, websocket: service.adapter.websocket,
    fetch(request, host) { return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, host) : api(request); } });
});
afterAll(async () => {
  try { await service?.close(); }
  finally {
    server?.stop(true);
    try { await fixture.teardown(); } // Only the exact fresh independently named schema owned above.
    finally { if (storageRoot) await rm(storageRoot, { recursive: true, force: true }); }
  }
});
async function waitForAsync(check: () => Promise<boolean>, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) { if (await check()) return; await Bun.sleep(10); }
  throw Error(`Timed out: ${label}`);
}
async function waitFor(check: () => boolean, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) { if (check()) return; await Bun.sleep(10); }
  throw Error(`Timed out: ${label}`);
}
const canonical = (doc: Y.Doc) => decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft;
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
function connect(client: Client, id: string) {
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/1`, WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc(), provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${id}:1`, document: doc, token: "", flushDelay: false });
  provider.attach();
  return { doc, async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "provider synchronization"); },
    async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); } };
}
type Receipt = {
  operationId: string; action: string; sourceOperationId: string | null;
  placement: DocumentBlockPlacement; generation: number; revision: number;
  stepId?: string; blockId?: string; headerId?: string; dividerId?: string; gifId?: string;
  duplicateSource?: { blockId: string; blockDigest: string; annotationIds: string[] };
};
type Result = { status: number; data: { operation: Receipt; recovered: boolean; draft: DocumentDraft; content: { revision: number }; error?: string } };
function family(block: DocumentBlock) { return block.type === "tip" || block.type === "alert" ? "callout" : block.type; }
function idField(block: DocumentBlock) { return block.type === "step" ? "stepId" : block.type === "header" ? "headerId" : block.type === "divider" ? "dividerId" : block.type === "gif" ? "gifId" : "blockId"; }
function proposal(block: DocumentBlock, placement: DocumentBlockPlacement, revision: number | null, action = "duplicate", original: string | null = null, latest: string | null = null) {
  return { generation: 1, action, [idField(block)]: block.id, placement, expectedRevision: revision,
    sourceOperationId: original, expectedOperationId: latest,
    ...(block.type === "step" || block.type === "header" ? { title: null } : {}),
    ...(block.type === "gif" ? { gif: null } : {}),
    ...(block.type === "tip" || block.type === "alert" ? { calloutType: block.type } : {}),
  };
}
async function request(id: string, kind: string, operationId: string, client: Client, body?: object): Promise<Result> {
  const response = await fetch(`${server.url.origin}/api/contents/${id}/${kind}-operations/${operationId}${body ? "" : "?generation=1"}`, {
    method: body ? "POST" : "GET", headers: { cookie: client.cookie, ...(body ? { origin: fixture.origin, "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}
async function upload(projectId: string, client: Client, gif: boolean) {
  const image = sharp({ create: { width: 4, height: 4, channels: 4, background: { r: 100, g: 20, b: 180, alpha: 1 } } });
  const bytes = await (gif ? image.gif() : image.png()).toBuffer();
  const response = await fetch(`${server.url.origin}/api/projects/${projectId}/media/uploads/${crypto.randomUUID()}?filename=original.${gif ? "gif" : "png"}`, {
    method: "POST", headers: { cookie: client.cookie, origin: fixture.origin, "content-type": gif ? "image/gif" : "image/png" }, body: bytes,
  });
  expect(response.status).toBe(201);
  const data = await response.json();
  const row = (await fixture.db`SELECT original_key FROM media_assets WHERE id=${data.asset.id}`)[0];
  return { id: data.asset.id as string, bytes, path: join(storageRoot, row.original_key) };
}
async function setup(label: string) {
  const actor = await fixture.signup(label), org = await fixture.organization(actor.client, label);
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client, { name: label, slug: label })).data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const peer = await fixture.signup(`${label}-peer`);
  const invitation = await fixture.invite(actor.client, org);
  expect((await fixture.request(`/api/invitations/${invitation.token}/accept`, peer.client, {})).status).toBe(200);
  expect((await fixture.request(`/api/projects/${projectId}/members`, actor.client, { userId: peer.userId })).status).toBe(200);
  const image = await upload(projectId, actor.client, false), gif = await upload(projectId, actor.client, true);
  const bootstrap = buildCaptureDraft("document", "Saved title", "Saved summary", [{ assetId: image.id, width: 4, height: 4,
    instruction: " Source instruction ", altText: " Source image ", sourceUrl: "https://example.test/source", click: { x: .2, y: .3 } }]);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, bootstrap.state);
    const draft = () => canonical(doc), sectionId = draft().sections[0]!.id;
    const gap = () => ({ sectionId, previousBlockId: draft().sections[0]!.blocks.at(-1)!.id, nextBlockId: null });
    const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
    const sourceStepId = draft().sections[0]!.blocks[0]!.id;
    const step = blocks.get(sourceStepId)!;
    editDraftLabel(doc, { type: "step", id: sourceStepId, field: "title" }, " Source instruction ", {});
    const stepBody = step.get("body") as Y.XmlFragment;
    const stepParagraph = new Y.XmlElement("paragraph"), stepText = new Y.XmlText();
    stepText.insert(0, " Rich saved Step prose ", { italic: {} }); stepParagraph.insert(0, [stepText]);
    stepBody.delete(0, stepBody.length); stepBody.insert(0, [stepParagraph]);
    step.set("crop", { x: .1, y: .1, width: .8, height: .8 }); step.set("decorative", true);
    (step.get("annotations") as Y.Array<unknown>).push([{ id: createId(), type: "box", x: .1, y: .1, width: .2, height: .2, label: " Saved mark " }]);
    for (const kind of ["text", "tip", "alert", "header", "divider", "gif"] as const) {
      const id = createId();
      if (kind === "text") createDocumentText(doc, id, gap(), {});
      else if (kind === "tip" || kind === "alert") createDocumentCallout(doc, id, kind, gap(), {});
      else if (kind === "header") {
        createDocumentHeader(doc, id, "Header", gap(), {});
        editDraftLabel(doc, { type: "header", id, field: "title" }, " Saved Header ", {});
      }
      else if (kind === "divider") createDocumentDivider(doc, id, gap(), {});
      else createDocumentGif(doc, id, { assetId: gif.id, altText: " Literal GIF description ", decorative: true }, gap(), {});
      if (["text", "tip", "alert"].includes(kind)) {
        const body = blocks.get(id)!.get("body") as Y.XmlFragment;
        const paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
        text.insert(0, " Padded rich prose ", { bold: {} }); paragraph.insert(0, [text]);
        body.delete(0, body.length); body.insert(0, [paragraph]);
      }
    }
    const secondSection = createId();
    createDocumentSection(doc, secondSection, "Destination", { previousSectionId: sectionId, nextSectionId: null }, {});
    bootstrap.state = Y.encodeStateAsUpdate(doc); bootstrap.canonical = draft();
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [image.id, gif.id]));
    return { actor, peer, auth, org, projectId, id: created.content.id as string, image, gif, secondSection };
  } finally { doc.destroy(); }
}
async function durable(id: string) { return (await fixture.db`SELECT c.revision,c.generation,d.encoded_state FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id}`)[0]; }
async function pin(s: Awaited<ReturnType<typeof setup>>) {
  const row = await durable(s.id);
  return { state: Buffer.from(row.encoded_state).toString("base64"), revision: row.revision,
    project: (await fixture.db`SELECT revision FROM projects WHERE id=${s.projectId}`)[0].revision,
    history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${s.id}`).length,
    audit: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${s.id}`).length,
    refs: await fixture.db`SELECT asset_id::text,reference_kind,reference_id::text FROM media_references WHERE project_id=${s.projectId} ORDER BY asset_id,reference_kind,reference_id`,
  };
}
test("fixture applies reviewed duplication and invitation prerequisites while excluding057/058", async () => {
  expect((await fixture.db`SELECT name FROM schema_migrations ORDER BY name`).map((row: { name: string }) => row.name)).toEqual([...migrationFiles]);
  expect(await fixture.db`SELECT table_name FROM information_schema.tables WHERE table_schema=${fixture.schema} AND table_name='content_lifecycle_operations'`).toHaveLength(0);
});

const kinds = ["step", "text", "tip", "alert", "header", "divider", "gif"] as const;
for (const kind of kinds) test(`${kind} durable Duplicate preserves exact payload, replay identity and inverse copy`, async () => {
  const s = await setup(`duplicate-${kind}`), room = connect(s.peer.client, s.id);
  try {
    await room.ready();
    const source = canonical(room.doc).sections[0]!.blocks.find(block => block.type === kind)!;
    const placement = { sectionId: s.secondSection, previousBlockId: null, nextBlockId: null };
    const operationId = crypto.randomUUID(), body = proposal(source, placement, 1), before = await pin(s);
    const created = await request(s.id, family(source), operationId, s.peer.client, body);
    expect(created.status).toBe(200);
    const op = created.data.operation, copyId = op[idField(source)]!;
    expect(copyId).not.toBe(source.id);
    expect(op.duplicateSource).toMatchObject({ blockId: source.id, blockDigest: extensionDigest(JSON.stringify(source)) });
    const copy = created.data.draft.sections[1]!.blocks[0]!;
    const expected = source.type === "step" ? { ...structuredClone(source), id: copyId,
      annotations: source.annotations.map((mark, i) => ({ ...mark, id: op.duplicateSource!.annotationIds[i]! })) } : { ...structuredClone(source), id: copyId };
    expect(copy).toEqual(expected);
    if (source.type === "step") {
      expect(new Set(op.duplicateSource!.annotationIds).size).toBe(source.annotations.length);
      expect(op.duplicateSource!.annotationIds.some(id => source.annotations.some(mark => mark.id === id))).toBe(false);
    }
    expect(created.data.draft.sections[0]!.blocks.find(block => block.id === source.id)).toEqual(source);
    const after = await pin(s);
    expect(after.revision).toBe(before.revision + 1); expect(after.project).toBe(before.project + 1);
    expect(after.history).toBe(before.history + 1); expect(after.audit).toBe(before.audit + 1);
    const history = (await fixture.db`SELECT h.projection,a.operation FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id WHERE h.content_id=${s.id} ORDER BY h.revision DESC LIMIT 1`)[0];
    expect(history.projection).toEqual(created.data.draft);
    expect(history.operation).toContain("duplicat");
    expect((await request(s.id, family(source), operationId, s.peer.client)).data.operation).toEqual(op);
    expect((await request(s.id, family(source), operationId, s.peer.client, body)).data.recovered).toBe(true);
    expect((await request(s.id, family(source), operationId, s.peer.client, { ...body, expectedRevision: 2 })).status).toBe(409);
    expect(await pin(s)).toEqual(after);
    await waitFor(() => canonical(room.doc).sections[1]!.blocks.length === 1, "duplicate fanout");
    const nativeMap = (room.doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(copyId)!;
    const containers = [nativeMap, nativeMap.get("body"), nativeMap.get("title"), nativeMap.get("annotations")];
    // A source-only authoring change does not become a causal barrier for its independent copy.
    editDraftLabel(room.doc, { type: "draft", field: "summary" }, "Independent later summary", {});
    if (source.type === "step" || source.type === "header") editDraftLabel(room.doc,
      { type: source.type, id: source.id, field: "title" }, "Changed source only", {});
    await room.ready();
    await waitForAsync(async () => (await durable(s.id)).revision > after.revision, "source-only native persistence");
    const hidden = await request(s.id, family(source), crypto.randomUUID(), s.peer.client, proposal(copy, placement, null, "remove", operationId, operationId));
    expect(hidden.status).toBe(200); expect(hidden.data.draft.sections[1]!.blocks).toEqual([]);
    const restored = await request(s.id, family(source), crypto.randomUUID(), s.peer.client, proposal(copy, placement, null, "restore", operationId, hidden.data.operation.operationId));
    expect(restored.status).toBe(200); expect(restored.data.draft.sections[1]!.blocks).toEqual([expected]);
    await waitFor(() => canonical(room.doc).sections[1]!.blocks.length === 1, "restore fanout");
    expect([nativeMap, nativeMap.get("body"), nativeMap.get("title"), nativeMap.get("annotations")]).toEqual(containers);
    expect((room.doc.getMap("draft").get("blocks") as Y.Map<unknown>).get(copyId)).toBe(nativeMap);
    expect(await readFile(s.image.path)).toEqual(s.image.bytes); expect(await readFile(s.gif.path)).toEqual(s.gif.bytes);
    const refs = await fixture.db`SELECT asset_id::text,reference_kind FROM media_references WHERE project_id=${s.projectId}`;
    for (const asset of [s.image, s.gif]) {
      expect(refs.filter((r: { asset_id: string; reference_kind: string }) => r.asset_id === asset.id && r.reference_kind === "draft")).toHaveLength(1);
      expect(refs.filter((r: { asset_id: string; reference_kind: string }) => r.asset_id === asset.id && r.reference_kind === "history").length).toBeGreaterThan(1);
    }
  } finally { await room.close(); }
}, 20000);

test("stale source revision, stale gap, wrong kind, foreign tenant and receipt actor reject without writes", async () => {
  const s = await setup("duplicate-rejections"), room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const source = canonical(room.doc).sections[0]!.blocks[0]!;
    const placement = { sectionId: s.secondSection, previousBlockId: null, nextBlockId: null };
    const before = await pin(s), outsider = await fixture.signup("duplicate-outsider");
    expect((await request(s.id, "step", crypto.randomUUID(), { cookie: "" }, proposal(source, placement, 1))).status).toBe(401);
    expect([403, 404]).toContain((await request(s.id, "step", crypto.randomUUID(), outsider.client, proposal(source, placement, 1))).status);
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(source, placement, 2))).status).toBe(409);
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(source, { ...placement, previousBlockId: source.id }, 1))).status).toBe(409);
    const text = canonical(room.doc).sections[0]!.blocks.find(block => block.type === "text")!;
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, { ...proposal(source, placement, 1), stepId: text.id })).status).toBe(409);
    expect(await pin(s)).toEqual(before);
    const operationId = crypto.randomUUID(), created = await request(s.id, "step", operationId, s.actor.client, proposal(source, placement, 1));
    expect(created.status).toBe(200);
    expect((await request(s.id, "step", operationId, s.peer.client)).data.operation).toBeNull();
    const other = await fixture.db.begin(tx => createContent(tx, s.auth, { id: s.projectId, organizationId: s.org }, buildBlankDraft("document", "Other private Document", ""), "blank"));
    const after = await pin(s);
    expect((await request(other.content.id as string, "step", operationId, s.actor.client, proposal(source, placement, 1))).status).toBe(409);
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(source, placement, 1))).status).toBe(409);
    expect(await pin(s)).toEqual(after);
  } finally { await room.close(); }
}, 20000);

test("Step/GIF originals must retain complete accepted bytes, SHA and same-Project claims before copying", async () => {
  const s = await setup("duplicate-media"), room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const placement = { sectionId: s.secondSection, previousBlockId: null, nextBlockId: null };
    for (const kind of ["step", "gif"] as const) {
      const source = canonical(room.doc).sections[0]!.blocks.find(block => block.type === kind)!;
      const asset = kind === "step" ? s.image : s.gif, before = await pin(s);
      await writeFile(asset.path, Buffer.from("not the retained original"));
      try {
        expect((await request(s.id, kind, crypto.randomUUID(), s.actor.client, proposal(source, placement, 1))).status).toBe(409);
        expect(await pin(s)).toEqual(before);
      } finally { await writeFile(asset.path, asset.bytes); }
    }
    const source = canonical(room.doc).sections[0]!.blocks.find(block => block.type === "gif")!;
    const before = await pin(s);
    // Exact matching byte size/SHA alone cannot turn a PNG into a GIF.
    const row = (await fixture.db`SELECT sha256,byte_size,mime_type,filename FROM media_assets WHERE id=${s.gif.id}`)[0];
    const uniquePng = await sharp({ create: { width: 4, height: 4, channels: 4,
      background: { r: 12, g: 230, b: 42, alpha: 1 } } }).png().toBuffer();
    try {
      await writeFile(s.gif.path, uniquePng);
      await fixture.db`UPDATE media_assets SET sha256=${createHash("sha256").update(uniquePng).digest("hex")},byte_size=${uniquePng.length} WHERE id=${s.gif.id}`;
      expect([409, 422]).toContain((await request(s.id, "gif", crypto.randomUUID(), s.actor.client, proposal(source, placement, 1))).status);
      expect(await pin(s)).toEqual(before);
    } finally {
      await writeFile(s.gif.path, s.gif.bytes);
      await fixture.db`UPDATE media_assets SET sha256=${row.sha256},byte_size=${row.byte_size} WHERE id=${s.gif.id}`;
    }
  } finally { await room.close(); }
}, 20000);

test("late Audit failure rolls back copy, receipt, native state, references and Project revision", async () => {
  const s = await setup("duplicate-atomic"), room = connect(s.actor.client, s.id);
  try {
    await room.ready();
    const source = canonical(room.doc).sections[0]!.blocks[0]!, before = await pin(s), op = crypto.randomUUID();
    await fixture.db.unsafe(`CREATE FUNCTION reject_duplicate_audit_094() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation LIKE '%duplicat%' THEN RAISE EXCEPTION 'fixture rollback'; END IF; RETURN NEW; END $$`);
    await fixture.db.unsafe(`CREATE TRIGGER reject_duplicate_audit_094 BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_duplicate_audit_094()`);
    try {
      const result = await request(s.id, "step", op, s.actor.client, proposal(source, { sectionId: s.secondSection, previousBlockId: null, nextBlockId: null }, 1));
      expect([500, 503]).toContain(result.status);
      expect(await pin(s)).toEqual(before);
      expect((await fixture.db`SELECT id FROM document_step_operations WHERE operation_id=${op}::uuid`)).toHaveLength(0);
    } finally {
      await fixture.db.unsafe(`DROP TRIGGER reject_duplicate_audit_094 ON audit_events`);
      await fixture.db.unsafe(`DROP FUNCTION reject_duplicate_audit_094()`);
    }
  } finally { await room.close(); }
}, 20000);

test("peer copy edit and foreign containing-Section delete/restore remain barriers after duplicate creation", async () => {
  const s = await setup("duplicate-barriers"), owner = connect(s.actor.client, s.id), peer = connect(s.peer.client, s.id);
  try {
    await owner.ready(); await peer.ready();
    const source = canonical(owner.doc).sections[0]!.blocks[0]!, place = { sectionId: s.secondSection, previousBlockId: null, nextBlockId: null };
    const created = await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(source, place, 1));
    expect(created.status).toBe(200);
    const copy = created.data.draft.sections[1]!.blocks[0]!, original = created.data.operation.operationId;
    await waitFor(() => canonical(peer.doc).sections[1]!.blocks.length === 1, "peer copy fanout");
    editDraftLabel(peer.doc, { type: "step", id: copy.id, field: "title" }, "Peer copy edit", {});
    await peer.ready();
    await waitForAsync(async () => (await durable(s.id)).revision > 2, "peer native effect");
    const changed = await pin(s);
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(copy, place, null, "remove", original, original))).status).toBe(409);
    expect(await pin(s)).toEqual(changed);
    // Restore the literal title; the peer causal effect must still fence the inverse.
    editDraftLabel(peer.doc, { type: "step", id: copy.id, field: "title" }, source.type === "step" ? source.title : "", {});
    await peer.ready();
    await waitForAsync(async () => (await durable(s.id)).revision > changed.revision, "peer restored payload");
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(copy, place, null, "remove", original, original))).status).toBe(409);
    // A separate untouched copy demonstrates a retained whole-Section lifecycle barrier independent of native edits.
    const revision = (await durable(s.id)).revision;
    const otherPlace = { ...place, previousBlockId: copy.id };
    const second = await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(source, otherPlace, revision));
    expect(second.status).toBe(200);
    const firstSection = second.data.draft.sections[0]!.id;
    const sectionPlacement = { previousSectionId: firstSection, nextSectionId: null };
    const deleteId = crypto.randomUUID();
    const deleted = await request(s.id, "section", deleteId, s.peer.client, {
      generation: 1, action: "delete", sectionId: s.secondSection, title: null,
      placement: sectionPlacement, expectedRevision: second.data.operation.revision,
      sourceOperationId: null, expectedOperationId: null,
    });
    expect(deleted.status).toBe(200);
    const restored = await request(s.id, "section", crypto.randomUUID(), s.peer.client, {
      generation: 1, action: "restore", sectionId: s.secondSection, title: null,
      placement: sectionPlacement, expectedRevision: null,
      sourceOperationId: deleteId, expectedOperationId: deleteId,
    });
    expect(restored.status).toBe(200);
    const secondCopy = second.data.draft.sections[1]!.blocks[1]!, baseline = await pin(s);
    expect((await request(s.id, "step", crypto.randomUUID(), s.actor.client, proposal(secondCopy, otherPlace, null, "remove", second.data.operation.operationId, second.data.operation.operationId))).status).toBe(409);
    expect(await pin(s)).toEqual(baseline);
  } finally { await owner.close(); await peer.close(); }
}, 20000);

// This accepts/rejects the 059 receipt CHECK directly; it is NOT production Project purge acceptance.
// purgeProjectContents currently depends on the intentionally excluded migration057 table.
test("059 metadata CHECK refuses partial scrub and accepts complete six-family receipt tombstones", async () => {
  const s = await setup("duplicate-tombstone"), room = connect(s.actor.client, s.id);
  const common = ["project_id", "content_id", "generation", "action", "placement", "proposal_digest", "revision", "source_operation_id", "duplicate_source"];
  const extra = {
    step: ["step_id", "step_digest", "initial_step", "causal_anchor"],
    text: ["block_id", "body_digest", "protocol", "initial_body", "causal_anchor"],
    callout: ["block_id", "callout_type", "block_digest", "initial_block", "causal_anchor"],
    header: ["header_id", "header_digest", "initial_header", "causal_anchor"],
    divider: ["divider_id", "divider_digest"],
    gif: ["gif_id", "gif_digest", "initial_gif"],
  } as const;
  try {
    await room.ready();
    for (const kind of kinds) {
      const saved = await durable(s.id), doc = new Y.Doc();
      let source: DocumentBlock;
      let placement: DocumentBlockPlacement;
      try {
        Y.applyUpdate(doc, new Uint8Array(saved.encoded_state));
        source = canonical(doc).sections[0]!.blocks.find(block => block.type === kind)!;
        placement = { sectionId: s.secondSection, previousBlockId: canonical(doc).sections[1]!.blocks.at(-1)?.id ?? null, nextBlockId: null };
      } finally { doc.destroy(); }
      const op = crypto.randomUUID(), type = family(source), table = `document_${type}_operations`;
      const created = await request(s.id, type, op, s.actor.client, proposal(source, placement, saved.revision));
      expect(created.status).toBe(200);
      // Bun SQL queries are lazy; start the query through an awaited native Promise.
      await expect((async () => await fixture.db.unsafe(`UPDATE ${table} SET duplicate_source=NULL WHERE operation_id=$1::uuid`, [op]))()).rejects.toThrow();
      const before = await pin(s), fields = [...common, ...extra[type]];
      // Deliberate receipt tombstone tests the schema constraint only, not the production purge function.
      await fixture.db.unsafe(`UPDATE ${table} SET ${fields.map(field => `${field}=NULL`).join(",")} WHERE operation_id=$1::uuid`, [op]);
      const row = (await fixture.db.unsafe(`SELECT actor_id::text,operation_id::text,${fields.join(",")} FROM ${table} WHERE operation_id=$1::uuid`, [op]))[0];
      expect(row.actor_id).toBe(s.actor.userId); expect(row.operation_id).toBe(op);
      for (const field of fields) expect(row[field]).toBeNull();
      expect((await request(s.id, type, op, s.actor.client)).status).toBe(410);
      expect(await pin(s)).toEqual(before);
    }
  } finally { await room.close(); }
}, 30000);
