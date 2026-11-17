import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createHttpFixture } from "../http-test-fixture";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

test("PATs reveal once, enforce the active limit, and cut over atomically on replacement", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_tokens" });
  let releaseBody: () => void = () => {};
  let pendingRequest: Promise<unknown> | undefined;
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-pat-owner");
    const org = await fixture.organization(owner.client, "mcp-pat");
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const collection = "/api/account/agent-connections";
    function request(path: string, body?: object) {
      return new Request(fixture.origin + path, {
        method: body ? "POST" : "GET", body: body && JSON.stringify(body),
        headers: { origin: fixture.origin, cookie: owner.client.cookie, "content-type": "application/json" },
      });
    }
    const created = await (await manage(request(collection, {
      operationId: crypto.randomUUID(),
      proposal: { action: "create", name: "PAT test", agentLabel: "Other", policy: defaultConnectionPolicy(org) },
    })))!.json();
    const connectionId = created.receipt.connectionId as string;
    const tokenPath = `${collection}/${connectionId}/tokens`;
    const issue = () => ({ operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Script", policyVersion: 1 } });
    async function change(body: object) {
      return (await tokens(request(tokenPath, body)))!.json();
    }
    const original = issue();
    const first = await change(original);
    expect(first.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.receipt.suffix).toBe(first.secret.slice(-4));
    expect((await change(original)).secret).toBeUndefined();
    const receipt = await (await manage(request(`${collection}/operations/${original.operationId}`)))!.json();
    expect(receipt.secretUnavailable).toBe(true);
    expect(JSON.stringify(receipt)).not.toContain(first.secret);
    const lifetime = Date.parse(first.receipt.expiresAt) - Date.now();
    expect(lifetime).toBeGreaterThan(29 * 86_400_000);
    expect(lifetime).toBeLessThanOrEqual(30 * 86_400_000);

    await Promise.all(Array.from({ length: 3 }, () => change(issue())));
    const race = await Promise.allSettled([change(issue()), change(issue())]);
    expect(race.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(race.find(result => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const replacement = await change({
      operationId: crypto.randomUUID(),
      proposal: { action: "replace", label: "Replacement", days: 7, policyVersion: 1, tokenId: first.receipt.tokenId },
    });
    const verify = (secret: string) => withMcpAuthority(fixture.db, {
      origin: fixture.origin, connectionId, authorization: `Bearer ${secret}`,
    }, async (_tx, principal) => principal.lineage);
    await expect(verify(first.secret)).rejects.toMatchObject({ status: 401 });
    expect(await verify(replacement.secret)).toMatchObject({ kind: "pat", authorizationId: replacement.receipt.tokenId });
    const listed = await (await tokens(request(tokenPath)))!.json();
    expect(listed.tokens.filter((row: { revokedAt: string | null }) => row.revokedAt === null)).toHaveLength(5);
    expect(JSON.stringify(listed)).not.toContain(replacement.secret);
    let bodyRead: () => void = () => {};
    const reading = new Promise<void>(resolve => { bodyRead = resolve; });
    const resume = new Promise<void>(resolve => { releaseBody = resolve; });
    const pendingIssue = issue();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        bodyRead();
        await resume;
        controller.enqueue(new TextEncoder().encode(JSON.stringify(pendingIssue)));
        controller.close();
      },
    }, { highWaterMark: 0 });
    pendingRequest = tokens(new Request(fixture.origin + tokenPath, {
      method: "POST", body,
      headers: { origin: fixture.origin, cookie: owner.client.cookie, "content-type": "application/json" },
    })).then(response => ({ response }), error => ({ error }));
    await reading;
    const password = await fixture.request("/api/account/password", owner.client, {
      currentPassword: "test-password-123", newPassword: "new-test-password-123", confirmation: "new-test-password-123",
    });
    expect(password.status).toBe(200);
    releaseBody();
    expect(await pendingRequest).toMatchObject({ error: { status: 409 } });
    await expect(verify(replacement.secret)).rejects.toMatchObject({ status: 401 });
    expect((await fixture.db`SELECT count(*)::int AS active FROM mcp_authorizations
      WHERE owner_id=${owner.userId} AND revoked_at IS NULL`)[0].active).toBe(0);
    expect((await (await manage(request(`${collection}/operations/${pendingIssue.operationId}`)))!.json()).status).toBe("absent");
    // The initiating portal session remains usable; only its pre-change issuance is retired.
    const fresh = await change(issue());
    expect(await verify(fresh.secret)).toMatchObject({ kind: "pat", authorizationId: fresh.receipt.tokenId });
    expect((await (await manage(request(collection)))!.json()).connections[0]).toMatchObject({ id: connectionId, revoked: false });
  } finally {
    releaseBody();
    await pendingRequest;
    await fixture.teardown();
  }
}, 30_000);
