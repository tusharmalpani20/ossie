import { describe, expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { migrateMcp } from "./migrate";
import { withMcpAuthority, mcpConnectionResource } from "./access-credentials";
import { effectiveMcpPolicy } from "./authority";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { testDatabaseEnvironment } from "../../../../scripts/test";

import { directoryToolBindings } from "./directory-tools";
import { distributionToolBindings } from "./distribution-tools";
import { createMcpHttpRoutes } from "./http-routes";
import { maintainMcpState } from "./artifact-maintenance";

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
    let routes: ReturnType<typeof createMcpHttpRoutes> | undefined;
    try {
      await fixture.setup();
      await migrateMcp(fixture.db);
      pool = new Pool({ connectionString: testEnvironment.DATABASE_URL, options: `-c search_path=${fixture.schema},public` });
      const { client: portal } = await fixture.signup("mcp-provider");
      const portalRequest = new Request(fixture.origin, { headers: { cookie: portal.cookie } });
      const identity = await readPortalSession(fixture.db, portalRequest);
      if (!identity) throw new Error("Expected the fixture to have a real Ossie portal session.");

      server = Bun.serve({
        hostname: "127.0.0.1", port: 0, async fetch(request) {
          return await routes?.fetch(request) ?? new Response(null, { status: 404 });
        },
      });
      const origin = server.url.origin;
      const redirect = origin + "/return";
      const secret = random();
      const metadataClientId = "https://mcp-client.example.com/registration.json";
      const slowClient = "https://mcp-client.example.com/slow-registration.json";
      const metadataEntered = Promise.withResolvers<void>();
      const metadataResume = Promise.withResolvers<void>();
      let metadataFetches = 0;
      const startRoutes = () => createMcpHttpRoutes(fixture.db, pool!, origin, secret, [
        ...directoryToolBindings(fixture.db, secret), ...distributionToolBindings(fixture.db, secret),
      ],
        async input => {
          const client = String(input);
          expect([metadataClientId, slowClient]).toContain(client);
          if (client === slowClient) {
            metadataEntered.resolve();
            await metadataResume.promise;
          }
          metadataFetches++;
          return Response.json({
            client_id: client, client_name: "Client metadata fixture", application_type: "native",
            redirect_uris: [redirect], token_endpoint_auth_method: "none",
            response_types: ["code"], grant_types: ["authorization_code", "refresh_token"],
          });
        });
      routes = startRoutes();
      const org = await fixture.organization(portal, "mcp-provider-probe");
      const management = origin + "/api/account/agent-connections";
      const portalPost = (url: string, body: object) => fetch(url, { method: "POST",
        headers: { origin, cookie: portal.cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const connections = await Promise.all(["One", "Two"].map(async name => {
        const result = await portalPost(management, { operationId: crypto.randomUUID(),
          proposal: { action: "create", name, agentLabel: "Fixture", policy: defaultConnectionPolicy(org) },
        });
        expect(result.ok).toBe(true);
        return { id: (await result.json()).receipt.connectionId as string };
      }));
      const resources = connections.map(row => mcpConnectionResource(origin, row.id));
      const post = (path: string, body: BodyInit, headers?: Record<string, string>) =>
        fetch(origin + "/mcp/oauth/oauth2/" + path, { method: "POST", headers, body });

      const registration = await post("register", JSON.stringify({
        client_name: "Fixture", application_type: "native", redirect_uris: [redirect],
        token_endpoint_auth_method: "none", response_types: ["code"],
        grant_types: ["authorization_code", "refresh_token"], scope: "mcp offline_access",
      }), { "content-type": "application/json" });
      expect(registration.status).toBe(201);
      const { client_id } = await registration.json();

      function authorizationUrl(resource: string, client: string, verifier: string) {
        const params = new URLSearchParams({
          client_id: client, redirect_uri: redirect, response_type: "code", scope: "mcp offline_access",
          resource, prompt: "consent", code_challenge_method: "S256",
          code_challenge: hash(verifier).digest("base64url"),
        });
        return origin + "/mcp/oauth/oauth2/authorize?" + params;
      }
      async function authorize(resource: string, client = client_id) {
        const verifier = random();
        const url = authorizationUrl(resource, client, verifier);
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
        expect(await details.json()).toMatchObject({ resource,
          client: { redirectHost: new URL(redirect).host, redirectScheme: "http" },
          organization: { id: org, role: "admin" },
        });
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
          grant_type: "authorization_code", client_id: client, redirect_uri: redirect, code,
          code_verifier: verifier, resource,
        }));
        expect(exchanged.status).toBe(200);
        return exchanged.json() as Promise<{ access_token: string; refresh_token: string }>;
      }

      const [first, second] = await Promise.all(resources.map(resource => authorize(resource)));
      expect(first.access_token).not.toBe(second.access_token);
      const expiredInteractions = await fixture.db`INSERT INTO mcp_oauth_interactions
        (owner_id,connection_id,portal_session_id,client_id,policy_version,resource,signed_query,query_digest,expires_at)
        SELECT owner_id,connection_id,portal_session_id,client_id,policy_version,resource,signed_query,
          lpad(to_hex(n),64,'0'),statement_timestamp()-interval '1 second'
        FROM (SELECT * FROM mcp_oauth_interactions LIMIT 1) AS template CROSS JOIN generate_series(1,101) n
        RETURNING id`;
      const expiredApprovals = await fixture.db`INSERT INTO mcp_oauth_code_approvals
        (code_digest,connection_id,owner_id,portal_session_id,provider_subject_id,client_id,resource,policy,policy_version,expires_at)
        SELECT lpad(to_hex(n),64,'0'),connection_id,owner_id,portal_session_id,provider_subject_id,client_id,resource,
          policy,policy_version,statement_timestamp()-interval '1 second'
        FROM (SELECT * FROM mcp_oauth_code_approvals LIMIT 1) AS template CROSS JOIN generate_series(1,101) n
        RETURNING code_digest`;
      expect(expiredInteractions).toHaveLength(101);
      expect(expiredApprovals).toHaveLength(101);
      const storageRoot = await mkdtemp(join(tmpdir(), "ossie-mcp-oauth-maintenance-"));
      try {
        const storage = { storageRoot, budgetBytes: 1024 };
        await maintainMcpState(fixture.db, storage);
        expect(await fixture.db`SELECT id FROM mcp_oauth_interactions`).toHaveLength(3);
        expect(await fixture.db`SELECT code_digest FROM mcp_oauth_code_approvals`).toHaveLength(3);
        await maintainMcpState(fixture.db, storage);
        expect(await fixture.db`SELECT id FROM mcp_oauth_interactions WHERE expires_at>statement_timestamp()`).toHaveLength(2);
        expect(await fixture.db`SELECT code_digest FROM mcp_oauth_code_approvals WHERE expires_at>statement_timestamp()`).toHaveLength(2);
        expect(await fixture.db`SELECT id FROM mcp_oauth_interactions WHERE expires_at<=statement_timestamp()`).toHaveLength(0);
        expect(await fixture.db`SELECT code_digest FROM mcp_oauth_code_approvals WHERE expires_at<=statement_timestamp()`).toHaveLength(0);
      } finally {
        await rm(storageRoot, { recursive: true, force: true });
      }
      const verify = (connectionId: string, token: string) => withMcpAuthority(fixture.db, {
        origin, connectionId, authorization: `Bearer ${token}`,
      }, async (_tx, principal) => principal.resource);
      expect(await verify(connections[0].id, first.access_token)).toBe(resources[0]);
      await expect(verify(connections[1].id, first.access_token)).rejects.toMatchObject({ status: 401 });
      const access = await fixture.db`SELECT resources,token FROM mcp_oauth_access_tokens`;
      expect(access.map((row: { resources: string[] }) => row.resources[0]).sort()).toEqual([...resources].sort());
      expect(access.map((row: { token: string }) => row.token)).not.toContain(first.access_token);
      expect(access.map((row: { token: string }) => row.token)).not.toContain(second.access_token);
      const firstPat = await portalPost(`${management}/${connections[0].id}/tokens`, {
        operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Fixture PAT", policyVersion: 1 },
      });
      expect(firstPat.ok).toBe(true);
      const inspect = (target: string, accessToken?: string) => fetch(target, {
        method: "POST",
        headers: {
          "Content-Type": "application/json", Accept: "application/json, text/event-stream",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_connection_info", arguments: {} } }),
      });
      const anonymous = await inspect(resources[0]);
      expect(anonymous.status).toBe(401);
      expect(anonymous.headers.get("www-authenticate")).toContain(connections[0].id);
      const { secret: secretToken, receipt: { tokenId: firstPatId } } = await firstPat.json() as {
        secret: string; receipt: { tokenId: string };
      };
      for (const [credential, method] of [[first.access_token, "oauth"], [secretToken, "pat"]]) {
        const own = await inspect(resources[0], credential);
        expect(own.status).toBe(200);
        expect(await own.text()).toContain(`"method":"${method}"`);
        expect((await inspect(resources[1], credential)).status).toBe(401);
      }
      const metadata = await fetch(origin + "/.well-known/oauth-authorization-server/mcp/oauth");
      expect(await metadata.json()).toMatchObject({ client_id_metadata_document_supported: true });
      const fromMetadata = await authorize(resources[0], metadataClientId);
      expect(metadataFetches).toBeGreaterThan(0);
      expect(await verify(connections[0].id, fromMetadata.access_token)).toBe(resources[0]);
      await expect(verify(connections[1].id, fromMetadata.access_token)).rejects.toMatchObject({ status: 401 });
      // A fresh provider instance must resolve credentials from PostgreSQL.
      await routes.close();
      routes = startRoutes();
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
      const secondRefresh = await refresh(second.refresh_token, resources[1]);
      expect(secondRefresh.status).toBe(200);
      const secondRotated = await secondRefresh.json();
      const revoke = (token: string, client: string = client_id, token_type_hint = "refresh_token") =>
        post("revoke", new URLSearchParams({ token, client_id: client, token_type_hint }));
      expect((await revoke(secondRotated.refresh_token, metadataClientId)).status).toBe(200);
      expect(await verify(connections[1].id, second.access_token)).toBe(resources[1]);
      expect(await verify(connections[1].id, secondRotated.access_token)).toBe(resources[1]);
      expect((await revoke(secondRotated.refresh_token)).status).toBe(200);
      await expect(verify(connections[1].id, second.access_token)).rejects.toMatchObject({ status: 401 });
      await expect(verify(connections[1].id, secondRotated.access_token)).rejects.toMatchObject({ status: 401 });
      expect(await verify(connections[0].id, fromMetadata.access_token)).toBe(resources[0]);
      expect(await verify(connections[0].id, secretToken)).toBe(resources[0]);
      expect((await revoke(fromMetadata.access_token, metadataClientId, "access_token")).status).toBe(200);
      await expect(verify(connections[0].id, fromMetadata.access_token)).rejects.toMatchObject({ status: 401 });

      // Owner-side revocation targets one OAuth authorization, independently of
      // the active PAT on the same connection and of the provider revocation API.
      const ownerRevoked = await authorize(resources[0], metadataClientId);
      const connectionUrl = `${management}/${connections[0].id}`;
      const detail = await (await fetch(connectionUrl, { headers: { cookie: portal.cookie } })).json();
      const grant = detail.authorizations.find((item: { state: string }) => item.state === "authorized");
      expect(grant).toMatchObject({ clientName: "Client metadata fixture", state: "authorized" });
      const ownerRead = (url: string) => fetch(url, { headers: { cookie: portal.cookie } });
      const grantAccess = `${connectionUrl}/authorizations/${grant.id}/access`;
      await fixture.db`INSERT INTO mcp_authorizations
        (connection_id,owner_id,kind,resource,oauth_client_id,oauth_family_id,issued_policy,remaining_policy,issued_policy_version,created_at,expires_at)
        SELECT a.connection_id,a.owner_id,a.kind,a.resource,a.oauth_client_id,'expired-fixture-' || n,
          a.issued_policy,a.remaining_policy,a.issued_policy_version,
          clock_timestamp()-interval '2 days',clock_timestamp()-interval '1 day'
        FROM mcp_authorizations a CROSS JOIN generate_series(1,100) n WHERE a.id=${grant.id}`;
      const firstSignIns = await (await ownerRead(connectionUrl)).json();
      expect(firstSignIns.authorizations).toHaveLength(100);
      expect(firstSignIns.authorizations.every((item: { state: string }) => item.state === "expired")).toBe(true);
      expect(firstSignIns.authorizationCursor).toBeTruthy();
      const olderSignInsUrl = `${connectionUrl}/authorizations?cursor=${firstSignIns.authorizationCursor}`;
      const olderSignIns = await (await ownerRead(olderSignInsUrl)).json();
      expect(olderSignIns.authorizationCursor).toBeNull();
      expect(olderSignIns.authorizations).toContainEqual(expect.objectContaining({ id: grant.id, state: "authorized" }));
      expect(await (await ownerRead(grantAccess)).json()).toMatchObject({
        issued: { ...defaultConnectionPolicy(org), selectedCount: null }, effective: defaultConnectionPolicy(org),
      });
      expect((await ownerRead(`${management}/${connections[1].id}/authorizations/${grant.id}/access`)).status).toBe(404);
      const originalPolicy = defaultConnectionPolicy(org);
      for (const [index, policy] of [
        { ...originalPolicy, tools: originalPolicy.tools.filter(tool => tool !== "create_link") },
        originalPolicy,
      ].entries()) {
        expect((await portalPost(management, { operationId: crypto.randomUUID(),
          proposal: { action: "set-policy", connectionId: connections[0].id, revision: detail.revision + index, policy },
        })).status).toBe(200);
      }
      const narrowed = await (await ownerRead(grantAccess)).json();
      expect(narrowed.issued.tools).toContain("create_link");
      expect(narrowed.effective.tools).not.toContain("create_link");
      const ownerOperation = crypto.randomUUID();
      const ownerProposal = { action: "revoke-oauth", authorizationId: grant.id, connectionId: connections[0].id, revision: detail.revision + 2 };
      const revokeByOwner = await portalPost(management, { operationId: ownerOperation, proposal: ownerProposal });
      expect(revokeByOwner.status).toBe(200);
      const receipt = await revokeByOwner.json();
      expect(receipt).toMatchObject({ status: "committed", receipt: { action: "revoke-oauth", authorizationId: grant.id } });
      expect(await (await fetch(`${management}/operations/${ownerOperation}`, { headers: { cookie: portal.cookie } })).json()).toEqual(receipt);
      await expect(verify(connections[0].id, ownerRevoked.access_token)).rejects.toMatchObject({ status: 401 });
      expect((await post("token", new URLSearchParams({
        grant_type: "refresh_token", refresh_token: ownerRevoked.refresh_token, client_id: metadataClientId, resource: resources[0],
      }))).status).toBe(400);
      expect(await verify(connections[0].id, secretToken)).toBe(resources[0]);
      const revokedDetail = await (await ownerRead(olderSignInsUrl)).json();
      expect(revokedDetail.authorizations).toContainEqual(expect.objectContaining({ id: grant.id, state: "revoked" }));
      expect((await (await ownerRead(grantAccess)).json()).effective).toBeNull();
      const list = await (await fetch(management, { headers: { cookie: portal.cookie } })).json();
      expect(list.connections).toContainEqual(expect.objectContaining({ id: connections[0].id, authorizationState: "authorized" }));

      // Older portal builds can still submit named credentials.
      const project = await fixture.request(`/api/organizations/${org}/projects`, portal, {
        name: "Permission test project", slug: "permission-test",
      });
      expect(project.status).toBe(201);
      const projectId = project.data.project.id as string;
      const limitedPolicy = { ...originalPolicy, projects: { mode: "selected" as const, projectIds: [] },
        tools: originalPolicy.tools.filter(tool => tool !== "list_projects"),
        capabilities: originalPolicy.capabilities.filter(capability => capability !== "analytics:read") };
      const opened = await portalPost(management, { operationId: crypto.randomUUID(),
        proposal: { action: "create", name: "Selective approval", agentLabel: "Fixture", policy: limitedPolicy },
      });
      expect(opened.status).toBe(200);
      const approvedConnection = (await opened.json()).receipt.connectionId as string;
      const approvalResource = mcpConnectionResource(origin, approvedConnection);
      const approvalUrl = `${management}/${approvedConnection}/approval-credentials`;
      const approvingDetail = async () => (await ownerRead(`${management}/${approvedConnection}`)).json();
      const originalOAuth = await authorize(approvalResource);
      const issuePat = async (label: string, policyVersion = 1) => {
        const response = await portalPost(`${management}/${approvedConnection}/tokens`, {
          operationId: crypto.randomUUID(), proposal: { action: "issue", label, policyVersion },
        });
        expect(response.status).toBe(200);
        return await response.json() as { receipt: { tokenId: string; suffix: string }; secret: string };
      };
      const selectedPat = await issuePat("Selected PAT");
      const unselectedPat = await issuePat("Unselected PAT");
      const oauthId = (await approvingDetail()).authorizations[0].id as string;
      const available = await ownerRead(approvalUrl);
      expect(available.status).toBe(200);
      const availableBody = await available.text();
      expect(availableBody.includes(selectedPat.secret) || availableBody.includes(originalOAuth.access_token)).toBe(false);
      expect(JSON.parse(availableBody)).toMatchObject({
        nextCursor: null,
        credentials: expect.arrayContaining([
          { id: oauthId, kind: "oauth", label: "Fixture", suffix: null, expiresAt: expect.any(String) },
          { id: selectedPat.receipt.tokenId, kind: "pat", label: "Selected PAT", suffix: selectedPat.receipt.suffix, expiresAt: expect.any(String) },
          { id: unselectedPat.receipt.tokenId, kind: "pat", label: "Unselected PAT", suffix: unselectedPat.receipt.suffix, expiresAt: expect.any(String) },
        ]),
      });
      const otherOwner = await fixture.signup("mcp-approval-other-owner");
      expect((await fetch(approvalUrl, { headers: { cookie: otherOwner.client.cookie } })).status).toBe(404);

      const mcpRequest = async (bearer: string, method: "tools/list" | "tools/call", params?: object) => {
        const response = await fetch(approvalResource, { method: "POST",
          headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        });
        expect(response.status).toBe(200);
        const body = await response.text();
        const data = body.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? body;
        return JSON.parse(data);
      };
      const canList = async (bearer: string) =>
        ((await mcpRequest(bearer, "tools/list")).result.tools as { name: string }[]).some(tool => tool.name === "list_projects");
      const change = (revision: number, policy: typeof originalPolicy, approvedAuthorizationIds?: string[]) => ({
        operationId: crypto.randomUUID(),
        proposal: { action: "set-policy", connectionId: approvedConnection, revision, policy, approvedAuthorizationIds },
      });

      const configured = await portalPost(management, change(1, originalPolicy));
      expect(configured.status).toBe(200);
      expect(await canList(originalOAuth.access_token)).toBe(false);
      expect(await canList(selectedPat.secret)).toBe(false);

      const foreign = await portalPost(management, change(2, limitedPolicy, [oauthId, firstPatId]));
      expect(foreign.status).toBe(409);
      expect(await approvingDetail()).toMatchObject({ revision: 2, policy: originalPolicy });
      const stale = await portalPost(management, change(1, originalPolicy, [oauthId]));
      expect(stale.status).toBe(409);
      expect(await stale.json()).toMatchObject({ code: "approval_policy_changed" });
      expect(await canList(originalOAuth.access_token)).toBe(false);

      const priorResource = "https://previous-ossie.example.test/mcp/connections/" + approvedConnection;
      await fixture.db`UPDATE mcp_authorizations SET resource=${priorResource} WHERE id=${unselectedPat.receipt.tokenId}`;
      expect((await (await ownerRead(approvalUrl)).json()).credentials).not.toContainEqual(
        expect.objectContaining({ id: unselectedPat.receipt.tokenId }),
      );
      const otherOrigin = await portalPost(management, change(2, originalPolicy, [oauthId, unselectedPat.receipt.tokenId]));
      expect(otherOrigin.status).toBe(409);
      expect(await otherOrigin.json()).toMatchObject({ code: "approval_credentials_changed" });
      expect(await canList(originalOAuth.access_token)).toBe(false);
      await fixture.db`UPDATE mcp_authorizations SET resource=${approvalResource} WHERE id=${unselectedPat.receipt.tokenId}`;

      const pendingConsent = await fetch(authorizationUrl(approvalResource, client_id, random()),
        { redirect: "manual", headers: { cookie: portal.cookie } });
      const interaction = new URL(pendingConsent.headers.get("location")!, origin).searchParams.get("interaction");
      expect(interaction).toBeTruthy();
      const pendingConsentDetails = `${management}/consent/${interaction}`;
      expect((await ownerRead(pendingConsentDetails)).status).toBe(200);
      const approval = change(2, { ...originalPolicy, tools: [...originalPolicy.tools].reverse() }, [selectedPat.receipt.tokenId, oauthId]);
      const applied = await portalPost(management, approval);
      expect(applied.status).toBe(200);
      const approved = await applied.json();
      expect(approved.receipt).toMatchObject({
        revision: 3, policyVersion: 2,
        approvedAuthorizationIds: expect.arrayContaining([selectedPat.receipt.tokenId, oauthId]),
      });
      expect(await (await portalPost(management, approval)).json()).toEqual(approved);
      expect((await ownerRead(pendingConsentDetails)).status).toBe(200);
      expect(await canList(originalOAuth.access_token)).toBe(true);
      expect(await canList(selectedPat.secret)).toBe(true);
      expect(await canList(unselectedPat.secret)).toBe(false);
      const widened = await (await ownerRead(`${management}/${approvedConnection}/authorizations/${oauthId}/access`)).json();
      expect(widened.issued.tools).not.toContain("list_projects");
      expect(widened.effective.tools).toContain("list_projects");
      const rotatedApproval = await refresh(originalOAuth.refresh_token, approvalResource);
      expect(rotatedApproval.status).toBe(200);
      const refreshedBearer = (await rotatedApproval.json()).access_token as string;
      expect(await canList(refreshedBearer)).toBe(true);

      const removed = await portalPost(management, change(3, limitedPolicy));
      expect(removed.status).toBe(200);
      expect((await ownerRead(pendingConsentDetails)).status).toBe(404);
      expect(await canList(refreshedBearer)).toBe(false);
      expect(await canList(selectedPat.secret)).toBe(false);
      const revokedPat = await portalPost(`${management}/${approvedConnection}/tokens`, {
        operationId: crypto.randomUUID(), proposal: { action: "revoke", tokenId: selectedPat.receipt.tokenId },
      });
      expect(revokedPat.status).toBe(200);
      const retired = await portalPost(management, change(4, originalPolicy, [oauthId, selectedPat.receipt.tokenId]));
      expect(retired.status).toBe(409);
      expect(await approvingDetail()).toMatchObject({ revision: 4, policy: limitedPolicy });
      expect(await canList(refreshedBearer)).toBe(false);
      expect((await (await ownerRead(approvalUrl)).json()).credentials).not.toContainEqual(
        expect.objectContaining({ id: selectedPat.receipt.tokenId }),
      );

      // The current portal saves the complete policy for every active credential.
      const otherOAuth = await authorize(approvalResource, metadataClientId);
      const retiredExpires = await issuePat("Expired PAT", 3);
      const oldEndpointPat = await issuePat("Old endpoint PAT", 3);
      await fixture.db`UPDATE mcp_authorizations
        SET created_at=clock_timestamp()-interval '2 days',expires_at=clock_timestamp()-interval '1 day'
        WHERE id=${retiredExpires.receipt.tokenId}`;
      await fixture.db`UPDATE mcp_authorizations SET resource=${priorResource} WHERE id=${oldEndpointPat.receipt.tokenId}`;
      const applyToActive = (revision: number, policy: typeof originalPolicy) => ({
        operationId: crypto.randomUUID(),
        proposal: { action: "set-policy", connectionId: approvedConnection, revision, policy, applyToAllActive: true },
      });
      const readEffectivePolicy = (bearer: string) => withMcpAuthority(fixture.db, {
        origin, connectionId: approvedConnection, authorization: `Bearer ${bearer}`,
      }, async (_tx, principal) => effectiveMcpPolicy(principal));
      const existingBearers = [refreshedBearer, otherOAuth.access_token, unselectedPat.secret];
      const call = (bearer: string, name: string, args: object) =>
        mcpRequest(bearer, "tools/call", { name, arguments: args });
      const analytics = (bearer: string) =>
        call(bearer, "get_analytics", { target: { kind: "project", project_id: projectId } });
      for (const bearer of existingBearers) {
        expect(await readEffectivePolicy(bearer)).toEqual(limitedPolicy);
        expect((await analytics(bearer)).result?.structuredContent).toBeUndefined();
      }
      const updateAll = applyToActive(4, originalPolicy);
      const appliedToAll = await portalPost(management, updateAll);
      expect(appliedToAll.status).toBe(200);
      const allReceipt = await appliedToAll.json();
      expect(allReceipt.receipt).toMatchObject({ revision: 5, policyVersion: 4, approvedAuthorizationCount: 3 });
      expect(await (await portalPost(management, updateAll)).json()).toEqual(allReceipt);
      for (const bearer of existingBearers) {
        expect(await canList(bearer)).toBe(true);
        expect(await readEffectivePolicy(bearer)).toEqual(originalPolicy);
        expect((await call(bearer, "list_projects", {})).result.structuredContent.projects).toContainEqual(
          expect.objectContaining({ id: projectId }),
        );
        expect((await analytics(bearer)).result.structuredContent).toMatchObject({ projectId, totalLinks: 0 });
      }
      for (const bearer of [selectedPat.secret, retiredExpires.secret, oldEndpointPat.secret]) {
        await expect(readEffectivePolicy(bearer)).rejects.toMatchObject({ status: 401 });
      }
      const futurePat = await issuePat("Future PAT", 4);
      expect(await readEffectivePolicy(futurePat.secret)).toEqual(originalPolicy);
      // Keep the directory tool and analytics capability selected while removing the Project.
      const noProjects = { ...originalPolicy, projects: limitedPolicy.projects };
      const projectRemoval = await portalPost(management, applyToActive(5, noProjects));
      expect(projectRemoval.status).toBe(200);
      for (const bearer of [...existingBearers, futurePat.secret]) {
        expect((await call(bearer, "list_projects", {})).result.structuredContent.projects).toEqual([]);
        expect((await analytics(bearer)).result).toMatchObject({ isError: true });
      }
      // Restore the Project while removing the tool and analytics data access.
      const toolsAndDataRemoved = { ...limitedPolicy, projects: originalPolicy.projects };
      const removeForAll = await portalPost(management, applyToActive(6, toolsAndDataRemoved));
      expect(removeForAll.status).toBe(200);
      expect((await removeForAll.json()).receipt).toMatchObject({ approvedAuthorizationCount: 4 });
      for (const bearer of [...existingBearers, futurePat.secret]) {
        expect(await canList(bearer)).toBe(false);
        expect(await readEffectivePolicy(bearer)).toEqual(toolsAndDataRemoved);
        expect((await call(bearer, "list_projects", {})).result?.structuredContent).toBeUndefined();
        expect((await analytics(bearer)).result?.structuredContent).toBeUndefined();
      }

      // Password changes retain this portal cookie. Requests blocked in client
      // discovery must still be retired before they can open fresh consent.
      const pending = fetch(authorizationUrl(resources[0], slowClient, random()), { redirect: "manual", headers: { cookie: portal.cookie } });
      try {
        await Promise.race([metadataEntered.promise, pending.then(() => { throw new Error("Expected suspended metadata discovery."); })]);
        const changed = await fixture.request("/api/account/password", portal, {
          currentPassword: "test-password-123", newPassword: "new-test-password-123", confirmation: "new-test-password-123",
        });
        expect(changed.status).toBe(200);
      } finally {
        metadataResume.resolve();
      }
      expect((await pending).status).toBe(404);
      const renewed = await authorize(resources[0], slowClient);
      expect(await verify(connections[0].id, renewed.access_token)).toBe(resources[0]);
      const globalLogout = await portalPost(origin + "/api/account/sign-out-everywhere", { operationId: crypto.randomUUID() });
      expect(globalLogout.status).toBe(200);
      await expect(verify(connections[0].id, renewed.access_token)).rejects.toMatchObject({ status: 401 });
      expect((await post("token", new URLSearchParams({
        grant_type: "refresh_token", refresh_token: renewed.refresh_token, client_id: slowClient, resource: resources[0],
      }))).status).toBe(400);
      for (let index = 0; index < 60; index++) {
        expect((await post("register", "malformed content type")).status).toBe(400);
      }
      const limited = await post("register", "malformed content type");
      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    } finally {
      server?.stop(true);
      await routes?.close();
      await pool?.end();
      await fixture.teardown();
    }
  }, 30_000);
});
