import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { Pool } from "pg";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { createAuthMiddleware } from "better-auth/api";
import { mcpOAuthOptions } from "./oauth-config";
import { migrateMcp } from "./migrate";
import { mcpConnectionResource } from "./access-credentials";
import { projectOAuthIdentity } from "./oauth-identities";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { testDatabaseEnvironment } from "../../../../scripts/test";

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

      let handle: (request: Request) => Promise<Response>;
      server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: request => handle(request) });
      const origin = server.url.origin;
      const redirect = origin + "/return";
      const org = await fixture.organization(portal, "mcp-provider-probe");
      const policy = JSON.stringify(defaultConnectionPolicy(org));
      const connections = await fixture.db`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
        VALUES (${identity.user_id},${org},'One','Fixture',${policy}::text::jsonb),
               (${identity.user_id},${org},'Two','Fixture',${policy}::text::jsonb) RETURNING id::text`;
      const resources = connections.map((row: { id: string }) => mcpConnectionResource(origin, row.id));
      for (const connection of connections) {
        expect(await projectOAuthIdentity(fixture.db, portalRequest, origin, connection.id)).not.toBeNull();
      }

      const options = mcpOAuthOptions(pool, origin, random(), resources);
      // Use actual portal login with test-only consent handling. Both the
      // app account and provider credentials use real PostgreSQL persistence.
      const auth = betterAuth({
        ...options,
        hooks: {
          before: createAuthMiddleware(async ctx => {
            if (ctx.path !== "/oauth2/authorize" && ctx.path !== "/oauth2/consent") return;
            const headers = ctx.headers ?? ctx.request?.headers;
            const resource = ctx.path === "/oauth2/consent"
              ? new URLSearchParams(ctx.body?.oauth_query).get("resource")
              : ctx.query?.resource;
            if (typeof resource !== "string") return;
            const index = resources.indexOf(resource);
            if (index < 0) return;
            const projected = await projectOAuthIdentity(
              fixture.db, new Request(origin, { headers }), origin, connections[index].id,
            );
            if (!projected) return;
            return { context: { context: { session: { user: projected.user, session: projected.session } } } };
          }),
        },
      });
      handle = auth.handler;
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
        expect(new URL(signedOut.headers.get("location")!, origin).pathname).toBe("/signin");
        const start = await fetch(url, { redirect: "manual", headers: { cookie: portal.cookie } });
        expect(start.status).toBe(302);
        const consent = new URL(start.headers.get("location")!, origin);
        expect(consent.pathname).toBe("/account/agent-connections/consent");
        const approved = await post("consent", JSON.stringify({
          accept: true, oauth_query: consent.searchParams.toString(),
        }), { origin, cookie: portal.cookie, "content-type": "application/json" });
        expect(approved.status).toBe(200);
        const code = new URL((await approved.json()).url).searchParams.get("code");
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
      const access = await fixture.db`SELECT resources,token FROM mcp_oauth_access_tokens`;
      expect(access.map((row: { resources: string[] }) => row.resources[0]).sort()).toEqual([...resources].sort());
      expect(access.map((row: { token: string }) => row.token)).not.toContain(first.access_token);
      expect(access.map((row: { token: string }) => row.token)).not.toContain(second.access_token);
      // A fresh provider instance must resolve credentials from PostgreSQL.
      handle = betterAuth(options).handler;
      const refresh = (token: string, resource: string) => post("token", new URLSearchParams({
        grant_type: "refresh_token", refresh_token: token, client_id, resource,
      }));
      expect((await refresh(first.refresh_token, resources[1])).status).toBe(400);
      expect((await refresh(first.refresh_token, resources[0])).status).toBe(200);
      expect((await refresh(first.refresh_token, resources[0])).status).toBe(400);
      expect((await refresh(second.refresh_token, resources[1])).status).toBe(200);
    } finally {
      server?.stop(true);
      await pool?.end();
      await fixture.teardown();
    }
  }, 30_000);
});
