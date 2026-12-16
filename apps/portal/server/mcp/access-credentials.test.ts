import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { bindTool } from "@ossie/mcp/server";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createHttpFixture } from "../http-test-fixture";
import { mcpConnectionResource, withMcpAuthority } from "./access-credentials";
import { mcpProjectAccess } from "./authority";
import { migrateMcp } from "./migrate";
import { mcpConnectionInfo, mcpListProjects } from "./project-directory";
import { directoryToolBindings } from "./directory-tools";
import { createMcpResourceTransport, type McpResourceRequest } from "./transport";

test("locked MCP credentials use exact resource, fresh Project roles and separate credential kinds", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_authority" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-authority-owner");
    const member = await fixture.signup("mcp-authority-member");
    const organization = await fixture.organization(owner.client, "mcp-authority");
    const project = await fixture.request(`/api/organizations/${organization}/projects`, owner.client, {
      name: "Guide project", slug: "guide-project",
    });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id as string;
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${organization},${member.userId},'member')`;
    await fixture.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role) VALUES (${projectId},${organization},${member.userId},'member')`;
    const policy = JSON.stringify(defaultConnectionPolicy(organization));

    async function issue(ownerId: string, kind: "oauth" | "pat", origin = fixture.origin) {
      const [connection] = await fixture.db`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
        VALUES (${ownerId},${organization},'Test','Test',${policy}::text::jsonb) RETURNING id::text`;
      const resource = mcpConnectionResource(origin, connection.id);
      const [grant] = await fixture.db`INSERT INTO mcp_authorizations
        (connection_id,owner_id,kind,resource,oauth_client_id,oauth_family_id,issued_policy,
         remaining_policy,issued_policy_version,expires_at)
        VALUES (${connection.id},${ownerId},${kind},${resource},${kind === "oauth" ? "fixture-client" : null},
          ${kind === "oauth" ? crypto.randomUUID() : null},${policy}::text::jsonb,${policy}::text::jsonb,1,clock_timestamp()+interval '15 minutes')
        RETURNING id::text`;
      const token = randomBytes(32).toString("base64url");
      const digest = createHash("sha256").update(token).digest("hex");
      await fixture.db`INSERT INTO mcp_access_credentials(authorization_id,connection_id,owner_id,kind,credential_digest,expires_at)
        VALUES (${grant.id},${connection.id},${ownerId},${kind},${digest},clock_timestamp()+interval '15 minutes')`;
      return { origin, connectionId: connection.id as string, authorization: `Bearer ${token}`, grantId: grant.id as string };
    }
    const pat = await issue(member.userId, "pat");
    const oauth = await issue(owner.userId, "oauth");
    expect(await withMcpAuthority(fixture.db, pat, async (tx, principal) => {
      expect(principal.lineage.kind).toBe("pat");
      return mcpProjectAccess(tx, principal, "fetch", projectId, ["content:read"]);
    })).toMatchObject({ role: "member" });
    expect(await withMcpAuthority(fixture.db, oauth, async (tx, principal) => {
      expect(principal.lineage.kind).toBe("oauth");
      return mcpProjectAccess(tx, principal, "publish_content", projectId, []);
    })).toMatchObject({ role: "admin" });

    expect(await withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpConnectionInfo(tx, principal))).toMatchObject({ method: "pat", name: "Test", organization: { id: organization } });
    expect(await withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpListProjects(tx, principal, {}, "cursor-secret"))).toMatchObject({
        projects: [{ id: projectId, name: "Guide project", role: "member" }], nextCursor: null,
      });
    expect(await withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpListProjects(tx, principal, { query: "missing" }, "cursor-secret"))).toMatchObject({ projects: [] });

    const verify = () => Promise.resolve("unexpected");
    await expect(withMcpAuthority(fixture.db, { ...pat, connectionId: oauth.connectionId }, verify)).rejects.toMatchObject({ status: 401 });
    await expect(withMcpAuthority(fixture.db, { ...pat, origin: "https://different.example" }, verify)).rejects.toMatchObject({ status: 401 });
    await expect(withMcpAuthority(fixture.db, { ...pat, authorization: `Bearer ${member.client.cookie.split("=")[1]}` }, verify)).rejects.toMatchObject({ status: 401 });
    const portalWithMcpToken = await fixture.request("/api/session", { cookie: `ossie_session=${pat.authorization.slice(7)}` });
    expect(portalWithMcpToken.data.user).toBeNull();

    await expect(withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpProjectAccess(tx, principal, "publish_content", projectId, []))).rejects.toMatchObject({ status: 404 });
    // The same open connection sees promotion and demotion without widening other Projects.
    const second = (await fixture.request(`/api/organizations/${organization}/projects`, owner.client, {
      name: "Other project", slug: "other-project",
    })).data.project.id;
    await fixture.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role)
      VALUES (${second},${organization},${member.userId},'member')`;
    await fixture.db`UPDATE project_memberships SET role='admin' WHERE project_id=${projectId} AND user_id=${member.userId}`;
    const publishAccess = (id: string) => withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpProjectAccess(tx, principal, "publish_content", id, []));
    expect(await publishAccess(projectId)).toMatchObject({ role: "project_admin" });
    await expect(publishAccess(second)).rejects.toMatchObject({ status: 404 });
    expect(await withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpListProjects(tx, principal, { query: "Guide" }, "cursor-secret"))).toMatchObject({
      projects: [{ id: projectId, role: "project_admin" }],
    });
    const info = await withMcpAuthority(fixture.db, pat, (tx, principal) => mcpConnectionInfo(tx, principal, projectId));
    expect(info.project?.role).toBe("project_admin");
    expect(info.project?.tools).toContain("publish_content");
    await fixture.db`UPDATE project_memberships SET role='member' WHERE project_id=${projectId} AND user_id=${member.userId}`;
    await expect(publishAccess(projectId)).rejects.toMatchObject({ status: 404 });
    await fixture.db`UPDATE organization_memberships SET role='admin' WHERE organization_id=${organization} AND user_id=${member.userId}`;
    expect(await withMcpAuthority(fixture.db, pat, (tx, principal) =>
      mcpProjectAccess(tx, principal, "publish_content", projectId, []))).toMatchObject({ role: "admin" });

    const transport = createMcpResourceTransport(fixture.db, fixture.origin, [
      ...directoryToolBindings(fixture.db, "cursor-secret"),
      // A deliberately large result exercises the SDK transport's actual delivery gate.
      bindTool<McpResourceRequest, "fetch">("fetch", {
        authorize: async () => true,
        run: async () => ({ content: [{ type: "text", text: "a".repeat(160 * 1024) }] }),
      }),
    ]);
    try {
      const request = (authorization: string, connectionId: string, method: string, params?: object, origin?: string) =>
        transport.fetch(new Request(mcpConnectionResource(fixture.origin, connectionId), {
          method: "POST",
          headers: {
            authorization, "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            ...(origin ? { Origin: origin } : {}),
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        }));
      const listed = await request(pat.authorization, pat.connectionId, "tools/list", {});
      expect(listed?.status).toBe(200);
      expect(await listed?.text()).toContain('"name":"list_projects"');
      const other = await request(pat.authorization, oauth.connectionId, "tools/list", {});
      expect(other?.status).toBe(401);
      expect(other?.headers.get("www-authenticate")).toContain(oauth.connectionId);
      const invalidOrigin = await request(pat.authorization, pat.connectionId, "tools/list", {}, "https://untrusted.example");
      expect(invalidOrigin?.status).toBe(403);
      const projects = await request(pat.authorization, pat.connectionId, "tools/call", { name: "list_projects", arguments: {} });
      expect(await projects?.text()).toContain("Guide project");

      const delayed = await request(pat.authorization, pat.connectionId, "tools/call", { name: "fetch", arguments: { id: "fixture-source" } });
      const reader = delayed?.body?.getReader();
      const wholeResponseBound = 64 * 1024;
      const first = await reader?.read();
      expect(first?.value?.byteLength).toBeGreaterThan(0);
      expect(first?.value?.byteLength).toBeLessThanOrEqual(wholeResponseBound);
      await fixture.db`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE id=${pat.grantId}`;
      await expect(reader?.read()).rejects.toThrow("This MCP response is unavailable.");
      await expect(withMcpAuthority(fixture.db, pat, verify)).rejects.toMatchObject({ status: 401 });
    } finally {
      await transport.close();
    }
    const publicOrigin = "https://ossie.example";
    const reverseProxy = await issue(owner.userId, "pat", publicOrigin);
    const httpsTransport = createMcpResourceTransport(fixture.db, publicOrigin, directoryToolBindings(fixture.db, "cursor-secret"));
    try {
      const endpoint = mcpConnectionResource(publicOrigin, reverseProxy.connectionId);
      const proxiedRequest = (host: string) => new Request(`http://${host}${new URL(endpoint).pathname}`, {
        method: "POST",
        headers: { Authorization: reverseProxy.authorization, Origin: publicOrigin, "X-Forwarded-Host": "different.example",
          "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      const proxied = await httpsTransport.fetch(proxiedRequest("ossie.example"));
      expect(proxied?.status).toBe(200);
      expect(await proxied?.text()).toContain('"name":"list_projects"');
      expect((await httpsTransport.fetch(proxiedRequest("different.example")))?.status).toBe(404);
    } finally {
      await httpsTransport.close();
    }
    expect(await withMcpAuthority(fixture.db, oauth, async () => "active")).toBe("active");
  } finally {
    await fixture.teardown();
  }
}, 30_000);
