import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import sharp from "sharp";
import * as Y from "yjs";
import type { SourceRef } from "@ossie/mcp/contracts";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { appearancePresetIds, buildCaptureDraft, createId, editDraftLabel } from "@ossie/shared";
import { appearancePresets } from "@ossie/ui/lib/appearance";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDemoPublication } from "../demo-publications";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { runFreshSourceProcess } from "../fresh-source-process";
import { ensureMediaRoot, newStorageKey, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { createMountedMcpFixture } from "./mounted-test-fixture";
import { privateCitationReadPath, privateCitationUrl } from "./private-citations";

const nativeTest = Bun.env.OSSIE_BROWSER_ACCEPTANCE === "1" ? test : test.skip;
const browserSession = `ossie-mcp-citations-${crypto.randomUUID().slice(0, 8)}`;
async function browser(...args: string[]) {
  const result = await runFreshSourceProcess({
    command: ["agent-browser", "--session", browserSession, ...args],
    cwd: process.cwd(), env: { PATH: Bun.env.PATH ?? "" }, deadlineMs: 30_000, maxBytes: 1024 * 1024,
  });
  if (result.exit) throw new Error(`Browser ${args.slice(0, 2).join(" ")} did not complete: ${result.stderr}`);
  return result.stdout.trim();
}

function evaluate(expression: string) {
  return browser("eval", "-b", Buffer.from(expression).toString("base64"));
}

nativeTest("private citations open and reload the exact native Document or Demo after login and Draft divergence", async () => {
  const fixture = await createMountedMcpFixture();
  const { native, origin } = fixture;
  let browserStarted = false;
  try {
    const owner = await native.signup("citation-owner"), reader = await native.signup("citation-reader");
    const outsider = await native.signup("citation-outsider");
    const organizationId = await native.organization(owner.client, "private-citations");
    const project = await native.request(`/api/organizations/${organizationId}/projects`, owner.client, {
      name: "Private workflow guides", slug: "private-workflows",
    });
    expect(project.status).toBe(201);
    const projectId = String(project.data.project.id);
    await native.db`INSERT INTO organization_memberships(organization_id,user_id,role) VALUES (${organizationId},${reader.userId},'member')`;
    expect((await native.request(`/api/projects/${projectId}/members`, owner.client, { userId: reader.userId })).status).toBe(200);
    expect((await native.request("/api/organizations/select", reader.client, { organizationId })).status).toBe(200);
    const auth = await readPortalSession(native.db, new Request(native.origin, { headers: { cookie: owner.client.cookie } }));
    if (!auth) throw new Error("The fixture owner did not sign in.");
    const storage = { storageRoot: join(dirname(fixture.exportRoot), "media"), maxFileBytes: 1024 ** 2 };
    await ensureMediaRoot(storage);
    const bytes = await sharp({ create: { width: 80, height: 60, channels: 3, background: "purple" } }).png().toBuffer();
    const key = newStorageKey(), thumbnail = newStorageKey();
    await Promise.all([writeMediaFile(storage, key, bytes), writeMediaFile(storage, thumbnail, bytes)]);
    const [asset] = await native.db`INSERT INTO media_assets(project_id,creator_id,filename,title,mime_type,width,height,
      byte_size,sha256,original_key,thumbnail_key) VALUES (${projectId},${owner.userId},'step.png','Step capture',
      'image/png',80,60,${bytes.length},${createHash("sha256").update(bytes).digest("hex")},${key},${thumbnail}) RETURNING id::text`;
    const mark = { id: createId(), type: "box" as const, x: .1, y: .2, width: .3, height: .4, label: "Save control" };
    async function sources(kind: "document" | "demo") {
      const seed = buildCaptureDraft(kind, `Published ${kind} exact copy`, "Saved instructions", [
        { assetId: asset.id, width: 80, height: 60, instruction: "Open settings", altText: "Settings pane", sourceUrl: null, click: { x: 0.3, y: 0.4 } },
        { assetId: asset.id, width: 80, height: 60, instruction: "Save settings", altText: "Save action", sourceUrl: null, click: { x: 0.6, y: 0.5 },
          ...(kind === "document" && { annotations: [mark] }) },
      ]);
      const created = await native.db.begin(tx => createContent(tx, auth!, { id: projectId, organizationId }, seed, "capture", [asset.id]));
      const id = String(created.content.id);
      const proposal = { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)) };
      const publish = kind === "document" ? createDocumentPublication : createDemoPublication;
      const { operation: { publication } } = await publish(native.db, storage, auth!, id, crypto.randomUUID(), proposal);
      const [history] = await native.db`SELECT id::text FROM content_history WHERE content_id=${id} ORDER BY id LIMIT 1`;
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, seed.state);
        const vector = Y.encodeStateVector(doc);
        editDraftLabel(doc, { type: "draft", field: "title" }, `Later ${kind} Draft`, {});
        await commitCollaborationUpdate(native.db, auth!, id, 1, Y.encodeStateAsUpdate(doc, vector), 1);
      } finally { doc.destroy(); }
      const node = created.draft.kind === "document" ? created.draft.sections[0].blocks[1].id : created.draft.chapters[0].screens[1].id;
      const published: SourceRef = { kind: "publication", content_id: id, publication_id: publication.id };
      const historical: SourceRef = { kind: "history", content_id: id, history_id: history.id };
      const stale: SourceRef = { kind: "draft", content_id: id, generation: 1, revision: 1, draft_digest: proposal.draftDigest };
      return { id, node, published, historical, stale };
    }
    const document = await sources("document"), demo = await sources("demo");
    await fixture.start();
    const account = async (path: string, body: object) => {
      const response = await fetch(origin + path, { method: "POST",
        headers: { origin, cookie: owner.client.cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      expect(response.ok).toBe(true);
      return response.json();
    };
    const management = "/api/account/agent-connections";
    const named = await account(management, { operationId: crypto.randomUUID(), proposal: {
      action: "create", name: "Exact citations", agentLabel: "Other", policy: defaultConnectionPolicy(organizationId),
    } });
    const issued = await account(`${management}/${named.receipt.connectionId}/tokens`, {
      operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Citations", policyVersion: 1 },
    });
    async function tool(name: string, input: object) {
      const response = await fetch(`${origin}/mcp/connections/${named.receipt.connectionId}`, { method: "POST", headers: {
        Authorization: `Bearer ${issued.secret}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: input } }) });
      expect(response.status).toBe(200);
      const text = await response.text();
      const result = JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text).result;
      expect(result.isError).not.toBe(true);
      return result.structuredContent;
    }
    const documentUrl = (await tool("fetch", { source: document.published, node_id: document.node })).url as string;
    const annotation = await tool("fetch", { source: document.published, node_id: mark.id, layout: true });
    expect(annotation.nodes).toMatchObject([{ id: mark.id, kind: "annotation", parentId: document.node }]);
    const demoUrl = (await tool("fetch", { source: demo.published, node_id: demo.node })).url as string;
    const versions = await tool("list_publications", { content_id: demo.id });
    expect(versions.publications[0].url).toBe(privateCitationUrl(origin, { projectId, source: demo.published }).href);
    const search = await tool("search", { query: "Published document exact copy" });
    expect(search.results[0].url).toBe(privateCitationUrl(origin, { projectId, source: document.published }).href);
    const history = await tool("get_history", { content_id: demo.id, history_id: demo.historical.history_id, node_id: demo.node });
    const documentHistory = await tool("get_history", { content_id: document.id, history_id: document.historical.history_id });
    const apiUrl = new URL(documentUrl);
    apiUrl.pathname = privateCitationReadPath;
    apiUrl.searchParams.set("actor", reader.userId);
    expect((await fetch(apiUrl, { headers: { Authorization: `Bearer ${issued.secret}` } })).status).toBe(401);
    expect((await fetch(apiUrl, { headers: { cookie: outsider.client.cookie } })).status).toBe(401);
    apiUrl.searchParams.set("actor", outsider.userId);
    expect((await fetch(apiUrl, { headers: { cookie: outsider.client.cookie } })).status).toBe(404);

    browserStarted = true;
    await browser("open", documentUrl);
    await browser("set", "viewport", "1280", "800");
    const signedOut = await browser("snapshot", "-i");
    expect(signedOut).toContain('heading "Sign in"');
    await browser("find", "label", "Email address", "fill", "citation-reader@example.test");
    await browser("find", "label", "Password", "fill", "test-password-123");
    await browser("find", "role", "button", "click", "--name", "Sign in", "--exact");
    await browser("wait", "--text", "Published document exact copy");
    await browser("wait", "--fn", `document.activeElement?.dataset.readerNode===${JSON.stringify(document.node)}`);
    expect(await evaluate("location.href")).toBe(JSON.stringify(documentUrl));
    await browser("reload");
    await browser("wait", "--fn", `document.activeElement?.dataset.readerNode===${JSON.stringify(document.node)}`);
    expect(await browser("snapshot")).not.toContain("Later document Draft");
    await browser("screenshot", `/tmp/${browserSession}-document.png`);
    await browser("open", annotation.url);
    await browser("wait", "--fn", `document.activeElement?.dataset.readerNode===${JSON.stringify(document.node)}`);
    expect(await evaluate("location.href")).toBe(JSON.stringify(annotation.url));
    await browser("open", demoUrl);
    await browser("set", "viewport", "390", "844");
    await browser("wait", "--text", "Screen 2 of 2");
    expect(await browser("snapshot")).not.toContain("Later demo Draft");
    expect(await evaluate("document.documentElement.scrollWidth <= innerWidth")).toBe("true");
    await browser("screenshot", `/tmp/${browserSession}-demo-narrow.png`);
    await browser("reload");
    await browser("wait", "--text", "Screen 2 of 2");
    await browser("open", history.url);
    await browser("wait", "--text", "Historical Draft");
    await browser("wait", "--text", "Screen 2 of 2");
    await browser("open", documentHistory.url);
    await browser("wait", "--text", "Historical Draft");
    await browser("wait", "--text", "Published document exact copy");
    await browser("open", privateCitationUrl(origin, { projectId, source: document.stale }).href);
    await browser("wait", "--text", "This cited saved Draft changed");
    expect(await browser("snapshot")).not.toContain("Later document Draft");
    await browser("find", "role", "button", "click", "--name", "Open current saved Draft", "--exact");
    await browser("wait", "--text", "Later document Draft");
    const currentDocumentUrl = JSON.parse(await evaluate("location.href")) as string;
    await browser("set", "viewport", "320", "844");
    const styles = { document: new Set<string>(), demo: new Set<string>() };
    for (const preset of appearancePresetIds) {
      const fontPair = appearancePresets[preset].defaultFontPair;
      await native.db`UPDATE organizations SET internal_theme=${preset},internal_font_pair=${fontPair},
        publication_theme=${preset},publication_font_pair=${fontPair} WHERE id=${organizationId}`;
      for (const [kind, source, frame, title] of [
        ["document", currentDocumentUrl, ".document-reader-frame", "Later document Draft"],
        ["demo", demoUrl, ".private-demo-reader-frame", "Screen 2 of 2"],
      ] as const) {
        await browser("open", source);
        await browser("wait", "--text", title);
        await browser("wait", "--fn", `document.querySelector(${JSON.stringify(frame)})?.dataset.ossieTheme===${JSON.stringify(preset)}`);
        if (kind === "document")
          await browser("wait", "--fn", `(() => {
            const buttons = [...document.querySelectorAll('.document-reader-screenshot > button')];
            return buttons.length === 2 && buttons.every(button => !button.disabled);
          })()`);
        const visibleLayout = JSON.parse(await evaluate(`(() => {
          const frame = document.querySelector(${JSON.stringify(frame)}), style = getComputedStyle(frame);
          const mediaFits = Array.from(frame.querySelectorAll('.document-reader-screenshot > :is(figure,button)')).every(item => {
            const card = item.closest('.saved-document-block'), bounds = item.getBoundingClientRect();
            if (!card) return false;
            const right = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
            return bounds.right <= right + 1 && item.scrollWidth <= item.clientWidth + 1;
          });
          return { width: innerWidth, fit: document.documentElement.scrollWidth <= innerWidth && frame.scrollWidth <= frame.clientWidth + 1,
            mediaFits, font: frame.dataset.ossieFontPair, focused: frame.contains(document.activeElement),
            palette: [style.backgroundColor, style.color].join(" ") };
        })()`));
        expect(visibleLayout).toMatchObject({ width: 320, fit: true, mediaFits: true, font: fontPair, focused: true });
        styles[kind].add(visibleLayout.palette);
        await browser("screenshot", `/tmp/${browserSession}-${preset}-${kind}-320.png`);
      }
    }
    expect(styles.document.size).toBe(appearancePresetIds.length);
    expect(styles.demo.size).toBe(appearancePresetIds.length);
    await browser("open", currentDocumentUrl);
    await browser("wait", "--text", "Later document Draft");
    await native.db`DELETE FROM project_memberships WHERE project_id=${projectId} AND user_id=${reader.userId}`;
    await evaluate("window.dispatchEvent(new Event('focus'))");
    await browser("wait", "--text", "This private citation is unavailable");
    expect(await browser("snapshot")).not.toContain("Later document Draft");
    const [links] = await native.db`SELECT
      (SELECT count(*)::int FROM document_links WHERE project_id=${projectId}) +
      (SELECT count(*)::int FROM demo_links WHERE project_id=${projectId}) AS count`;
    expect(links.count).toBe(0);
  } finally {
    try { if (browserStarted) await browser("close"); }
    finally { await fixture.close(); }
  }
}, 90_000);
