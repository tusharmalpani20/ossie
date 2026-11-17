import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createAuthMiddleware } from "better-auth/api";
import { oauthProvider } from "@better-auth/oauth-provider";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { testDatabaseEnvironment } from "../../../../scripts/test";

const hash = (value: string) => createHash("sha256").update(value);
const providerId = (id: string, resource: string) => hash(`${id}\0${resource}`).digest("hex");
const random = () => randomBytes(32).toString("base64url");

describe("MCP OAuth provider compatibility", () => {
  test("real portal account authorizes two Web Request grants with independent replay handling", async () => {
    const testEnvironment = testDatabaseEnvironment(Bun.env);
    if (Bun.env.DATABASE_URL !== testEnvironment.DATABASE_URL) {
      throw new Error("Run this fixture through the integration lane with an isolated database.");
    }
    const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_provider" });
    let server: ReturnType<typeof Bun.serve> | undefined;
    try {
      await fixture.setup();
      const { client: portal } = await fixture.signup("mcp-provider");
      const portalRequest = new Request(fixture.origin, { headers: { cookie: portal.cookie } });
      const identity = await readPortalSession(fixture.db, portalRequest);
      if (!identity) throw new Error("Expected the fixture to have a real Ossie portal session.");
      const [stored] = await fixture.db`SELECT created_at, expires_at FROM sessions WHERE id=${identity.id}`;

      let handle: (request: Request) => Promise<Response>;
      server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: request => handle(request) });
      const origin = server.url.origin;
      const redirect = origin + "/return";
      const resources = [origin + "/mcp/connections/one", origin + "/mcp/connections/two"];
      const memory = {
        user: resources.map(resource => ({
          id: providerId(identity.user_id, resource), name: identity.name, email: identity.email,
          emailVerified: false, createdAt: stored.created_at, updatedAt: stored.created_at,
        })),
        session: resources.map(resource => ({
          id: providerId(identity.id, resource), userId: providerId(identity.user_id, resource),
          token: random(), createdAt: stored.created_at, updatedAt: stored.created_at, expiresAt: stored.expires_at,
        })),
        account: [], verification: [], oauthClient: [], oauthConsent: [],
        oauthAccessToken: [] as { resources: string[] }[], oauthRefreshToken: [],
        oauthResource: [], oauthClientResource: [],
      };

      // This feasibility fixture projects real portal identity into test-only
      // provider rows. Production needs live reads and transactional persistence.
      const auth = betterAuth({
        baseURL: origin,
        secret: random(),
        database: memoryAdapter(memory),
        hooks: {
          before: createAuthMiddleware(async ctx => {
            if (ctx.path !== "/oauth2/authorize" && ctx.path !== "/oauth2/consent") return;
            const headers = ctx.headers ?? ctx.request?.headers;
            const session = await readPortalSession(fixture.db, new Request(origin, { headers }));
            if (!session) return;
            const resource = ctx.path === "/oauth2/consent"
              ? new URLSearchParams(ctx.body?.oauth_query).get("resource")
              : ctx.query?.resource;
            if (typeof resource !== "string" || !resources.includes(resource)) return;
            const user = memory.user.find(item => item.id === providerId(session.user_id, resource));
            const providerSession = memory.session.find(item => item.id === providerId(session.id, resource));
            if (!user || !providerSession) return;
            return { context: { context: { session: { user, session: providerSession } } } };
          }),
        },
        plugins: [oauthProvider({
          loginPage: "/login", consentPage: "/consent", disableJwtPlugin: true,
          scopes: ["mcp", "offline_access"], grantTypes: ["authorization_code", "refresh_token"],
          allowDynamicClientRegistration: true, allowUnauthenticatedClientRegistration: true,
          clientRegistrationAllowedScopes: ["mcp", "offline_access"],
          clientRegistrationDefaultResources: resources, clientRegistrationAllowedResources: resources,
          resources,
        })],
      });
      handle = auth.handler;
      const post = (path: string, body: BodyInit, headers?: Record<string, string>) =>
        fetch(origin + "/api/auth/oauth2/" + path, { method: "POST", headers, body });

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
        const url = origin + "/api/auth/oauth2/authorize?" + params;
        const signedOut = await fetch(url, { redirect: "manual" });
        expect(new URL(signedOut.headers.get("location")!, origin).pathname).toBe("/login");
        const start = await fetch(url, { redirect: "manual", headers: { cookie: portal.cookie } });
        expect(start.status).toBe(302);
        const consent = new URL(start.headers.get("location")!, origin);
        expect(consent.pathname).toBe("/consent");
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
      expect(memory.oauthAccessToken.map(row => row.resources[0]).sort()).toEqual([...resources].sort());
      const refresh = (token: string, resource: string) => post("token", new URLSearchParams({
        grant_type: "refresh_token", refresh_token: token, client_id, resource,
      }));
      expect((await refresh(first.refresh_token, resources[1])).status).toBe(400);
      expect((await refresh(first.refresh_token, resources[0])).status).toBe(200);
      expect((await refresh(first.refresh_token, resources[0])).status).toBe(400);
      expect((await refresh(second.refresh_token, resources[1])).status).toBe(200);
    } finally {
      server?.stop(true);
      await fixture.teardown();
    }
  }, 30_000);
});
