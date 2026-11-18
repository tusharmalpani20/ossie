import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import type { ToolInput } from "@ossie/mcp/contracts";
import { buildBlankDraft, buildCaptureDraft, createDocumentText, createId, decodeDraft,
  documentBlockPlacement, editDraftLabel, getDocumentBody, removeDocumentText, type DocumentDraft } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDemoPublication } from "../demo-publications";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { readMcpContentSource, sourceFromMcpLocator } from "./content-source";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { mcpListPublications, mcpSearchSources } from "./source-search";

async function setup() {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-search-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_source_search" });
  try {
    await fixture.setup(); await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-search-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-search");
    const project = async (name: string) => String((await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client, { name, slug: name })).data.project.id);
    const projectId = await project("allowed"), excludedProjectId = await project("excluded");
    const browser = (path: string, body?: object, client = owner.client) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { cookie: client.cookie, origin: fixture.origin, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browser("/api/session"));
    if (!auth) throw new Error("Expected the source owner session.");
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, createMcpManagementAdmission());
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, createMcpManagementAdmission());
    const root = "/api/account/agent-connections";
    async function credential(policy: ConnectionPolicy = defaultConnectionPolicy(organizationId), client = owner.client) {
      const created = await (await manage(browser(root, { operationId: crypto.randomUUID(), proposal:
        { action: "create", name: "Search", agentLabel: "Other", policy } }, client)))!.json();
      const connectionId = String(created.receipt.connectionId);
      const issued = await (await tokens(browser(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(), proposal:
        { action: "issue", label: "Search", policyVersion: 1 } }, client)))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const access = await credential();
    const bytes = await sharp({ create: { width: 9, height: 7, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey(); await writeMediaFile(storage, key, bytes);
    const [asset] = await fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${projectId},${owner.userId},'LibraryOnlySecret.png','LibraryOnlySecret',
      'image/png',9,7,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const bodyText = `${"Before context. ".repeat(35)}BodyNeedle 100%_literal ${"After context. ".repeat(35)}`;
    const seeds = [];
    for (const kind of ["document", "demo"] as const) {
      const seed = buildCaptureDraft(kind, `Published ${kind} title`, "Published summary", [{ assetId: asset.id, width: 9, height: 7,
        instruction: "Visible action", altText: "ExcludedImageAltSecret", sourceUrl: "https://CapturedUrlSecret.example.test", click: { x: 0.5, y: 0.5 } }]);
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, seed.state);
        if (seed.canonical.kind === "document") {
          const section = seed.canonical.sections[0], stepId = section.blocks[0].id;
          (getDocumentBody(doc, stepId).get(0) as Y.XmlElement).insert(0, [new Y.XmlText(bodyText)]);
          const richId = createId();
          createDocumentText(doc, richId, { sectionId: section.id, previousBlockId: stepId, nextBlockId: null }, {});
          const rich = getDocumentBody(doc, richId), paragraph = new Y.XmlElement("paragraph"), text = new Y.XmlText();
          text.insert(0, "Visible rich label", { link: { href: "https://LinkAttributeSecret.example.test" } }); paragraph.insert(0, [text]);
          rich.delete(0, rich.length); rich.insert(0, [paragraph]);
          const hidden = createId();
          createDocumentText(doc, hidden, { sectionId: section.id, previousBlockId: richId, nextBlockId: null }, {});
          (getDocumentBody(doc, hidden).get(0) as Y.XmlElement).insert(0, [new Y.XmlText("RetainedHiddenSecret")]);
          removeDocumentText(doc, hidden, documentBlockPlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, hidden), {});
        } else {
          const guide = seed.canonical.chapters[0].screens[0].overlays[0];
          editDraftLabel(doc, { type: "guide", id: guide.id, field: "body" }, "DemoGuideNeedle", {});
        }
        seed.state = Y.encodeStateAsUpdate(doc); seed.canonical = decodeDraft(seed.state);
      } finally { doc.destroy(); }
      const created = await fixture.db.begin(tx => createContent(tx, auth, { id: projectId, organizationId }, seed, "capture", [asset.id]));
      const publication = (await (kind === "document" ? createDocumentPublication : createDemoPublication)(fixture.db, storage, auth,
        String(created.content.id), crypto.randomUUID(), { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)) })).operation.publication;
      seeds.push({ kind, id: String(created.content.id), publication });
    }
    async function blank(title: string, destination = projectId) {
      return fixture.db.begin(tx => createContent(tx, auth!, { id: destination, organizationId }, buildBlankDraft("document", title, ""), "blank"));
    }
    async function save(id: string, change: (doc: Y.Doc) => void) {
      const [row] = await fixture.db`SELECT encoded_state,generation,revision FROM content_drafts WHERE content_id=${id}`;
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, new Uint8Array(row.encoded_state)); const vector = Y.encodeStateVector(doc); change(doc);
        return commitCollaborationUpdate(fixture.db, auth!, id, row.generation, Y.encodeStateAsUpdate(doc, vector), row.revision);
      } finally { doc.destroy(); }
    }
    const secret = "search-cursor-test-key";
    const search = (input: ToolInput<"search">, bearer = access) => withMcpAuthority(fixture.db, bearer,
      (tx, principal) => mcpSearchSources(tx, principal, input, secret));
    const versions = (input: ToolInput<"list_publications">, bearer = access) => withMcpAuthority(fixture.db, bearer,
      (tx, principal) => mcpListPublications(tx, principal, input, secret));
    return { fixture, owner, auth, storage, key, bodyText, organizationId, projectId, excludedProjectId, access, credential, seeds, blank, save, search, versions,
      async close() { await fixture.teardown(); await rm(directory, { recursive: true, force: true }); } };
  } catch (error) { await fixture.teardown(); await rm(directory, { recursive: true, force: true }); throw error; }
}

