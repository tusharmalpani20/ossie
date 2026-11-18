import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import {
  buildCaptureDraft, createId, decodeDraft, documentBlockPlacement, editDraftLabel,
  getDocumentBody, moveDocumentBlock, removeDocumentStep, restoreDocumentStep, type DocumentDraft,
} from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, writeMediaFile, type MediaStorage } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { mcpCreateDocument, type McpDocumentCreateInput } from "./document-create";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

async function setup(storage?: MediaStorage) {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_document_create" });
  await fixture.setup();
  try {
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-document-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-document");
    const projectResponse = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Document destination", slug: "documents" });
    expect(projectResponse.status).toBe(201);
    const projectId = projectResponse.data.project.id as string;
    const request = (path: string, body?: object) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { origin: fixture.origin, cookie: owner.client.cookie, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, request("/api/session"));
    if (!auth) throw new Error("The fixture session is unavailable.");
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const root = "/api/account/agent-connections";
    async function credential(policy: ConnectionPolicy = defaultConnectionPolicy(organizationId)) {
      const created = await (await manage(request(root, {
        operationId: crypto.randomUUID(), proposal: { action: "create", name: "Document authoring", agentLabel: "Other", policy },
      })))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(request(`${root}/${connectionId}/tokens`, {
        operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Document authoring", policyVersion: 1 },
      })))!.json();
      expect(typeof issued.secret).toBe("string");
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const bearer = await credential();
    const create = (input: McpDocumentCreateInput, access = bearer) => withMcpAuthority(fixture.db, access,
      (tx, authority) => mcpCreateDocument(tx, authority, input, { origin: fixture.origin, storage }));
    const state = async (id: string) => {
      const [row] = await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${id}`;
      return new Uint8Array(row.encoded_state);
    };
    return { fixture, owner, organizationId, projectId, auth, credential, bearer, create, state };
  } catch (error) {
    await fixture.teardown();
    throw error;
  }
}

function committed(value: Awaited<ReturnType<typeof mcpCreateDocument>>) {
  if (!("result" in value) || value.state !== "committed") throw new Error("Expected a committed Document.");
  return value.result as {
    operation_id: string; proposal_digest: string; content_id: string; project_id: string; kind: "document";
    sections: { id: string; alias?: string; blocks: { id: string; type: string; alias?: string }[] }[];
    source: { kind: "draft"; content_id: string; generation: number; revision: number; draft_digest: string };
    editor_url: string; history_id: string; audit_event_id: string; created_at: string;
  };
}

test("MCP creates native populated/empty Documents atomically and recovers the exact creation after ordinary edits", async () => {
  const f = await setup();
  try {
    const markdown = "  ## Literal source\n\n- **Bold** and [link](https://example.test)\n\n```text\n<script>literal</script>\n```\n";
    const input: McpDocumentCreateInput = {
      operation_id: crypto.randomUUID(), kind: "document", project_id: f.projectId,
      title: "A useful guide", summary: "Preserved summary", initial_content: { sections: [
        { alias: "main", title: "Getting started", blocks: [
          { type: "step", alias: "open", title: "Open Settings", body: markdown, alt_text: "Hidden until a screenshot is attached" },
          { type: "text", alias: "intro", body: markdown },
          { type: "tip", body: "Use the keyboard." }, { type: "alert", body: "Save the change." },
          { type: "header", title: "Next steps" }, { type: "divider" },
        ] },
        { alias: "later", title: "An empty Section", blocks: [] },
      ] },
    };
    const receipt = committed(await f.create(input));
    const initialState = await f.state(receipt.content_id);
    const initial = decodeDraft(initialState) as DocumentDraft;
    expect(initial).toMatchObject({ kind: "document", title: input.title, summary: input.summary, sections: [
      { id: receipt.sections[0].id, title: "Getting started", blocks: [
        { type: "step", title: "Open Settings", sourceUrl: null, assetId: null, annotations: [], body: { type: "doc", content: [{ type: "markdown", text: markdown }] } },
        { type: "text", body: { type: "doc", content: [{ type: "markdown", text: markdown }] } },
        { type: "tip" }, { type: "alert" }, { type: "header", title: "Next steps" }, { type: "divider" },
      ] }, { title: "An empty Section", blocks: [] },
    ] });
    expect(receipt.sections.map(section => section.alias)).toEqual(["main", "later"]);
    expect(receipt.sections[0].blocks.slice(0, 2).map(block => block.alias)).toEqual(["open", "intro"]);
    expect(new Set(receipt.sections.flatMap(section => [section.id, ...section.blocks.map(block => block.id)])).size).toBe(8);
    expect(receipt.source).toEqual({ kind: "draft", content_id: receipt.content_id, generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(initial)) });
    const url = new URL(receipt.editor_url);
    expect(url.origin).toBe(f.fixture.origin);
    expect(url.pathname).toBe(`/projects/${f.projectId}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ view: "documents", contentId: receipt.content_id, contentEdit: "1" });
    const nativeRead = await f.fixture.request(`/api/contents/${receipt.content_id}`, f.owner.client);
    expect(nativeRead.status).toBe(200);
    expect(nativeRead.data.draft).toEqual(initial);
    const [saved] = await f.fixture.db`SELECT d.projection,h.projection AS history,a.summary,l.result
      FROM contents c JOIN content_drafts d ON d.content_id=c.id
      JOIN content_history h ON h.content_id=c.id JOIN audit_events a ON a.id=h.audit_event_id
      JOIN mcp_operation_ledger l ON l.actor_id=${f.owner.userId} AND l.operation_id=${input.operation_id}::uuid
      WHERE c.id=${receipt.content_id}`;
    expect(saved.projection).toEqual(initial);
    expect(saved.history).toEqual(initial);
    expect(saved.result).toEqual(receipt);
    expect(saved.summary).toMatchObject({ source: "mcp", connectionId: f.bearer.connectionId,
      operationId: input.operation_id, generation: 1, revision: 1 });
    const copies = await Promise.all([f.create(input), f.create(input)]);
    expect(copies.map(committed)).toEqual([receipt, receipt]);
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM contents WHERE project_id=${f.projectId}`)[0].n).toBe(1);
    await expect(f.create({ ...input, title: "Another proposal" })).rejects.toMatchObject({ status: 409 });

    // Exercise the same native containers that the ordinary editor binds.
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, initialState);
      const vector = Y.encodeStateVector(doc);
      const stepId = receipt.sections[0].blocks[0].id;
      editDraftLabel(doc, { type: "step", id: stepId, field: "title" }, "Edited by a human", {});
      const body = getDocumentBody(doc, stepId);
      const nativeMarkdown = body.get(0) as Y.XmlElement;
      (nativeMarkdown.get(0) as Y.XmlText).insert(markdown.length, "\nHuman addition");
      const edited = await commitCollaborationUpdate(f.fixture.db, f.auth, receipt.content_id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
      expect(edited.revision).toBe(2);
      expect((edited.draft as DocumentDraft).sections[0].blocks[0]).toMatchObject({ id: stepId, title: "Edited by a human" });
      const nativeMap = (doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId);
      const source = documentBlockPlacement(decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft, stepId);
      const destination = { sectionId: receipt.sections[1].id, previousBlockId: null, nextBlockId: null };
      moveDocumentBlock(doc, { blockId: stepId, source, destination }, {});
      removeDocumentStep(doc, stepId, destination, {});
      restoreDocumentStep(doc, stepId, destination, {});
      expect((doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(stepId)).toBe(nativeMap);
      expect(getDocumentBody(doc, stepId)).toBe(body);
      expect((decodeDraft(Y.encodeStateAsUpdate(doc)) as DocumentDraft).sections[1].blocks[0]).toMatchObject({ id: stepId, title: "Edited by a human" });
    } finally { doc.destroy(); }
    expect(committed(await f.create(input))).toEqual(receipt);
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM content_history WHERE content_id=${receipt.content_id}`)[0].n).toBe(2);

    const blank = committed(await f.create({ operation_id: crypto.randomUUID(), kind: "document", project_id: f.projectId, title: "Empty document" }));
    expect((decodeDraft(await f.state(blank.content_id)) as DocumentDraft).sections).toEqual([
      { id: blank.sections[0].id, title: "Workflow", blocks: [] },
    ]);
    const invalidOperation = crypto.randomUUID();
    await expect(f.create({ ...input, operation_id: invalidOperation, initial_content: { sections: [
      { title: "Valid prefix", blocks: [{ type: "text", body: "This must not be partially saved." }] },
      { title: "Too large", blocks: Array.from({ length: 12 }, () => ({ type: "text" as const, body: "x".repeat(90_000) })) },
    ] } })).rejects.toMatchObject({ status: 422 });
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger WHERE operation_id=${invalidOperation}::uuid`)[0].n).toBe(0);
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM contents WHERE project_id=${f.projectId}`)[0].n).toBe(2);
    await expect(f.create({ ...input, operation_id: crypto.randomUUID(), initial_content: { sections: [
      { alias: "duplicate", title: "Aliases", blocks: [{ alias: "duplicate", type: "text", body: "Rejected" }] },
    ] } })).rejects.toMatchObject({ status: 422 });
    const noWrite = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.create({ ...input, operation_id: crypto.randomUUID() }, noWrite)).rejects.toMatchObject({ status: 404 });
    const otherProfile = await f.credential();
    await expect(f.create(input, otherProfile)).rejects.toMatchObject({ status: 404 });
    await f.fixture.db`UPDATE mcp_connections SET policy=jsonb_set(policy,'{capabilities}','[]'::jsonb) WHERE id=${f.bearer.connectionId}`;
    await expect(f.create(input)).rejects.toMatchObject({ status: 404 });
  } finally { await f.fixture.teardown(); }
}, 30_000);

