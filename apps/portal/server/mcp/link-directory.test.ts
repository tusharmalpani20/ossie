import { expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, createDemoCardScreen, createDocumentHeader, createId, decodeDraft } from "@ossie/shared";
import * as Y from "yjs";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { createContent } from "../content-store";
import { ingestDemoAnalytics } from "../demo-analytics-ingestion";
import { changeDemoLink } from "../demo-links";
import { createDemoPublication } from "../demo-publications";
import { changeDocumentLink } from "../document-links";
import { ingestDocumentAnalytics } from "../document-analytics-ingestion";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { mcpAnalytics } from "./analytics";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { distributionToolBindings } from "./distribution-tools";
import { mcpListLinks } from "./link-directory";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { createMcpResourceTransport } from "./transport";

test("the MCP Link directory paginates authorized native Document and Demo Links and includes revoked history", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_link_directory" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-links-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-links");
    const project = async (name: string) => (await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client, {
      name, slug: name,
    })).data.project.id as string;
    const allowed = await project("allowed");
    const excluded = await project("excluded");
    const browser = (path: string, body?: object) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { origin: fixture.origin, cookie: owner.client.cookie, "content-type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browser("/api/session"));
    if (!auth) throw new Error("Could not read the fixture session.");
    const storage = { storageRoot: tmpdir(), maxFileBytes: 1 };
    async function share(kind: "document" | "demo", projectId: string, slug: string) {
      const seed = buildBlankDraft(kind, `Published ${kind}`, "");
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, seed.state);
        if (seed.canonical.kind === "document") {
          createDocumentHeader(doc, createId(), "Read the guide", {
            sectionId: seed.canonical.sections[0].id, previousBlockId: null, nextBlockId: null,
          }, {});
        } else {
          const chapterId = seed.canonical.chapters[0].id;
          const welcome = createId();
          createDemoCardScreen(doc, welcome, createId(), {
            cardKind: "welcome", title: "Welcome", body: { type: "doc", content: [{ type: "markdown", text: "Getting started" }] },
            action: { title: "Start", accessibleText: "Start Demo", style: "primary", destination: { type: "next" } },
          }, { chapterId, previousScreenId: null, nextScreenId: null }, {});
          createDemoCardScreen(doc, createId(), createId(), {
            cardKind: "finish", title: "Finished", body: { type: "doc", content: [{ type: "markdown", text: "Done" }] },
            action: { title: "Finish", accessibleText: "Finish Demo", style: "primary", destination: { type: "finish" } },
          }, { chapterId, previousScreenId: welcome, nextScreenId: null }, {});
        }
        seed.state = Y.encodeStateAsUpdate(doc);
        seed.canonical = decodeDraft(seed.state);
      } finally {
        doc.destroy();
      }
      const created = await fixture.db.begin(tx => createContent(tx, auth!, { id: projectId, organizationId }, seed, "blank"));
      const contentId = String(created.content.id);
      const publish = kind === "document" ? createDocumentPublication : createDemoPublication;
      const { operation: { publication } } = await publish(fixture.db, storage, auth!, contentId, crypto.randomUUID(), {
        generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)),
      });
      const change = kind === "document" ? changeDocumentLink : changeDemoLink;
      const { operation } = await change(fixture.db, auth!, contentId, crypto.randomUUID(), "create", {
        publicationId: publication.id, name: slug, slug, expiresAt: null,
      });
      return { contentId, link: operation.link, publicationId: publication.id, draft: created.draft };
    }
    const document = await share("document", allowed, "document-link");
    const demo = await share("demo", allowed, "demo-link");
    const foreign = await share("document", excluded, "excluded-link");
    const root = "/api/account/agent-connections";
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const created = await (await manage(browser(root, {
      operationId: crypto.randomUUID(), proposal: { action: "create", name: "Link test", agentLabel: "Other",
        policy: { ...defaultConnectionPolicy(organizationId), projects: { mode: "selected", projectIds: [allowed] } } },
    })))!.json();
    const connectionId = created.receipt.connectionId as string;
    const issued = await (await tokens(browser(`${root}/${connectionId}/tokens`, {
      operationId: crypto.randomUUID(), proposal: { action: "issue", label: "Link test", policyVersion: 1 },
    })))!.json();
    const credentials = { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    const list = (input: Parameters<typeof mcpListLinks>[2]) =>
      withMcpAuthority(fixture.db, credentials,
        (tx, principal) => mcpListLinks(tx, principal, input, "link-cursor"));
    const first = await list({ limit: 1 });
    expect(first.links).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    const second = await list({ limit: 1, cursor: first.nextCursor! });
    expect([...first.links, ...second.links].map(link => link.id).sort()).toEqual([document.link.id, demo.link.id].sort());
    expect(second.nextCursor).toBeNull();
    await expect(list({ cursor: first.nextCursor!, status: "revoked" })).rejects.toMatchObject({ status: 422 });
    await expect(list({ publication_id: foreign.publicationId })).rejects.toMatchObject({ status: 404 });
    expect((await list({ publication_id: document.publicationId })).links[0]).toMatchObject({
      kind: "document", status: "active", projectId: allowed, publicationId: document.publicationId,
    });

    const signal = AbortSignal.timeout(5000);
    for (let index = 0; index < 3; index++) {
      await ingestDocumentAnalytics(fixture.db, document.link.path,
        { kind: "view", visitKey: extensionDigest(`document-visit-${index}`) }, false, signal);
    }
    if (demo.draft.kind !== "demo") throw new Error("Expected a Demo fixture.");
    const finish = demo.draft.chapters[0].screens[1];
    const visitKey = extensionDigest("demo-visit");
    await ingestDemoAnalytics(fixture.db, demo.link.path, { kind: "view", visitKey }, false, signal);
    await ingestDemoAnalytics(fixture.db, demo.link.path, { kind: "reached", visitKey, screenId: finish.id }, false, signal);
    await ingestDemoAnalytics(fixture.db, demo.link.path,
      { kind: "finish", visitKey, screenId: finish.id, guideId: finish.overlays[0].id }, false, signal);
    await changeDemoLink(fixture.db, auth, demo.contentId, crypto.randomUUID(), "revoke", {
      linkId: demo.link.id, revision: demo.link.revision,
    });
    expect(await list({ status: "revoked" })).toMatchObject({
      links: [{ id: demo.link.id, kind: "demo", status: "revoked", publicationId: demo.publicationId }],
      nextCursor: null,
    });
    const today = new Date().toISOString().slice(0, 10);
    const report = (target: Parameters<typeof mcpAnalytics>[2]["target"]) =>
      withMcpAuthority(fixture.db, credentials, (tx, principal) =>
        mcpAnalytics(tx, principal, { target, from: today, to: today }, "analytics-cursor"));
    expect(await report({ kind: "project", project_id: allowed })).toMatchObject({
      views: 4, started: 1, completed: 1, completionRate: 1, totalLinks: 2, activeLinks: 1,
    });
    const documentReport = await report({ kind: "content", content_id: document.contentId });
    expect(documentReport).toMatchObject({ views: 3, started: 0, completed: 0, completionRate: null });
    expect(JSON.stringify(documentReport)).not.toContain("document-link");
    expect(await report({ kind: "link", link_id: demo.link.id })).toMatchObject({
      views: 1, started: 1, completed: 1, publicationId: demo.publicationId,
      progress: [{ reached: 1 }, { id: finish.id, reached: 1 }],
    });
    await expect(report({ kind: "link", link_id: foreign.link.id })).rejects.toMatchObject({ status: 404 });
    expect(await report({ kind: "project", project_id: allowed })).toMatchObject({ views: 4 });
    const transport = createMcpResourceTransport(fixture.db, fixture.origin, distributionToolBindings(fixture.db, "sdk-cursor"));
    try {
      async function call(name: string, args: object) {
        const endpoint = `${fixture.origin}/mcp/connections/${connectionId}`;
        const response = await transport.fetch(new Request(endpoint, {
          method: "POST", headers: { Authorization: credentials.authorization,
            "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        }));
        expect(response?.status).toBe(200);
        return response!.text();
      }
      expect(await call("list_links", { status: "revoked" })).toContain(demo.link.id);
      expect(await call("get_analytics", { target: { kind: "project", project_id: allowed }, from: today, to: today }))
        .toContain('"views":4');
    } finally {
      await transport.close();
    }
  } finally {
    await fixture.teardown();
  }
}, 30_000);
