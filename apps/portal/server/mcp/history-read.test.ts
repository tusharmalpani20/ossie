import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import type { ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, buildCaptureDraft, createDemoCardScreen, createDocumentText, createId, decodeDraft, editDraftLabel,
  getDemoBody, getDocumentBody, insertDocumentText, type DocumentDraft } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { commitDocumentAnnotations, reviewDocumentAnnotations } from "../document-annotations";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { mcpCreateDemo } from "./demo-create";
import { mcpCreateDocument } from "./document-create";
import { mcpGetHistory, historyReadBinding } from "./history-read";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { privateCitationReadPath, privateCitationUrl, readPrivateCitation } from "./private-citations";
import { createMcpResourceTransport } from "./transport";

type Input = ToolInput<"get_history">;
type HistoryEvent = { id: string; actor: { id: string; name: string }; generation: number; revision: number; createdAt: string; type: string; summary: string };
type HistoryPage = { detail: string; source?: { kind: string; content_id: string; history_id: string }; id?: string;
  event?: HistoryEvent; items?: { source: { kind: string; content_id: string; history_id: string }; event: HistoryEvent }[];
  page?: { source: { kind: string; content_id: string; history_id: string }; nodes: { id: string; parentId?: string; kind: string; markdown?: string; edit_guard?: unknown }[] } | null;
  node?: { id: string; kind: string }; side?: "before" | "after"; node_present?: boolean;
  comparison?: { before: { source: { history_id: string }; event: HistoryEvent } | null; after: { source: { history_id: string }; event: HistoryEvent } };
  nextCursor: string | null };

