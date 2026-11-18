import { expect, test } from "bun:test";
import { sourceRef } from "@ossie/mcp/contracts";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createCollaboration } from "../collaboration";
import { createHttpFixture } from "../http-test-fixture";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { createDraftReceiptGuard, draftCreationBinding } from "./creation-tool";
import { authorizeMcpDemoEditResult } from "./demo-edit";
import { authorizeMcpDocumentEditResult } from "./document-edit";
import { draftEditBindings } from "./edit-tools";
import { migrateMcp } from "./migrate";
import { pruneMcpOperationReceipts } from "./operation-ledger";
import { operationStatusBinding } from "./operation-status";
import { createMcpPersonalTokens } from "./personal-tokens";
import { readMcpFetchedPage } from "./readable-page";
import { createMcpResourceTransport } from "./transport";

test("native MCP creation and status share pre-parse admission and exact receipt authority", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_status" });
  let transport: ReturnType<typeof createMcpResourceTransport> | undefined;
  let rooms: Awaited<ReturnType<typeof createCollaboration>> | undefined;
  const release = Promise.withResolvers<void>();
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-status-owner");
    const org = await fixture.organization(owner.client, "mcp-status");
    const project = await fixture.request(`/api/organizations/${org}/projects`, owner.client, { name: "MCP status", slug: "mcp-status" });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id as string;
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const browser = (path: string, input: object) => new Request(fixture.origin + path, {
      method: "POST", body: JSON.stringify(input),
      headers: { "Content-Type": "application/json", Origin: fixture.origin, cookie: owner.client.cookie },
    });
    const management = "/api/account/agent-connections";
    async function connection(name: string) {
      const created = await (await manage(browser(management, {
        operationId: crypto.randomUUID(), proposal: { action: "create", name, agentLabel: "Other", policy: defaultConnectionPolicy(org) },
      })))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(browser(`${management}/${connectionId}/tokens`, {
        operationId: crypto.randomUUID(), proposal: { action: "issue", policyVersion: 1, label: name },
      })))!.json();
      return { id: connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const first = await connection("First agent");
    const second = await connection("Second agent");
    rooms = await createCollaboration(fixture.db, fixture.origin);
    transport = createMcpResourceTransport(fixture.db, fixture.origin, [
      draftCreationBinding(fixture.db, { origin: fixture.origin }),
      ...draftEditBindings(fixture.db, rooms),
      operationStatusBinding(fixture.db, {
        create_draft: createDraftReceiptGuard,
        update_document_block: authorizeMcpDocumentEditResult, update_demo_screen: authorizeMcpDemoEditResult,
      }),
    ]);
    function message(name: string, args: object) {
      return JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    }
    async function call(target: typeof first, body: BodyInit) {
      const init = { method: "POST", body, duplex: "half", headers: {
        "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: target.authorization,
      } } as const;
      const response = await transport!.fetch(new Request(`${fixture.origin}/mcp/connections/${target.id}`, init));
      expect(response?.status).toBe(200);
      const text = await response!.text();
      const data = text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text;
      return JSON.parse(data).result;
    }
    const proposal = { tool: "create_draft", arguments: { kind: "document", project_id: projectId,
      operation_id: crypto.randomUUID(), title: "Created during admission", summary: "Exact status",
      initial_content: { sections: [{ title: "Guide", blocks: [{ type: "header", title: "Start here" }] }] } } };
    const observed = Promise.withResolvers<void>();
    const delayed = new ReadableStream<Uint8Array>({
      async pull(controller) {
        observed.resolve();
        await release.promise;
        controller.enqueue(new TextEncoder().encode(message("create_draft", proposal.arguments)));
        controller.close();
      },
    }, { highWaterMark: 0 });
    const pending = call(first, delayed);
    const check = (target: typeof first, input: object) => call(target, message("get_operation_status", input));
    await Promise.race([observed.promise, pending.then(() => { throw new Error("Expected a blocked request body."); })]);
    expect((await check(first, { proposal })).structuredContent).toEqual({ state: "running" });
    release.resolve();
    const effect = (await pending).structuredContent;
    expect(effect).toMatchObject({ state: "committed", result: { operation_id: proposal.arguments.operation_id } });
    expect((await check(first, { proposal })).structuredContent).toEqual(effect);
    expect((await check(first, { operation_id: proposal.arguments.operation_id, proposal_digest: effect.result.proposal_digest,
      target: { tool: "create_draft", project_id: projectId } })).structuredContent).toEqual(effect);
    expect((await check(second, { proposal })).isError).toBe(true);
    expect((await check(second, { operation_id: proposal.arguments.operation_id })).structuredContent).toEqual({ state: "absent" });
    const changed = { ...proposal, arguments: { ...proposal.arguments, title: "Changed proposal" } };
    expect((await check(first, { proposal: changed })).isError).toBe(true);
    const absent = { ...proposal, arguments: { ...proposal.arguments, operation_id: crypto.randomUUID() } };
    expect((await check(first, { proposal: absent })).structuredContent).toEqual({ state: "absent" });
    expect(await fixture.db`SELECT id FROM contents WHERE project_id=${projectId}`).toHaveLength(1);

    const current = (saved: unknown, nodeId: string) => withMcpAuthority(fixture.db, {
      origin: fixture.origin, connectionId: first.id, authorization: first.authorization,
    }, (tx, principal) => readMcpFetchedPage(tx, principal, { source: sourceRef.parse(saved), node_id: nodeId }, "test-cursor"));
    async function checkEdit(tool: string, saved: unknown, nodeId: string, patch: object) {
      const page = await current(saved, nodeId);
      const guard = page.nodes[0]?.edit_guard;
      if (!guard) throw new Error("Expected an authorized editable node.");
      const args = {
        operation_id: crypto.randomUUID(), content_id: page.source.content_id,
        [tool === "update_document_block" ? "block_id" : "screen_id"]: nodeId,
        generation: guard.generation, revision: guard.revision, draft_digest: guard.draft_digest, target_digest: guard.target_digest, patch,
      };
      const response = (await call(first, message(tool, args))).structuredContent;
      expect(response).toMatchObject({ state: "committed", result: { source: { revision: 2 } } });
      expect((await check(first, { proposal: { tool, arguments: args } })).structuredContent).toEqual(response);
      expect((await current(response.result.source, nodeId)).nodes[0]?.title).toBe("Changed through MCP");
    }
    await checkEdit("update_document_block", effect.result.source, effect.result.sections[0].blocks[0].id,
      { type: "header", title: "Changed through MCP" });
    const demo = (await call(first, message("create_draft", {
      operation_id: crypto.randomUUID(), project_id: projectId, kind: "demo", title: "Demo from MCP",
      initial_content: { chapters: [{ title: "Intro", screens: [{
        type: "finish", title: "Finish", body: "Done", action: "finish",
      }] }] },
    }))).structuredContent;
    expect(demo.state).toBe("committed");
    await checkEdit("update_demo_screen", demo.result.source, demo.result.chapters[0].screens[0].id,
      { type: "finish", title: "Changed through MCP" });

    const expired = { operation_id: proposal.arguments.operation_id };
    await fixture.db`UPDATE mcp_operation_ledger SET completed_at=clock_timestamp()-interval '31 days'
      WHERE actor_id=${owner.userId} AND operation_id=${expired.operation_id}::uuid`;
    expect((await check(first, expired)).structuredContent).toEqual({ state: "gone" });
    await pruneMcpOperationReceipts(fixture.db);
    expect((await check(first, expired)).structuredContent).toEqual({ state: "gone" });
    expect((await check(first, { proposal })).structuredContent).toEqual({ state: "gone" });
  } finally {
    release.resolve();
    await transport?.close();
    await rooms?.close();
    await fixture.teardown();
  }
}, 30_000);
