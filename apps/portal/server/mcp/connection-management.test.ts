import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { ApiError } from "../core";
import { createHttpFixture, type Client } from "../http-test-fixture";
import { createMcpManagementAdmission, createMcpConnectionManagement, pruneMcpConnectionReceipts } from "./connection-management";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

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

test("editing a selected connection keeps unavailable Projects unless the owner explicitly removes them", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_management" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const admin = await fixture.signup("mcp-management-admin");
    const owner = await fixture.signup("mcp-management-member");
    const org = await fixture.organization(admin.client, "mcp-management-scope");
    await fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${org},${owner.userId},'member')`;
    const createProject = async (name: string) => {
      const project = await fixture.request(`/api/organizations/${org}/projects`, admin.client, { name, slug: name });
      expect(project.status).toBe(201);
      return project.data.project.id as string;
    };
    const first = await createProject("first");
    const second = await createProject("second");
    const inaccessible = await createProject("inaccessible");
    const restore = (project: string) => fixture.db`INSERT INTO project_memberships(project_id,organization_id,user_id,role)
      VALUES (${project},${org},${owner.userId},'member')`;
    const remove = (project: string) => fixture.db`DELETE FROM project_memberships
      WHERE project_id=${project} AND user_id=${owner.userId}`;
    await restore(first);
    await restore(second);

    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const path = fixture.origin + "/api/account/agent-connections";
    const headers = { cookie: owner.client.cookie, origin: fixture.origin, "content-type": "application/json" };
    const submit = async (proposal: object) => (await manage(new Request(path, {
      method: "POST", headers, body: JSON.stringify({ operationId: crypto.randomUUID(), proposal }),
    })))!.json();
    const full = defaultConnectionPolicy(org);
    const selectedPolicy = { ...full, projects: { mode: "selected", projectIds: [first, second] } };
    const { receipt: { connectionId } } = await submit({ action: "create", name: "Scope", agentLabel: "Other", policy: selectedPolicy });
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const issued = await tokens(new Request(`${path}/${connectionId}/tokens`, {
      method: "POST", headers, body: JSON.stringify({
        operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Selected Project access", policyVersion: 1 },
      }),
    }));
    const { receipt: { tokenId } } = await issued!.json();
    const access = async () => (await manage(new Request(`${path}/${connectionId}/authorizations/${tokenId}/access`, { headers })))!.json();
    const detail = async () => (await manage(new Request(path + "/" + connectionId, { headers })))!.json();
    const setPolicy = (revision: number, policy: object, removedProjectIds?: string[], removeUnavailableProjects?: true) =>
      submit({ action: "set-policy", connectionId, revision, policy, removedProjectIds, removeUnavailableProjects });

    await remove(second);
    const hidden = await detail();
    expect(hidden.policy.projects).toEqual({ mode: "selected", projectIds: [first] });
    expect(hidden.unavailableProjects).toBe(1);
    expect(JSON.stringify(hidden)).not.toContain(second);
    const visiblePolicy = { ...hidden.policy, tools: ["list_projects"] };
    const { receipt: { revision: narrowed } } = await setPolicy(hidden.revision, visiblePolicy, []);
    expect((await detail()).unavailableProjects).toBe(1);
    await expect(setPolicy(narrowed, {
      ...visiblePolicy, projects: { mode: "selected", projectIds: [first, inaccessible] },
    }, [])).rejects.toMatchObject({ status: 404 });

    // Access was restored after the owner opened the form. Only the unchecked
    // Project is removed, even though the rediscovered Project is absent in the request.
    await restore(second);
    const withoutFirst = { ...visiblePolicy, projects: { mode: "selected", projectIds: [] } };
    await expect(submit({
      action: "set-policy", connectionId, revision: narrowed, policy: withoutFirst,
      removedProjectIds: [first], applyToAllActive: true,
    })).rejects.toMatchObject({ status: 409, data: { code: "approval_policy_changed" } });
    const restored = await detail();
    expect(restored.revision).toBe(narrowed);
    expect(restored.policy.projects.projectIds.toSorted()).toEqual([first, second].sort());
    const { receipt: { revision: selected } } = await setPolicy(narrowed, withoutFirst, [first], true);
    expect((await detail()).policy.projects).toEqual({ mode: "selected", projectIds: [second] });
    expect((await detail()).policy.tools).toEqual(["list_projects"]);
    expect((await access()).effective).toMatchObject({ projects: { mode: "selected", projectIds: [second] }, tools: ["list_projects"] });

    await remove(second);
    const { receipt: { revision: removed } } = await setPolicy(selected, withoutFirst, [], true);
    expect((await detail()).unavailableProjects).toBe(0);
    await restore(second);
    expect((await detail()).policy.projects).toEqual({ mode: "selected", projectIds: [] });
    expect((await access()).effective.projects).toEqual({ mode: "selected", projectIds: [] });

    const withSecond = { ...withoutFirst, projects: { mode: "selected", projectIds: [second] } };
    const { receipt: { revision: reselected } } = await setPolicy(removed, withSecond, []);
    await remove(second);
    const { receipt: { revision: all } } = await setPolicy(reselected, full);
    expect((await detail()).policy.projects).toEqual({ mode: "all" });
    expect((await access()).effective.projects).toEqual({ mode: "selected", projectIds: [] });
    await setPolicy(all, withoutFirst);
    await restore(second);
    expect((await detail()).policy.projects).toEqual({ mode: "selected", projectIds: [] });
  } finally {
    await fixture.teardown();
  }
}, 30_000);
