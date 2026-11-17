import { expect, test } from "bun:test";
import { tmpdir } from "node:os";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { buildBlankDraft, createDocumentHeader, createId, decodeDraft } from "@ossie/shared";
import * as Y from "yjs";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { readMcpContentSource } from "./content-source";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { mcpListProjects } from "./project-directory";
import { mcpReadableContent } from "./readable-content";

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
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, seed.state);
      if (seed.canonical.kind !== "document") throw new Error("Expected a Document fixture.");
      createDocumentHeader(doc, node, "Read this section", {
        sectionId: seed.canonical.sections[0].id, previousBlockId: null, nextBlockId: null,
      }, {});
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
    expect(mcpReadableContent(draft.draft)).toMatchObject({
      title: "Saved title", nodes: [{ kind: "section" }, { id: node, kind: "header", title: "Read this section" }],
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
  } finally {
    await fixture.teardown();
  }
}, 30_000);