test("source search reads exact published and saved text, excludes private metadata/hidden state, and never falls back", async () => {
  const f = await setup();
  try {
    const document = f.seeds.find(seed => seed.kind === "document")!, demo = f.seeds.find(seed => seed.kind === "demo")!;
    const body = await f.search({ query: "bodyneedle" });
    expect(body.source).toBe("publication"); expect(body.results).toHaveLength(1);
    expect(body.results[0]).toMatchObject({ title: "Published document title", matchedField: "body", excerptContinuesBefore: true, excerptContinuesAfter: true,
      source: { kind: "publication", content_id: document.id, publication_id: document.publication.id }, version: document.publication.source });
    expect(body.results[0].excerpt.toLowerCase()).toContain("bodyneedle");
    expect([...body.results[0].excerpt]).toHaveLength(320);
    expect(sourceFromMcpLocator(body.results[0].id)).toEqual(body.results[0].source);
    expect(JSON.stringify(body)).not.toContain('"url"');
    expect((await f.search({ query: "%" })).results.map(result => result.source.content_id)).toEqual([document.id]);
    expect((await f.search({ query: "DemoGuideNeedle", kind: "demo" })).results[0].source.content_id).toBe(demo.id);
    const rich = await f.search({ query: "Visible rich label" });
    expect(rich.results).toHaveLength(1);
    const richSource = await withMcpAuthority(f.fixture.db, f.access, (tx, authority) =>
      readMcpContentSource(tx, authority, "fetch", rich.results[0].source));
    if (richSource.draft.kind !== "document") throw new Error("Expected the matching Document.");
    expect(rich.results[0].matchedNodeId).toBe(richSource.draft.sections[0].blocks[1].id);
    for (const query of ["RetainedHiddenSecret", "CapturedUrlSecret", "LinkAttributeSecret", "LibraryOnlySecret", "ExcludedImageAltSecret"]) {
      expect((await f.search({ query, source: "draft" })).results).toEqual([]);
      expect((await f.search({ query })).results).toEqual([]);
    }
    await f.save(document.id, doc => {
      editDraftLabel(doc, { type: "draft", field: "title" }, "DraftOnlyTitle", {});
      editDraftLabel(doc, { type: "draft", field: "summary" }, "DraftOnlySummary", {});
    });
    expect((await f.search({ query: "DraftOnlyTitle" })).results).toEqual([]);
    const draft = (await f.search({ query: "DraftOnlyTitle", source: "draft" })).results[0];
    expect(draft).toMatchObject({ title: "DraftOnlyTitle", sourceLabel: "Saved Draft", source: { kind: "draft", generation: 1, revision: 2 } });
    expect((await f.search({ query: "Published document title" })).results[0].title).toBe("Published document title");
    await withMcpAuthority(f.fixture.db, f.access, async (tx, authority) => {
      expect((await readMcpContentSource(tx, authority, "fetch", sourceFromMcpLocator(draft.id))).draft.title).toBe("DraftOnlyTitle");
    });
    await f.save(document.id, doc => editDraftLabel(doc, { type: "draft", field: "summary" }, "Later saved summary", {}));
    await expect(withMcpAuthority(f.fixture.db, f.access, (tx, authority) =>
      readMcpContentSource(tx, authority, "fetch", sourceFromMcpLocator(draft.id)))).rejects.toMatchObject({ status: 409 });
    const saved = await f.fixture.request(`/api/contents/${document.id}`, f.owner.client);
    const second = (await createDocumentPublication(f.fixture.db, f.storage, f.auth, document.id, crypto.randomUUID(),
      { generation: 1, revision: 3, draftDigest: extensionDigest(JSON.stringify(saved.data.draft)) })).operation.publication;
    expect((await f.search({ query: "Published document title" })).results).toEqual([]);
    expect((await f.search({ query: "DraftOnlyTitle" })).results[0].source).toEqual({ kind: "publication", content_id: document.id, publication_id: second.id });
    const unpublished = await f.blank("UnpublishedOnlyTitle");
    expect((await f.search({ query: "UnpublishedOnlyTitle" })).results).toEqual([]);
    expect((await f.search({ query: "UnpublishedOnlyTitle", source: "draft" })).results[0].source.content_id).toBe(String(unpublished.content.id));
    const drafts = await f.search({ source: "draft", project_id: f.projectId });
    expect(drafts.results.map(result => result.source.content_id)).toContain(String(unpublished.content.id));
    expect((await f.search({ source: "publication", project_id: f.projectId })).results
      .map(result => result.source.content_id)).not.toContain(String(unpublished.content.id));
    const draftOnly = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.search({ query: "DraftOnlyTitle" }, draftOnly)).rejects.toMatchObject({ status: 404 });
    expect((await f.search({ query: "DraftOnlyTitle", source: "draft" }, draftOnly)).results).toHaveLength(1);
    // A corrupt projection index cannot supply text that native Yjs never contained.
    await f.fixture.db`UPDATE content_drafts SET projection=jsonb_set(projection,'{title}','"IndexOnlySecret"'::jsonb) WHERE content_id=${unpublished.content.id}`;
    await expect(f.search({ query: "IndexOnlySecret", source: "draft" })).rejects.toMatchObject({ status: 503 });
  } finally { await f.close(); }
}, 30_000);

