import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { HocuspocusProvider, HocuspocusProviderWebsocket } from "@hocuspocus/provider";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import type { ToolInput } from "@ossie/mcp/contracts";
import { ActorDraftUndo, buildCaptureDraft, createDocumentCallout, createDocumentDivider, createDocumentHeader,
  createDocumentText, createId, decodeDraft, getDocumentBody, getDraftLabel, type DocumentDraft } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { createContent } from "../content-store";
import { ApiError } from "../core";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, readMediaFile, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { readMcpContentSource } from "./content-source";
import { mcpUpdateDocumentBlock } from "./document-edit";
import { mcpEditGuard } from "./edit-guards";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

type Input = ToolInput<"update_document_block">;
async function setup() {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-document-edit-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_document_edit" });
  let rooms: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-edit-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-edit");
    const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Editable Project", slug: "edit" })).data.project.id as string;
    const request = (path: string, body?: object, client = owner.client) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, request("/api/session"));
    if (!auth) throw new Error("Expected a portal session.");
    const root = "/api/account/agent-connections";
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    async function credential(policy: ConnectionPolicy = defaultConnectionPolicy(organizationId), client = owner.client) {
      const created = await (await manage(request(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "Document editing", agentLabel: "Other", policy } }, client)))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(request(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", label: "Editing", policyVersion: 1 } }, client)))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const bearer = await credential();
    const bytes = await sharp({ create: { width: 16, height: 12, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey();
    await writeMediaFile(storage, key, bytes);
    const [asset] = await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${projectId},${owner.userId},'protected.png','Protected screenshot',
      'image/png',16,12,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const bootstrap = buildCaptureDraft("document", "Guide", "Kept summary", [{ assetId: asset.id, width: 16, height: 12,
      instruction: "Open settings", altText: "Original screenshot", sourceUrl: "https://example.test/settings",
      click: { x: 0.5, y: 0.5 }, annotations: [{ id: createId(), type: "highlight", x: 0.2, y: 0.2, width: 0.2, height: 0.2, label: "Field" }] }]);
    const ids: Record<"step" | "text" | "tip" | "alert" | "header" | "divider", string> = {
      step: (bootstrap.canonical as DocumentDraft).sections[0].blocks[0].id,
      text: createId(), tip: createId(), alert: createId(), header: createId(), divider: createId(),
    };
    const native = new Y.Doc();
    try {
      Y.applyUpdate(native, bootstrap.state);
      const sectionId = (bootstrap.canonical as DocumentDraft).sections[0].id;
      let previousBlockId = ids.step;
      for (const kind of ["text", "tip", "alert", "header", "divider"] as const) {
        const placement = { sectionId, previousBlockId, nextBlockId: null };
        if (kind === "text") createDocumentText(native, ids[kind], placement, {});
        else if (kind === "tip" || kind === "alert") createDocumentCallout(native, ids[kind], kind, placement, {});
        else if (kind === "header") createDocumentHeader(native, ids[kind], "Original header", placement, {});
        else createDocumentDivider(native, ids[kind], placement, {});
        previousBlockId = ids[kind];
      }
      (getDocumentBody(native, ids.text).get(0) as Y.XmlElement).insert(0, [new Y.XmlText("Original "), new Y.XmlText("text 🐙")]);
      const blocks = native.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
      blocks.get(ids.step)!.set("crop", { x: 0.1, y: 0.1, width: 0.8, height: 0.8 });
      bootstrap.state = Y.encodeStateAsUpdate(native); bootstrap.canonical = decodeDraft(bootstrap.state);
    } finally { native.destroy(); }
    const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, bootstrap, "capture", [asset.id]));
    const contentId = String(created.content.id);
    const publication = await createDocumentPublication(fixture.db, storage, auth, contentId, crypto.randomUUID(),
      { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)) });
    rooms = await createCollaboration(fixture.db, fixture.origin, storage);
    const state = async () => {
      const [row] = await fixture.db`SELECT c.generation,c.revision,d.encoded_state FROM contents c
        JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${contentId}`;
      return { ...row, state: new Uint8Array(row.encoded_state), draft: decodeDraft(new Uint8Array(row.encoded_state)) as DocumentDraft };
    };
    async function input(blockId: string, patch: Input["patch"]): Promise<Input> {
      const saved = await state();
      const snapshot = await withMcpAuthority(fixture.db, bearer, (tx, authority) => readMcpContentSource(tx, authority, "fetch", {
        kind: "draft", content_id: contentId, generation: saved.generation, revision: saved.revision,
        draft_digest: extensionDigest(JSON.stringify(saved.draft)),
      }));
      const guard = mcpEditGuard(snapshot, defaultConnectionPolicy(organizationId), blockId);
      if (!guard) throw new Error("Expected a native edit guard.");
      return { operation_id: crypto.randomUUID(), content_id: contentId, block_id: blockId,
        generation: guard.generation, revision: guard.revision, draft_digest: guard.draft_digest,
        target_digest: guard.target_digest, patch };
    }
    const edit = (value: Input, access = bearer, signal = AbortSignal.timeout(10_000)) => mcpUpdateDocumentBlock(fixture.db, rooms!, access, value, signal);
    const counts = async () => ({
      history: (await fixture.db`SELECT id FROM content_history WHERE content_id=${contentId}`).length,
      audit: (await fixture.db`SELECT id FROM audit_events WHERE target_id=${contentId}`).length,
      ledger: (await fixture.db`SELECT operation_id FROM mcp_operation_ledger WHERE target->>'content_id'=${contentId}`).length,
    });
    return { fixture, owner, auth, ids, contentId, organizationId, projectId, publication, bearer, credential, state, input, edit, counts,
      bytes, key, storage, get rooms() { return rooms!; }, async restart() { await rooms!.close(); rooms = await createCollaboration(fixture.db, fixture.origin, storage); },
      async close() { await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); } };
  } catch (error) {
    await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); throw error;
  }
}

