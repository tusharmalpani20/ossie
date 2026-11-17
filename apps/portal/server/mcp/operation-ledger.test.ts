import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createHttpFixture } from "../http-test-fixture";
import { mcpConnectionResource, withMcpAuthority } from "./access-credentials";
import { migrateMcp } from "./migrate";
import { commitMcpOperation, mcpProposalDigest, pruneMcpOperationReceipts, readMcpOperation } from "./operation-ledger";

test("operation recovery commits once, rolls back with its effect and retains only an expired marker", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_ledger" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-ledger");
    const org = await fixture.organization(owner.client, "mcp-ledger");
    const policy = JSON.stringify(defaultConnectionPolicy(org));
    const [conn] = await fixture.db`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
      VALUES (${owner.userId},${org},'Fixture','Other',${policy}::text::jsonb) RETURNING id::text`;
    const [grant] = await fixture.db`INSERT INTO mcp_authorizations
      (connection_id,owner_id,kind,resource,issued_policy,remaining_policy,issued_policy_version,expires_at)
      VALUES (${conn.id},${owner.userId},'pat',${mcpConnectionResource(fixture.origin,conn.id)},
        ${policy}::text::jsonb,${policy}::text::jsonb,1,clock_timestamp()+interval '30 days') RETURNING id::text`;
    const token = randomBytes(32).toString("base64url");
    await fixture.db`INSERT INTO mcp_access_credentials
      (authorization_id,connection_id,owner_id,kind,credential_digest,expires_at)
      VALUES (${grant.id},${conn.id},${owner.userId},'pat',${createHash("sha256").update(token).digest("hex")},
        clock_timestamp()+interval '30 days')`;

    const request = { origin: fixture.origin, connectionId: conn.id, authorization: `Bearer ${token}` };
    const original = {
      operationId: crypto.randomUUID(), tool: "create_draft" as const,
      proposalDigest: mcpProposalDigest({ initial: { title: "Fixture" }, target: org }), target: { projectId: org },
    };
    expect(original.proposalDigest).toBe(mcpProposalDigest({ target: org, initial: { title: "Fixture" } }));
    const read = (pending = false) => withMcpAuthority(fixture.db, request, (tx, principal) =>
      readMcpOperation(tx, principal, original, async () => ({ private: false }), () => pending));
    expect(await read()).toEqual({ state: "absent" });
    expect(await read(true)).toEqual({ state: "running" });
    const commit = (identity: typeof original, fail = false) => withMcpAuthority(fixture.db, request, (tx, principal) =>
      commitMcpOperation(tx, principal, identity, async () => {
        await tx`UPDATE organizations SET name=name||' changed' WHERE id=${org}`;
        if (fail) throw new Error("Rollback fixture");
        return { state: "committed", result: { title: "Private title" } };
      }, async value => value));
    await expect(commit(original, true)).rejects.toThrow("Rollback fixture");
    expect(await read()).toEqual({ state: "absent" });
    expect(await commit(original)).toEqual({ state: "committed", result: { title: "Private title" } });
    expect(await commit(original)).toEqual({ state: "committed", result: { title: "Private title" } });
    expect(await read()).toEqual({ state: "committed", result: { private: false } });
    await expect(commit({ ...original, proposalDigest: "b".repeat(64) })).rejects.toMatchObject({ status: 409 });

    await fixture.db`UPDATE mcp_operation_ledger SET completed_at=clock_timestamp()-interval '31 days'
      WHERE operation_id=${original.operationId}::uuid`;
    await pruneMcpOperationReceipts(fixture.db);
    expect(await commit(original)).toEqual({ state: "gone" });
    const [marker] = await fixture.db`SELECT result,tool,proposal_digest FROM mcp_operation_ledger
      WHERE operation_id=${original.operationId}::uuid`;
    expect(marker).toEqual({ result: null, tool: null, proposal_digest: null });
    const [organization] = await fixture.db`SELECT name FROM organizations WHERE id=${org}`;
    expect(organization.name).toBe("mcp-ledger changed");
  } finally {
    await fixture.teardown();
  }
}, 30_000);
