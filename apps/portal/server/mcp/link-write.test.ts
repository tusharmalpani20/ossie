import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as Y from "yjs";
import type { ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, createDemoCardScreen, createDocumentHeader, createId, decodeDraft, editDraftLabel } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDemoPublication } from "../demo-publications";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { linkReceiptGuards, linkWriteBindings, mcpChangeLink } from "./link-write";
import { migrateMcp } from "./migrate";
import { operationStatusBinding } from "./operation-status";
import { createMcpPersonalTokens } from "./personal-tokens";
import { createMcpResourceTransport } from "./transport";

type Create = ToolInput<"create_link">;
type Revoke = ToolInput<"revoke_link">;
type Result = { operation_id: string; content_id: string; project_id: string; kind: "document" | "demo";
  link_id: string; publication_id: string; public_url: string; operation: { link: { id: string; name: string; slug: string;
    revision: number; revokedAt: string | null; path: { organizationSlug: string; projectSlug: string; linkSlug: string } } } };

async function setup() {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-links-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 };
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_link_write" });
  let transport: ReturnType<typeof createMcpResourceTransport> | undefined;
  try {
    await fixture.setup(); await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-link-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-links");
    const projectId = (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Shared guides", slug: "guides" })).data.project.id as string;
    const policy: ConnectionPolicy = { organizationId, projects: { mode: "all" },
      tools: ["create_link", "revoke_link", "get_operation_status"], capabilities: ["links:write"] };
    const browser = (path: string, body?: object, client = owner.client) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browser("/api/session"));
    if (!auth) throw new Error("Expected an authenticated owner.");
    const admission = createMcpManagementAdmission(), root = "/api/account/agent-connections";
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    async function credential(selected: ConnectionPolicy = policy, client = owner.client) {
      const created = await (await manage(browser(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "Links only", agentLabel: "Other", policy: selected } }, client)))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(browser(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", label: "Sharing", policyVersion: 1 } }, client)))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const access = await credential();
    // An issued OAuth-family fixture exercises the real delegated verifier and
    // native command; provider browser/code exchange is covered by its own suite.
    async function oauthCredential() {
      const encoded = JSON.stringify(policy);
      const [connection] = await fixture.db`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
        VALUES (${owner.userId},${organizationId},'OAuth Links','Other',${encoded}::text::jsonb) RETURNING id::text`;
      const [authorization] = await fixture.db`INSERT INTO mcp_authorizations(connection_id,owner_id,kind,resource,oauth_client_id,
        oauth_family_id,issued_policy,remaining_policy,issued_policy_version,expires_at)
        VALUES (${connection.id},${owner.userId},'oauth',${mcpConnectionResource(fixture.origin, connection.id)},'native-link-test',
          ${crypto.randomUUID()},${encoded}::text::jsonb,${encoded}::text::jsonb,1,clock_timestamp()+interval '15 minutes') RETURNING id::text`;
      const token = randomBytes(32).toString("base64url");
      await fixture.db`INSERT INTO mcp_access_credentials(authorization_id,connection_id,owner_id,kind,credential_digest,expires_at)
        VALUES (${authorization.id},${connection.id},${owner.userId},'oauth',${createHash("sha256").update(token).digest("hex")},clock_timestamp()+interval '15 minutes')`;
      return { origin: fixture.origin, connectionId: connection.id as string, authorization: `Bearer ${token}` };
    }
    const oauth = await oauthCredential();
    const contents: { kind: "document" | "demo"; id: string; publicationId: string; latestId: string }[] = [];
    for (const kind of ["document", "demo"] as const) {
      const seed = buildBlankDraft(kind, `Original ${kind}`, "Original immutable instructions");
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, seed.state);
        if (seed.canonical.kind === "document") createDocumentHeader(doc, createId(), "Read this instruction",
          { sectionId: seed.canonical.sections[0].id, previousBlockId: null, nextBlockId: null }, {});
        else createDemoCardScreen(doc, createId(), createId(), { cardKind: "finish", title: "Complete",
          body: { type: "doc", content: [{ type: "markdown", text: "The original finish." }] },
          action: { title: "Finish", accessibleText: "Finish the guide", destination: { type: "finish" }, style: "primary" },
        }, { chapterId: seed.canonical.chapters[0].id, previousScreenId: null, nextScreenId: null }, {});
        seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
      } finally { doc.destroy(); }
      const saved = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, "blank"));
      const id = String(saved.content.id);
      const publish = kind === "document" ? createDocumentPublication : createDemoPublication;
      const first = await publish(fixture.db, storage, auth, id, crypto.randomUUID(),
        { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(saved.draft)) });
      const newer = new Y.Doc();
      let updated;
      try {
        Y.applyUpdate(newer, seed.state); const vector = Y.encodeStateVector(newer);
        editDraftLabel(newer, { type: "draft", field: "title" }, `Latest ${kind}`, {});
        updated = await commitCollaborationUpdate(fixture.db, auth, id, 1, Y.encodeStateAsUpdate(newer, vector), 1);
      } finally { newer.destroy(); }
      const latest = await publish(fixture.db, storage, auth, id, crypto.randomUUID(),
        { generation: 1, revision: 2, draftDigest: extensionDigest(JSON.stringify(updated.draft)) });
      contents.push({ kind, id, publicationId: first.operation.publication.id, latestId: latest.operation.publication.id });
    }
    const start = () => { transport = createMcpResourceTransport(fixture.db, fixture.origin,
      [...linkWriteBindings(fixture.db), operationStatusBinding(fixture.db, linkReceiptGuards)]); };
    start();
    async function call(name: string, args: object, credentialInput = access) {
      const response = await transport!.fetch(new Request(`${fixture.origin}/mcp/connections/${credentialInput.connectionId}`, {
        method: "POST", headers: { Authorization: credentialInput.authorization, "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }));
      expect(response?.status).toBe(200);
      const text = await response!.text();
      return JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text).result;
    }
    const change = (tool: "create_link" | "revoke_link", input: Create | Revoke, credentialInput = access) =>
      mcpChangeLink(fixture.db, credentialInput, tool, input, AbortSignal.timeout(10_000));
    const proposal = (content = contents[0], slug = `shared-${content.kind}`): Create => ({ operation_id: crypto.randomUUID(),
      content_id: content.id, publication_id: content.publicationId, name: `Private ${content.kind} label`, slug });
    const publicRead = (result: Result) => {
      const path = result.operation.link.path;
      return fixture.request(`/api/public/links/${path.organizationSlug}/${path.projectSlug}/${path.linkSlug}`);
    };
    const savedDrafts = () => fixture.db`SELECT content_id::text,generation,revision,encoded_state,projection FROM content_drafts WHERE project_id=${projectId} ORDER BY content_id`;
    const counts = async () => ({
      links: (await fixture.db`SELECT id FROM document_links WHERE project_id=${projectId}`).length + (await fixture.db`SELECT id FROM demo_links WHERE project_id=${projectId}`).length,
      native: (await fixture.db`SELECT id FROM document_link_operations WHERE project_id=${projectId}`).length + (await fixture.db`SELECT id FROM demo_link_operations WHERE project_id=${projectId}`).length,
      ledger: (await fixture.db`SELECT operation_id FROM mcp_operation_ledger WHERE tool IN ('create_link','revoke_link')`).length,
      paths: (await fixture.db`SELECT link_slug FROM public_document_paths`).length,
      audits: (await fixture.db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation IN
        ('content.document.link_created','content.document.link_revoked','content.demo.link_created','content.demo.link_revoked')`).length,
    });
    return { fixture, owner, auth, organizationId, projectId, policy, access, oauth, credential, contents, call, change, proposal, publicRead, savedDrafts, counts,
      async restart() { await transport!.close(); start(); },
      async close() { await transport?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); } };
  } catch (error) { await transport?.close(); await fixture.teardown(); await rm(directory, { recursive: true, force: true }); throw error; }
}

test("MCP Links use exact Publications through SDK/PAT/OAuth, recover native receipts and stop actual anonymous access after revoke/expiry", async () => {
  const f = await setup();
  try {
    const before = await f.savedDrafts();
    const created: { proposal: Create; result: Result; access: typeof f.access }[] = [];
    for (const content of f.contents) {
      if (content.kind === "demo") {
        const admin = await f.fixture.signup("remaining-link-admin");
        await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${f.organizationId},${admin.userId},'admin')`;
        await f.fixture.db`UPDATE organization_memberships SET role='member' WHERE organization_id=${f.organizationId} AND user_id=${f.owner.userId}`;
      }
      const access = content.kind === "document" ? f.access : f.oauth;
      const proposal = f.proposal(content), response = await f.call("create_link", proposal, access);
      expect(response.isError).toBeUndefined();
      const effect = response.structuredContent, result = effect.result as Result;
      expect(effect.state).toBe("committed"); expect(result.publication_id).toBe(content.publicationId);
      expect(result.publication_id).not.toBe(content.latestId);
      const publicResponse = await f.publicRead(result);
      expect(publicResponse.status).toBe(200);
      expect(publicResponse.data).toMatchObject({ kind: content.kind, draft: { title: `Original ${content.kind}` } });
      expect(JSON.stringify(publicResponse.data)).not.toContain(proposal.name);
      expect((await f.call("get_operation_status", { proposal: { tool: "create_link", arguments: proposal } }, access)).structuredContent).toEqual(effect);
      expect((await f.call("create_link", proposal, access)).structuredContent).toEqual(effect);
      created.push({ proposal, result, access });
    }
    expect(await f.counts()).toEqual({ links: 2, native: 2, ledger: 2, paths: 2, audits: 2 });
    expect(await f.savedDrafts()).toEqual(before);
    expect((await f.fixture.db`SELECT authorization_kind FROM mcp_operation_ledger WHERE tool='create_link' ORDER BY authorization_kind`)
      .map((row: { authorization_kind: string }) => row.authorization_kind)).toEqual(["oauth", "pat"]);
    await f.restart();
    for (const entry of created) {
      const { result, access } = entry;
      await expect(f.change("revoke_link", { operation_id: crypto.randomUUID(), content_id: result.content_id, link_id: result.link_id, revision: 0 }, access)).rejects.toMatchObject({ status: 422 });
      const revoke: Revoke = { operation_id: crypto.randomUUID(), content_id: result.content_id, link_id: result.link_id, revision: 1 };
      const effect = (await f.call("revoke_link", revoke, access)).structuredContent;
      expect(effect.state).toBe("committed");
      expect(effect.result.operation.link).toMatchObject({ id: result.link_id, revision: 2, revokedAt: expect.any(String) });
      expect((await f.publicRead(result)).status).toBe(404);
      expect((await f.call("get_operation_status", { proposal: { tool: "revoke_link", arguments: revoke } }, access)).structuredContent).toEqual(effect);
      expect((await f.call("revoke_link", revoke, access)).structuredContent).toEqual(effect);
      expect((await f.call("create_link", entry.proposal, access)).structuredContent.result).toEqual(result);
      await expect(f.change("create_link", { ...entry.proposal, operation_id: crypto.randomUUID() }, access)).rejects.toMatchObject({ status: 409 });
    }
    expect(await f.counts()).toEqual({ links: 2, native: 4, ledger: 4, paths: 2, audits: 4 });
    expect(await f.savedDrafts()).toEqual(before);
    for (const content of f.contents) {
      const expiresAt = new Date(Date.now() + 2_000).toISOString();
      const expiry = await f.change("create_link", { ...f.proposal(content, `expiring-${content.kind}`), expires_at: expiresAt });
      const result = expiry.result as Result;
      expect((await f.publicRead(result)).status).toBe(200);
      await Bun.sleep(Math.max(0, new Date(expiresAt).getTime() - Date.now() + 30));
      expect((await f.publicRead(result)).status).toBe(404);
    }
    const another = await f.credential();
    expect((await f.call("get_operation_status", { proposal: { tool: "create_link", arguments: created[0].proposal } }, another)).isError).toBe(true);
    const original = created[0].result;
    await f.fixture.db`UPDATE mcp_operation_ledger SET result=jsonb_set(result,'{public_url}',to_jsonb('https://unrelated.example/'::text))
      WHERE operation_id=${original.operation_id}::uuid`;
    const corrupt = await f.call("get_operation_status", { proposal: { tool: "create_link", arguments: created[0].proposal } });
    expect(corrupt.isError).toBe(true); expect(JSON.stringify(corrupt)).not.toContain("https://unrelated.example/");
  } finally { await f.close(); }
}, 30_000);

test("MCP Link role/source/path/revision failures and final ledger faults roll back both native families atomically", async () => {
  const f = await setup();
  try {
    const member = await f.fixture.signup("mcp-link-member");
    await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${f.organizationId},${member.userId},'member')`;
    await f.fixture.request(`/api/projects/${f.projectId}/members`, f.owner.client, { userId: member.userId });
    const memberAccess = await f.credential(f.policy, member.client);
    const noTool = await f.credential({ ...f.policy, tools: ["get_operation_status"] });
    const noProject = await f.credential({ ...f.policy, projects: { mode: "selected", projectIds: [] } });
    const before = await f.savedDrafts();
    for (const content of f.contents) {
      const proposal = f.proposal(content);
      for (const access of [memberAccess, noTool, noProject]) await expect(f.change("create_link", proposal, access)).rejects.toMatchObject({ status: 404 });
      await expect(f.change("create_link", { ...proposal, publication_id: f.contents.find(other => other.kind !== content.kind)!.publicationId })).rejects.toMatchObject({ status: 404 });
      await expect(f.change("create_link", { ...proposal, expires_at: "2020-01-01T00:00:00.000Z" })).rejects.toMatchObject({ status: 422 });
      await expect(f.change("create_link", { ...proposal, slug: "x".repeat(64) })).rejects.toMatchObject({ status: 422 });
    }
    const zero = { links: 0, native: 0, ledger: 0, paths: 0, audits: 0 };
    expect(await f.counts()).toEqual(zero);
    const [projectBefore] = await f.fixture.db`SELECT revision,updated_at FROM projects WHERE id=${f.projectId}`;
    const installFault = () => f.fixture.db.unsafe(`CREATE FUNCTION reject_mcp_link_commit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'Injected MCP Link ledger failure'; END $$;
      CREATE TRIGGER reject_mcp_link_commit BEFORE UPDATE ON mcp_operation_ledger FOR EACH ROW
      WHEN (NEW.tool IN ('create_link','revoke_link') AND NEW.state='committed') EXECUTE FUNCTION reject_mcp_link_commit()`);
    const removeFault = () => f.fixture.db.unsafe("DROP TRIGGER reject_mcp_link_commit ON mcp_operation_ledger; DROP FUNCTION reject_mcp_link_commit()");
    await installFault();
    for (const content of f.contents) await expect(f.change("create_link", f.proposal(content))).rejects.toThrow("Injected MCP Link ledger failure");
    await removeFault();
    expect(await f.counts()).toEqual(zero);
    expect((await f.fixture.db`SELECT revision,updated_at FROM projects WHERE id=${f.projectId}`)[0]).toEqual(projectBefore);
    const results: Result[] = [];
    for (const content of f.contents) results.push((await f.change("create_link", f.proposal(content))).result as Result);
    await expect(f.change("create_link", f.proposal(f.contents[1], results[0].operation.link.slug))).rejects.toMatchObject({ status: 409 });
    const sealed = await f.counts();
    await installFault();
    for (const result of results) await expect(f.change("revoke_link", { operation_id: crypto.randomUUID(), content_id: result.content_id,
      link_id: result.link_id, revision: 1 })).rejects.toThrow("Injected MCP Link ledger failure");
    await removeFault();
    expect(await f.counts()).toEqual(sealed);
    for (const result of results) expect((await f.publicRead(result)).status).toBe(200);
    expect(await f.savedDrafts()).toEqual(before);
    await f.fixture.db`UPDATE mcp_connections SET policy=jsonb_set(policy,'{capabilities}','[]'::jsonb) WHERE id=${f.access.connectionId}`;
    const status = await f.call("get_operation_status", { operation_id: results[0].operation_id,
      proposal_digest: (await f.fixture.db`SELECT proposal_digest FROM mcp_operation_ledger WHERE operation_id=${results[0].operation_id}::uuid`)[0].proposal_digest,
      target: { tool: "create_link", content_id: results[0].content_id } });
    expect(status.isError).toBe(true); expect(JSON.stringify(status)).not.toContain(results[0].public_url);
  } finally { await f.close(); }
}, 30_000);
