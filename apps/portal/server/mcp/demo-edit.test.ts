import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import {
  ActorDraftUndo, buildCaptureDraft, createDemoCardScreen, createDemoCta, createDemoHighlight, createDemoTextNote,
  createId, decodeDraft, editDraftGuideDestination, editDraftHighlightSave, getDemoBody, getDraftHighlightSave,
  getDraftLabel, type DemoDraft, type DemoOverlay,
} from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDemoPublication } from "../demo-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, readMediaFile, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { readMcpContentSource } from "./content-source";
import { mcpUpdateDemoScreen } from "./demo-edit";
import { mcpEditGuard } from "./edit-guards";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

type Input = ToolInput<"update_demo_screen">;
async function setup() {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-demo-edit-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_demo_edit" });
  let rooms: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  try {
    await fixture.setup(); await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-demo-edit-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-demo-edit");
    const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Editable Project", slug: "edit" })).data.project.id as string;
    const request = (path: string, body?: object) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: owner.client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, request("/api/session"));
    if (!auth) throw new Error("Expected a portal session.");
    const admission = createMcpManagementAdmission(), root = "/api/account/agent-connections";
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    async function credential(policy: ConnectionPolicy = defaultConnectionPolicy(organizationId)) {
      const created = await (await manage(request(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "Demo editing", agentLabel: "Other", policy } })))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(request(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", label: "Editing", policyVersion: 1 } })))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const bearer = await credential();
    const pixels = await sharp({ create: { width: 16, height: 12, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey(); await writeMediaFile(storage, key, pixels);
    const [asset] = await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${projectId},${owner.userId},'protected.png','Protected screenshot',
      'image/png',16,12,${pixels.length},${createHash("sha256").update(pixels).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const bootstrap = buildCaptureDraft("demo", "A complete Demo", "Preserved summary", [{ assetId: asset.id,
      width: 16, height: 12, instruction: "Inspect settings", altText: "Original screenshot", sourceUrl: null, click: { x: 0.5, y: 0.5 } }]);
    const initial = bootstrap.canonical as DemoDraft;
    const ids = { screen: initial.chapters[0].screens[0].id, guide: initial.chapters[0].screens[0].overlays[0].id,
      welcome: createId(), finish: createId(), welcomeCta: createId(), finishCta: createId(), cta: createId(), text: createId(), highlight: createId() };
    const native = new Y.Doc();
    try {
      Y.applyUpdate(native, bootstrap.state);
      const chapterId = initial.chapters[0].id;
      createDemoCardScreen(native, ids.welcome, ids.welcomeCta, { cardKind: "welcome", title: "Welcome",
        body: { type: "doc", content: [{ type: "markdown", text: "Original welcome" }] },
        action: { title: "Start", accessibleText: "Start the Demo", style: "primary", destination: { type: "next" } },
      }, { chapterId, previousScreenId: null, nextScreenId: ids.screen }, {});
      createDemoCardScreen(native, ids.finish, ids.finishCta, { cardKind: "finish", title: "Complete",
        body: { type: "doc", content: [{ type: "markdown", text: "Original finish" }] },
        action: { title: "Finish", accessibleText: "Finish the Demo", style: "primary", destination: { type: "finish" } },
      }, { chapterId, previousScreenId: ids.screen, nextScreenId: null }, {});
      editDraftGuideDestination(native, ids.guide, { type: "next" }, {});
      const rect = { x: 0.2, y: 0.2, width: 0.2, height: 0.2 };
      createDemoCta(native, ids.cta, { title: "Continue", accessibleText: "Continue the Demo", rect,
        style: "neutral", destination: { type: "next" } }, { screenId: ids.screen, previousOverlayId: ids.guide, nextOverlayId: null }, {});
      createDemoTextNote(native, ids.text, { title: "Original Note", rect },
        { screenId: ids.screen, previousOverlayId: ids.cta, nextOverlayId: null }, {});
      createDemoHighlight(native, ids.highlight, { title: "Original Highlight", tooltip: "Original tooltip", rect,
        style: "scrim", intensity: "high", color: "highlight" },
      { screenId: ids.screen, previousOverlayId: ids.text, nextOverlayId: null }, {});
      (getDemoBody(native, ids.text).get(0) as Y.XmlElement).insert(0, [new Y.XmlText("Original "), new Y.XmlText("Note 🐙")]);
      const root = native.getMap("draft");
      (root.get("screens") as Y.Map<Y.Map<unknown>>).get(ids.screen)!.set("crop", { x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
      // Exercise the canonical-equal preparation required by a cold legacy Guide.
      (root.get("overlays") as Y.Map<Y.Map<unknown>>).get(ids.guide)!.set("body", "");
      bootstrap.state = Y.encodeStateAsUpdate(native); bootstrap.canonical = decodeDraft(bootstrap.state);
    } finally { native.destroy(); }
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, bootstrap, "capture", [asset.id]));
    const contentId = String(created.content.id);
    await createDemoPublication(fixture.db, storage, auth, contentId, crypto.randomUUID(),
      { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)) });
    rooms = await createCollaboration(fixture.db, fixture.origin, storage);
    const state = async () => {
      const [row] = await fixture.db`SELECT c.generation,c.revision,d.encoded_state FROM contents c
        JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${contentId}`;
      return { ...row, state: new Uint8Array(row.encoded_state), draft: decodeDraft(new Uint8Array(row.encoded_state)) as DemoDraft };
    };
    async function input(targetId: string, patch: Input["patch"]): Promise<Input> {
      const saved = await state();
      const snapshot = await withMcpAuthority(fixture.db, bearer, (tx, authority) => readMcpContentSource(tx, authority, "fetch", {
        kind: "draft", content_id: contentId, generation: saved.generation, revision: saved.revision,
        draft_digest: extensionDigest(JSON.stringify(saved.draft)),
      }));
      const guard = mcpEditGuard(snapshot, defaultConnectionPolicy(organizationId), targetId);
      if (!guard) throw new Error("Expected a Demo edit guard.");
      return { operation_id: crypto.randomUUID(), content_id: contentId, screen_id: guard.target_id,
        generation: guard.generation, revision: guard.revision, draft_digest: guard.draft_digest, target_digest: guard.target_digest, patch };
    }
    const edit = (value: Input, access = bearer, signal = AbortSignal.timeout(10_000)) => mcpUpdateDemoScreen(fixture.db, rooms!, access, value, signal);
    const counts = async () => ({ history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${contentId}`).length,
      audit: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${contentId}`).length,
      ledger: (await fixture.db`SELECT operation_id FROM mcp_operation_ledger WHERE target->>'content_id'=${contentId}`).length });
    return { fixture, owner, auth, ids, organizationId, projectId, contentId, bearer, credential, pixels, key, storage, state, input, edit, counts,
      get rooms() { return rooms!; }, async restart() { await rooms!.close(); rooms = await createCollaboration(fixture.db, fixture.origin, storage); },
      async close() { await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); } };
  } catch (error) { await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); throw error; }
}

