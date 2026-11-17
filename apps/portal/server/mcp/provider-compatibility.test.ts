import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { migrateMcp } from "./migrate";
import { withMcpAuthority, mcpConnectionResource } from "./access-credentials";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { testDatabaseEnvironment } from "../../../../scripts/test";

import { createMcpOAuthRoutes } from "./oauth-routes";
import { ApiError } from "../core";

const hash = (value: string) => createHash("sha256").update(value);
const random = () => randomBytes(32).toString("base64url");

describe("MCP OAuth provider compatibility", () => {
  test("real portal account authorizes two Web Request grants with independent replay handling", async () => {
    const testEnvironment = testDatabaseEnvironment(Bun.env);
    if (Bun.env.DATABASE_URL !== testEnvironment.DATABASE_URL) {
      throw new Error("Run this fixture through the integration lane with an isolated database.");
    }
    const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_provider" });
    let server: ReturnType<typeof Bun.serve> | undefined;
    let pool: Pool | undefined;
    try {
      await fixture.setup();
      await migrateMcp(fixture.db);
      pool = new Pool({ connectionString: testEnvironment.DATABASE_URL, options: `-c search_path=${fixture.schema},public` });
      const { client: portal } = await fixture.signup("mcp-provider");
      const portalRequest = new Request(fixture.origin, { headers: { cookie: portal.cookie } });
      const identity = await readPortalSession(fixture.db, portalRequest);
      if (!identity) throw new Error("Expected the fixture to have a real Ossie portal session.");

      let handle: ReturnType<typeof createMcpOAuthRoutes>;
      server = Bun.serve({
        hostname: "127.0.0.1", port: 0, async fetch(request) {
          try { return await handle(request) ?? new Response(null, { status: 404 }); }
          catch (error) {
            if (error instanceof ApiError) return Response.json({ error: error.message }, { status: error.status });
            throw error;
          }
        },
      });
      const origin = server.url.origin;
      const redirect = origin + "/return";
      const org = await fixture.organization(portal, "mcp-provider-probe");
      const policy = JSON.stringify(defaultConnectionPolicy(org));
      const connections = await fixture.db`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
        VALUES (${identity.user_id},${org},'One','Fixture',${policy}::text::jsonb),
               (${identity.user_id},${org},'Two','Fixture',${policy}::text::jsonb) RETURNING id::text`;
      const resources = connections.map((row: { id: string }) => mcpConnectionResource(origin, row.id));
      const secret = random();
      handle = createMcpOAuthRoutes(fixture.db, pool, origin, secret, resources);
      const post = (path: string, body: BodyInit, headers?: Record<string, string>) =>
        fetch(origin + "/mcp/oauth/oauth2/" + path, { method: "POST", headers, body });

      const registration = await post("register", JSON.stringify({
        client_name: "Fixture", application_type: "native", redirect_uris: [redirect],
        token_endpoint_auth_method: "none", response_types: ["code"],
        grant_types: ["authorization_code", "refresh_token"], scope: "mcp offline_access",
      }), { "content-type": "application/json" });
      expect(registration.status).toBe(201);
      const { client_id } = await registration.json();

      async function authorize(resource: string) {
        const verifier = random();
        const params = new URLSearchParams({
          client_id, redirect_uri: redirect, response_type: "code", scope: "mcp offline_access",
          resource, prompt: "consent", code_challenge_method: "S256",
          code_challenge: hash(verifier).digest("base64url"),
        });
        const url = origin + "/mcp/oauth/oauth2/authorize?" + params;
        const signedOut = await fetch(url, { redirect: "manual" });
        expect(new URL(signedOut.headers.get("location")!, origin).pathname).toBe("/account/agent-connections/sign-in");
        const start = await fetch(url, { redirect: "manual", headers: { cookie: portal.cookie } });
        expect(start.status).toBe(303);
        const consent = new URL(start.headers.get("location")!, origin);
        expect(consent.pathname).toBe("/account/agent-connections/consent");
        const interaction = consent.searchParams.get("interaction");
        if (!interaction) throw new Error("Expected an owner-bound consent interaction.");
        const consentApi = origin + "/api/account/agent-connections/consent/" + interaction;
        const details = await fetch(consentApi, { headers: { cookie: portal.cookie } });
        expect(await details.json()).toMatchObject({ resource });
        const approve = () => fetch(consentApi, {
          method: "POST",
          headers: { origin, cookie: portal.cookie, "content-type": "application/json" },
          body: JSON.stringify({ accept: true }),
        });
        const approval = await approve();
        expect(approval.status).toBe(200);
        expect((await approve()).status).toBe(404);
        const code = new URL((await approval.json()).redirect).searchParams.get("code");
        if (!code) throw new Error("Expected a provider-issued authorization code.");
        const exchanged = await post("token", new URLSearchParams({
          grant_type: "authorization_code", client_id, redirect_uri: redirect, code,
          code_verifier: verifier, resource,
        }));
        expect(exchanged.status).toBe(200);
        return exchanged.json() as Promise<{ access_token: string; refresh_token: string }>;
      }

      const [first, second] = await Promise.all(resources.map(authorize));
      expect(first.access_token).not.toBe(second.access_token);
      const verify = (connectionId: string, token: string) => withMcpAuthority(fixture.db, {
        origin, connectionId, authorization: `Bearer ${token}`,
      }, async (_tx, principal) => principal.resource);
      expect(await verify(connections[0].id, first.access_token)).toBe(resources[0]);
      await expect(verify(connections[1].id, first.access_token)).rejects.toMatchObject({ status: 401 });
      const access = await fixture.db`SELECT resources,token FROM mcp_oauth_access_tokens`;
      expect(access.map((row: { resources: string[] }) => row.resources[0]).sort()).toEqual([...resources].sort());
      expect(access.map((row: { token: string }) => row.token)).not.toContain(first.access_token);
      expect(access.map((row: { token: string }) => row.token)).not.toContain(second.access_token);
      // A fresh provider instance must resolve credentials from PostgreSQL.
      handle = createMcpOAuthRoutes(fixture.db, pool, origin, secret, resources);
      const refresh = (token: string, resource: string) => post("token", new URLSearchParams({
        grant_type: "refresh_token", refresh_token: token, client_id, resource,
      }));
      expect((await refresh(first.refresh_token, resources[1])).status).toBe(400);
      const firstRefresh = await refresh(first.refresh_token, resources[0]);
      expect(firstRefresh.status).toBe(200);
      const rotated = await firstRefresh.json();
      expect(await verify(connections[0].id, rotated.access_token)).toBe(resources[0]);
      expect((await refresh(first.refresh_token, resources[0])).status).toBe(400);
      await expect(verify(connections[0].id, rotated.access_token)).rejects.toMatchObject({ status: 401 });
      expect((await refresh(second.refresh_token, resources[1])).status).toBe(200);
    } finally {
      server?.stop(true);
      await pool?.end();
      await fixture.teardown();
    }
  }, 30_000);
});
