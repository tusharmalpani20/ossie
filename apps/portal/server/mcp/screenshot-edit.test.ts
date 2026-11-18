import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import sharp from "sharp";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("MCP media references are scoped and Document screenshot edits and reviewed redaction persist exact native pixels", async () => {
  const fixture = await createMountedMcpFixture();
  try {
    const { native, origin } = fixture;
    const user = await native.signup("screenshot-edit-owner");
    const org = await native.organization(user.client, "mcp-screenshot-edits");
    const response = await native.request(`/api/organizations/${org}/projects`, user.client, { name: "Screenshot edits", slug: "screenshot-edits" });
    const projectId = response.data.project.id as string;
    await fixture.start();
    async function account(path: string, body: object) {
      const reply = await fetch(origin + "/api/account/agent-connections" + path, {
        method: "POST", headers: { origin, cookie: user.client.cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ operationId: crypto.randomUUID(), proposal: body }),
      });
      expect(reply.ok).toBe(true);
      return reply.json();
    }
    async function connection(name: string, redact: boolean) {
      const base = defaultConnectionPolicy(org);
      const policy = redact ? { ...base, tools: [...base.tools, "redact_screenshot"], capabilities: [...base.capabilities, "screenshots:redact"] } : base;
      const created = await account("", { action: "create", name, agentLabel: "Other", policy });
      const id = created.receipt.connectionId;
      const { secret } = await account(`/${id}/tokens`, { action: "issue", label: name, policyVersion: 1 });
      return async (name: string, args: object) => {
        const reply = await fetch(origin + "/mcp/connections/" + id, {
          method: "POST", headers: { Authorization: "Bearer " + secret, Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        });
        const responseText = await reply.text();
        const result = JSON.parse(responseText.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? responseText);
        return result.error ? { isError: true } : result.result;
      };
    }
    const main = await connection("Screenshot edits", true);
    const other = await connection("Without redaction", false);
    const image = await sharp({ create: { width: 160, height: 100, channels: 3, background: "#ff3300" } }).png().toBuffer();
    const upload = await main("upload_screenshot", { operation_id: crypto.randomUUID(), project_id: projectId,
      filename: "private-red-source.png", mime_type: "image/png", data_base64: image.toString("base64") });
    expect(upload.structuredContent?.state).toBe("committed");
    const listing = await main("list_project_media", { project_id: projectId, query: "private-red" });
    expect(listing.structuredContent?.items).toHaveLength(1);
    const library = listing.structuredContent.items[0];
    expect(library).toMatchObject({ width: 160, height: 100, redacted: false });
    expect(JSON.stringify(library)).not.toContain(upload.structuredContent.result.asset_id);
    const draft = await main("create_draft", { operation_id: crypto.randomUUID(), project_id: projectId, kind: "document", title: "Private Draft",
      initial_content: { sections: [{ title: "Instructions", blocks: [{ type: "step", title: "Open the project", body: "Open the Project." }] }] } });
    expect(draft).toMatchObject({ structuredContent: { state: "committed" } });
    const { content_id, source, sections } = draft.structuredContent.result;
    const node_id = sections[0].blocks[0].id;
    const fetched = await main("fetch", { source, node_id });
    const target_digest = fetched.structuredContent.nodes[0].edit_guard.target_digest;
    const initialFence = { content_id, node_id, generation: source.generation, revision: source.revision, draft_digest: source.draft_digest, target_digest };
    const attachment = { ...initialFence, operation_id: crypto.randomUUID(), patch: { type: "attach", alt_text: "Private image", image: library.image } };
    expect((await other("edit_draft_screenshot", attachment)).isError).toBe(true);
    const attached = await main("edit_draft_screenshot", attachment);
    expect(attached).toMatchObject({ structuredContent: { state: "committed" } });
    const current = attached.structuredContent.result;
    const fence = { ...initialFence, revision: current.source.revision, draft_digest: current.source.draft_digest, target_digest: current.target_digest };
    const mark = { type: "arrow", x: .1, y: .1, endX: .3, endY: .2, label: "Point here" };
    const marks = await main("edit_draft_screenshot", { ...fence, operation_id: crypto.randomUUID(), patch: { type: "annotations", marks: [mark] } });
    expect(marks.structuredContent?.state).toBe("committed");
    const newer = marks.structuredContent.result.source;
    const newerFence = { ...fence, revision: newer.revision, draft_digest: newer.draft_digest, target_digest: marks.structuredContent.result.target_digest };
    const redact = { ...newerFence, operation_id: crypto.randomUUID(), rect: { x: .24, y: .24, width: .52, height: .52 }, alt_text: "Redacted image" };
    expect((await other("redact_screenshot", { ...redact, review: true })).isError).toBe(true);
    expect((await main("redact_screenshot", redact)).isError).toBe(true);
    const reviewed = await main("redact_screenshot", { ...redact, review: true });
    expect(reviewed.structuredContent).toMatchObject({ state: "review", result: { marks_removed: 1, original_retained: true } });
    const proposal = { ...redact, review_digest: reviewed.structuredContent.result.review_digest };
    expect((await main("redact_screenshot", { ...proposal, alt_text: "Changed proposal" })).isError).toBe(true);
    const redacted = await main("redact_screenshot", proposal);
    expect(redacted.structuredContent).toMatchObject({ state: "committed", result: { redacted: true } });
    expect((await main("redact_screenshot", proposal)).structuredContent).toEqual(redacted.structuredContent);
    const finalSource = redacted.structuredContent.result.source;
    const preview = await main("get_content_image", { source: finalSource, node_id });
    expect(preview.content.some((item: { type: string }) => item.type === "image")).toBe(true);
    const data = preview.content.find((item: { type: string }) => item.type === "image").data;
    const { data: pixels, info } = await sharp(Buffer.from(data, "base64")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [...pixels.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    expect(pixel(5, 5)).toEqual([255, 51, 0]);
    expect(pixel(80, 50)).not.toEqual([255, 51, 0]);
    const libraryAfter = await main("list_project_media", { project_id: projectId, query: "private-red" });
    expect(libraryAfter.structuredContent?.items).toHaveLength(0);
    const redactedLibrary = (await main("list_project_media", { project_id: projectId, query: "Redacted screenshot" })).structuredContent.items;
    expect(redactedLibrary).toHaveLength(1);
    expect(redactedLibrary[0]).toMatchObject({ redacted: true, width: 160, height: 100 });
    expect((await main("get_operation_status", { operation_id: redact.operation_id })).structuredContent).toEqual(redacted.structuredContent);
    const finalFence = { ...fence, revision: finalSource.revision, draft_digest: finalSource.draft_digest,
      target_digest: redacted.structuredContent.result.target_digest };
    const removed = await main("edit_draft_screenshot", { ...finalFence, operation_id: crypto.randomUUID(), patch: { type: "remove" } });
    expect(removed.structuredContent?.state).toBe("committed");
    const removedSource = removed.structuredContent.result.source;
    const removedFence = { ...finalFence, revision: removedSource.revision, draft_digest: removedSource.draft_digest,
      target_digest: removed.structuredContent.result.target_digest };
    expect((await main("edit_draft_screenshot", { ...removedFence, operation_id: crypto.randomUUID(),
      patch: { type: "attach", image: library.image, alt_text: "Stale image" } })).isError).toBe(true);

    const demo = await main("create_draft", { operation_id: crypto.randomUUID(), project_id: projectId, kind: "demo", title: "Crop review",
      initial_content: { chapters: [{ title: "Demo", screens: [{ type: "screenshot", title: "Screen", alt_text: "Redacted screenshot",
        image: redactedLibrary[0].image, guides: [{ title: "Finish", instructions: "Complete the Demo", x: .5, y: .5, action: "finish" }],
        highlights: [{ title: "Cut highlight", rect: { x: .02, y: .02, width: .2, height: .2 } }] }] }] } });
    expect(demo).toMatchObject({ structuredContent: { state: "committed" } });
    const created = demo.structuredContent.result, screen = created.chapters[0].screens[0];
    const demoFetched = await main("fetch", { source: created.source, node_id: screen.id });
    const demoFence = { content_id: created.content_id, node_id: screen.id, generation: created.source.generation,
      revision: created.source.revision, draft_digest: created.source.draft_digest, target_digest: demoFetched.structuredContent.nodes[0].edit_guard.target_digest };
    const crop = { type: "crop", rect: { x: .25, y: .25, width: .5, height: .5 } };
    const cropReview = await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: { ...crop, review: true } });
    const affected = cropReview.structuredContent.result.remove_overlay_ids;
    expect(affected).toEqual([screen.overlays.find((overlay: { type: string }) => overlay.type === "highlight").id]);
    expect((await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: crop })).isError).toBe(true);
    const cropped = await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: { ...crop, remove_overlay_ids: affected } });
    expect(cropped.structuredContent).toMatchObject({ state: "committed", result: { removed_overlay_ids: affected } });
  } finally { await fixture.close(); }
}, 40_000);