function presentation(draft: DemoDraft) {
  const copy = structuredClone(draft);
  for (const chapter of copy.chapters) for (const screen of chapter.screens) {
    screen.title = "";
    if ("cardKind" in screen) screen.body = { type: "doc", content: [] }; else screen.altText = "";
    for (const overlay of screen.overlays) {
      if (overlay.type === "guide") { overlay.title = ""; overlay.body = ""; overlay.accessibleText = ""; }
      else if (overlay.type === "cta") { overlay.title = ""; overlay.accessibleText = ""; }
      else if (overlay.type === "text") overlay.body = { type: "doc", content: [] };
      else { overlay.title = ""; overlay.tooltip = ""; }
    }
  }
  return copy;
}

test("MCP edits every native Demo prose target cold while preserving presentation, media, immutable versions and exact receipts", async () => {
  const f = await setup();
  try {
    const initial = await f.state();
    const publicationBefore = await f.fixture.db`SELECT canonical_text FROM demo_publications WHERE content_id=${f.contentId}`;
    const changes: [string, Input["patch"]][] = [
      [f.ids.guide, { type: "guide", overlay_id: f.ids.guide, title: "Inspect this field", instructions: "## Instructions\n\n**Click** here 🐙.", accessibility_label: "Inspect the visible field" }],
      [f.ids.screen, { type: "screen", title: "Screenshot title", alt_text: "The saved field" }],
      [f.ids.welcome, { type: "welcome", title: "Start here", body: "**Welcome**\n\nLiteral Markdown." }],
      [f.ids.finish, { type: "finish", title: "All done", body: "Finish body." }],
      [f.ids.text, { type: "text", overlay_id: f.ids.text, body: "Original Note 😀 changed" }],
      [f.ids.cta, { type: "cta", overlay_id: f.ids.cta, title: "Next step", accessibility_label: "Continue to the next step" }],
      [f.ids.highlight, { type: "highlight", overlay_id: f.ids.highlight, title: "Important field", tooltip: "  Literal tooltip 🐙  " }],
      [f.ids.welcomeCta, { type: "cta", overlay_id: f.ids.welcomeCta, title: "Begin", accessibility_label: "Begin this Demo" }],
    ];
    let first: Input | undefined, firstReceipt: Awaited<ReturnType<typeof f.edit>> | undefined, highlightOperationId = "";
    for (const [id, patch] of changes) {
      const proposal = await f.input(id, patch), result = await f.edit(proposal);
      expect(result.state).toBe("committed");
      if (!first) { first = proposal; firstReceipt = result; }
      if (patch.type === "highlight") highlightOperationId = proposal.operation_id;
    }
    const current = await f.state();
    expect(current.revision).toBe(9);
    expect(presentation(current.draft)).toEqual(presentation(initial.draft));
    const screen = current.draft.chapters[0].screens[1];
    expect(screen).toMatchObject({ title: "Screenshot title", altText: "The saved field", overlays: [
      { type: "guide", title: "Inspect this field", body: "## Instructions\n\n**Click** here 🐙.", accessibleText: "Inspect the visible field" },
      { type: "cta", title: "Next step", accessibleText: "Continue to the next step" },
      { type: "text", title: "Original Note", body: { type: "doc", content: [{ type: "markdown", text: "Original Note 😀 changed" }] } },
      { type: "highlight", title: "Important field", tooltip: "  Literal tooltip 🐙  " },
    ] });
    expect([...(await f.fixture.db`SELECT canonical_text FROM demo_publications WHERE content_id=${f.contentId}`)]).toEqual([...publicationBefore]);
    expect(Buffer.from(await readMediaFile(f.storage, f.key))).toEqual(f.pixels);
    const [proof] = await f.fixture.db`SELECT count(*)::int AS n FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id
      JOIN mcp_operation_ledger l ON l.operation_id=(a.summary->'changes'->>'operationId')::uuid
      WHERE h.content_id=${f.contentId} AND a.actor_id=${f.owner.userId} AND l.state='committed'`;
    expect(proof.n).toBe(8);
    const [nativeReceipt] = await f.fixture.db`SELECT before_bundle,after_bundle,causal_anchor::text FROM demo_highlight_save_operations
      WHERE actor_id=${f.owner.userId} AND operation_id=${highlightOperationId}::uuid`;
    expect(nativeReceipt.before_bundle).toMatchObject({ title: "Original Highlight", tooltip: "Original tooltip" });
    expect(nativeReceipt.after_bundle).toMatchObject({ title: "Important field", tooltip: "  Literal tooltip 🐙  " });
    expect(Number(nativeReceipt.causal_anchor)).toBeGreaterThan(0);
    const beforeReplay = await f.counts();
    await f.restart();
    expect((await f.edit(first!)).result).toEqual(firstReceipt!.result);
    expect(await f.counts()).toEqual(beforeReplay);
    await expect(f.edit({ ...first!, patch: { type: "guide", overlay_id: f.ids.guide, title: "A different proposal" } })).rejects.toMatchObject({ status: 409 });
    const noop = await f.input(f.ids.highlight, { type: "highlight", overlay_id: f.ids.highlight, title: "Important field", tooltip: "  Literal tooltip 🐙  " });
    expect((await f.edit(noop)).state).toBe("no-op");
    expect(await f.counts()).toEqual({ ...beforeReplay, ledger: beforeReplay.ledger + 1 });
    expect(Buffer.from((await f.state()).state)).toEqual(Buffer.from(current.state));
    const valid = await f.input(f.ids.screen, { type: "screen", title: "Must not be saved" });
    for (const proposal of [{ ...valid, generation: 2 }, { ...valid, revision: 1 },
      { ...valid, draft_digest: "0".repeat(64) }, { ...valid, target_digest: "0".repeat(64) }]) {
      await expect(f.edit({ ...proposal, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 409 });
    }
    const overlay = await f.input(f.ids.guide, { type: "guide", overlay_id: f.ids.guide, title: "Rejected" });
    await expect(f.edit({ ...overlay, operation_id: crypto.randomUUID(), screen_id: f.ids.finish })).rejects.toMatchObject({ status: 404 });
    await expect(f.edit({ ...valid, operation_id: crypto.randomUUID(), patch: { type: "finish", title: "Wrong kind" } })).rejects.toMatchObject({ status: 422 });
    await expect(f.edit({ ...overlay, operation_id: crypto.randomUUID(), patch: { ...overlay.patch, point: { x: 0, y: 0 } } } as Input)).rejects.toMatchObject({ status: 422 });
    const denied = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.edit(valid, denied)).rejects.toMatchObject({ status: 404 });
    await expect(f.edit(first!, await f.credential())).rejects.toMatchObject({ status: 404 });
    // Trusted semantic settings remain unavailable to raw collaboration clients.
    const raw = new Y.Doc();
    try {
      Y.applyUpdate(raw, current.state);
      const vector = Y.encodeStateVector(raw), before = getDraftHighlightSave(raw, f.ids.highlight);
      editDraftHighlightSave(raw, f.ids.highlight, { ...before, title: "Raw forbidden title" }, {});
      await expect(commitCollaborationUpdate(f.fixture.db, f.auth, f.contentId, 1, Y.encodeStateAsUpdate(raw, vector), 9)).rejects.toMatchObject({ status: 422 });
    } finally { raw.destroy(); }
    expect((await f.state()).draft).toEqual(current.draft);
    const collision = await f.input(f.ids.highlight, { type: "highlight", overlay_id: f.ids.highlight, title: "Must roll back" });
    await f.fixture.db`INSERT INTO demo_highlight_save_operations(actor_id,operation_id,project_id,content_id,generation,
      highlight_id,action,before_bundle,after_bundle,proposal_digest,revision,source_operation_id,causal_anchor)
      SELECT actor_id,${collision.operation_id}::uuid,project_id,content_id,generation,highlight_id,action,before_bundle,
        after_bundle,proposal_digest,revision,source_operation_id,causal_anchor FROM demo_highlight_save_operations
      WHERE actor_id=${f.owner.userId} AND operation_id=${highlightOperationId}::uuid`;
    const beforeCollision = await f.counts();
    await expect(f.edit(collision)).rejects.toMatchObject({ status: 409 });
    expect(await f.counts()).toEqual(beforeCollision);
    expect(Buffer.from((await f.state()).state)).toEqual(Buffer.from(current.state));
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger WHERE operation_id=${collision.operation_id}::uuid`)[0].n).toBe(0);
    const writer = await f.credential({ organizationId: f.organizationId, projects: { mode: "all" },
      tools: ["update_demo_screen", "get_operation_status"], capabilities: ["draft:write"] });
    expect((await f.edit(valid, writer)).state).toBe("committed");
  } finally { await f.close(); }
}, 30_000);

test("MCP appends native overlays to a fenced screenshot without changing other content", async () => {
  const f = await setup();
  try {
    const initial = await f.state(), before = await f.counts();
    const rect = { x: 0.25, y: 0.3, width: 0.2, height: 0.1 };
    const highlightPatch = { type: "add_highlight", title: "New outline", tooltip: "Highlights the field.", rect } satisfies Input["patch"];
    const highlight = await f.input(f.ids.screen, highlightPatch);
    const denied = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.edit(highlight, denied)).rejects.toMatchObject({ status: 404 });
    await expect(f.edit({ ...highlight, target_digest: "0".repeat(64) })).rejects.toMatchObject({ status: 409 });
    const wrongKind = await f.input(f.ids.finish, highlightPatch);
    await expect(f.edit(wrongKind)).rejects.toMatchObject({ status: 422 });
    const cropped = await f.input(f.ids.screen, { ...highlightPatch, rect: { ...rect, x: 0 } });
    await expect(f.edit(cropped)).rejects.toThrow("outside the saved screenshot");
    expect(await f.counts()).toEqual(before);

    const inserted = await f.edit(highlight);
    expect(inserted.state).toBe("committed");
    const highlightId = inserted.result?.overlay_id;
    expect(typeof highlightId).toBe("string");
    expect((await f.edit(highlight)).result).toEqual(inserted.result);
    await expect(f.edit({ ...highlight, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 409 });
    const body = "**A callout** provides context.";
    const note = await f.edit(await f.input(f.ids.screen, { type: "add_text_callout", title: "Callout", rect, body }));
    expect(note.state).toBe("committed");
    const expected = structuredClone(initial.draft);
    expected.chapters[0].screens[1].overlays.push(
      { id: String(highlightId), type: "highlight", title: "New outline", tooltip: "Highlights the field.", rect,
        style: "outline", intensity: "medium", color: "highlight", enabled: true },
      { id: String(note.result?.overlay_id), type: "text", title: "Callout", body: { type: "doc", content: [{ type: "markdown", text: body }] },
        rect, enabled: true },
    );
    const current = await f.state();
    expect(current.revision).toBe(initial.revision + 2);
    expect(current.draft).toEqual(expected);
    expect(await f.counts()).toEqual({ history: before.history + 2, audit: before.audit + 2, ledger: before.ledger + 2 });
    const [publication] = await f.fixture.db`SELECT canonical_text FROM demo_publications WHERE content_id=${f.contentId}`;
    expect(JSON.parse(publication.canonical_text).chapters[0].screens[1].overlays).toEqual(initial.draft.chapters[0].screens[1].overlays);
    const native = new Y.Doc();
    try {
      Y.applyUpdate(native, current.state);
      const vector = Y.encodeStateVector(native);
      createDemoTextNote(native, createId(), { title: "Raw insertion is forbidden", rect },
        { screenId: f.ids.screen, previousOverlayId: String(note.result?.overlay_id), nextOverlayId: null }, {});
      await expect(commitCollaborationUpdate(f.fixture.db, f.auth, f.contentId, 1, Y.encodeStateAsUpdate(native, vector), current.revision))
        .rejects.toMatchObject({ status: 422 });
    } finally { native.destroy(); }
    const insertedGuide = await f.edit(await f.input(f.ids.screen, { type: "add_guide", title: "New branch",
      instructions: "Choose this path.", point: { x: 0.4, y: 0.5 }, destination: { type: "screen", screen_id: f.ids.finish } }));
    const guideId = String(insertedGuide.result?.overlay_id);
    const insertedCta = await f.edit(await f.input(f.ids.screen, { type: "add_cta", title: "Finish now", rect, destination: { type: "finish" } }));
    const ctaId = String(insertedCta.result?.overlay_id);
    const edited = await f.edit(await f.input(guideId, { type: "guide", overlay_id: guideId, point: { x: 0.6, y: 0.5 },
      appearance: { placement: "right", pointer_visible: false }, destination: { type: "finish" } }));
    expect(edited.state).toBe("committed");
    const moved = await f.edit(await f.input(ctaId, { type: "cta", overlay_id: ctaId, style: "neutral",
      rect: { ...rect, x: 0.3 }, destination: { type: "screen", screen_id: f.ids.finish } }));
    expect(moved.state).toBe("committed");
    const changedOverlays = (await f.state()).draft.chapters[0].screens[1].overlays as DemoOverlay[];
    expect(changedOverlays.find(overlay => overlay.id === guideId)).toMatchObject({ point: { x: 0.6, y: 0.5 },
      destination: { type: "finish" }, appearance: { placement: "right", pointerVisible: false } });
    expect(changedOverlays.find(overlay => overlay.id === ctaId)).toMatchObject({ style: "neutral",
      rect: { ...rect, x: 0.3 }, destination: { type: "screen", screenId: f.ids.finish } });
    const remove = toolInputs.update_demo_screen.parse({
      ...(moved.result?.overlay_write_args as Record<string, unknown>), operation_id: crypto.randomUUID(),
      patch: { type: "remove_overlay", overlay_id: ctaId },
    });
    expect((await f.edit(remove)).state).toBe("committed");
    expect((await f.edit(remove)).state).toBe("committed");
    expect(((await f.state()).draft.chapters[0].screens[1].overlays as DemoOverlay[]).some(overlay => overlay.id === ctaId)).toBe(false);
  } finally { await f.close(); }
}, 30_000);

async function waitFor(check: () => boolean, label: string) {
  const end = Date.now() + 5_000;
  while (!check()) { if (Date.now() > end) throw new Error(`Timed out: ${label}`); await Bun.sleep(10); }
}

test("MCP Demo edits fan out to a human room, preserve Undo and fence stale Highlight settings plus queued revocation", async () => {
  const f = await setup(), service = f.rooms;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, websocket: service.adapter.websocket,
    fetch: (request, peer) => service.adapter.handleUpgrade(request, peer) });
  const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
  class AuthSocket extends Socket { constructor(url: string) { super(url, { headers: { cookie: f.owner.client.cookie, origin: f.fixture.origin } }); } }
  const websocket = new HocuspocusProviderWebsocket({ url: `${server.url.origin.replace("http:", "ws:")}/api/collaboration/${f.contentId}/1`,
    WebSocketPolyfill: AuthSocket, maxAttempts: 1, delay: 10, minDelay: 10, jitter: false });
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ websocketProvider: websocket, name: `draft:${f.contentId}:1`, document: doc, token: "", flushDelay: false });
  provider.attach();
  let undo: ActorDraftUndo | undefined;
  const held = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  let holding: Promise<unknown> | undefined;
  try {
    await waitFor(() => provider.isSynced && !provider.hasUnsyncedChanges, "initial human sync");
    const stale = await f.input(f.ids.guide, { type: "guide", overlay_id: f.ids.guide, title: "Stale agent overwrite" });
    undo = new ActorDraftUndo(doc);
    const path = { type: "guide", id: f.ids.guide, field: "title" } as const;
    undo.edit(path, "Human Inspect settings");
    await waitFor(() => !provider.hasUnsyncedChanges, "human save");
    await expect(f.edit(stale)).rejects.toMatchObject({ status: 409 });
    expect((await f.edit(await f.input(f.ids.guide, { type: "guide", overlay_id: f.ids.guide, title: "Human Inspect settings today" }))).state).toBe("committed");
    await waitFor(() => getDraftLabel(doc, path).toString() === "Human Inspect settings today", "MCP live fanout");
    undo.undo(); await waitFor(() => !provider.hasUnsyncedChanges, "human Undo save");
    expect(getDraftLabel(doc, path).toString()).toContain("today");
    const before = getDraftHighlightSave(doc, f.ids.highlight), after = { ...before, title: "Human Highlight settings" };
    const humanOperation = crypto.randomUUID(), current = await f.state();
    await service.changeDemoHighlightSaveOperation(f.auth, f.contentId, humanOperation, { generation: 1, action: "change",
      highlightId: f.ids.highlight, before, after, expectedRevision: current.revision, sourceOperationId: null, expectedOperationId: null });
    await waitFor(() => getDraftHighlightSave(doc, f.ids.highlight).title === after.title, "human Highlight Save");
    for (const title of ["Agent settings detour", after.title]) {
      expect((await f.edit(await f.input(f.ids.highlight, { type: "highlight", overlay_id: f.ids.highlight, title }))).state).toBe("committed");
      await waitFor(() => getDraftHighlightSave(doc, f.ids.highlight).title === title, "semantic Highlight fanout");
    }
    // Current settings equal the old human after-bundle. The newer semantic
    // receipts must still prevent its older native inverse from overwriting them.
    await expect(service.changeDemoHighlightSaveOperation(f.auth, f.contentId, crypto.randomUUID(), { generation: 1, action: "undo",
      highlightId: f.ids.highlight, before: after, after: before, expectedRevision: null,
      sourceOperationId: humanOperation, expectedOperationId: humanOperation })).rejects.toMatchObject({ status: 409 });
    expect(getDraftHighlightSave(doc, f.ids.highlight).title).toBe(after.title);
    const note = await f.edit(await f.input(f.ids.screen, { type: "add_text_callout", title: "Live callout", body: "Visible to a peer.",
      rect: { x: 0.25, y: 0.3, width: 0.2, height: 0.1 } }));
    expect(note.state).toBe("committed");
    await waitFor(() => {
      const draft = decodeDraft(Y.encodeStateAsUpdate(doc));
      return draft.kind === "demo" && draft.chapters[0].screens[1].overlays.some(overlay => overlay.id === note.result?.overlay_id);
    }, "native Text note insertion fanout");
    const pending = await f.input(f.ids.screen, { type: "screen", title: "Revoked while queued" });
    holding = service.mutateMcpSavedDraft(f.contentId, 1, AbortSignal.timeout(10_000), async () => {
      held.resolve(); await release.promise; return { content: { revision: 0 }, update: null };
    });
    await held.promise;
    const denied = f.edit(pending).then(result => ({ result }), error => ({ error }));
    await f.fixture.db`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE connection_id=${f.bearer.connectionId}`;
    release.resolve(); await holding;
    expect(await denied).toMatchObject({ error: { status: 401 } });
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger WHERE operation_id=${pending.operation_id}::uuid`)[0].n).toBe(0);
  } finally {
    release.resolve(); await holding; undo?.destroy(); provider.destroy(); websocket.destroy(); doc.destroy(); server.stop(true); await f.close();
  }
}, 30_000);