test("MCP image creation preserves selected protected pixels/presentation and rejects stale, foreign and unapproved reuse", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-create-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const f = await setup(storage);
  try {
    const pixels = await sharp({ create: { width: 16, height: 12, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey();
    await writeMediaFile(storage, key, pixels);
    const [asset] = await f.fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key)
      VALUES (${f.projectId},${f.owner.userId},'selected-redacted.png','Selected derivative','image/png',16,12,
        ${pixels.byteLength},${createHash("sha256").update(pixels).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const mark = { id: createId(), type: "highlight" as const, x: 0.2, y: 0.2, width: 0.3, height: 0.3, label: "Selected field" };
    const seed = buildCaptureDraft("document", "Selected image source", "", [{
      assetId: asset.id, width: 16, height: 12, instruction: "Open the field", altText: "The selected field",
      sourceUrl: null, click: { x: 0.5, y: 0.5 }, annotations: [mark],
    }]);
    const sourceDoc = new Y.Doc();
    const crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    try {
      Y.applyUpdate(sourceDoc, seed.state);
      const sourceDraft = seed.canonical as DocumentDraft;
      ((sourceDoc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>).get(sourceDraft.sections[0].blocks[0].id)!).set("crop", crop);
      seed.state = Y.encodeStateAsUpdate(sourceDoc);
      seed.canonical = decodeDraft(seed.state);
    } finally { sourceDoc.destroy(); }
    const source = await f.fixture.db.begin(tx => createContent(tx, f.auth,
      { id: f.projectId, organizationId: f.organizationId }, seed, "capture", [asset.id]));
    const sourceId = String(source.content.id);
    const stepId = (source.draft as DocumentDraft).sections[0].blocks[0].id;
    const image = { source: { kind: "draft" as const, content_id: sourceId, generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(source.draft)) }, node_id: stepId };
    const input: McpDocumentCreateInput = { operation_id: crypto.randomUUID(), kind: "document", project_id: f.projectId,
      title: "A guide with a saved screenshot", initial_content: { sections: [
        { title: "Images", blocks: [{ type: "step", title: "Inspect the field", body: "Use this view.", image }] },
      ] } };
    const receipt = committed(await f.create(input));
    const copied = (decodeDraft(await f.state(receipt.content_id)) as DocumentDraft).sections[0].blocks[0];
    expect(copied).toMatchObject({ type: "step", assetId: asset.id, altText: "The selected field", crop,
      annotations: [{ ...mark, id: expect.any(String) }] });
    if (copied.type !== "step") throw new Error("Expected a screenshot Step.");
    expect(copied.annotations[0].id).not.toBe(mark.id);
    expect(copied.id).not.toBe(stepId);
    const nestedCrop = { x: 0.15, y: 0.15, width: 0.6, height: 0.6 };
    const marked = committed(await f.create({
      ...input, operation_id: crypto.randomUUID(), icon: "🐙",
      initial_content: { sections: [{ title: "Initial annotations", blocks: [
        { type: "step", title: "Inspect the field", body: "Use this view.", image, crop: nestedCrop,
          annotations: [{ type: "arrow", x: 0.3, y: 0.3, endX: 0.4, endY: 0.4, label: "Arrow target" }] },
      ] }] },
    }));
    expect(decodeDraft(await f.state(marked.content_id))).toMatchObject({ icon: "🐙", sections: [{ blocks: [
      { crop: nestedCrop, annotations: [{ type: "highlight", label: mark.label }, { type: "arrow", label: "Arrow target" }] },
    ] }] });
    await expect(f.create({ ...input, operation_id: crypto.randomUUID(), initial_content: { sections: [
      { title: "Unsafe expansion", blocks: [
        { type: "step", title: "Full image", body: "", image, crop: { x: 0, y: 0, width: 1, height: 1 } },
      ] },
    ] } })).rejects.toMatchObject({ status: 422 });
    const claims = await f.fixture.db`SELECT reference_kind,reference_id::text FROM media_references WHERE asset_id=${asset.id}
      AND reference_id IN (${receipt.content_id},${receipt.history_id}) ORDER BY reference_kind`;
    expect([...claims]).toEqual([
      { reference_kind: "draft", reference_id: receipt.content_id }, { reference_kind: "history", reference_id: receipt.history_id },
    ]);
    expect(decodeDraft(await f.state(sourceId))).toEqual(source.draft);
    expect(JSON.stringify(receipt)).not.toContain(asset.id);
    const noReuse = await f.credential({ ...defaultConnectionPolicy(f.organizationId),
      capabilities: defaultConnectionPolicy(f.organizationId).capabilities.filter(value => value !== "media:reuse") });
    await expect(f.create({ ...input, operation_id: crypto.randomUUID() }, noReuse)).rejects.toMatchObject({ status: 404 });
    const stale = { ...input, operation_id: crypto.randomUUID(), initial_content: { sections: [
      { title: "Stale", blocks: [{ type: "step" as const, title: "Stale", body: "", image: { ...image, source: { ...image.source, revision: 0 } } }] },
    ] } };
    await expect(f.create(stale)).rejects.toMatchObject({ status: 409 });
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger WHERE operation_id=${stale.operation_id}::uuid`)[0].n).toBe(0);
    const foreign = (await f.fixture.request(`/api/organizations/${f.organizationId}/projects`, f.owner.client,
      { name: "Another Project", slug: "another" })).data.project.id as string;
    await expect(f.create({ ...input, operation_id: crypto.randomUUID(), project_id: foreign })).rejects.toMatchObject({ status: 404 });
    await f.fixture.db`DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${sourceId}`;
    await expect(f.create({ ...input, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 404 });
    // Recovery authorizes the created target and does not rerun expired/stale source resolution.
    expect(committed(await f.create(input))).toEqual(receipt);
  } finally {
    await f.fixture.teardown();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