async function setup() {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_history" });
  let transport: ReturnType<typeof createMcpResourceTransport> | undefined;
  try {
    await fixture.setup(); await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-history-owner"), peer = await fixture.signup("mcp-history-peer");
    const organizationId = await fixture.organization(owner.client, "mcp-history");
    const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "History Project", slug: "history" })).data.project.id as string;
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${organizationId},${peer.userId},'member')`;
    await fixture.request(`/api/projects/${projectId}/members`, owner.client, { userId: peer.userId });
    const browser = (path: string, body?: object, client = owner.client) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const ownerAuth = await readPortalSession(fixture.db, browser("/api/session"));
    const peerAuth = await readPortalSession(fixture.db, browser("/api/session", undefined, peer.client));
    if (!ownerAuth || !peerAuth) throw new Error("Expected both native sessions.");
    const policy: ConnectionPolicy = { organizationId, projects: { mode: "all" }, tools: ["get_history"], capabilities: ["history:read"] };
    const admission = createMcpManagementAdmission(), root = "/api/account/agent-connections";
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission), tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    async function credential(selected: ConnectionPolicy = policy, client = owner.client) {
      const created = await (await manage(browser(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "History only", agentLabel: "Other", policy: selected } }, client)))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(browser(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", label: "History", policyVersion: 1 } }, client)))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const access = await credential(), peerAccess = await credential(policy, peer.client);
    const markdown = "## Retained source\n\n" + "😀".repeat(20_000) + "\n**The end.**";
    const contents: { kind: "document" | "demo"; id: string; nodeId: string; addedNodeId?: string;
      points: { id: string; audit: string; revision: number }[] }[] = [];
    for (const kind of ["document", "demo"] as const) {
      const seed = buildBlankDraft(kind, `History ${kind}`, "Original summary"), nodeId = createId();
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, seed.state);
        if (seed.canonical.kind === "document") createDocumentText(doc, nodeId,
          { sectionId: seed.canonical.sections[0].id, previousBlockId: null, nextBlockId: null }, {});
        else createDemoCardScreen(doc, nodeId, createId(), { cardKind: "finish", title: "Complete",
          body: { type: "doc", content: [{ type: "markdown", text: "Original body" }] },
          action: { title: "Finish", accessibleText: "Finish the guide", style: "primary", destination: { type: "finish" } },
        }, { chapterId: seed.canonical.chapters[0].id, previousScreenId: null, nextScreenId: null }, {});
        if (kind === "document") (getDocumentBody(doc, nodeId).get(0) as Y.XmlElement).insert(0, [new Y.XmlText("Original body")]);
        seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
      } finally { doc.destroy(); }
      const created = await fixture.db.begin(tx => createContent(tx, ownerAuth, { id: projectId, organizationId }, seed, "blank"));
      const id = String(created.content.id);
      const scratch = new Y.Doc(); let addedNodeId: string | undefined;
      try {
        Y.applyUpdate(scratch, seed.state); let vector = Y.encodeStateVector(scratch);
        editDraftLabel(scratch, { type: "draft", field: "summary" }, "Intermediate summary", {});
        await commitCollaborationUpdate(fixture.db, ownerAuth, id, 1, Y.encodeStateAsUpdate(scratch, vector), 1);
        vector = Y.encodeStateVector(scratch);
        const body = kind === "document" ? getDocumentBody(scratch, nodeId) : getDemoBody(scratch, nodeId);
        const text = (body.get(0) as Y.XmlElement).get(0) as Y.XmlText;
        text.delete(0, text.length); text.insert(0, markdown);
        if (kind === "document") addedNodeId = insertDocumentText(scratch,
          { sectionId: (seed.canonical as DocumentDraft).sections[0].id, beforeBlockId: null }, {});
        await commitCollaborationUpdate(fixture.db, peerAuth, id, 1, Y.encodeStateAsUpdate(scratch, vector), 2);
      } finally { scratch.destroy(); }
      const points = await fixture.db`SELECT id::text,audit_event_id::text AS audit,revision FROM content_history WHERE content_id=${id} ORDER BY revision`;
      contents.push({ kind, id, nodeId, addedNodeId, points: [...points] });
    }
    transport = createMcpResourceTransport(fixture.db, fixture.origin, [historyReadBinding(fixture.db, "history-cursor-secret")]);
    const read = async (input: Input, credentialInput = access) => withMcpAuthority(fixture.db, credentialInput,
      (tx, authority) => mcpGetHistory(tx, authority, input, "history-cursor-secret")) as Promise<HistoryPage>;
    async function call(input: Input) {
      const response = await transport!.fetch(new Request(`${fixture.origin}/mcp/connections/${access.connectionId}`, {
        method: "POST", headers: { Authorization: access.authorization, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_history", arguments: input } }),
      }));
      expect(response?.status).toBe(200);
      const text = await response!.text();
      return JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text).result;
    }
    const proof = async () => ({
      drafts: [...await fixture.db`SELECT content_id::text,encoded_state,projection,generation,revision FROM content_drafts WHERE project_id=${projectId} ORDER BY content_id`],
      history: [...await fixture.db`SELECT to_jsonb(h) AS row FROM content_history h WHERE project_id=${projectId} ORDER BY id`],
      audits: [...await fixture.db`SELECT to_jsonb(a) AS row FROM audit_events a WHERE project_id=${projectId} ORDER BY id`],
      links: [...await fixture.db`SELECT id FROM document_links WHERE project_id=${projectId}`,
        ...await fixture.db`SELECT id FROM demo_links WHERE project_id=${projectId}`],
    });
    return { fixture, owner, peer, ownerAuth, organizationId, projectId, policy, access, peerAccess, credential, contents, markdown, read, call, proof,
      async close() { await transport?.close(); await fixture.teardown(); } };
  } catch (error) { await transport?.close(); await fixture.teardown(); throw error; }
}

test("MCP History lists metadata and pages exact Document/Demo snapshots/comparisons with only history access and no writes", async () => {
  const f = await setup();
  try {
    const before = await f.proof();
    for (const content of f.contents) {
      const first = await f.read({ content_id: content.id, limit: 2 });
      expect(first.items?.map(item => item.event.revision)).toEqual([3, 2]);
      expect(first.items?.[0]).toMatchObject({ source: { kind: "history", content_id: content.id, history_id: content.points[2].id },
        event: { actor: { id: f.peer.userId, name: "mcp-history-peer" }, generation: 1, revision: 3, type: "editing" } });
      expect(JSON.stringify(first)).not.toContain(f.markdown.slice(0, 200));
      expect(first.nextCursor).toBeTruthy();
      const last = await f.read({ content_id: content.id, limit: 2, cursor: first.nextCursor! });
      expect(last.items?.map(item => item.event.revision)).toEqual([1]); expect(last.nextCursor).toBeNull();
      const filtered = await f.read({ content_id: content.id, kind: "creation" });
      expect(filtered.items?.map(item => item.event.revision)).toEqual([1]);
      const selected: Input = { content_id: content.id, history_id: content.points[2].id };
      const metadata = (await f.call(selected)).structuredContent as HistoryPage;
      expect(metadata.event).toMatchObject({ id: content.points[2].id, actor: { id: f.peer.userId }, generation: 1, revision: 3 });
      expect(metadata.page).toBeUndefined(); expect(metadata.id).toStartWith("ossie-source-1.");
      expect(JSON.stringify(metadata)).not.toContain("http");
      const nodeMetadata = await f.read({ ...selected, node_id: content.nodeId });
      expect(nodeMetadata.node?.id).toBe(content.nodeId); expect(JSON.stringify(nodeMetadata)).not.toContain("markdown");
      let page = await f.read({ ...selected, detail: "snapshot", node_id: content.nodeId });
      const chunks: string[] = []; let pages = 0;
      for (;;) {
        pages++; expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(48 * 1024);
        expect(page.source).toEqual({ kind: "history", content_id: content.id, history_id: content.points[2].id });
        for (const node of page.page?.nodes ?? []) {
          expect(node.edit_guard).toBeUndefined();
          if (node.id === content.nodeId) { if (node.markdown !== undefined) chunks.push(node.markdown); }
          else { expect(node.parentId).toBe(content.nodeId); expect(node.kind).toBe("cta"); }
        }
        if (!page.nextCursor) break;
        page = await f.read({ ...selected, detail: "snapshot", node_id: content.nodeId, cursor: page.nextCursor });
      }
      expect(pages).toBeGreaterThan(1); expect(chunks.join("")).toBe(f.markdown);
      const comparison = await f.read({ ...selected, detail: "comparison", node_id: content.nodeId });
      expect(comparison).toMatchObject({ side: "before", node_present: true, comparison: {
        before: { source: { history_id: content.points[1].id }, event: { revision: 2 } },
        after: { source: { history_id: content.points[2].id }, event: { revision: 3 } },
      }, page: { source: { history_id: content.points[1].id } } });
      expect(comparison.page?.nodes[0]).toMatchObject({ id: content.nodeId, markdown: "Original body" });
      const afterPage = await f.read({ ...selected, detail: "comparison", node_id: content.nodeId, cursor: comparison.nextCursor! });
      expect(afterPage.side).toBe("after"); expect(afterPage.page?.source.history_id).toBe(content.points[2].id);
      expect((await f.read({ ...selected, detail: "snapshot", node_id: content.nodeId }, f.peerAccess)).page?.source.history_id).toBe(content.points[2].id);
      const created = await f.read({ content_id: content.id, history_id: content.points[0].id, detail: "comparison" });
      expect(created.comparison?.before).toBeNull(); expect(created.side).toBe("after");
      await expect(f.read({ ...selected, detail: "snapshot", node_id: createId() })).rejects.toMatchObject({ status: 404 });
      await expect(f.read({ ...selected, detail: "snapshot", cursor: first.nextCursor! })).rejects.toMatchObject({ status: 422 });
      await expect(f.read({ content_id: content.id, kind: "creation", limit: 2, cursor: first.nextCursor! })).rejects.toMatchObject({ status: 422 });
    }
    const document = f.contents[0];
    const added = await f.read({ content_id: document.id, history_id: document.points[2].id, detail: "comparison", node_id: document.addedNodeId });
    expect(added).toMatchObject({ side: "before", node_present: false, page: null });
    const present = await f.read({ content_id: document.id, history_id: document.points[2].id, detail: "comparison", node_id: document.addedNodeId, cursor: added.nextCursor! });
    expect(present).toMatchObject({ side: "after", node_present: true, page: { nodes: [{ id: document.addedNodeId }] } });
    expect(await f.proof()).toEqual(before);
    // Real populated MCP creation must remain distinguishable from blank and
    // browser-capture provenance in both readable metadata and native search.
    const author = await f.credential({ ...f.policy, tools: ["get_history", "create_draft"], capabilities: ["history:read", "draft:write"] });
    for (const kind of ["document", "demo"] as const) {
      const effect = await withMcpAuthority(f.fixture.db, author, (tx, authority) => kind === "document"
        ? mcpCreateDocument(tx, authority, { operation_id: crypto.randomUUID(), project_id: f.projectId, kind,
          title: "Agent-authored Document", initial_content: { sections: [{ title: "Instructions", blocks: [{ type: "text", body: "A populated guide." }] }] } }, { origin: f.fixture.origin })
        : mcpCreateDemo(tx, authority, { operation_id: crypto.randomUUID(), project_id: f.projectId, kind,
          title: "Agent-authored Demo", initial_content: { chapters: [{ title: "Workflow", screens: [{ type: "finish", title: "Complete", body: "A populated finish.", action: "finish" }] }] } }, { origin: f.fixture.origin }));
      const result = effect.result!;
      const history = await f.read({ content_id: String(result.content_id) });
      expect(history.items?.[0].event.summary).toBe("Created through an agent connection.");
      const portal = await f.fixture.request(`/api/contents/${result.content_id}/history?type=creation&q=agent%20connection`, f.owner.client);
      expect(portal.status).toBe(200); expect(portal.data.total).toBe(1);
      expect(portal.data.items[0].summary).toBe("Created through an agent connection.");
    }
  } finally { await f.close(); }
}, 30_000);

test("MCP History compares a removed Document annotation and preserves an exact native reader citation", async () => {
  const f = await setup();
  const directory = await mkdtemp(join(tmpdir(), "ossie-history-annotation-"));
  try {
    const mark = { id: createId(), type: "box" as const, x: .1, y: .2, width: .3, height: .4, label: "Review this control" };
    const storage = { storageRoot: directory, maxFileBytes: 1024 ** 2 };
    const bytes = await sharp({ create: { width: 80, height: 60, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey();
    await writeMediaFile(storage, key, bytes);
    const [asset] = await f.fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${f.projectId},${f.owner.userId},'history.png','History image',
      'image/png',80,60,${bytes.byteLength},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const seed = buildCaptureDraft("document", "History screenshot", "Exact saved marks", [{
      assetId: asset.id, width: 80, height: 60, instruction: "Open settings", altText: "Settings pane", sourceUrl: null,
      click: { x: .3, y: .4 }, annotations: [mark],
    }]);
    const created = await f.fixture.db.begin(tx => createContent(tx, f.ownerAuth,
      { id: f.projectId, organizationId: f.organizationId }, seed, "capture", [asset.id]));
    if (created.draft.kind !== "document") throw new Error("Expected a Document fixture.");
    const contentId = String(created.content.id), stepId = created.draft.sections[0].blocks[0].id;
    const assertRoomOwner = async () => {};
    const reviewed = await reviewDocumentAnnotations(f.fixture.db, storage, f.ownerAuth, contentId, stepId, 1, assertRoomOwner);
    await commitDocumentAnnotations(f.fixture.db, storage, f.ownerAuth, contentId, crypto.randomUUID(), {
      generation: 1, stepId, assetId: asset.id, annotations: [], altText: "Settings pane", decorative: false,
      baselineDigest: reviewed.baselineDigest,
    }, 1, assertRoomOwner);
    const [later] = await f.fixture.db`SELECT id::text FROM content_history WHERE content_id=${contentId} AND revision=2`;
    const input = { content_id: contentId, history_id: later.id, detail: "comparison" as const, node_id: mark.id, layout: true };
    const before = (await f.call(input)).structuredContent as HistoryPage;
    expect(before).toMatchObject({ side: "before", node_present: true, page: { nodes: [{ id: mark.id, kind: "annotation", parentId: stepId, mark }] } });
    expect(await f.read({ ...input, cursor: before.nextCursor! })).toMatchObject({ side: "after", node_present: false, page: null });
    const source = { kind: "history" as const, content_id: contentId, history_id: created.historyId };
    const selected = { content_id: contentId, history_id: source.history_id, layout: true };
    expect(await f.read({ ...selected, node_id: mark.id })).toMatchObject({ node: { id: mark.id, kind: "annotation", parentId: stepId } });
    const withImage = await f.read({ ...selected, detail: "snapshot", node_id: stepId });
    expect(withImage.page?.nodes[0]).toMatchObject({ id: stepId, image: { width: 80, height: 60, mimeType: "image/png", redacted: false } });
    expect(JSON.stringify(withImage)).not.toContain(asset.id);
    const citation = privateCitationUrl(f.fixture.origin, { projectId: f.projectId, source, nodeId: mark.id });
    citation.pathname = privateCitationReadPath;
    citation.searchParams.set("actor", f.owner.userId);
    const response = await readPrivateCitation(f.fixture.db, new Request(citation, {
      headers: { cookie: f.owner.client.cookie },
    }), f.fixture.origin);
    expect(await response.json()).toMatchObject({ source, nodeId: stepId });
  } finally { await f.close(); await rm(directory, { recursive: true, force: true }); }
}, 30_000);

test("MCP History scopes sources/cursors and validates exact predecessor chronology without blocking independent selected snapshots", async () => {
  const f = await setup();
  try {
    const published = await f.credential({ ...f.policy, capabilities: ["content:read"] });
    const excluded = await f.credential({ ...f.policy, projects: { mode: "selected", projectIds: [] } });
    const another = await f.credential();
    for (const content of f.contents) {
      const other = f.contents.find(candidate => candidate.kind !== content.kind)!;
      const selected: Input = { content_id: content.id, history_id: content.points[2].id, detail: "snapshot", node_id: content.nodeId };
      for (const access of [published, excluded]) await expect(f.read(selected, access)).rejects.toMatchObject({ status: 404 });
      await expect(f.read({ ...selected, history_id: other.points[2].id })).rejects.toMatchObject({ status: 404 });
      const continuation = await f.read({ content_id: content.id, limit: 1 });
      await expect(f.read({ content_id: content.id, limit: 1, cursor: continuation.nextCursor! }, another)).rejects.toMatchObject({ status: 422 });
      await expect(f.read({ content_id: other.id, limit: 1, cursor: continuation.nextCursor! })).rejects.toMatchObject({ status: 422 });
      // Native chronology remains in PostgreSQL; JavaScript ISO strings lose
      // the two predecessor timestamps' sub-millisecond distinction.
      await f.fixture.db`UPDATE content_history SET created_at=CASE revision
        WHEN 1 THEN '2026-01-01T00:00:00.000100Z'::timestamptz WHEN 2 THEN '2026-01-01T00:00:00.000200Z'::timestamptz
        ELSE '2026-01-01T00:00:00.000300Z'::timestamptz END WHERE content_id=${content.id}`;
      const exact = await f.read({ ...selected, detail: "comparison" });
      expect(exact.comparison?.before?.source.history_id).toBe(content.points[1].id);
      const newer = await f.read({ content_id: content.id, limit: 1 });
      const older = await f.read({ content_id: content.id, limit: 1, cursor: newer.nextCursor! });
      expect(older.items?.[0].event.id).toBe(content.points[1].id);
      await f.fixture.db`UPDATE audit_events SET actor_id=${f.peer.userId} WHERE id=${content.points[1].audit}`;
      expect((await f.read(selected)).page?.source.history_id).toBe(content.points[2].id);
      expect((await f.read({ ...selected, detail: "metadata" })).event?.id).toBe(content.points[2].id);
      await expect(f.read({ ...selected, detail: "comparison" })).rejects.toMatchObject({ status: 404 });
      // An invalid current Draft is independent of an exact retained source.
      await f.fixture.db`UPDATE content_drafts SET encoded_state=${Buffer.from([0])} WHERE content_id=${content.id}`;
      expect((await f.read(selected)).page?.source.history_id).toBe(content.points[2].id);
      await f.fixture.db`UPDATE content_history SET encoded_state=${Buffer.from([0])} WHERE id=${content.points[2].id}`;
      await expect(f.read(selected)).rejects.toMatchObject({ status: 404 });
    }
    await f.fixture.db`DELETE FROM project_memberships WHERE project_id=${f.projectId} AND user_id=${f.peer.userId}`;
    await expect(f.read({ content_id: f.contents[0].id }, f.peerAccess)).rejects.toMatchObject({ status: 404 });
    await f.fixture.db`UPDATE mcp_connections SET policy=jsonb_set(policy,'{capabilities}','[]'::jsonb) WHERE id=${f.access.connectionId}`;
    await expect(f.read({ content_id: f.contents[0].id })).rejects.toMatchObject({ status: 404 });
  } finally { await f.close(); }
}, 30_000);
