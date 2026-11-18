import { expect, test } from "bun:test";
import { lstat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { defaultConnectionPolicy, toolIds } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("the portal starts MCP behind TLS and retains scoped authority after restoring its PostgreSQL data", async () => {
  const fixture = await createMountedMcpFixture(true);
  try {
    const owner = await fixture.native.signup("mcp-tls-owner");
    const organization = await fixture.native.organization(owner.client, "mcp-tls");
    const project = await fixture.native.request(`/api/organizations/${organization}/projects`, owner.client, { name: "MCP", slug: "mcp-project" });
    expect(project.status).toBe(201);
    const { origin, ca } = fixture;
    await fixture.start();
    expect((await lstat(fixture.exportRoot)).mode & 0o077).toBe(0);
    const trusted = (path: string, init?: RequestInit) => {
      const options = { ...init, tls: { ca } };
      return fetch(origin + path, options);
    };
    expect((await trusted("/api/ready")).status).toBe(200);
    const portal = await trusted("/api/session", { headers: { cookie: owner.client.cookie } });
    expect(await portal.json()).toMatchObject({ features: { agentConnections: true } });
    const migrations = await fixture.native.db`SELECT count(*)::int AS count FROM mcp_schema_migrations`;
    expect(migrations[0]?.count).toBe(10);
    const management = "/api/account/agent-connections";
    const account = (path: string, body: object) => trusted(path, {
      method: "POST", headers: { origin, cookie: owner.client.cookie, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const named = await account(management, { operationId: crypto.randomUUID(), proposal: {
      action: "create", name: "TLS probe", agentLabel: "Other", policy: defaultConnectionPolicy(organization),
    } });
    expect(named.ok).toBe(true);
    const id = (await named.json()).receipt.connectionId as string;
    const endpoint = "/mcp/connections/" + id;
    const metadata = await trusted("/.well-known/oauth-protected-resource" + endpoint);
    expect(await metadata.json()).toMatchObject({ resource: origin + endpoint, authorization_servers: [origin + "/mcp/oauth"] });
    const token = await account(`${management}/${id}/tokens`, { operationId: crypto.randomUUID(),
      proposal: { action: "issue", label: "TLS test", policyVersion: 1 } });
    expect(token.ok).toBe(true);
    const secret = (await token.json()).secret as string;
    const call = (credential?: string, method = "tools/call", params: object = { name: "get_connection_info", arguments: {} }) => trusted(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream",
        ...(credential && { Authorization: `Bearer ${credential}` }) },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const denied = await call();
    expect(denied.status).toBe(401);
    expect(denied.headers.get("www-authenticate")).toContain(origin + "/.well-known/oauth-protected-resource" + endpoint);
    const admitted = await call(secret);
    expect(admitted.status).toBe(200);
    expect(await admitted.text()).toContain(origin + endpoint);
    const listed = await call(secret, "tools/list", {});
    expect(listed.status).toBe(200);
    const text = await listed.text();
    const payload = JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text);
    expect(payload.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual(toolIds.filter(id => id !== "create_project" && id !== "redact_screenshot").sort());
    await fixture.shutdown();

    const database = new URL(testDatabaseEnvironment(Bun.env).DATABASE_URL!);
    const file = join(dirname(fixture.exportRoot), "mcp-schema.pg");
    const pg = async (arguments_: string[]) => {
      const child = Bun.spawn(arguments_, { stdout: "ignore", stderr: "pipe",
        env: { PATH: Bun.env.PATH, PGHOST: database.hostname, PGPORT: database.port || "5432",
          PGDATABASE: database.pathname.slice(1), PGUSER: decodeURIComponent(database.username),
          PGPASSWORD: decodeURIComponent(database.password), PGCONNECT_TIMEOUT: "3" } });
      const [exit, diagnostics] = await Promise.all([child.exited, new Response(child.stderr).text()]);
      if (exit) {
        const errors = diagnostics.split("\n").filter(line => /^pg_(dump|restore): error:/.test(line)).slice(0, 4);
        throw new Error(errors.join("\n") || "The isolated PostgreSQL archive command failed.");
      }
    };
    const schema = fixture.native.schema;
    await pg(["pg_dump", "--format=custom", "--data-only", "--table=" + schema + ".mcp_*", "--file=" + file]);
    const tables = await fixture.native.db`SELECT tablename FROM pg_tables WHERE schemaname=${schema} AND left(tablename,4)='mcp_'` as { tablename: string }[];
    const names = tables.map(row => {
      const name = String(row.tablename);
      if (!/^mcp_[a-z_]+$/.test(name)) throw new Error("Unexpected MCP fixture table.");
      return schema + "." + name;
    });
    expect(names).toContain(schema + ".mcp_authorizations");
    await fixture.native.db.unsafe("TRUNCATE " + names.join(", "));
    expect(await fixture.native.db`SELECT id FROM mcp_authorizations`).toHaveLength(0);
    await pg(["pg_restore", "--dbname=" + database.pathname.slice(1), "--schema=" + schema, "--data-only",
      "--single-transaction", "--no-owner", "--no-acl", file]);

    await fixture.start();
    expect((await trusted("/api/ready")).status).toBe(200);
    expect((await call(secret)).status).toBe(200);
  } finally {
    await fixture.close();
  }
}, 45_000);

test("tool catalogue changes notify only the affected authenticated streams", async () => {
  const fixture = await createMountedMcpFixture();
  const streams = new AbortController();
  try {
    const { native, origin } = fixture;
    const owner = await native.signup("mcp-refresh-owner");
    const org = await native.organization(owner.client, "mcp-refresh");
    await fixture.start();
    const root = `${origin}/api/account/agent-connections`;
    const policy = defaultConnectionPolicy(org);
    async function command(proposal: object, url = root) {
      const response = await fetch(url, {
        method: "POST", headers: { origin, cookie: owner.client.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), proposal }),
      });
      expect(response.status).toBe(200);
      return response.json();
    }
    async function connection(name: string) {
      const { receipt: { connectionId } } = await command({ action: "create", name, agentLabel: "Other", policy });
      const { secret, receipt: { tokenId } } = await command(
        { action: "issue", label: name, policyVersion: 1 }, `${root}/${connectionId}/tokens`,
      );
      return { connectionId, tokenId, endpoint: `${origin}/mcp/connections/${connectionId}`, secret };
    }
    const main = await connection("Refresh test");
    const unrelated = await connection("Unaffected");
    const authorization = (secret: string) => ({ Authorization: `Bearer ${secret}` });
    const initialized = await fetch(main.endpoint, { method: "POST", headers: {
      ...authorization(main.secret), "Content-Type": "application/json", Accept: "application/json, text/event-stream",
    }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {
      protocolVersion: "2025-06-18", clientInfo: { name: "legacy test", version: "1" }, capabilities: {},
    } }) });
    const session = initialized.headers.get("Mcp-Session-Id");
    expect(session).toBeTruthy();
    expect(await initialized.text()).toContain('"listChanged":true');
    async function open(target: typeof main, modern = false, sessionId?: string) {
      const response = await fetch(target.endpoint, {
        signal: streams.signal,
        headers: { ...authorization(target.secret), Accept: "text/event-stream",
          ...(sessionId && { "Mcp-Session-Id": sessionId }), ...(modern ? {
          "Content-Type": "application/json", "Mcp-Method": "subscriptions/listen",
          "MCP-Protocol-Version": "2026-07-28",
        } : {}) },
        ...(modern ? { method: "POST", body: JSON.stringify({
          jsonrpc: "2.0", id: "watch", method: "subscriptions/listen",
          params: { notifications: { toolsListChanged: true }, _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientInfo": { name: "Ossie test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
          } },
        }) } : {}),
      });
      if (!response.ok) throw new Error(`MCP notification stream failed: ${response.status} ${await response.text()}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toContain("text/event-stream");
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      async function nextFrame(): Promise<string | null> {
        while (!buffer.includes("\n\n")) {
          const next = await reader.read();
          if (next.done) return null;
          buffer += next.value;
        }
        const end = buffer.indexOf("\n\n");
        const frame = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        return frame;
      }
      expect(await nextFrame()).toContain(modern ? "notifications/subscriptions/acknowledged" : ": connected");
      return async () => {
        for (;;) {
          const frame = await nextFrame();
          if (frame === null || !frame.startsWith(":")) return frame;
        }
      };
    }
    expect((await fetch(main.endpoint, { headers: { ...authorization(unrelated.secret), Accept: "text/event-stream" } })).status).toBe(401);
    expect((await fetch(unrelated.endpoint, { headers: {
      ...authorization(unrelated.secret), Accept: "text/event-stream", "Mcp-Session-Id": session!,
    } })).status).toBe(404);
    const [legacyEvent, modernEvent, unrelatedEvent] = await Promise.all([open(main, false, session!), open(main, true), open(unrelated)]);
    const legacyChanged = legacyEvent();
    const modernChanged = modernEvent();
    const unaffected = unrelatedEvent().catch(() => null);
    const settled = (event: Promise<string | null>) => Promise.race([event, Bun.sleep(2400).then(() => "pending")]);
    const rpc = async (method: string, params?: object) => {
      const response = await fetch(main.endpoint, { method: "POST", headers: {
        ...authorization(main.secret), "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      expect(response.status).toBe(200);
      const body = await response.text();
      return JSON.parse(body.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? body).result;
    };
    const projectInput = { operation_id: crypto.randomUUID(), name: "Created from MCP", slug: "created-from-mcp" };
    const createProject = (args = projectInput) => rpc("tools/call", { name: "create_project", arguments: args });
    expect((await rpc("tools/list")).tools.some((tool: { name: string }) => tool.name === "create_project")).toBe(false);

    await command({ action: "rename", connectionId: main.connectionId, revision: 1, name: "Renamed" });
    expect(await settled(legacyChanged)).toBe("pending");
    await command({ action: "set-policy", connectionId: main.connectionId, revision: 2, applyToAllActive: true,
      policy: { ...policy, tools: [...policy.tools.filter(tool => tool !== "list_projects"), "create_project"],
        capabilities: [...policy.capabilities, "projects:write"] } });
    expect(await Promise.race([legacyChanged, Bun.sleep(5000)])).toContain("notifications/tools/list_changed");
    const refreshed = await Promise.race([modernChanged, Bun.sleep(5000)]);
    expect(refreshed).toContain("notifications/tools/list_changed");
    expect(refreshed).toContain('"io.modelcontextprotocol/subscriptionId":"watch"');
    expect(await settled(unaffected)).toBe("pending");
    const names = (await rpc("tools/list")).tools.map((tool: { name: string }) => tool.name);
    expect(names).not.toContain("list_projects");
    expect(names).toContain("create_project");
    const created = (await createProject()).structuredContent;
    expect(created).toMatchObject({ state: "committed", result: { organization_id: org, name: projectInput.name, slug: projectInput.slug } });
    const projectId = created.result.project_id as string;
    expect(created.result.project_url).toBe(`${origin}/projects/${projectId}`);
    expect((await createProject()).structuredContent).toEqual(created);
    expect((await createProject({ ...projectInput, name: "Different project" })).isError).toBe(true);
    expect((await rpc("tools/call", { name: "get_operation_status", arguments: {
      proposal: { tool: "create_project", arguments: projectInput },
    } })).structuredContent).toEqual(created);
    expect((await native.request(`/api/projects/${projectId}`, owner.client)).data.project.name).toBe(projectInput.name);
    expect(await native.db`SELECT id FROM projects WHERE organization_id=${org}`).toHaveLength(1);

    await command({ action: "set-policy", connectionId: main.connectionId, revision: 3, policy, applyToAllActive: true });
    expect(await Promise.race([legacyEvent(), Bun.sleep(5000)])).toContain("notifications/tools/list_changed");
    expect(await Promise.race([modernEvent(), Bun.sleep(5000)])).toContain("notifications/tools/list_changed");
    expect((await rpc("tools/list")).tools.some((tool: { name: string }) => tool.name === "create_project")).toBe(false);
    expect((await rpc("tools/call", { name: "list_projects", arguments: {} })).structuredContent.projects)
      .toContainEqual(expect.objectContaining({ id: projectId }));
    const closed = await fetch(main.endpoint, { method: "DELETE", headers: {
      ...authorization(main.secret), "Mcp-Session-Id": session!,
    } });
    expect(closed.status).toBe(204);
    expect(await Promise.race([legacyEvent(), Bun.sleep(5000)])).toBeNull();

    await command({ action: "set-policy", connectionId: main.connectionId, revision: 4, applyToAllActive: true,
      policy: { ...policy, tools: [] } });
    expect(await Promise.race([modernEvent(), Bun.sleep(5000)])).toContain("notifications/tools/list_changed");
    const empty = await fetch(main.endpoint, { method: "POST", headers: {
      ...authorization(main.secret), "Content-Type": "application/json", Accept: "application/json, text/event-stream",
    }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) });
    expect(empty.status).toBe(200);
    const emptyBody = await empty.text();
    const emptyResult = JSON.parse(emptyBody.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? emptyBody);
    expect(emptyResult.result.tools).toEqual([]);

    await command({ action: "revoke", tokenId: main.tokenId }, `${root}/${main.connectionId}/tokens`);
    expect(await Promise.race([modernEvent(), Bun.sleep(5000)])).toBeNull();
  } finally {
    streams.abort();
    await fixture.close();
  }
}, 30_000);
