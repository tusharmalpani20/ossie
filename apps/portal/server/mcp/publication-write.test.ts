import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import type { ToolInput } from "@ossie/mcp/contracts";
import { buildBlankDraft, buildCaptureDraft, decodeDraft, editDraftLabel, type DraftKind } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { changeDemoLink } from "../demo-links";
import { changeDocumentLink } from "../document-links";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, readMediaFile, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { migrateMcp } from "./migrate";
import { operationStatusBinding } from "./operation-status";
import { createMcpPersonalTokens } from "./personal-tokens";
import { publicationValidationBinding } from "./publication-review";
import { mcpPublishContent, publicationReceiptGuard, publicationWriteBinding } from "./publication-write";
import { createMcpResourceTransport } from "./transport";

type Input = ToolInput<"publish_content">;
async function setup() {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-publication-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_publication_write" });
  let rooms: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  let transport: ReturnType<typeof createMcpResourceTransport> | undefined;
  try {
    await fixture.setup(); await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-publisher");
    const organizationId = await fixture.organization(owner.client, "mcp-publish");
    const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Published guides", slug: "published" })).data.project.id as string;
    const browser = (path: string, body?: object, client = owner.client) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browser("/api/session"));
    if (!auth) throw new Error("Expected an authenticated publisher.");
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const root = "/api/account/agent-connections";
    async function credential(policy: ConnectionPolicy = defaultConnectionPolicy(organizationId), client = owner.client) {
      const created = await (await manage(browser(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "Publisher", agentLabel: "Other", policy } }, client)))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(browser(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", policyVersion: 1, label: "Publisher" } }, client)))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const access = await credential();
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey(); await writeMediaFile(storage, key, bytes);
    const [asset] = await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${projectId},${owner.userId},'original.png','Protected original',
      'image/png',9,7,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    async function create(kind: DraftKind, blank = false) {
      const seed = blank ? buildBlankDraft(kind, "Empty guide", "") : buildCaptureDraft(kind, "Exact guide", "Saved summary", [{
        assetId: asset.id, width: 9, height: 7, instruction: "Finish this flow", altText: "The finish button",
        sourceUrl: null, click: { x: 0.5, y: 0.5 },
      }]);
      return fixture.db.begin(tx => createContent(tx, auth!, { id: projectId, organizationId }, seed, blank ? "blank" : "capture", blank ? [] : [asset.id]));
    }
    const contents = await Promise.all([create("document"), create("demo")]);
    async function start() {
      rooms = await createCollaboration(fixture.db, fixture.origin, storage);
      transport = createMcpResourceTransport(fixture.db, fixture.origin, [publicationValidationBinding(fixture.db, storage),
        publicationWriteBinding(fixture.db, rooms, storage), operationStatusBinding(fixture.db, { publish_content: publicationReceiptGuard })]);
    }
    await start();
    const savedDrafts = () => fixture.db`SELECT content_id::text,generation,revision,encoded_state,projection FROM content_drafts
      WHERE project_id=${projectId} ORDER BY content_id`;
    async function source(contentId: string): Promise<Input["source"]> {
      const [row] = await fixture.db`SELECT generation,revision,encoded_state FROM content_drafts WHERE content_id=${contentId}`;
      return { kind: "draft", content_id: contentId, generation: row.generation, revision: row.revision,
        draft_digest: extensionDigest(JSON.stringify(decodeDraft(new Uint8Array(row.encoded_state)))) };
    }
    const publish = (input: Input, credentialInput = access, signal = AbortSignal.timeout(10_000)) =>
      mcpPublishContent(fixture.db, rooms!, credentialInput, input, storage, signal);
    async function rpc(method: string, params: object, credentialInput = access) {
      const response = await transport!.fetch(new Request(`${fixture.origin}/mcp/connections/${credentialInput.connectionId}`, {
        method: "POST", headers: { Authorization: credentialInput.authorization, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }));
      expect(response?.status).toBe(200);
      const text = await response!.text();
      return JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text).result;
    }
    const call = (name: string, args: object, credentialInput = access) =>
      rpc("tools/call", { name, arguments: args }, credentialInput);
    async function counts() {
      return {
        publications: (await fixture.db`SELECT id FROM document_publications WHERE project_id=${projectId}`).length +
          (await fixture.db`SELECT id FROM demo_publications WHERE project_id=${projectId}`).length,
        native: (await fixture.db`SELECT operation_id FROM document_publication_operations WHERE project_id=${projectId}`).length +
          (await fixture.db`SELECT operation_id FROM demo_publication_operations WHERE project_id=${projectId}`).length,
        ledger: (await fixture.db`SELECT operation_id FROM mcp_operation_ledger WHERE tool='publish_content'`).length,
        audit: (await fixture.db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation IN ('content.document.published','content.demo.published')`).length,
        claims: (await fixture.db`SELECT reference_id FROM media_references WHERE project_id=${projectId} AND reference_kind='publication'`).length,
      };
    }
    return { fixture, owner, auth, access, credential, storage, bytes, key, projectId, organizationId, contents, create, source,
      publish, call, rpc, savedDrafts, counts, get rooms() { return rooms!; },
      async restart() { await transport!.close(); await rooms!.close(); await start(); },
      async close() { await transport?.close(); await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); } };
  } catch (error) {
    await transport?.close(); await rooms?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); throw error;
  }
}

test("MCP publishes both exact native kinds through the SDK, seals both receipts and recovers immutable outcomes after edits/restart", async () => {
  const f = await setup();
  try {
    const before = await f.savedDrafts();
    const proposals: Input[] = [];
    const results: Record<string, unknown>[] = [];
    for (const created of f.contents) {
      const contentId = String(created.content.id);
      const review = await f.call("validate_publication", { content_id: contentId });
      expect(review.structuredContent.ready).toBe(true);
      const proposal: Input = { operation_id: crypto.randomUUID(), source: review.structuredContent.source };
      proposals.push(proposal);
      const effect = (await f.call("publish_content", proposal)).structuredContent;
      expect(effect.state).toBe("committed");
      expect(effect.result.draft_source).toEqual(proposal.source);
      results.push(effect.result);
      expect((await f.call("get_operation_status", { proposal: { tool: "publish_content", arguments: proposal } })).structuredContent).toEqual(effect);
    }
    expect(await f.counts()).toEqual({ publications: 2, native: 2, ledger: 2, audit: 2, claims: 2 });
    expect(await f.savedDrafts()).toEqual(before);
    expect((await f.fixture.db`SELECT id FROM content_history WHERE project_id=${f.projectId}`).length).toBe(2);
    expect((await f.fixture.db`SELECT id FROM document_links WHERE project_id=${f.projectId}`).length).toBe(0);
    expect((await f.fixture.db`SELECT id FROM demo_links WHERE project_id=${f.projectId}`).length).toBe(0);
    const doc = results.find(result => result.kind === "document")!, demo = results.find(result => result.kind === "demo")!;
    await changeDocumentLink(f.fixture.db, f.auth, String(doc.content_id), crypto.randomUUID(), "create",
      { publicationId: doc.publication_id, name: "Existing Document link", slug: "existing-document", expiresAt: null });
    await changeDemoLink(f.fixture.db, f.auth, String(demo.content_id), crypto.randomUUID(), "create",
      { publicationId: demo.publication_id, name: "Existing Demo link", slug: "existing-demo", expiresAt: null });
    const links = { document: await f.fixture.db`SELECT * FROM document_links WHERE project_id=${f.projectId}`,
      demo: await f.fixture.db`SELECT * FROM demo_links WHERE project_id=${f.projectId}` };
    const publications = { document: await f.fixture.db`SELECT * FROM document_publications WHERE project_id=${f.projectId}`,
      demo: await f.fixture.db`SELECT * FROM demo_publications WHERE project_id=${f.projectId}` };
    for (const created of f.contents) {
      const id = String(created.content.id), native = new Y.Doc();
      try {
        const [stored] = await f.fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${id}`;
        Y.applyUpdate(native, new Uint8Array(stored.encoded_state));
        const vector = Y.encodeStateVector(native);
        editDraftLabel(native, { type: "draft", field: "summary" }, "A newer human summary", {});
        await commitCollaborationUpdate(f.fixture.db, f.auth, id, 1, Y.encodeStateAsUpdate(native, vector), 1);
      } finally { native.destroy(); }
    }
    await f.restart();
    for (const [index, proposal] of proposals.entries()) {
      expect((await f.publish(proposal)).result).toEqual(results[index]);
      await expect(f.publish({ ...proposal, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 409 });
      const current = await f.source(proposal.source.content_id);
      expect((await f.publish({ operation_id: crypto.randomUUID(), source: current })).state).toBe("committed");
    }
    expect(await f.counts()).toEqual({ publications: 4, native: 4, ledger: 4, audit: 4, claims: 4 });
    expect(await f.fixture.db`SELECT * FROM document_links WHERE project_id=${f.projectId}`).toEqual(links.document);
    expect(await f.fixture.db`SELECT * FROM demo_links WHERE project_id=${f.projectId}`).toEqual(links.demo);
    expect((await f.fixture.db`SELECT * FROM document_publications WHERE id=${doc.publication_id}`)[0]).toEqual(publications.document[0]);
    expect((await f.fixture.db`SELECT * FROM demo_publications WHERE id=${demo.publication_id}`)[0]).toEqual(publications.demo[0]);
    expect(await readMediaFile(f.storage, f.key)).toEqual(f.bytes);
    // SQL independently binds native and MCP receipts to their one immutable Publication.
    for (const row of await f.fixture.db`SELECT result FROM mcp_operation_ledger WHERE tool='publish_content'`) {
      const result = row.result;
      const [proof] = result.kind === "document"
        ? await f.fixture.db`SELECT p.publisher_id::text,o.publication_id::text,a.operation FROM document_publications p
            JOIN document_publication_operations o ON o.publication_id=p.id JOIN audit_events a ON a.id=p.audit_event_id
            WHERE o.operation_id=${result.operation_id}::uuid AND p.id=${result.publication_id}`
        : await f.fixture.db`SELECT p.publisher_id::text,o.publication_id::text,a.operation FROM demo_publications p
            JOIN demo_publication_operations o ON o.publication_id=p.id JOIN audit_events a ON a.id=p.audit_event_id
            WHERE o.operation_id=${result.operation_id}::uuid AND p.id=${result.publication_id}`;
      expect(proof).toEqual({ publisher_id: f.owner.userId, publication_id: result.publication_id, operation: `content.${result.kind}.published` });
    }
    const another = await f.credential();
    expect((await f.call("get_operation_status", { proposal: { tool: "publish_content", arguments: proposals[0] } }, another)).isError).toBe(true);
    await f.fixture.db`UPDATE mcp_connections SET policy=jsonb_set(policy,'{capabilities}','[]'::jsonb) WHERE id=${f.access.connectionId}`;
    expect((await f.call("get_operation_status", { proposal: { tool: "publish_content", arguments: proposals[0] } })).isError).toBe(true);
  } finally { await f.close(); }
}, 30_000);

test("a Project Admin can publish both kinds and manage links until demotion", async () => {
  const f = await setup();
  try {
    const { client, userId } = await f.fixture.signup("mcp-project-admin");
    await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role)
      VALUES (${f.organizationId},${userId},'member')`;
    await f.fixture.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role)
      VALUES (${f.projectId},${f.organizationId},${userId},'admin')`;
    const access = await f.credential(defaultConnectionPolicy(f.organizationId), client);
    const listed = async () => (await f.rpc("tools/list", {}, access)).tools.map((t: { name: string }) => t.name);
    expect(await listed()).toContain("publish_content");
    const project = `/api/projects/${f.projectId}`;
    const directory = `${project}/shared-links?q=&kind=all&status=all&sort=newest&page=1&pageSize=25`;
    const targets = `${project}/link-targets?kind=all&q=&page=1`;
    for (const { content } of f.contents) {
      const id = String(content.id), path = `/api/contents/${id}`;
      expect((await f.fixture.request(`${path}/publication-review`, client)).data.canPublish).toBe(true);
      const source = await f.source(id);
      const result = await f.call("publish_content", { operation_id: crypto.randomUUID(), source }, access);
      expect(result.structuredContent.state).toBe("committed");
      const publicationId = result.structuredContent.result.publication_id;
      const created = await f.fixture.request(`${path}/link-operations/${crypto.randomUUID()}`, client,
        { publicationId, name: "Project Admin link", slug: `guide-${content.kind}`, expiresAt: null });
      expect(created.status).toBe(200);
      expect((await f.fixture.request(`${path}/links`, client)).data.canManage).toBe(true);
      const link = created.data.operation.link;
      expect((await f.fixture.request(`${path}/link-revoke-operations/${crypto.randomUUID()}`, client,
        { linkId: link.id, revision: link.revision })).status).toBe(200);
    }
    for (const route of [directory, targets]) expect((await f.fixture.request(route, client)).data.canManage).toBe(true);
    await f.fixture.db`UPDATE project_memberships SET role='member' WHERE project_id=${f.projectId} AND user_id=${userId}`;
    expect(await listed()).not.toContain("publish_content");
    for (const route of [directory, targets]) expect((await f.fixture.request(route, client)).data.canManage).toBe(false);
    for (const { content } of f.contents) {
      const source = await f.source(String(content.id));
      await expect(f.publish({ operation_id: crypto.randomUUID(), source }, access)).rejects.toMatchObject({ status: 404 });
    }
  } finally { await f.close(); }
}, 30_000);

