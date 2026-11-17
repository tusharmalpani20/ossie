import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { defaultConnectionPolicy, toolIds } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { createHttpFixture } from "../http-test-fixture";
import { createMcpApplication } from "./application";
import { migrateMcp } from "./migrate";

test("one physical MCP listener serves canonical discovery and authorized tools behind a real TLS proxy", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated system lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_tls" });
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-tls-"));
  let pool: Pool | undefined;
  let upstream: ReturnType<typeof Bun.serve> | undefined;
  let proxy: ReturnType<typeof Bun.serve> | undefined;
  let routes: ReturnType<typeof createMcpApplication> | undefined;
  let collaboration: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-tls-owner");
    const organization = await fixture.organization(owner.client, "mcp-tls");
    const project = await fixture.request(`/api/organizations/${organization}/projects`, owner.client, { name: "MCP", slug: "mcp-project" });
    expect(project.status).toBe(201);
    const key = join(directory, "key.pem");
    const cert = join(directory, "cert.pem");
    const generate = Bun.spawn(["openssl", "req", "-new", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", key, "-out", cert],
    { stdout: "ignore", stderr: "pipe" });
    if (await generate.exited !== 0) throw new Error(await new Response(generate.stderr).text());
    const ca = await Bun.file(cert).text();
    upstream = Bun.serve({
      hostname: "127.0.0.1", port: 0,
      async fetch(request) { return await routes?.fetch(request) ?? new Response(null, { status: 404 }); },
    });
    proxy = Bun.serve({
      hostname: "127.0.0.1", port: 0, tls: { key: Bun.file(key), cert: Bun.file(cert) },
      async fetch(request) {
        const url = new URL(request.url);
        const headers = new Headers(request.headers);
        headers.set("Host", url.host);
        // Deliberately supply an unusable forwarding claim. Only Host and
        // configured canonical origin are consulted by the private routes.
        headers.set("X-Forwarded-Host", "unrelated.example");
        return fetch(new URL(url.pathname + url.search, upstream!.url), {
          method: request.method, headers, body: request.body ? await request.arrayBuffer() : undefined,
        });
      },
    });
    const origin = proxy.url.origin;
    pool = new Pool({ connectionString: environment.DATABASE_URL, options: `-c search_path=${fixture.schema},public` });
    const media = { storageRoot: join(directory, "media"), maxFileBytes: 1024 ** 2 };
    collaboration = await createCollaboration(fixture.db, origin, media);
    routes = createMcpApplication(fixture.db, pool, {
      origin, secret: crypto.randomUUID() + crypto.randomUUID(), media, collaboration,
      exportStorage: { storageRoot: join(directory, "private-exports"), budgetBytes: 1024 ** 2 },
      // This catalogue test never generates a citation. Openable private
      // reader URLs have their own portal acceptance requirement.
      citation: () => { throw new Error("The catalogue fixture does not issue private citations."); },
    });
    const trusted = (path: string, init?: RequestInit) => {
      const options = { ...init, tls: { ca } };
      return fetch(origin + path, options);
    };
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
  } finally {
    await routes?.close();
    proxy?.stop(true);
    upstream?.stop(true);
    await collaboration?.close();
    await pool?.end();
    await fixture.teardown();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
