import { expect, test } from "bun:test";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { canonicalAnnotationBaseline } from "@ossie/shared";
import sharp from "sharp";
import type { Session } from "../core";
import { commitDemoScreenCropOperation } from "../demo-screen-crops";
import { commitDocumentAnnotationHistory } from "../document-annotation-history";
import { annotationDigest, commitDocumentAnnotations } from "../document-annotations";
import { createMountedMcpFixture } from "./mounted-test-fixture";

test("MCP screenshot edits preserve scoped media and exact pixels while protecting native Undo", async () => {
  const fixture = await createMountedMcpFixture();
  try {
    const { native, origin, mediaRoot } = fixture;
    const storage = { storageRoot: mediaRoot, maxFileBytes: 1024 * 1024 };
    const user = await native.signup("screenshot-edit-owner");
    const org = await native.organization(user.client, "mcp-screenshot-edits");
    const response = await native.request(`/api/organizations/${org}/projects`, user.client, { name: "Screenshot edits", slug: "screenshot-edits" });
    const projectId = response.data.project.id as string;
    const [auth] = await native.db`SELECT s.id::text,user_id::text,u.name,u.email,active_organization_id::text
      FROM sessions s JOIN users u ON u.id=s.user_id WHERE user_id=${user.userId} AND kind='portal'` as Session[];
    const assertOwner = async () => {};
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
    const sourceCrop = { x: .25, y: .25, width: .5, height: .5 };
    const sourceBlur = { type: "blur", x: .35, y: .35, width: .15, height: .15, label: "Private region" };
    const croppedDocument = await main("create_draft", { operation_id: crypto.randomUUID(), project_id: projectId,
      kind: "document", title: "Cropped source",
      initial_content: { sections: [{ title: "Instructions", blocks: [{ type: "step", title: "Private screenshot",
        body: "Review the visible area.", alt_text: "Private image", image: library.image, crop: sourceCrop, annotations: [sourceBlur] }] }] },
    });
    expect(croppedDocument.structuredContent?.state).toBe("committed");
    const documentImage = croppedDocument.structuredContent.result;
    const exactImage = { source: documentImage.source, node_id: documentImage.sections[0].blocks[0].id };
    const sourceLayout = await main("fetch", { source: exactImage.source, layout: true });
    const originalMark = sourceLayout.structuredContent.nodes.find((item: { kind: string }) => item.kind === "annotation");
    const destination = await main("create_draft", { operation_id: crypto.randomUUID(), project_id: projectId,
      kind: "document", title: "Reused screenshot",
      initial_content: { sections: [{ title: "Instructions", blocks: [{ type: "step", title: "Reused screenshot", body: "Review this." }] }] },
    });
    const destinationDraft = destination.structuredContent.result;
    const destinationNode = destinationDraft.sections[0].blocks[0].id;
    const destinationFetch = await main("fetch", { source: destinationDraft.source, node_id: destinationNode });
    const reuse = await main("edit_draft_screenshot", {
      ...destinationFetch.structuredContent.nodes[0].screenshot_write_args, operation_id: crypto.randomUUID(),
      patch: { type: "attach", alt_text: "Copy of the cropped screenshot", image: exactImage },
    });
    expect(reuse.structuredContent?.state).toBe("committed");
    const reused = await main("fetch", { source: reuse.structuredContent.result.source, layout: true });
    expect(reused.structuredContent.nodes.find((item: { id: string }) => item.id === destinationNode)).toMatchObject({ crop: sourceCrop });
    const reusedMark = reused.structuredContent.nodes.find((item: { kind: string }) => item.kind === "annotation");
    expect(reusedMark.mark).toMatchObject(sourceBlur);
    expect(reusedMark.id).not.toBe(originalMark.id);
    const documentBaseline = { annotations: [reusedMark.mark], altText: "Copy of the cropped screenshot", decorative: false, crop: sourceCrop };
    const originalAssetId = upload.structuredContent.result.asset_id;
    async function browserSave(altText: string, expectedAltText: string, operationId: string, revision: number) {
      return commitDocumentAnnotations(native.db, storage, auth, destinationDraft.content_id, operationId,
        { stepId: destinationNode, generation: 1, assetId: originalAssetId, crop: sourceCrop,
          annotations: documentBaseline.annotations, altText, decorative: false,
          baselineDigest: annotationDigest(canonicalAnnotationBaseline({ ...documentBaseline, altText: expectedAltText })) }, revision, assertOwner);
    }
    async function mcpSetDescription(alt_text: string) {
      const page = await main("fetch", { content_id: destinationDraft.content_id, version: "current_draft", node_id: destinationNode });
      const saved = await main("edit_draft_screenshot", { ...page.structuredContent.nodes[0].screenshot_write_args,
        operation_id: crypto.randomUUID(), patch: { type: "annotations", marks: documentBaseline.annotations, alt_text } });
      expect(saved.structuredContent?.state).toBe("committed");
      return saved.structuredContent.result.source.revision as number;
    }
    const browserOperation = crypto.randomUUID();
    await browserSave("Browser description", documentBaseline.altText, browserOperation, reuse.structuredContent.result.source.revision);
    await mcpSetDescription("Codex description");
    const descriptionRevision = await mcpSetDescription("Browser description");
    const inverse = (operationId: string, revision: number) => commitDocumentAnnotationHistory(native.db, storage, auth,
      destinationDraft.content_id, crypto.randomUUID(), {
        generation: 1, stepId: destinationNode, assetId: originalAssetId, sourceOperationId: operationId,
        expectedOperationId: operationId, action: "undo",
      }, revision, assertOwner);
    await expect(inverse(browserOperation, descriptionRevision)).rejects.toMatchObject({ status: 409 });
    const nextBrowserOperation = crypto.randomUUID();
    await browserSave("New browser description", "Browser description", nextBrowserOperation, descriptionRevision);
    expect((await inverse(nextBrowserOperation, descriptionRevision + 1)).draft.sections[0].blocks[0]).toMatchObject({ altText: "Browser description" });
    const attachment = { ...initialFence, operation_id: crypto.randomUUID(), patch: { type: "attach", alt_text: "Private image", image: library.image } };
    expect((await other("edit_draft_screenshot", attachment)).isError).toBe(true);
    const attached = await main("edit_draft_screenshot", attachment);
    expect(attached).toMatchObject({ structuredContent: { state: "committed" } });
    const current = attached.structuredContent.result;
    const fence = { ...initialFence, revision: current.source.revision, draft_digest: current.source.draft_digest, target_digest: current.target_digest };
    const mark = { type: "arrow", x: .1, y: .1, endX: .3, endY: .2, label: "Point here", color: "primary", placement: "right" };
    const marks = await main("edit_draft_screenshot", { ...fence, operation_id: crypto.randomUUID(), patch: { type: "annotations", marks: [mark] } });
    expect(marks.structuredContent?.state).toBe("committed");
    const newer = marks.structuredContent.result.source;
    const markedLayout = await main("fetch", { source: newer, layout: true });
    expect(markedLayout.structuredContent.nodes.find((item: { kind: string }) => item.kind === "annotation")?.mark).toMatchObject(mark);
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
    const incompatible = await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(),
      patch: { type: "replace", image: exactImage, alt_text: "Would discard the Document blur" } });
    expect(incompatible.structuredContent?.error).toContain("Document annotations");
    const unchanged = await main("fetch", { source: created.source, node_id: screen.id });
    expect(unchanged.structuredContent).toEqual(demoFetched.structuredContent);
    const crop = { type: "crop", rect: { x: .25, y: .25, width: .5, height: .5 } };
    const cropReview = await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: { ...crop, review: true } });
    const affected = cropReview.structuredContent.result.remove_overlay_ids;
    expect(affected).toEqual([screen.overlays.find((overlay: { type: string }) => overlay.type === "highlight").id]);
    expect((await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: crop })).isError).toBe(true);
    const cropped = await main("edit_draft_screenshot", { ...demoFence, operation_id: crypto.randomUUID(), patch: { ...crop, remove_overlay_ids: affected } });
    expect(cropped.structuredContent).toMatchObject({ state: "committed", result: { removed_overlay_ids: affected } });
    const secondPicture = await sharp({ create: { width: 160, height: 100, channels: 3, background: "#00aaff" } }).png().toBuffer();
    const secondUpload = await main("upload_screenshot", { operation_id: crypto.randomUUID(), project_id: projectId,
      filename: "second-screenshot.png", mime_type: "image/png", data_base64: secondPicture.toString("base64") });
    const destinationDemo = await main("create_draft", { operation_id: crypto.randomUUID(), project_id: projectId, kind: "demo", title: "Reused image",
      initial_content: { chapters: [{ title: "Demo", screens: [{ type: "screenshot", title: "Screen", alt_text: "Target screenshot",
        image: secondUpload.structuredContent.result.image, guides: [{ title: "Finish", instructions: "Complete the Demo", x: .5, y: .5, action: "finish" }] }] }] },
    });
    const destinationScreen = destinationDemo.structuredContent.result.chapters[0].screens[0];
    const destinationDemoFetch = await main("fetch", { source: destinationDemo.structuredContent.result.source, node_id: destinationScreen.id });
    const replaced = await main("edit_draft_screenshot", {
      ...destinationDemoFetch.structuredContent.nodes[0].screenshot_write_args, operation_id: crypto.randomUUID(),
      patch: { type: "replace", alt_text: "Copy of the cropped Demo screenshot", image: { source: cropped.structuredContent.result.source, node_id: screen.id } },
    });
    expect(replaced.structuredContent?.state).toBe("committed");
    const replacedLayout = await main("fetch", { source: replaced.structuredContent.result.source, layout: true });
    expect(replacedLayout.structuredContent.nodes.find((item: { id: string }) => item.id === destinationScreen.id)).toMatchObject({ crop: crop.rect });

    const currentCropFence = async () => {
      const page = await main("fetch", { content_id: created.content_id, version: "current_draft", node_id: screen.id });
      return page.structuredContent.nodes[0].screenshot_write_args;
    };
    const browserCropOperation = crypto.randomUUID(), browserCrop = { x: .2, y: .2, width: .6, height: .6 };
    async function saveDemoCrop(operationId: string, rect: typeof browserCrop) {
      const fence = await currentCropFence();
      return commitDemoScreenCropOperation(native.db, storage, auth, created.content_id, operationId, {
        generation: 1, action: "save", screenId: screen.id, expectedScreenDigest: fence.target_digest,
        crop: rect, expectedRevision: fence.revision, sourceOperationId: null, expectedOperationId: null,
      }, fence.revision, assertOwner);
    }
    async function undoDemoCrop(operationId: string) {
      const fence = await currentCropFence();
      return commitDemoScreenCropOperation(native.db, storage, auth, created.content_id, crypto.randomUUID(), {
        generation: 1, action: "undo", screenId: screen.id, expectedScreenDigest: fence.target_digest,
        crop: null, expectedRevision: null, sourceOperationId: operationId, expectedOperationId: operationId,
      }, fence.revision, assertOwner);
    }
    await saveDemoCrop(browserCropOperation, browserCrop);
    for (const rect of [crop.rect, browserCrop]) {
      const change = await main("edit_draft_screenshot", { ...await currentCropFence(), operation_id: crypto.randomUUID(), patch: { type: "crop", rect } });
      expect(change.structuredContent?.state).toBe("committed");
    }
    await expect(undoDemoCrop(browserCropOperation)).rejects.toMatchObject({ status: 409 });
    const nextBrowserCropOperation = crypto.randomUUID();
    await saveDemoCrop(nextBrowserCropOperation, crop.rect);
    expect((await undoDemoCrop(nextBrowserCropOperation)).draft.chapters[0].screens[0]).toMatchObject({ crop: browserCrop });
  } finally { await fixture.close(); }
}, 40_000);
