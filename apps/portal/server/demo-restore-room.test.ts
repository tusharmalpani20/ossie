import { afterAll, beforeAll, expect, test } from "bun:test";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { buildCaptureDraft, decodeDraft, editDraftLabel, getDraftLabel } from "@ossie/shared";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHttpFixture, type Client } from "./http-test-fixture";
import { createCollaboration } from "./collaboration";
import { createApi } from "./api";
import { createContent } from "./content-store";
import { commitCollaborationUpdate } from "./collaboration-store";
import { newStorageKey, writeMediaFile } from "./media-storage";
import type { Session } from "./core";

const fixture = createHttpFixture();
let service: Awaited<ReturnType<typeof createCollaboration>>;
let server: ReturnType<typeof Bun.serve>;
let storageRoot: string;
beforeAll(async () => {
  await fixture.setup();
  storageRoot = await mkdtemp(join(tmpdir(), "ossie-demo-restore-room-"));
  service = await createCollaboration(fixture.db, fixture.origin, { storageRoot, maxFileBytes: 1 });
  const api = createApi(fixture.db, fixture.origin, { storageRoot }, service);
  server = Bun.serve({
    port: 0, websocket: service.adapter.websocket,
    fetch(request, socket) {
      return request.headers.get("upgrade") ? service.adapter.handleUpgrade(request, socket) : api(request);
    },
  });
});
afterAll(async () => {
  await service?.close(); server?.stop(true);
  await fixture.teardown();
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
});
async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
  const until = Date.now() + 5000;
  while (Date.now() < until) {
    if (await check()) return;
    await Bun.sleep(10);
  }
  throw Error(`Timed out: ${label}`);
}
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
function connect(client: Client, id: string, generation = 1) {
  class AuthSocket extends Socket {
    constructor(url: string) { super(url, { headers: { cookie: client.cookie, origin: fixture.origin } }); }
  }
  const websocket = new HocuspocusProviderWebsocket({
    url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${id}/${generation}`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false,
  });
  const doc = new Y.Doc(), provider = new HocuspocusProvider({
    websocketProvider: websocket, name: `draft:${id}:${generation}`, document: doc, token: "", flushDelay: false,
  });
  provider.attach();
  return { doc, provider, websocket,
    async ready() { await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "Demo provider synced"); },
    async close() { provider.destroy(); websocket.destroy(); doc.destroy(); await Bun.sleep(20); },
  };
}
async function request(path: string, client: Client, body?: object) {
  const response = await fetch(`${server.url.origin}${path}`, {
    method: body ? "POST" : "GET", headers: { cookie: client.cookie,
      ...(body ? { "content-type": "application/json", origin: fixture.origin } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}
async function capturedLegacyDemo() {
  const actor = await fixture.signup("restore-live-legacy-demo");
  const org = await fixture.organization(actor.client, "restore-live-legacy-demo");
  const projectId = (await fixture.request(`/api/organizations/${org}/projects`, actor.client,
    { name: "Restore live legacy Demo", slug: "restore-live-legacy-demo" })).data.project.id as string;
  const auth = (await fixture.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${actor.userId} AND kind='portal'`)[0] as Session;
  const bytes = await sharp({ create: { width: 8, height: 6, channels: 4, background: "#771199" } }).png().toBuffer();
  const key = newStorageKey();
  await writeMediaFile({ storageRoot, maxFileBytes: 1 }, key, bytes);
  const assetId = (await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
    VALUES (${projectId},${actor.userId},'legacy.png','Retained original','image/png',8,6,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`)[0].id as string;
  const bootstrap = buildCaptureDraft("demo", "Restored captured Demo", "Recorded summary", [{
    assetId, width: 8, height: 6, instruction: "Finish captured task", altText: "Recorded image", sourceUrl: null, click: { x: .25, y: .75 },
  }]);
  const legacy = new Y.Doc({ gc: false });
  let guideId: string;
  try {
    Y.applyUpdate(legacy, bootstrap.state);
    const overlays = legacy.getMap("draft").get("overlays") as Y.Map<Y.Map<unknown>>;
    const [id, guide] = [...overlays][0]!; guideId = id;
    // Seed the supported historical representation before trusted creation.
    // Room preparation must adopt its body without altering this saved source.
    guide.set("body", "");
    bootstrap.state = Y.encodeStateAsUpdate(legacy);
    expect(guide.get("body")).toBe("");
    expect(decodeDraft(bootstrap.state)).toEqual(bootstrap.canonical);
  } finally { legacy.destroy(); }
  const original = Buffer.from(bootstrap.state);
  const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId: org }, bootstrap, "capture", [assetId]));
  const id = created.content.id as string;
  const source = (await fixture.db`SELECT id::text,encoded_state FROM content_history WHERE content_id=${id}`)[0];
  expect(source.encoded_state).toEqual(original);
  return { actor, auth, projectId, id, guideId, historyId: source.id as string, original, canonical: bootstrap.canonical, assetId };
}

test("loaded legacy Demo prepares bodies, restores exact history and retires old providers without merging late writes", async () => {
  const s = await capturedLegacyDemo(), author = connect(s.actor.client, s.id), peer = connect(s.actor.client, s.id);
  try {
    await author.ready(); await peer.ready();
    const body = getDraftLabel(author.doc, { type: "guide", id: s.guideId, field: "body" });
    expect(body).toBeInstanceOf(Y.Text); expect(body.toString()).toBe("");
    const prepared = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
    expect(prepared).not.toEqual(s.original);
    expect(decodeDraft(prepared)).toEqual(s.canonical);
    expect((await fixture.db`SELECT generation,revision FROM contents WHERE id=${s.id}`)[0]).toEqual({ generation: 1, revision: 1 });
    expect((await fixture.db`SELECT encoded_state FROM content_history WHERE id=${s.historyId}`)[0].encoded_state).toEqual(s.original);
    expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(1);

    editDraftLabel(author.doc, { type: "guide", id: s.guideId, field: "body" }, "Saved in the old generation", {});
    await waitFor(async () => !author.provider.hasUnsyncedChanges &&
      (await fixture.db`SELECT revision FROM contents WHERE id=${s.id}`)[0].revision === 2 &&
      getDraftLabel(peer.doc, { type: "guide", id: s.guideId, field: "body" }).toString() === "Saved in the old generation", "old native body committed and replicated");
    const review = await request(`/api/contents/${s.id}/history/${s.historyId}/restore-review`, s.actor.client);
    expect(review.status).toBe(200);
    expect(review.data.current.chapters[0].screens[0].overlays[0].body).toBe("Saved in the old generation");
    expect(review.data.requested).toEqual(s.canonical);
    expect(review.data.media).toEqual({ required: 1, available: 1, missing: [] });
    const restored = await request(`/api/contents/${s.id}/restore-operations/${crypto.randomUUID()}`, s.actor.client,
      { historyId: s.historyId, expectedGeneration: 1, expectedRevision: 2, confirmation: true });
    expect(restored.status).toBe(200);
    expect(restored.data.content).toMatchObject({ kind: "demo", generation: 2, revision: 3 });
    expect(restored.data.draft).toEqual(s.canonical);
    await waitFor(() => author.websocket.status !== "connected" && peer.websocket.status !== "connected", "old Demo gates retired");
    const currentBeforeFreshRoom = (await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${s.id}`)[0].encoded_state;
    expect(currentBeforeFreshRoom).toEqual(s.original);
    const historyBytes = async () => fixture.db`SELECT id::text,encoded_state FROM content_history
      WHERE id IN (${s.historyId},${restored.data.operation.historyId}) ORDER BY revision`;
    for (const point of await historyBytes()) expect(point.encoded_state).toEqual(s.original);
    expect(getDraftLabel(peer.doc, { type: "guide", id: s.guideId, field: "body" }).toString()).toBe("Saved in the old generation");

    // The retired client can keep its local proposal. Neither its socket nor
    // direct stale-generation admission may install it into the new Draft.
    editDraftLabel(peer.doc, { type: "guide", id: s.guideId, field: "body" }, "Late old-generation proposal", {});
    expect(getDraftLabel(peer.doc, { type: "guide", id: s.guideId, field: "body" }).toString()).toBe("Late old-generation proposal");
    await expect(commitCollaborationUpdate(fixture.db, s.auth, s.id, 1, Y.encodeStateAsUpdate(peer.doc), 3)).rejects.toMatchObject({ status: 409 });
    const fresh = connect(s.actor.client, s.id, 2);
    try {
      await fresh.ready();
      expect(decodeDraft(Y.encodeStateAsUpdate(fresh.doc))).toEqual(s.canonical);
      expect(getDraftLabel(fresh.doc, { type: "guide", id: s.guideId, field: "body" }).toString()).toBe("");
      const saved = await fixture.request(`/api/contents/${s.id}`, s.actor.client);
      expect(saved.data.content).toMatchObject({ generation: 2, revision: 3 });
      expect(saved.data.draft).toEqual(s.canonical);
      for (const point of await historyBytes()) expect(point.encoded_state).toEqual(s.original);
      expect((await fixture.db`SELECT count(*)::int AS count FROM content_history WHERE content_id=${s.id}`)[0].count).toBe(3);
      expect((await fixture.db`SELECT count(*)::int AS count FROM audit_events WHERE target_id=${s.id}`)[0].count).toBe(3);
      expect((await fixture.db`SELECT count(*)::int AS count FROM document_restore_operations WHERE content_id=${s.id}`)[0].count).toBe(1);
      const claims = await fixture.db`SELECT reference_kind,count(*)::int AS count FROM media_references
        WHERE asset_id=${s.assetId} AND project_id=${s.projectId} GROUP BY reference_kind ORDER BY reference_kind`;
      expect(claims).toEqual([{ reference_kind: "draft", count: 1 }, { reference_kind: "history", count: 3 }]);
    } finally { await fresh.close(); }
  } finally { await author.close(); await peer.close(); }
}, 20000);