test("search and slim version pages bind scope/filter/identity, preserve microsecond ordering, and recheck current membership", async () => {
  const f = await setup();
  const release = Promise.withResolvers<void>();
  let held: Promise<unknown> | undefined;
  try {
    const expected: string[] = [];
    for (let i = 0; i < 5; i++) expected.push(String((await f.blank(`PagedSource ${i}`)).content.id));
    await f.blank("PagedSource private", f.excludedProjectId);
    const foreignOrg = await f.fixture.organization(f.owner.client, "foreign-source-search");
    const foreignProject = String((await f.fixture.request(`/api/organizations/${foreignOrg}/projects`, f.owner.client,
      { name: "Foreign Project", slug: "foreign" })).data.project.id);
    await f.fixture.db.begin(tx => createContent(tx, f.auth, { id: foreignProject, organizationId: foreignOrg },
      buildBlankDraft("document", "PagedSource foreign Organization", ""), "blank"));
    expect((await f.search({ query: "PagedSource", source: "draft" })).results).toHaveLength(6);
    await expect(f.search({ query: "PagedSource", source: "draft", project_id: foreignProject })).rejects.toMatchObject({ status: 404 });
    const selected = await f.credential({ ...defaultConnectionPolicy(f.organizationId), projects: { mode: "selected", projectIds: [f.projectId] } });
    const input = { query: "PagedSource", source: "draft" as const, limit: 2 };
    const first = await f.search(input, selected), second = await f.search({ ...input, cursor: first.nextCursor! }, selected);
    const third = await f.search({ ...input, cursor: second.nextCursor! }, selected);
    expect([...first.results, ...second.results, ...third.results].map(result => result.source.content_id)).toEqual(expected.sort().reverse());
    expect(third.nextCursor).toBeNull();
    for (const changed of [{ ...input, query: "Changed query" }, { ...input, limit: 3 }, { ...input, kind: "demo" as const }]) {
      await expect(f.search({ ...changed, cursor: first.nextCursor! }, selected)).rejects.toMatchObject({ status: 422 });
    }
    await expect(f.search({ ...input, cursor: first.nextCursor! }, f.access)).rejects.toMatchObject({ status: 422 });
    await expect(f.search({ ...input, project_id: f.excludedProjectId }, selected)).rejects.toMatchObject({ status: 404 });
    for (const query of ["", " ", "x".repeat(201), "\0"]) await expect(f.search({ query })).rejects.toMatchObject({ status: 422 });
    await expect(f.search({ query: "x", source: "history" } as unknown as ToolInput<"search">)).rejects.toMatchObject({ status: 422 });
    const document = f.seeds.find(seed => seed.kind === "document")!;
    for (let i = 0; i < 2; i++) await createDocumentPublication(f.fixture.db, f.storage, f.auth, document.id, crypto.randomUUID(), document.publication.source);
    await f.fixture.db`UPDATE document_publications SET published_at='2026-11-18T12:34:56.123456Z'::timestamptz WHERE content_id=${document.id}`;
    const stored = await f.fixture.db`SELECT id::text FROM document_publications WHERE content_id=${document.id} ORDER BY published_at DESC,id DESC`;
    const publicationInput = { content_id: document.id, limit: 1 };
    const versions = [];
    let cursor: string | undefined;
    do {
      const page = await f.versions({ ...publicationInput, ...(cursor && { cursor }) });
      versions.push(...page.publications); cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(versions.map(version => version.publicationId)).toEqual(stored.map((row: { id: string }) => row.id));
    expect(versions.every(version => sourceFromMcpLocator(version.id).kind === "publication")).toBe(true);
    expect(versions[0].publishedBy).toEqual({ id: f.owner.userId, name: "mcp-search-owner" });
    expect(JSON.stringify(versions)).not.toContain("BodyNeedle");
    const page = await f.versions(publicationInput);
    await expect(f.versions({ content_id: f.seeds[1].id, limit: 1, cursor: page.nextCursor! })).rejects.toMatchObject({ status: 422 });
    await rename(join(f.storage.storageRoot, f.key), join(f.storage.storageRoot, `${f.key}.held`));
    try { expect((await f.versions({ content_id: document.id })).publications).toHaveLength(3); }
    finally { await rename(join(f.storage.storageRoot, `${f.key}.held`), join(f.storage.storageRoot, f.key)); }
    const empty = await f.blank("No versions");
    expect((await f.versions({ content_id: String(empty.content.id) })).publications).toEqual([]);
    const member = await f.fixture.signup("mcp-search-member");
    await f.fixture.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${f.organizationId},${member.userId},'member')`;
    await f.fixture.request(`/api/projects/${f.projectId}/members`, f.owner.client, { userId: member.userId });
    const memberAccess = await f.credential(defaultConnectionPolicy(f.organizationId), member.client);
    expect((await f.search({ query: "PagedSource", source: "draft" }, memberAccess)).results).toHaveLength(5);
    expect((await f.versions({ content_id: document.id }, memberAccess)).publications).toHaveLength(3);
    const locked = Promise.withResolvers<void>(), admitted = Promise.withResolvers<void>();
    held = f.fixture.db.begin(async tx => {
      await tx`SELECT id FROM organizations WHERE id=${f.organizationId} FOR UPDATE`;
      locked.resolve(); await release.promise;
      await tx`DELETE FROM project_memberships WHERE project_id=${f.projectId} AND user_id=${member.userId}`;
    });
    await locked.promise;
    const pending = withMcpAuthority(f.fixture.db, memberAccess, async (tx, authority) => {
      admitted.resolve(); return mcpSearchSources(tx, authority, { query: "PagedSource", source: "draft" }, "search-cursor-test-key");
    });
    await admitted.promise; release.resolve(); await held;
    expect((await pending).results).toEqual([]);
    await expect(f.versions({ content_id: document.id }, memberAccess)).rejects.toMatchObject({ status: 404 });
    await f.fixture.db`UPDATE document_publications SET source_revision=source_revision+1 WHERE id=${stored[0].id}`;
    await expect(f.versions({ content_id: document.id })).rejects.toMatchObject({ status: 503 });
  } finally { release.resolve(); await held; await f.close(); }
}, 30_000);