test("native MCP publishing rejects stale, role/scope, missing originals and invalid guides; ledger failure rolls every effect back", async () => {
  const f = await setup();
  const release = Promise.withResolvers<void>();
  let holding: Promise<unknown> | undefined;
  try {
    const member = await f.fixture.signup("mcp-publisher-member");
    await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${f.organizationId},${member.userId},'member')`;
    await f.fixture.request(`/api/projects/${f.projectId}/members`, f.owner.client, { userId: member.userId });
    const memberAccess = await f.credential(defaultConnectionPolicy(f.organizationId), member.client);
    const noPublish = await f.credential({ ...defaultConnectionPolicy(f.organizationId), tools: ["validate_publication", "get_operation_status"] });
    const noProject = await f.credential({ ...defaultConnectionPolicy(f.organizationId), projects: { mode: "selected", projectIds: [] } });
    const before = await f.savedDrafts();
    const proposals: Input[] = [];
    for (const created of f.contents) {
      const source = await f.source(String(created.content.id));
      const proposal = { operation_id: crypto.randomUUID(), source }; proposals.push(proposal);
      for (const access of [memberAccess, noPublish, noProject]) await expect(f.publish(proposal, access)).rejects.toMatchObject({ status: 404 });
      await expect(f.publish({ operation_id: crypto.randomUUID(), source: { ...source, revision: 0 } })).rejects.toMatchObject({ status: 422 });
      for (const stale of [{ ...source, generation: 2 }, { ...source, revision: 2 }, { ...source, draft_digest: "0".repeat(64) }]) {
        await expect(f.publish({ operation_id: crypto.randomUUID(), source: stale })).rejects.toMatchObject({ status: 409 });
      }
    }
    await rename(join(f.storage.storageRoot, f.key), join(f.storage.storageRoot, `${f.key}.held`));
    try { for (const proposal of proposals) await expect(f.publish(proposal)).rejects.toMatchObject({ status: 422 }); }
    finally { await rename(join(f.storage.storageRoot, `${f.key}.held`), join(f.storage.storageRoot, f.key)); }
    expect(await f.savedDrafts()).toEqual(before);
    expect(await f.counts()).toEqual({ publications: 0, native: 0, ledger: 0, audit: 0, claims: 0 });
    const [projectBefore] = await f.fixture.db`SELECT revision,updated_at FROM projects WHERE id=${f.projectId}`;
    await f.fixture.db.unsafe(`CREATE FUNCTION reject_mcp_publication_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Injected MCP publication ledger failure'; END $$;
      CREATE TRIGGER reject_mcp_publication_commit BEFORE UPDATE ON mcp_operation_ledger
      FOR EACH ROW WHEN (NEW.tool='publish_content' AND NEW.state='committed') EXECUTE FUNCTION reject_mcp_publication_commit()`);
    for (const proposal of proposals) await expect(f.publish(proposal)).rejects.toThrow("Injected MCP publication ledger failure");
    await f.fixture.db.unsafe("DROP TRIGGER reject_mcp_publication_commit ON mcp_operation_ledger; DROP FUNCTION reject_mcp_publication_commit()");
    expect(await f.counts()).toEqual({ publications: 0, native: 0, ledger: 0, audit: 0, claims: 0 });
    expect((await f.fixture.db`SELECT revision,updated_at FROM projects WHERE id=${f.projectId}`)[0]).toEqual(projectBefore);
    expect(await f.savedDrafts()).toEqual(before);
    for (const kind of ["document", "demo"] as const) {
      const blank = await f.create(kind, true);
      await expect(f.publish({ operation_id: crypto.randomUUID(), source: await f.source(String(blank.content.id)) })).rejects.toMatchObject({ status: 422 });
    }
    const entered = Promise.withResolvers<void>();
    const source = proposals[0].source;
    holding = f.rooms.mutateMcpSavedDraft(source.content_id, source.generation, AbortSignal.timeout(10_000), async () => {
      entered.resolve(); await release.promise; return { content: { revision: 1 }, update: null };
    });
    await entered.promise;
    const pending = f.publish(proposals[0]).then(result => ({ result }), error => ({ error }));
    await f.fixture.db`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE connection_id=${f.access.connectionId}`;
    release.resolve(); await holding;
    expect(await pending).toMatchObject({ error: { status: 401 } });
    expect(await f.counts()).toEqual({ publications: 0, native: 0, ledger: 0, audit: 0, claims: 0 });
  } finally { release.resolve(); await holding; await f.close(); }
}, 30_000);
