import { expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, buildCaptureDraft, createDocumentHeader, createDocumentText, createId, decodeDraft, getDocumentBody } from "@ossie/shared";
import * as Y from "yjs";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { mcpSourceLocator, readMcpContentSource, sourceFromMcpLocator } from "./content-source";
import { readMcpImageReuse } from "./media-claim";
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

    const asset = (await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key)
      VALUES (${selected},${owner.userId},'fixture.png','Fixture asset','image/png',8,8,100,
        ${extensionDigest("fixture asset")},${newStorageKey()},${newStorageKey()}) RETURNING id::text`)[0].id as string;
    const screenshot = buildCaptureDraft("document", "Screenshot source", "", [{
      assetId: asset, width: 8, height: 8, instruction: "Open Settings", altText: "The Settings menu",
      sourceUrl: null, click: { x: 0.5, y: 0.5 },
    }]);
    const captured = await fixture.db.begin(tx => createContent(tx, auth, { id: selected, organizationId: organization }, screenshot, "capture", [asset]));
    if (captured.draft.kind !== "document") throw new Error("Expected a Document fixture.");
    const screenshotSource = {
      kind: "draft" as const, content_id: String(captured.content.id), generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(captured.draft)),
    };
    const stepId = captured.draft.sections[0].blocks[0].id;
    const reuse = (nodeId: string) => withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpImageReuse(tx, principal, screenshotSource, nodeId));
    const readImageNode = () => withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpFetchedPage(tx, principal, { source: screenshotSource, node_id: stepId }, "page-key"));
    expect(await reuse(stepId)).toMatchObject({ kind: "document", projectId: selected, assetId: asset,
      node: { id: stepId, altText: "The Settings menu" } });
    const view = await readImageNode();
    expect(view.nodes[0]).toMatchObject({ media_reuse: { source: screenshotSource, node_id: stepId } });
    expect(JSON.stringify(view)).not.toContain(asset);
    await expect(reuse(asset)).rejects.toMatchObject({ status: 404 });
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
    expect(await fixture.db`SELECT id FROM document_publications`).toHaveLength(1);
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
  }
}, 30_000);
