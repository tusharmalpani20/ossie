import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { extensionChallenge, extensionDigest } from "../extension-protocol";
import { createHttpFixture, type Client } from "../http-test-fixture";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { createMcpSignOutEverywhere, signOutEverywherePath } from "./sign-out-everywhere";

test("global sign-out retires existing and pending account credentials and recovers without signing out a new login", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_sign_out" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const label = "mcp-sign-out-owner";
    const owner = await fixture.signup(label);
    const other = await fixture.signup("mcp-sign-out-other");
    const organization = await fixture.organization(owner.client, "mcp-sign-out");
    const login = async () => {
      const client: Client = { cookie: "" };
      expect((await fixture.request("/api/auth/signin", client, { email: label + "@example.test", password: "test-password-123" })).status).toBe(200);
      return client;
    };
    const second = await login();
    const instanceId = (await fixture.request("/.well-known/ossie")).data.instance.id;
    const random = () => randomBytes(32).toString("base64url");
    async function approveExtension() {
      const code = random(), codeVerifier = random(), credential = random();
      const approval = await fixture.request("/api/extension/authorizations", owner.client, {
        operationId: crypto.randomUUID(), instanceId, code,
        codeChallenge: extensionChallenge(codeVerifier), credentialDigest: extensionDigest(credential),
      });
      expect(approval.status).toBe(201);
      return { instanceId, code, codeVerifier, credential };
    }
    const pending = await approveExtension();
    const active = await approveExtension();
    const exchange = (body: typeof active) => fetch(fixture.origin + "/api/extension/session/exchange", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    expect((await exchange(active)).status).toBe(201);
    const extensionSession = () => fixture.request("/api/extension/session", undefined, undefined, { Authorization: `Bearer ${active.credential}` });
    expect((await extensionSession()).status).toBe(200);

    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const signOut = createMcpSignOutEverywhere(fixture.db, fixture.origin, admission);
    const path = "/api/account/agent-connections";
    const browser = (url: string, client: Client, body?: object, origin = fixture.origin) => new Request(fixture.origin + url, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { origin, cookie: client.cookie, "content-type": "application/json" },
    });
    const created = await (await manage(browser(path, owner.client, { operationId: crypto.randomUUID(),
      proposal: { action: "create", name: "Retained", agentLabel: "Other", policy: defaultConnectionPolicy(organization) },
    })))!.json();
    const connectionId = created.receipt.connectionId as string;
    const token = await (await tokens(browser(`${path}/${connectionId}/tokens`, owner.client, {
      operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Existing", policyVersion: 1 },
    })))!.json();
    const verify = () => withMcpAuthority(fixture.db, {
      origin: fixture.origin, connectionId, authorization: `Bearer ${token.secret}`,
    }, async () => true);
    expect(await verify()).toBe(true);
    const body = { operationId: crypto.randomUUID() };
    await expect(signOut(browser(signOutEverywherePath, owner.client, body, "https://untrusted.example"))).rejects.toMatchObject({ status: 403 });
    const response = (await signOut(browser(signOutEverywherePath, owner.client, body)))!;
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    const receipt = await response.json();
    expect(receipt).toMatchObject({
      status: "committed", receipt: { action: "sign-out-everywhere", sessionsRevoked: 3, extensionApprovalsRevoked: 1, mcpAuthorizationsRevoked: 1 },
    });
    for (const browserSession of [owner.client, second]) expect((await fixture.request("/api/session", browserSession)).data.user).toBeNull();
    expect((await fixture.request("/api/session", other.client)).data.user.id).toBe(other.userId);
    expect((await extensionSession()).status).toBe(401);
    expect((await exchange(pending)).status).toBe(410);
    await expect(verify()).rejects.toMatchObject({ status: 401 });
    const operationPath = `${path}/operations/${body.operationId}`;
    await expect(manage(browser(operationPath, owner.client))).rejects.toMatchObject({ status: 401 });
    expect(await (await manage(browser(operationPath, other.client)))!.json()).toEqual({ status: "absent" });
    const fresh = await login();
    expect(await (await manage(browser(operationPath, fresh)))!.json()).toEqual(receipt);
    const repeat = (await signOut(browser(signOutEverywherePath, fresh, body)))!;
    expect(repeat.headers.get("set-cookie")).toBeNull();
    expect(await repeat.json()).toEqual(receipt);
    expect((await fixture.request("/api/session", fresh)).data.user.id).toBe(owner.userId);
    expect((await (await manage(browser(`${path}/${connectionId}`, fresh)))!.json()).revoked).toBe(false);
    expect(await fixture.db`SELECT id FROM audit_events WHERE actor_id=${owner.userId} AND operation='user.sessions.revoked'`).toHaveLength(1);
  } finally {
    await fixture.teardown();
  }
}, 30_000);
