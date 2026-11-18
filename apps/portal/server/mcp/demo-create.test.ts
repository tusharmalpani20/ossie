import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import {
  buildCaptureDraft, createId, decodeDraft, demoNavigation, demoPublicationReadiness, editDraftLabel, getDemoBody,
  type DemoDraft, type DocumentDraft,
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
import { mcpCreateDemo, type McpDemoCreateInput } from "./demo-create";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

async function setup(storage?: MediaStorage) {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(storage, { schemaPrefix: "ossie_mcp_demo_create" });
  await fixture.setup();
  try {
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-demo-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-demo");
    const projectResponse = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Demo destination", slug: "demos" });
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
      const created = await (await manage(request(root, { operationId: crypto.randomUUID(),
        proposal: { action: "create", name: "Demo authoring", agentLabel: "Other", policy },
      })))!.json();
      const connectionId = created.receipt.connectionId as string;
      const issued = await (await tokens(request(`${root}/${connectionId}/tokens`, { operationId: crypto.randomUUID(),
        proposal: { action: "issue", label: "Demo authoring", policyVersion: 1 },
      })))!.json();
      expect(typeof issued.secret).toBe("string");
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    }
    const bearer = await credential();
    const create = (input: McpDemoCreateInput, access = bearer) => withMcpAuthority(fixture.db, access,
      (tx, authority) => mcpCreateDemo(tx, authority, input, { origin: fixture.origin, storage }));
    const state = async (id: string) => {
      const [row] = await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${id}`;
      return new Uint8Array(row.encoded_state);
    };
    return { fixture, owner, organizationId, projectId, auth, credential, bearer, create, state };
  } catch (error) { await fixture.teardown(); throw error; }
}

function committed(value: Awaited<ReturnType<typeof mcpCreateDemo>>) {
  if (!("result" in value) || value.state !== "committed") throw new Error("Expected a committed Demo.");
  return value.result as {
    operation_id: string; proposal_digest: string; content_id: string; project_id: string; kind: "demo";
    chapters: { id: string; alias?: string; screens: { id: string; type: string; alias?: string;
      overlays: { id: string; type: string; alias?: string }[] }[] }[];
    source: { kind: "draft"; content_id: string; generation: number; revision: number; draft_digest: string };
    editor_url: string; history_id: string; audit_event_id: string; created_at: string;
  };
}

test("MCP creates playable native card Demos once and retains independent Markdown/CTA identities", async () => {
  const f = await setup();
  try {
    const markdown = "  # Welcome\n\n**Literal** [link](https://example.test)\n\n<script>text only</script>\n";
    const input: McpDemoCreateInput = { operation_id: crypto.randomUUID(), project_id: f.projectId, kind: "demo",
      title: "A media-free tour", summary: "A useful first Demo", initial_content: { chapters: [
        { title: "Start", alias: "first", screens: [{ type: "welcome", alias: "welcome", title: "Welcome", body: markdown, action: "next" }] },
        { title: "Complete", alias: "last", screens: [{ type: "finish", alias: "finish", title: "Well done", body: "Done.\n", action: "finish" }] },
      ] } };
    const receipt = committed(await f.create(input));
    const bytes = await f.state(receipt.content_id);
    const draft = decodeDraft(bytes) as DemoDraft;
    expect(draft).toMatchObject({ kind: "demo", title: input.title, summary: input.summary, chapters: [
      { title: "Start", screens: [{ title: "Welcome", cardKind: "welcome", body: { type: "doc", content: [{ type: "markdown", text: markdown }] },
        overlays: [{ type: "cta", destination: { type: "next" } }] }] },
      { title: "Complete", screens: [{ cardKind: "finish", overlays: [{ type: "cta", destination: { type: "finish" } }] }] },
    ] });
    expect(receipt.chapters.map(chapter => chapter.alias)).toEqual(["first", "last"]);
    const welcome = receipt.chapters[0].screens[0];
    const finish = receipt.chapters[1].screens[0];
    expect(welcome.alias).toBe("welcome");
    expect(finish.alias).toBe("finish");
    expect(new Set(receipt.chapters.flatMap(chapter => [chapter.id, ...chapter.screens.flatMap(screen => [screen.id, ...screen.overlays.map(overlay => overlay.id)])])).size).toBe(6);
    expect(demoNavigation(draft)).toMatchObject({ startScreenId: welcome.id, reachableFinish: true, issues: [],
      next: [{ screenId: welcome.id, targetScreenId: finish.id }] });
    expect(demoPublicationReadiness(draft).ready).toBe(true);
    expect(receipt.source).toEqual({ kind: "draft", content_id: receipt.content_id, generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(draft)) });
    const url = new URL(receipt.editor_url);
    expect(url.origin).toBe(f.fixture.origin);
    expect(url.pathname).toBe(`/projects/${f.projectId}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ view: "demos", contentId: receipt.content_id, contentEdit: "1" });
    const portal = await f.fixture.request(`/api/contents/${receipt.content_id}`, f.owner.client);
    expect(portal.status).toBe(200);
    expect(portal.data.draft).toEqual(draft);
    const [saved] = await f.fixture.db`SELECT d.projection,h.projection AS history,a.summary,l.result
      FROM contents c JOIN content_drafts d ON d.content_id=c.id JOIN content_history h ON h.content_id=c.id
      JOIN audit_events a ON a.id=h.audit_event_id JOIN mcp_operation_ledger l
        ON l.actor_id=${f.owner.userId} AND l.operation_id=${input.operation_id}::uuid WHERE c.id=${receipt.content_id}`;
    expect(saved.projection).toEqual(draft);
    expect(saved.history).toEqual(draft);
    expect(saved.result).toEqual(receipt);
    expect(saved.summary).toMatchObject({ kind: "demo", source: "mcp", connectionId: f.bearer.connectionId, operationId: input.operation_id });
    expect((await Promise.all([f.create(input), f.create(input)])).map(committed)).toEqual([receipt, receipt]);
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM contents WHERE project_id=${f.projectId}`)[0].n).toBe(1);
    await expect(f.create({ ...input, title: "Conflicting proposal" })).rejects.toMatchObject({ status: 409 });
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, bytes);
      const vector = Y.encodeStateVector(doc), body = getDemoBody(doc, welcome.id);
      ((body.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(markdown.length, "Human addition");
      const savedEdit = await commitCollaborationUpdate(f.fixture.db, f.auth, receipt.content_id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
      expect(savedEdit.revision).toBe(2);
      expect((savedEdit.draft as DemoDraft).chapters[0].screens[0]).toMatchObject({ id: welcome.id,
        body: { type: "doc", content: [{ type: "markdown", text: markdown + "Human addition" }] },
        overlays: [{ id: welcome.overlays[0].id, destination: { type: "next" } }] });
    } finally { doc.destroy(); }
    expect(committed(await f.create(input))).toEqual(receipt);
    const blank = committed(await f.create({ kind: "demo", title: "Empty Demo", project_id: f.projectId, operation_id: crypto.randomUUID() }));
    expect((decodeDraft(await f.state(blank.content_id)) as DemoDraft).chapters).toEqual([{ id: blank.chapters[0].id, title: "Workflow", screens: [] }]);
    const invalidId = crypto.randomUUID();
    await expect(f.create({ ...input, operation_id: invalidId, initial_content: { chapters: [
      { title: "Incomplete", screens: [{ type: "welcome", title: "No next screen", body: "", action: "next" }] },
    ] } })).rejects.toMatchObject({ status: 422 });
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger WHERE operation_id=${invalidId}::uuid`)[0].n).toBe(0);
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM contents WHERE project_id=${f.projectId}`)[0].n).toBe(2);
    const incomplete = committed(await f.create({ ...input, allow_incomplete: true, operation_id: invalidId, initial_content: { chapters: [
      { title: "Incomplete", screens: [{ type: "welcome", title: "No next screen", body: "", action: "next" }] },
    ] } }));
    expect(demoPublicationReadiness(decodeDraft(await f.state(incomplete.content_id)) as DemoDraft).ready).toBe(false);
    await expect(f.create({ ...input, operation_id: crypto.randomUUID(), initial_content: { chapters: [
      { title: "Duplicate aliases", alias: "same", screens: [{ type: "finish", title: "Done", body: "", action: "finish", alias: "same" }] },
    ] } })).rejects.toMatchObject({ status: 422 });
    const noWrite = await f.credential({ ...defaultConnectionPolicy(f.organizationId), capabilities: ["draft:read"] });
    await expect(f.create(input, noWrite)).rejects.toMatchObject({ status: 404 });
    const other = await f.credential();
    await expect(f.create(input, other)).rejects.toMatchObject({ status: 404 });
  } finally { await f.fixture.teardown(); }
}, 30_000);

test("MCP creates guided screenshot Demos with native overlays and preserves scoped image presentation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ossie-mcp-demo-"));
  const storage = { storageRoot: directory, maxFileBytes: 1024 * 1024 };
  const f = await setup(storage);
  try {
    const pixels = await sharp({ create: { width: 16, height: 12, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey();
    await writeMediaFile(storage, key, pixels);
    const [asset] = await f.fixture.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${f.projectId},${f.owner.userId},'selected-redacted.png','Selected derivative',
      'image/png',16,12,${pixels.byteLength},${createHash("sha256").update(pixels).digest("hex")},${key},${newStorageKey()}) RETURNING id::text`;
    const crop = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };
    async function imageSource(kind: "document" | "demo", annotated = false) {
      const seed = buildCaptureDraft(kind, "Protected image source", "", [{ assetId: asset.id, width: 16, height: 12,
        instruction: "Inspect the field", altText: "The visible field", sourceUrl: null, click: { x: 0.5, y: 0.5 },
        ...(annotated ? { annotations: [{ id: createId(), type: "blur" as const, x: 0.2, y: 0.2, width: 0.2, height: 0.2, label: "Private field" }] } : {}),
      }]);
      const doc = new Y.Doc();
      let nodeId: string;
      try {
        Y.applyUpdate(doc, seed.state);
        nodeId = kind === "demo" ? (seed.canonical as DemoDraft).chapters[0].screens[0].id : (seed.canonical as DocumentDraft).sections[0].blocks[0].id;
        ((doc.getMap("draft").get(kind === "demo" ? "screens" : "blocks") as Y.Map<Y.Map<unknown>>).get(nodeId)!).set("crop", crop);
        seed.state = Y.encodeStateAsUpdate(doc);
        seed.canonical = decodeDraft(seed.state);
      } finally { doc.destroy(); }
      const created = await f.fixture.db.begin(tx => createContent(tx, f.auth,
        { id: f.projectId, organizationId: f.organizationId }, seed, "capture", [asset.id]));
      return { source: { kind: "draft" as const, content_id: String(created.content.id), generation: 1, revision: 1,
        draft_digest: extensionDigest(JSON.stringify(created.draft)) }, node_id: nodeId };
    }
    const image = await imageSource("demo");
    const instructions = "  **Click here**\n\nKeep literal Markdown.\n";
    const rect = { x: 0.2, y: 0.2, width: 0.2, height: 0.3 };
    const body = "Read **this detail** before moving on. 🐙";
    const input = (selected = image): McpDemoCreateInput => ({ operation_id: crypto.randomUUID(), kind: "demo", project_id: f.projectId,
      title: "A guided screenshot", initial_content: { chapters: [{ title: "Workflow", alias: "chapter", screens: [
        { type: "screenshot", alias: "screen", title: "Choose the field", image: selected, guides: [
          { alias: "guide", title: "Click the field", instructions, x: 0.5, y: 0.5,
            destination: { type: "screen", screen_alias: "finish" }, appearance: { placement: "top", pointer_visible: false } },
        ], ctas: [{ alias: "shortcut", title: "Skip to the end", rect, destination: { type: "chapter", chapter_alias: "wrap" } }],
          highlights: [{ alias: "target", title: "Field outline", rect: { ...rect } }],
          text_callouts: [{ alias: "note", title: "What this field means", body, rect: { ...rect } }] },
      ] }, { title: "Wrap up", alias: "wrap", screens: [
        { type: "finish", alias: "finish", title: "Complete", body: "Finished.", action: "finish" },
      ] }] } });
    const proposal = input();
    const receipt = committed(await f.create(proposal));
    const draft = decodeDraft(await f.state(receipt.content_id)) as DemoDraft;
    const screenshot = draft.chapters[0].screens[0];
    expect(screenshot).toMatchObject({ id: receipt.chapters[0].screens[0].id, assetId: asset.id, altText: "The visible field",
      width: 16, height: 12, crop, overlays: [{ id: receipt.chapters[0].screens[0].overlays[0].id, type: "guide",
        title: "Click the field", body: instructions, point: { x: 0.5, y: 0.5 },
        destination: { type: "screen", screenId: receipt.chapters[1].screens[0].id }, appearance: { placement: "top", pointerVisible: false } },
      { id: receipt.chapters[0].screens[0].overlays[1].id, type: "cta", title: "Skip to the end", rect,
        destination: { type: "chapter", chapterId: receipt.chapters[1].id } },
      { id: receipt.chapters[0].screens[0].overlays[2].id, type: "highlight", title: "Field outline", tooltip: "", rect,
        style: "outline", intensity: "medium", color: "highlight", enabled: true },
      { id: receipt.chapters[0].screens[0].overlays[3].id, type: "text", title: "What this field means", rect, enabled: true,
        body: { type: "doc", content: [{ type: "markdown", text: body }] } }] });
    expect(receipt.chapters[0].screens[0].overlays.map(overlay => [overlay.type, overlay.alias])).toEqual([
      ["guide", "guide"], ["cta", "shortcut"], ["highlight", "target"], ["text", "note"],
    ]);
    expect(screenshot.id).not.toBe(image.node_id);
    expect(demoNavigation(draft)).toMatchObject({ startScreenId: screenshot.id, reachableFinish: true, issues: [] });
    expect(demoPublicationReadiness(draft).ready).toBe(true);
    const claims = await f.fixture.db`SELECT reference_kind,reference_id::text FROM media_references WHERE asset_id=${asset.id}
      AND reference_id IN (${receipt.content_id},${receipt.history_id}) ORDER BY reference_kind`;
    expect([...claims]).toEqual([{ reference_kind: "draft", reference_id: receipt.content_id }, { reference_kind: "history", reference_id: receipt.history_id }]);
    expect(JSON.stringify(receipt)).not.toContain(asset.id);
    const native = new Y.Doc();
    try {
      Y.applyUpdate(native, await f.state(receipt.content_id));
      const vector = Y.encodeStateVector(native);
      const guideId = receipt.chapters[0].screens[0].overlays[0].id;
      editDraftLabel(native, { type: "guide", id: guideId, field: "body" }, instructions + "Human edit", {});
      const edit = await commitCollaborationUpdate(f.fixture.db, f.auth, receipt.content_id, 1, Y.encodeStateAsUpdate(native, vector), 1);
      expect(edit.revision).toBe(2);
      expect((edit.draft as DemoDraft).chapters[0].screens[0].overlays[0]).toMatchObject({ id: guideId, body: instructions + "Human edit" });
    } finally { native.destroy(); }
    const noReuse = await f.credential({ ...defaultConnectionPolicy(f.organizationId),
      capabilities: defaultConnectionPolicy(f.organizationId).capabilities.filter(value => value !== "media:reuse") });
    await expect(f.create(input(), noReuse)).rejects.toMatchObject({ status: 404 });
    const stale = input({ ...image, source: { ...image.source, revision: 0 } });
    await expect(f.create(stale)).rejects.toMatchObject({ status: 409 });
    const excluded = input();
    const first = excluded.initial_content!.chapters[0].screens[0];
    if (first.type !== "screenshot") throw new Error("Expected a screenshot proposal.");
    first.guides[0].x = 0;
    await expect(f.create(excluded)).rejects.toMatchObject({ status: 422 });
    first.guides[0].x = 0.5;
    first.highlights![0].rect.x = 0;
    await expect(f.create(excluded)).rejects.toThrow("outside the saved screenshot");
    first.highlights![0].rect.x = rect.x;
    first.text_callouts![0].alias = "target";
    await expect(f.create(excluded)).rejects.toThrow("aliases must be unique");
    expect((await f.fixture.db`SELECT count(*)::int AS n FROM mcp_operation_ledger
      WHERE operation_id IN (${excluded.operation_id}::uuid,${stale.operation_id}::uuid)`)[0].n).toBe(0);
    await expect(f.create(input(await imageSource("document", true)))).rejects.toThrow("annotations that cannot be preserved");
    const compatible = committed(await f.create(input(await imageSource("document"))));
    expect((decodeDraft(await f.state(compatible.content_id)) as DemoDraft).chapters[0].screens[0]).toMatchObject({ assetId: asset.id, crop });
    const foreign = (await f.fixture.request(`/api/organizations/${f.organizationId}/projects`, f.owner.client,
      { name: "Another Project", slug: "another" })).data.project.id as string;
    await expect(f.create({ ...input(), project_id: foreign })).rejects.toMatchObject({ status: 404 });
    await f.fixture.db`DELETE FROM media_references WHERE reference_kind='draft' AND reference_id=${image.source.content_id}`;
    await expect(f.create(input())).rejects.toMatchObject({ status: 404 });
    expect(committed(await f.create(proposal))).toEqual(receipt);
  } finally { await f.fixture.teardown(); await rm(directory, { recursive: true, force: true }); }
}, 30_000);
