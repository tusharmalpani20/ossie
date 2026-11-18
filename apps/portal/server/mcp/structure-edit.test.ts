import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("MCP structure edits preserve stable IDs, recover duplicates and review removal impact", async () => {
  const fixture = await createMountedMcpFixture();
  try {
    const { native, origin } = fixture;
    const owner = await native.signup("mcp-structure-owner");
    const organizationId = await native.organization(owner.client, "mcp-structure");
    const project = await native.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Structure revisions", slug: "structure" });
    expect(project.status).toBe(201);
    const projectId = project.data.project.id as string;
    await fixture.start();
    const root = "/api/account/agent-connections";
    async function account(path: string, proposal: object) {
      const response = await fetch(origin + path, {
        method: "POST", headers: { origin, cookie: owner.client.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), proposal }),
      });
      expect(response.status).toBe(200);
      return response.json();
    }
    const policy = defaultConnectionPolicy(organizationId);
    const { receipt: { connectionId } } = await account(root, { action: "create", name: "Structure acceptance",
      agentLabel: "Other", policy: { ...policy, tools: [...new Set([...policy.tools, "edit_draft_structure"])] } });
    const { secret } = await account(`${root}/${connectionId}/tokens`, { action: "issue", label: "Test", policyVersion: 1 });
    async function call(name: string, args: object) {
      const response = await fetch(origin + "/mcp/connections/" + connectionId, {
        method: "POST", headers: { Authorization: "Bearer " + secret,
          "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      });
      expect(response.status).toBe(200);
      const body = await response.text();
      const reply = JSON.parse(body.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? body);
      return reply.error ? { isError: true, error: reply.error } : reply.result;
    }
    async function run(name: string, args: object, state = "committed") {
      const reply = await call(name, args);
      expect(reply).toMatchObject({ structuredContent: { state } });
      return reply.structuredContent.result;
    }
    const uuid = () => crypto.randomUUID();
    const fence = (source: { content_id: string; generation: number; revision: number; draft_digest: string }) => {
      const { content_id, generation, revision, draft_digest } = source;
      return { content_id, generation, revision, draft_digest };
    };
    const document = await run("create_draft", { operation_id: uuid(), project_id: projectId, kind: "document", title: "Guide",
      initial_content: { sections: [{ title: "Start", blocks: [{ type: "step", title: "Open", body: "Open the dashboard." }] }] } });
    const original = document.sections[0].blocks[0].id;
    const edit = "edit_draft_structure";
    const target = await run(edit, { operation_id: uuid(), ...fence(document.source),
      action: { type: "insert", node: { type: "section", title: "Destination" } } });
    const retry = { operation_id: uuid(), ...fence(target.source),
      action: { type: "move", node_id: original, parent_id: target.node_id } };
    const moved = await run(edit, retry);
    expect(moved.order).toEqual([{ id: document.sections[0].id, children: [] }, { id: target.node_id, children: [original] }]);
    expect(await run(edit, retry)).toEqual(moved);
    const nativeMoves = await native.db`SELECT operation_id::text FROM document_move_operations WHERE block_id=${original}`;
    expect(nativeMoves).toEqual([{ operation_id: retry.operation_id }]);
    const stale = await call(edit, { ...retry, operation_id: uuid() });
    expect(stale.structuredContent.currentSource).toEqual(moved.source);
    const copy = await run(edit, { operation_id: uuid(), ...fence(moved.source),
      action: { type: "duplicate", node_id: target.node_id, after_id: target.node_id } });
    expect(copy.node_id).not.toBe(target.node_id);
    const duplicateStep = copy.order[2].children[0];
    expect(duplicateStep).not.toBe(original);
    const removal = { operation_id: uuid(), ...fence(copy.source), action: { type: "remove", node_id: copy.node_id } };
    expect((await run(edit, { ...removal, mode: "preview" }, "preview")).impact.affected_ids).toEqual([duplicateStep]);
    expect((await call(edit, removal)).structuredContent.impact.affected_ids).toEqual([duplicateStep]);
    const removed = await run(edit, { ...removal, action: { ...removal.action, confirm_affected: [duplicateStep] } });
    expect(removed.order).toEqual(moved.order);
    const renamed = await run(edit, { operation_id: uuid(), ...fence(removed.source), action: {
      type: "details", title: "Updated guide", summary: "Changed without the editor", icon: "🔍",
    } });
    const fetched = await call("fetch", { source: renamed.source });
    expect(fetched.structuredContent.title).toBe("Updated guide");

    const demo = await run("create_draft", { operation_id: uuid(), project_id: projectId, kind: "demo", title: "Tour",
      initial_content: { chapters: [{ title: "First", screens: [
        { type: "welcome", title: "Welcome", body: "", action: "next" },
        { type: "finish", title: "Finish", body: "", action: "finish" },
      ] }] } });
    const welcome = demo.chapters[0].screens[0], finish = demo.chapters[0].screens[1];
    const newChapter = await run(edit, { operation_id: uuid(), ...fence(demo.source),
      action: { type: "insert", node: { type: "chapter", title: "Ending" } } });
    const movedFinish = await run(edit, { operation_id: uuid(), ...fence(newChapter.source),
      action: { type: "move", node_id: finish.id, parent_id: newChapter.node_id } });
    expect(movedFinish.order).toEqual([{ id: demo.chapters[0].id, children: [welcome.id] }, { id: newChapter.node_id, children: [finish.id] }]);
    const unchanged = await run(edit, { operation_id: uuid(), ...fence(movedFinish.source),
      action: { type: "move", node_id: finish.id, parent_id: newChapter.node_id, after_id: null } }, "no-op");
    expect(unchanged.source).toEqual(movedFinish.source);
    const preview = await run(edit, { operation_id: uuid(), ...fence(movedFinish.source), mode: "preview",
      action: { type: "remove", node_id: newChapter.node_id } }, "preview");
    expect(preview.impact.affected_ids).toContain(finish.id);
    expect(preview.impact.affected_ids).toContain(welcome.overlays[0].id);
    const duplicate = await run(edit, { operation_id: uuid(), ...fence(movedFinish.source),
      action: { type: "duplicate", node_id: newChapter.node_id, after_id: newChapter.node_id } });
    expect(duplicate.node_id).not.toBe(newChapter.node_id);
    expect(duplicate.order[2].children).toHaveLength(1);
    expect(duplicate.order[2].children[0]).not.toBe(finish.id);
  } finally { await fixture.close(); }
}, 35_000);
