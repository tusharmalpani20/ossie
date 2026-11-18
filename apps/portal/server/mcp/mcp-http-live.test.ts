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
    expect(payload.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([...toolIds].sort());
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
