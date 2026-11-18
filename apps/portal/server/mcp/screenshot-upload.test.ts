import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import sharp from "sharp";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("MCP uploads an image to the native library and attaches it only using an authorized exact receipt", async () => {
  const fixture = await createMountedMcpFixture();
  try {
    const { native, origin } = fixture;
    const owner = await native.signup("mcp-screenshot-owner");
    const organizationId = await native.organization(owner.client, "mcp-screenshots");
    async function project(name: string, slug: string) {
      const response = await native.request(`/api/organizations/${organizationId}/projects`, owner.client, { name, slug });
      expect(response.status).toBe(201);
      return response.data.project.id as string;
    }
    const projectId = await project("Walkthroughs", "walkthroughs");
    const otherProjectId = await project("Other Drafts", "other-drafts");
    await fixture.start();

    const root = "/api/account/agent-connections";
    const policy = defaultConnectionPolicy(organizationId);
    async function account(path: string, proposal: object) {
      const response = await fetch(origin + path, {
        method: "POST", headers: { origin, cookie: owner.client.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), proposal }),
      });
      expect(response.status).toBe(200);
      return response.json();
    }
    async function connection(name: string, access: ConnectionPolicy) {
      const { receipt: { connectionId } } = await account(root, { action: "create", name, agentLabel: "Other", policy: access });
      const { secret } = await account(`${root}/${connectionId}/tokens`, {
        action: "issue", label: name, policyVersion: 1,
      });
      const call = async (name: string, args: object, token = secret) => {
        const response = await fetch(origin + "/mcp/connections/" + connectionId, {
          method: "POST", headers: {
            Authorization: "Bearer " + token, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        });
        expect(response.status).toBe(200);
        const text = await response.text();
        const reply = JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text);
        return reply.error ? { isError: true } : reply.result;
      };
      return { call, connectionId, secret };
    }
    const main = await connection("Screenshot authoring", policy);
    const other = await connection("Other connection", policy);
    const readOnly = await connection("No screenshot uploads", {
      ...policy, capabilities: policy.capabilities.filter(capability => capability !== "screenshots:upload"),
    });
    const selected = await connection("Other Project only", {
      ...policy, projects: { mode: "selected", projectIds: [otherProjectId] },
    });
    const screenshot = await sharp({
      create: { channels: 3, width: 144, height: 90, background: "purple" },
    }).png().toBuffer();
    const sha256 = createHash("sha256").update(screenshot).digest("hex");
    const original = {
      operation_id: crypto.randomUUID(), project_id: projectId,
      filename: "walkthrough.png", mime_type: "image/png", data_base64: screenshot.toString("base64"),
    };
    expect((await main.call("upload_screenshot", { ...original, mime_type: "image/jpeg" })).isError).toBe(true);
    // Insert an animation-control chunk into an otherwise valid image. The
    // screenshot boundary rejects it even on decoders that only read frame one.
    const animationControl = Buffer.from("000000086163544c0000000200000000f38d9370", "hex");
    const animated = Buffer.concat([screenshot.subarray(0, 33), animationControl, screenshot.subarray(33)]);
    expect((await main.call("upload_screenshot", { ...original, data_base64: animated.toString("base64") })).content[0].text)
      .toBe("Upload a single-frame screenshot.");
    expect((await readOnly.call("upload_screenshot", original)).isError).toBe(true);
    expect((await selected.call("upload_screenshot", original)).isError).toBe(true);
    const uploaded = (await main.call("upload_screenshot", original)).structuredContent;
    expect(uploaded).toMatchObject({
      state: "committed", result: { project_id: projectId, filename: original.filename, width: 144, height: 90, sha256, duplicate: false },
    });
    const { asset_id, image, proposal_digest } = uploaded.result;
    expect((await main.call("upload_screenshot", original)).structuredContent).toEqual(uploaded);
    expect((await main.call("upload_screenshot", { ...original, filename: "changed.png" })).isError).toBe(true);
    const duplicate = (await main.call("upload_screenshot", { ...original, operation_id: crypto.randomUUID() })).structuredContent;
    expect(duplicate).toMatchObject({ state: "committed", result: { asset_id, duplicate: true } });
    const status = { operation_id: original.operation_id, proposal_digest, target: { tool: "upload_screenshot", project_id: projectId } };
    expect((await main.call("get_operation_status", status)).structuredContent).toEqual(uploaded);
    expect((await other.call("get_operation_status", status)).isError).toBe(true);
    expect((await main.call("get_operation_status", { operation_id: original.operation_id })).structuredContent).toEqual(uploaded);
    expect((await other.call("get_operation_status", { operation_id: original.operation_id })).structuredContent).toEqual({ state: "absent" });
    const binaryId = crypto.randomUUID();
    const handoff = (await main.call("upload_screenshot", {
      operation_id: binaryId, project_id: projectId, filename: "binary.png", mime_type: "image/png", transfer: "binary",
    })).structuredContent;
    const binary = async (token: string, body: BodyInit) => fetch(handoff.upload_url, {
      method: handoff.method, headers: { Authorization: "Bearer " + token, "Content-Type": handoff.mime_type },
      body,
    });
    expect((await binary(other.secret, new Uint8Array(screenshot))).status).toBe(401);
    const { secret: peerToken } = await account(`${root}/${main.connectionId}/tokens`, {
      action: "issue", label: "Another sign-in", policyVersion: 1,
    });
    const release = Promise.withResolvers<void>();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(new Uint8Array(screenshot.subarray(0, 100)));
        await release.promise;
        controller.enqueue(new Uint8Array(screenshot.subarray(100)));
        controller.close();
      },
    });
    const transfer = binary(main.secret, body);
    const binaryStatus = { operation_id: binaryId };
    let transferred: Response;
    try {
      const deadline = Date.now() + 2_000;
      let state;
      do {
        state = (await main.call("get_operation_status", binaryStatus)).structuredContent;
        if (state?.state === "running") break;
        await Bun.sleep(10);
      } while (Date.now() < deadline);
      expect(state).toEqual({ state: "running" });
      expect((await main.call("get_operation_status", binaryStatus, peerToken)).structuredContent).toEqual({ state: "absent" });
      expect((await other.call("get_operation_status", binaryStatus)).structuredContent).toEqual({ state: "absent" });
      await account(root, { action: "set-policy", connectionId: main.connectionId, revision: 1, applyToAllActive: true, policy: {
        ...policy, projects: { mode: "selected", projectIds: [otherProjectId] },
      } });
      expect((await main.call("get_operation_status", binaryStatus)).isError).toBe(true);
      await account(root, { action: "set-policy", connectionId: main.connectionId, revision: 2, applyToAllActive: true, policy });
      expect((await main.call("get_operation_status", binaryStatus)).structuredContent).toEqual({ state: "running" });
    } finally {
      release.resolve();
      transferred = await transfer;
    }
    expect(transferred.status).toBe(200);
    const binaryReceipt = await transferred.json();
    expect(binaryReceipt).toMatchObject({ state: "committed", result: { asset_id, duplicate: true, sha256 } });
    expect((await main.call("get_operation_status", { operation_id: binaryId })).structuredContent).toEqual(binaryReceipt);

    const attach = {
      operation_id: crypto.randomUUID(), kind: "demo", project_id: projectId, title: "Uploaded Screenshot",
      initial_content: { chapters: [{ title: "Walkthrough", screens: [
        { type: "screenshot", title: "Open the dashboard", alt_text: "A purple dashboard", image,
          guides: [{ title: "Finish", instructions: "Complete the walkthrough.", x: 0.5, y: 0.5, action: "finish" }] },
      ] }] },
    };
    expect((await other.call("create_draft", attach)).isError).toBe(true);
    expect((await main.call("create_draft", { ...attach, project_id: otherProjectId })).isError).toBe(true);
    const blankAlt = structuredClone(attach);
    blankAlt.initial_content.chapters[0]!.screens[0]!.alt_text = " ";
    expect((await main.call("create_draft", blankAlt)).content[0].text).toBe("Describe the uploaded screenshot in alt_text.");
    const attached = await main.call("create_draft", attach);
    expect(attached).toMatchObject({ structuredContent: { state: "committed" } });
    const approved = attached.structuredContent;
    const document = await main.call("create_draft", {
      operation_id: crypto.randomUUID(), project_id: projectId, kind: "document", title: "Screenshot guide",
      initial_content: { sections: [{ title: "Guide", blocks: [
        { type: "step", title: "Open", body: "Open the dashboard.", alt_text: "A purple dashboard", image },
      ] }] },
    });
    expect(document).toMatchObject({ structuredContent: { state: "committed" } });
    const screenId = approved.result.chapters[0].screens[0].id;
    const browse = (await main.call("search", { project_id: projectId, source: "draft" })).structuredContent;
    expect(browse.results.some((item: { source: { content_id: string } }) => item.source.content_id === approved.result.content_id)).toBe(true);
    const layout = (await main.call("fetch", { content_id: approved.result.content_id, version: "current_draft",
      node_id: screenId, layout: true })).structuredContent;
    expect(layout.nodes[0]).toMatchObject({ image: { width: 144, height: 90, redacted: false } });
    expect(layout.nodes[1]).toMatchObject({ kind: "guide", point: { x: 0.5, y: 0.5 } });
    const preview = await main.call("get_content_image", { source: approved.result.source, node_id: screenId });
    expect(preview.structuredContent).toMatchObject({ width: 144, height: 90, alt_text: "A purple dashboard" });
    expect(preview.content.some((item: { type: string }) => item.type === "image")).toBe(true);

    const library = `${origin}/api/projects/${projectId}/media/${asset_id}/original`;
    const media = await fetch(library, { headers: { cookie: owner.client.cookie } });
    expect(media.status).toBe(200);
    expect(media.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await media.arrayBuffer()).equals(screenshot)).toBe(true);
    expect((await fetch(library)).status).toBe(401);
    const audits = await native.db`SELECT id FROM audit_events WHERE project_id=${projectId} AND operation='media.uploaded'`;
    expect(audits).toHaveLength(1);

    const large = await sharp(randomBytes(600 * 600 * 3), { raw: { width: 600, height: 600, channels: 3 } }).png().toBuffer();
    expect(large.length).toBeGreaterThan(700 * 1024);
    const largeId = crypto.randomUUID();
    const largeTransfer = (await main.call("upload_screenshot", {
      operation_id: largeId, project_id: projectId, filename: "large.png", mime_type: "image/png", transfer: "binary",
    })).structuredContent;
    const send = (bytes: Uint8Array) => fetch(largeTransfer.upload_url, {
      method: "PUT", headers: { Authorization: "Bearer " + main.secret, "Content-Type": "image/png" }, body: new Uint8Array(bytes),
    });
    expect((await send(large.subarray(0, 100))).status).toBe(422);
    expect((await main.call("get_operation_status", { operation_id: largeId })).structuredContent).toEqual({ state: "absent" });
    const complete = await send(large);
    expect(complete.status).toBe(200);
    expect(await complete.json()).toMatchObject({ state: "committed", result: { byte_size: large.length } });

    await account(root, { action: "set-policy", connectionId: main.connectionId, revision: 3, applyToAllActive: true, policy: {
      ...policy, capabilities: policy.capabilities.filter(capability => capability !== "screenshots:upload"),
    } });
    expect((await main.call("get_operation_status", status)).isError).toBe(true);
    expect((await main.call("create_draft", { ...attach, operation_id: crypto.randomUUID(), title: "Blocked" })).isError).toBe(true);
    expect((await main.call("fetch", { source: approved.result.source })).isError).toBeUndefined();
  } finally { await fixture.close(); }
}, 35_000);