test("MCP Document edits preserve native state/media/publications, recover once and reject stale or unsupported proposals", async () => {
  const f = await setup();
  try {
    const initial = await f.state();
    const [publicationBefore] = await f.fixture.db`SELECT canonical_text FROM document_publications WHERE content_id=${f.contentId}`;
    const changes: [keyof typeof f.ids, Input["patch"]][] = [
      ["step", { type: "step", title: "Open settings today", body: "## Literal source\n\n**Save** this 🐙.", alt_text: "The saved field" }],
      ["text", { type: "text", body: "Original text 😀 changed" }], ["tip", { type: "tip", body: "Useful tip" }],
      ["alert", { type: "alert", body: "Keep a copy" }], ["header", { type: "header", title: "Updated heading" }],
    ];
    let first: Input | undefined, receipt: Awaited<ReturnType<typeof f.edit>> | undefined;
    for (const [kind, patch] of changes) {
      const proposal = await f.input(f.ids[kind], patch);
      const saved = await f.edit(proposal);
      expect(saved.state).toBe("committed");
      if (!first) { first = proposal; receipt = saved; }
    }
    const current = await f.state();
    expect(current.revision).toBe(6);
    expect(current.draft.sections[0].blocks[0]).toMatchObject({ type: "step", title: "Open settings today",
      altText: "The saved field", body: { type: "doc", content: [{ type: "markdown", text: "## Literal source\n\n**Save** this 🐙." }] },
      assetId: initial.draft.sections[0].blocks[0].type === "step" ? initial.draft.sections[0].blocks[0].assetId : null,
      sourceUrl: "https://example.test/settings", crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 } });
    expect(current.draft.sections[0].blocks[0].type === "step" && current.draft.sections[0].blocks[0].annotations)
      .toEqual(initial.draft.sections[0].blocks[0].type === "step" && initial.draft.sections[0].blocks[0].annotations);
    expect(current.draft.sections[0].blocks[1]).toMatchObject({ type: "text", body: { type: "doc", content: [{ type: "markdown", text: "Original text 😀 changed" }] } });
    expect((await f.fixture.db`SELECT canonical_text FROM document_publications WHERE content_id=${f.contentId}`)[0]).toEqual(publicationBefore);
    expect(Buffer.from(await readMediaFile(f.storage, f.key))).toEqual(f.bytes);
    const [proof] = await f.fixture.db`SELECT count(*)::int AS n FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id
      JOIN mcp_operation_ledger l ON l.operation_id=(a.summary->'changes'->>'operationId')::uuid
      WHERE h.content_id=${f.contentId} AND a.actor_id=${f.owner.userId} AND l.state='committed'`;
    expect(proof.n).toBe(5);
    const beforeReplay = await f.counts();
    await f.restart();
    expect((await f.edit(first!)).result).toEqual(receipt!.result);
    expect(await f.counts()).toEqual(beforeReplay);
    await expect(f.edit({ ...first!, patch: { type: "step", title: "Another edit" } })).rejects.toMatchObject({ status: 409 });

    const noop = await f.input(f.ids.header, { type: "header", title: "Updated heading" });
    expect((await f.edit(noop)).state).toBe("no-op");
    expect(await f.counts()).toEqual({ ...beforeReplay, ledger: beforeReplay.ledger + 1 });
    expect(Buffer.from((await f.state()).state)).toEqual(Buffer.from(current.state));
    const valid = await f.input(f.ids.header, { type: "header", title: "Must not be saved" });
    for (const proposal of [ { ...valid, generation: 2 }, { ...valid, revision: 1 },
      { ...valid, draft_digest: "0".repeat(64) }, { ...valid, target_digest: "0".repeat(64) } ]) {
      await expect(f.edit({ ...proposal, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 409 });
    }
    await expect(f.edit({ ...valid, operation_id: crypto.randomUUID(), patch: { type: "text", body: "Wrong block kind" } })).rejects.toMatchObject({ status: 422 });
    await expect(f.edit({ ...valid, operation_id: crypto.randomUUID(), block_id: f.ids.divider })).rejects.toMatchObject({ status: 409 });
    await expect(f.edit({ ...valid, operation_id: crypto.randomUUID(), patch: { type: "header", title: "No extra field", body: "Forbidden" } } as Input)).rejects.toMatchObject({ status: 422 });
    const denied = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.edit(valid, denied)).rejects.toMatchObject({ status: 404 });
    const other = await f.credential();
    await expect(f.edit(first!, other)).rejects.toMatchObject({ status: 404 });
    expect((await f.state()).draft).toEqual(current.draft);
    const rollbackCounts = await f.counts();
    let finalOwnerChecked = false;
    const failedOwner: Pick<typeof f.rooms, "mutateMcpSavedDraft"> = {
      mutateMcpSavedDraft: (id, generation, signal, commit) => f.rooms.mutateMcpSavedDraft(id, generation, signal,
        (revision, assertOwner) => commit(revision, async () => {
          await assertOwner(); finalOwnerChecked = true;
          throw new ApiError(503, "Injected owner loss after native persistence.");
        })),
    };
    await expect(mcpUpdateDocumentBlock(f.fixture.db, failedOwner, f.bearer, valid, AbortSignal.timeout(10_000)))
      .rejects.toMatchObject({ status: 503 });
    expect(finalOwnerChecked).toBe(true);
    expect(await f.counts()).toEqual(rollbackCounts);
    expect(Buffer.from((await f.state()).state)).toEqual(Buffer.from(current.state));
    const writer = await f.credential({ organizationId: f.organizationId, projects: { mode: "all" },
      tools: ["update_document_block", "get_operation_status"], capabilities: ["draft:write"] });
    expect((await f.edit(valid, writer)).state).toBe("committed");
    const member = await f.fixture.signup("mcp-edit-member");
    await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${f.organizationId},${member.userId},'member')`;
    expect((await f.fixture.request(`/api/projects/${f.projectId}/members`, f.owner.client, { userId: member.userId })).status).toBe(200);
    const memberBearer = await f.credential(defaultConnectionPolicy(f.organizationId), member.client);
    expect((await f.edit(await f.input(f.ids.tip, { type: "tip", body: "A Member may edit this." }), memberBearer)).state).toBe("committed");
    expect((await f.fixture.db`SELECT editor_id::text FROM contents WHERE id=${f.contentId}`)[0].editor_id).toBe(member.userId);
    await f.fixture.db`DELETE FROM project_memberships WHERE project_id=${f.projectId} AND user_id=${member.userId}`;
    await expect(f.edit(await f.input(f.ids.tip, { type: "tip", body: "Denied after membership loss" }), memberBearer)).rejects.toMatchObject({ status: 404 });
  } finally { await f.close(); }
}, 30_000);

async function waitFor(check: () => boolean, label: string) {
  const end = Date.now() + 5_000;
  while (!check()) { if (Date.now() > end) throw new Error(`Timed out: ${label}`); await Bun.sleep(10); }
}

test("MCP edits share the loaded human room and preserve same-account native Undo and queued authority checks", async () => {
  const f = await setup();
  const service = f.rooms;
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
    const stale = await f.input(f.ids.step, { type: "step", title: "Stale overwrite" });
    undo = new ActorDraftUndo(doc);
    const path = { type: "step", id: f.ids.step, field: "title" } as const;
    undo.edit(path, "Human Open settings");
    await waitFor(() => !provider.hasUnsyncedChanges, "human save");
    await expect(f.edit(stale)).rejects.toMatchObject({ status: 409 });
    expect((await f.edit(await f.input(f.ids.step, { type: "step", title: "Human Open settings today" }))).state).toBe("committed");
    await waitFor(() => getDraftLabel(doc, path).toString() === "Human Open settings today", "MCP live fanout");
    undo.undo();
    await waitFor(() => !provider.hasUnsyncedChanges, "human Undo save");
    expect(getDraftLabel(doc, path).toString()).toContain("today");
    expect((await f.state()).draft.sections[0].blocks[0]).toMatchObject({ type: "step", title: getDraftLabel(doc, path).toString() });
    const pending = await f.input(f.ids.header, { type: "header", title: "Revoked while queued" });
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
    release.resolve(); await holding;
    undo?.destroy(); provider.destroy(); websocket.destroy(); doc.destroy(); server.stop(true); await f.close();
  }
}, 30_000);
