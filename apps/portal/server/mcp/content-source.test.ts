import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createDocumentText, createId, decodeDraft, getDocumentBody } from "@ossie/shared";
import * as Y from "yjs";
import sharp from "sharp";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { contentImageBinding } from "./content-image";
import { mcpSourceLocator, readMcpContentSource, sourceFromMcpLocator } from "./content-source";
import { readMcpDraftImage } from "./media-claim";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { mcpListProjects } from "./project-directory";
import { mcpValidatePublication, publicationValidationBinding } from "./publication-review";
import { mcpReadableContent } from "./readable-content";
import { mcpReadablePage, readMcpFetchedPage } from "./readable-page";
import { createMcpResourceTransport } from "./transport";

test("MCP reads exact canonical Draft, Publication and History data within the selected Project", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const storage = { storageRoot: await mkdtemp(join(tmpdir(), "ossie-mcp-preview-")), maxFileBytes: 1024 ** 2 };
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_content_source" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-source-owner");
    const organization = await fixture.organization(owner.client, "mcp-source");
    const project = async (name: string) => (await fixture.request(`/api/organizations/${organization}/projects`, owner.client, {
      name, slug: name,
    })).data.project.id as string;
    const selected = await project("selected");
    const excluded = await project("excluded");
    const browserRequest = (path: string, body?: object) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { origin: fixture.origin, cookie: owner.client.cookie, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browserRequest("/api/session"));
    if (!auth) throw new Error("Could not read the fixture session.");
    const seed = buildBlankDraft("document", "Saved title", "Saved summary");
    const node = createId();
    const textNode = createId();
    const markdown = "x" + "😀".repeat(11_000);
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, seed.state);
      if (seed.canonical.kind !== "document") throw new Error("Expected a Document fixture.");
      createDocumentHeader(doc, node, "Read this section", {
        sectionId: seed.canonical.sections[0].id, previousBlockId: null, nextBlockId: null,
      }, {});
      createDocumentText(doc, textNode, {
        sectionId: seed.canonical.sections[0].id, previousBlockId: node, nextBlockId: null,
      }, {});
      const sourceText = new Y.XmlText();
      sourceText.insert(0, markdown);
      (getDocumentBody(doc, textNode).get(0) as Y.XmlElement).insert(0, [sourceText]);
      seed.state = Y.encodeStateAsUpdate(doc);
      seed.canonical = decodeDraft(seed.state);
    } finally {
      doc.destroy();
    }
    const create = (id: string) => fixture.db.begin(tx => createContent(tx, auth, { id, organizationId: organization }, seed, "blank"));
    const [saved, foreign] = [await create(selected), await create(excluded)];
    const contentId = String(saved.content.id);
    const root = "/api/account/agent-connections";
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const created = await (await manage(browserRequest(root, {
      operationId: crypto.randomUUID(),
      proposal: {
        action: "create", name: "Source test", agentLabel: "Other",
        policy: { ...defaultConnectionPolicy(organization), projects: { mode: "selected", projectIds: [selected] } },
      },
    })))!.json();
    const connectionId = created.receipt.connectionId as string;
    const detail = await (await manage(browserRequest(`${root}/${connectionId}`)))!.json();
    expect(detail.policy.projects).toEqual({ mode: "selected", projectIds: [selected] });
    const issued = await (await tokens(browserRequest(`${root}/${connectionId}/tokens`, {
      operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Source test", policyVersion: 1 },
    })))!.json();
    const credential = { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    expect(await withMcpAuthority(fixture.db, credential, (tx, principal) => mcpListProjects(tx, principal, {}, "cursor-key")))
      .toMatchObject({ projects: [{ id: selected }], nextCursor: null });
    const read = (source: Parameters<typeof readMcpContentSource>[3]) =>
      withMcpAuthority(fixture.db, credential, (tx, principal) => readMcpContentSource(tx, principal, "fetch", source));
    const source = { kind: "draft" as const, content_id: contentId, generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(saved.draft)) };
    const draft = await read(source);
    expect(sourceFromMcpLocator(mcpSourceLocator(source))).toEqual(source);
    expect(() => sourceFromMcpLocator(mcpSourceLocator(source) + "!")).toThrow("locator is invalid");
    expect(mcpReadableContent(draft.draft)).toMatchObject({
      title: "Saved title", nodes: [
        { kind: "section" }, { id: node, kind: "header", title: "Read this section" }, { id: textNode, kind: "text" },
      ],
    });
    await withMcpAuthority(fixture.db, credential, async (_tx, principal) => {
      const first = mcpReadablePage(draft, principal, { nodeId: textNode }, "page-key");
      expect(first.nextCursor).toBeTruthy();
      expect(first.nodes[0]?.edit_guard).toMatchObject({
        target_id: textNode, target_kind: "text", patch_fields: ["body"],
        generation: source.generation, revision: source.revision, draft_digest: source.draft_digest,
      });
      expect(() => mcpReadablePage(draft, principal, { nodeId: node, cursor: first.nextCursor! }, "page-key")).toThrow("continuation");
      const chunks: string[] = [];
      let page = first;
      for (;;) {
        expect(Buffer.byteLength(JSON.stringify(page))).toBeLessThanOrEqual(32 * 1024);
        for (const part of page.nodes) {
          expect(part.id).toBe(textNode);
          if (part.markdown === undefined) throw new Error("The text page omitted its Markdown.");
          expect(Buffer.from(part.markdown).toString("utf8")).toBe(part.markdown);
          chunks.push(part.markdown);
        }
        if (!page.nextCursor) break;
        page = mcpReadablePage(draft, principal, { nodeId: textNode, cursor: page.nextCursor }, "page-key");
      }
      expect(chunks.join("")).toBe(markdown);
    });
    expect((await read({ kind: "history", content_id: contentId, history_id: saved.historyId })).draft).toEqual(saved.draft);
    const published = await createDocumentPublication(fixture.db, { storageRoot: tmpdir(), maxFileBytes: 1 }, auth,
      contentId, crypto.randomUUID(), { generation: 1, revision: 1, draftDigest: source.draft_digest });
    const publicationSource = { kind: "publication" as const, content_id: contentId, publication_id: published.operation.publication.id };
    expect((await read(publicationSource)).draft).toEqual(saved.draft);
    await expect(read({ ...publicationSource, content_id: String(foreign.content.id) })).rejects.toMatchObject({ status: 404 });
    await expect(read({ ...source, content_id: String(foreign.content.id) })).rejects.toMatchObject({ status: 404 });
    await expect(read({ ...source, revision: 0 })).rejects.toMatchObject({ status: 409, data: { currentSource: source } });
    await expect(read({ kind: "history", content_id: contentId, history_id: foreign.historyId })).rejects.toMatchObject({ status: 404 });
    const edit = new Y.Doc();
    try {
      Y.applyUpdate(edit, seed.state);
      const vector = Y.encodeStateVector(edit);
      const summary = edit.getMap("draft").get("summary") as Y.Text;
      summary.insert(summary.length, " and a newer Draft");
      await commitCollaborationUpdate(fixture.db, auth, contentId, 1, Y.encodeStateAsUpdate(edit, vector), 1);
    } finally {
      edit.destroy();
    }
    await expect(read(source)).rejects.toMatchObject({ status: 409, data: { currentSource: { revision: 2 } } });
    expect((await read(publicationSource)).draft.summary).toBe("Saved summary");

    const color = (background: string) => sharp({ create: { width: 32, height: 16, channels: 4, background } }).png().toBuffer();
    async function storeFixtureImage(bytes: Buffer, format: "png" | "gif" = "png", sourceId?: string) {
      const key = newStorageKey();
      await writeMediaFile(storage, key, bytes);
      const [stored] = await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
        byte_size,sha256,original_key,thumbnail_key,source_type,source_asset_id)
        VALUES (${selected},${owner.userId},${"fixture." + format},'Fixture asset',${"image/" + format},32,16,${bytes.length},
          ${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()},${sourceId ? "derivative" : "upload"},${sourceId ?? null})
        RETURNING id::text`;
      return stored.id as string;
    }
    const original = await storeFixtureImage(await color("#dd1122"));
    const asset = await storeFixtureImage(await color("#22aa44"), "png", original);
    const picture = { assetId: asset, width: 32, height: 16, instruction: "Open Settings", altText: "The Settings menu",
      sourceUrl: null, click: { x: 0.5, y: 0.5 } };
    const screenshot = buildCaptureDraft("document", "Screenshot source", "", [{
      ...picture, annotations: [{ id: createId(), type: "box", x: 0.42, y: 0.42, width: 0.16, height: 0.16, label: "Selected control" }],
    }]);
    function crop(bootstrap: typeof screenshot) {
      const state = bootstrap.canonical;
      const node = state.kind === "document" ? state.sections[0].blocks[0].id : state.chapters[0].screens[0].id;
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, bootstrap.state);
        const units = doc.getMap("draft").get(state.kind === "document" ? "blocks" : "screens") as Y.Map<Y.Map<unknown>>;
        units.get(node)!.set("crop", { x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
        bootstrap.state = Y.encodeStateAsUpdate(doc);
        bootstrap.canonical = decodeDraft(bootstrap.state);
      } finally {
        doc.destroy();
      }
      return node;
    }
    const stepId = crop(screenshot);
    const captured = await fixture.db.begin(tx => createContent(tx, auth, { id: selected, organizationId: organization }, screenshot, "capture", [asset]));
    if (captured.draft.kind !== "document") throw new Error("Expected a Document fixture.");
    const screenshotSource = {
      kind: "draft" as const, content_id: String(captured.content.id), generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(captured.draft)),
    };
    const savedImage = await createDocumentPublication(fixture.db, storage, auth, screenshotSource.content_id,
      crypto.randomUUID(), { generation: 1, revision: 1, draftDigest: screenshotSource.draft_digest });
    const imagePublication = { kind: "publication", content_id: screenshotSource.content_id, publication_id: savedImage.operation.publication.id };
    const reuse = (nodeId: string) => withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpDraftImage(tx, principal, selected, { source: screenshotSource, node_id: nodeId }));
    const readImageNode = () => withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpFetchedPage(tx, principal, { source: screenshotSource, node_id: stepId }, "page-key"));
    expect(await reuse(stepId)).toMatchObject({ kind: "document", projectId: selected, assetId: asset,
      node: { id: stepId, altText: "The Settings menu" } });
    const view = await readImageNode();
    expect(view.nodes[0]).toMatchObject({ media_reuse: { source: screenshotSource, node_id: stepId } });
    expect(JSON.stringify(view)).not.toContain(asset);
    const layoutView = await withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpFetchedPage(tx, principal, { source: screenshotSource, layout: true }, "page-key"));
    expect(layoutView.nodes.find(node => node.id === stepId)).toMatchObject({
      crop: { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
      image: { width: 32, height: 16, redacted: true },
    });
    expect(layoutView.nodes.find(node => node.kind === "annotation")).toMatchObject({
      parentId: stepId, mark: { type: "box", label: "Selected control" },
    });
    expect(JSON.stringify(layoutView)).not.toContain(asset);
    await expect(reuse(asset)).rejects.toMatchObject({ status: 404 });
    const demoImage = buildCaptureDraft("demo", "Demo crop", "", [picture]);
    const screenId = crop(demoImage);
    const capturedDemo = await fixture.db.begin(tx => createContent(tx, auth, { id: selected, organizationId: organization }, demoImage, "capture", [asset]));
    const demoSource = { ...screenshotSource, content_id: String(capturedDemo.content.id),
      draft_digest: extensionDigest(JSON.stringify(capturedDemo.draft)) };
    const frames = Buffer.alloc(32 * 16 * 2 * 4, 255);
    for (let pixel = 0; pixel < 32 * 16 * 4; pixel += 4) frames.fill(80, pixel, pixel + 3);
    const animation = await sharp(frames, { raw: { width: 32, height: 32, channels: 4, pageHeight: 16 } })
      .gif({ delay: [100, 100], loop: 0 }).toBuffer();
    expect((await sharp(animation, { animated: true }).metadata()).pages).toBe(2);
    const animatedAsset = await storeFixtureImage(animation, "gif");
    const animatedDraft = buildCaptureDraft("document", "Animated screenshot", "", [{ ...picture, assetId: animatedAsset }]);
    const animatedNode = crop(animatedDraft);
    const capturedAnimation = await fixture.db.begin(tx => createContent(tx, auth,
      { id: selected, organizationId: organization }, animatedDraft, "capture", [animatedAsset]));
    const animatedSource = { ...screenshotSource, content_id: String(capturedAnimation.content.id),
      draft_digest: extensionDigest(JSON.stringify(capturedAnimation.draft)) };
    const imageTransport = createMcpResourceTransport(fixture.db, fixture.origin, [contentImageBinding(fixture.db, storage)]);
    try {
      async function preview(source: object, node_id: string, view?: "playback") {
        const endpoint = `${fixture.origin}/mcp/connections/${connectionId}`;
        const response = await imageTransport.fetch(new Request(endpoint, {
          method: "POST", headers: { Authorization: credential.authorization, "Content-Type": "application/json",
            Accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
            params: { name: "get_content_image", arguments: { source, node_id, view } } }),
        }));
        const text = await response!.text();
        return JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text).result;
      }
      const output = await preview(screenshotSource, stepId);
      expect(output.structuredContent).toMatchObject({ width: 16, height: 8, media_reuse: { node_id: stepId } });
      const pixels = await sharp(Buffer.from(output.content[1].data, "base64")).raw().toBuffer();
      expect([...pixels.slice(0, 3)]).toEqual([34, 170, 68]);
      expect(pixels.some((value, index) => value !== [34, 170, 68, 255][index % 4])).toBe(true);
      expect(JSON.stringify(output)).not.toContain(asset);
      const history = await preview({ kind: "history", content_id: screenshotSource.content_id, history_id: captured.historyId }, stepId);
      expect(history.structuredContent).toMatchObject({ width: 16, height: 8, source: { kind: "history" } });
      const publishedImage = await preview(imagePublication, stepId);
      expect(publishedImage.structuredContent).toMatchObject({ width: 16, height: 8, source: imagePublication });
      expect(publishedImage.content[1].data).toBe(output.content[1].data);
      expect((await preview(demoSource, screenId)).structuredContent).toMatchObject({ width: 16, height: 8 });
      expect((await preview(demoSource, screenId, "playback")).structuredContent).toMatchObject({
        width: 16, height: 8, renderer: "layout_preview", reader_url: expect.stringContaining("/agent-citations?"),
      });
      expect((await preview(screenshotSource, asset)).isError).toBe(true);
      expect((await preview(screenshotSource, original)).isError).toBe(true);
      const animatedPreview = await preview(animatedSource, animatedNode);
      expect(animatedPreview.structuredContent).toMatchObject({ width: 16, height: 8, animation_frame: "first" });
      const firstFrame = await sharp(Buffer.from(animatedPreview.content[1].data, "base64")).raw().toBuffer();
      expect([...firstFrame.slice(0, 4)]).toEqual([80, 80, 80, 255]);
    } finally {
      await imageTransport.close();
    }
    await fixture.db`DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${screenshotSource.content_id}`;
    await expect(reuse(stepId)).rejects.toMatchObject({ status: 404 });
    expect((await readImageNode()).nodes[0]).not.toHaveProperty("media_reuse");
    const validate = (id: string, expected?: { generation: number; revision: number; draft_digest: string }) =>
      withMcpAuthority(fixture.db, credential, (tx, principal) =>
        mcpValidatePublication(tx, principal, { content_id: id, expected }, { storageRoot: tmpdir(), maxFileBytes: 1 }));
    expect(await validate(screenshotSource.content_id)).toMatchObject({
      ready: false, source: screenshotSource,
      issues: [{ code: "media-unavailable", location: { field: "image", blockId: stepId } }],
    });
    await expect(validate(contentId, { generation: 1, revision: 1, draft_digest: source.draft_digest }))
      .rejects.toMatchObject({ status: 409, data: { currentSource: { revision: 2 } } });
    const blankDemo = await fixture.db.begin(tx => createContent(tx, auth, { id: selected, organizationId: organization },
      buildBlankDraft("demo", "No start", ""), "blank"));
    expect(await validate(String(blankDemo.content.id))).toMatchObject({
      ready: false, contentKind: "demo", issues: [{ code: "missing-start" }],
    });
    expect(await fixture.db`SELECT id FROM document_publications`).toHaveLength(2);
    expect(await fixture.db`SELECT id FROM demo_publications`).toHaveLength(0);
    const transport = createMcpResourceTransport(fixture.db, fixture.origin, [
      publicationValidationBinding(fixture.db, { storageRoot: tmpdir(), maxFileBytes: 1 }),
    ]);
    try {
      const endpoint = `${fixture.origin}/mcp/connections/${connectionId}`;
      const response = await transport.fetch(new Request(endpoint, {
        method: "POST", headers: { Authorization: credential.authorization, "Content-Type": "application/json",
          Accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
          params: { name: "validate_publication", arguments: { content_id: String(blankDemo.content.id) } } }),
      }));
      expect(response?.status).toBe(200);
      expect(await response?.text()).toContain("missing-start");
    } finally {
      await transport.close();
    }
  } finally {
    await fixture.teardown();
    await rm(storage.storageRoot, { recursive: true, force: true });
  }
}, 30_000);
