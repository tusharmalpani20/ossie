import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { ApiError } from "../core";
import { createHttpFixture, type Client } from "../http-test-fixture";
import { createMcpManagementAdmission, createMcpConnectionManagement, pruneMcpConnectionReceipts } from "./connection-management";
import { migrateMcp } from "./migrate";

test("connection commands recover exactly, hide other owners and keep only expired used IDs", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_management" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-management-owner");
    const foreign = await fixture.signup("mcp-management-foreign");
    const org = await fixture.organization(owner.client, "mcp-management");
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, createMcpManagementAdmission());
    const path = "/api/account/agent-connections";
    async function request(actor: Client, suffix = "", body?: object, origin = fixture.origin) {
      const response = await manage(new Request(fixture.origin + path + suffix, {
        method: body ? "POST" : "GET",
        headers: { cookie: actor.cookie, origin, "content-type": "application/json" },
        body: body && JSON.stringify(body),
      }));
      if (!response) throw new Error("Expected a management response.");
      return response.json();
    }

    const create = {
      operationId: crypto.randomUUID(),
      proposal: { action: "create", name: "First", agentLabel: "Other", policy: defaultConnectionPolicy(org) },
    };
    await expect(request(owner.client, "", create, "https://example.test")).rejects.toBeInstanceOf(ApiError);
    const original = await request(owner.client, "", create);
    expect(original.status).toBe("committed");
    expect(await request(owner.client, "", create)).toEqual(original);
    await expect(request(owner.client, "", { ...create, proposal: { ...create.proposal, name: "Changed" } }))
      .rejects.toMatchObject({ status: 409 });
    expect((await request(foreign.client)).connections).toEqual([]);
    const status = "/operations/" + create.operationId;
    expect(await request(foreign.client, status)).toEqual({ status: "absent" });
    expect(await request(owner.client, status)).toEqual(original);
    expect((await request(owner.client)).connections).toHaveLength(1);

    await fixture.db`UPDATE mcp_connection_operations SET completed_at=clock_timestamp()-interval '31 days'
      WHERE operation_id=${create.operationId}::uuid`;
    await pruneMcpConnectionReceipts(fixture.db);
    expect(await request(owner.client, status)).toEqual({ status: "gone" });
    await expect(request(owner.client, "", create)).rejects.toMatchObject({ status: 410 });
    const [marker] = await fixture.db`SELECT proposal_digest,receipt,completed_at FROM mcp_connection_operations
      WHERE operation_id=${create.operationId}::uuid`;
    expect(marker).toEqual({ proposal_digest: null, receipt: null, completed_at: null });

    const { connectionId, revision } = original.receipt;
    expect((await request(owner.client, "/" + connectionId)).policy).toEqual(create.proposal.policy);
    await expect(request(foreign.client, "/" + connectionId)).rejects.toMatchObject({ status: 404 });
    const revoke = { operationId: crypto.randomUUID(), proposal: { action: "revoke", connectionId, revision } };
    await expect(request(foreign.client, "", revoke)).rejects.toMatchObject({ status: 404 });
    await fixture.db`DELETE FROM organization_memberships WHERE organization_id=${org} AND user_id=${owner.userId}`;
    expect((await request(owner.client)).connections[0].organization).toBeNull();
    expect((await request(owner.client, "/" + connectionId)).policy).toBeNull();
    const revoked = await request(owner.client, "", revoke);
    expect(revoked.receipt.action).toBe("revoke");
    expect((await request(owner.client)).connections[0].revoked).toBe(true);
  } finally {
    await fixture.teardown();
  }
}, 30_000);
