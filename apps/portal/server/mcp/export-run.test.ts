import { expect, test } from "bun:test";
import { chmod, lstat, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { unzipSync, strFromU8 } from "fflate";
import sharp from "sharp";
import * as Y from "yjs";
import { defaultConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import { buildCaptureDraft, createId, decodeDraft, editDraftLabel, getDocumentBody } from "@ossie/shared";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { commitCollaborationUpdate } from "../collaboration-store";
import { createContent } from "../content-store";
import { acquireDocumentExportPreparation, documentExportLimits } from "../document-export-limits";
import { createDocumentPublication } from "../document-publications";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { newStorageKey, writeMediaFile } from "../media-storage";
import { readPortalSession } from "../portal-session";
import { withMcpAuthority } from "./access-credentials";
import { privateArtifactDownloads } from "./artifact-download";
import { maxArtifactChunk } from "./artifact-io";
import { readMcpArtifactState } from "./artifact-lifecycle";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { mcpArtifactFilePath, mcpExportStorageConfig, runMcpDocumentExport } from "./export-run";
import { privateExportBinding, privateExportResources } from "./export-tools";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";
import { createMcpResourceTransport } from "./transport";

const checksum = (bytes: string | Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("MCP exports render real native HTML, Markdown and sandboxed PDF into exact private durable artifacts", async () => {
  const environment = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== environment.DATABASE_URL) throw new Error("Use the isolated browser test lane.");
  const root = await mkdtemp(join(tmpdir(), "ossie-mcp-export-run-"));
  const media = { storageRoot: join(root, "media"), maxFileBytes: 1024 * 1024 };
  const storage = mcpExportStorageConfig({ storageRoot: join(root, "artifacts"), budgetBytes: 64 * 1024 ** 2 }, media.storageRoot);
  const fixture = createHttpFixture(media, { schemaPrefix: "ossie_mcp_export_run" });
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-native-export-owner");
    const organizationId = await fixture.organization(owner.client, "mcp-native-export");
    const projectResponse = await fixture.request(`/api/organizations/${organizationId}/projects`, owner.client,
      { name: "Native exports", slug: "native-exports" });
    expect(projectResponse.status).toBe(201);
    const projectId = projectResponse.data.project.id as string;
    const browser = (path: string, body?: object) => new Request(fixture.origin + path, {
      method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { Origin: fixture.origin, cookie: owner.client.cookie, "Content-Type": "application/json" },
    });
    const auth = await readPortalSession(fixture.db, browser("/api/session"));
    if (!auth) throw new Error("The fixture portal session is unavailable.");
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const managementPath = "/api/account/agent-connections";
    const createConnection = async (policy: ConnectionPolicy) => {
      const connection = await (await manage(browser(managementPath, { operationId: crypto.randomUUID(),
        proposal: { action: "create", name: "Native export test", agentLabel: "Other", policy } })))!.json();
      return connection.receipt.connectionId as string;
    };
    const issue = async (policy: ConnectionPolicy = defaultConnectionPolicy(organizationId)) => {
      const connectionId = await createConnection(policy);
      const token = await (await tokens(browser(`${managementPath}/${connectionId}/tokens`, { operationId: crypto.randomUUID(),
        proposal: { action: "issue", policyVersion: 1, label: "Native exports" } })))!.json();
      expect(typeof token.secret).toBe("string");
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${token.secret}` };
    };
    const credential = await issue();
    const imageWidth = 384, imageHeight = 256;
    const sourcePixels = await sharp(randomBytes(imageWidth * imageHeight * 3), {
      raw: { width: imageWidth, height: imageHeight, channels: 3 },
    }).png().toBuffer();
    const assetId = createId(), original = newStorageKey(), thumbnail = newStorageKey();
    const { ensureMediaRoot } = await import("../media-storage");
    await ensureMediaRoot(media);
    await writeMediaFile(media, original, sourcePixels);
    await writeMediaFile(media, thumbnail, await sharp(sourcePixels).webp().toBuffer());
    await fixture.db`INSERT INTO media_assets(id,project_id,creator_id,filename,title,mime_type,width,height,byte_size,sha256,original_key,thumbnail_key)
      VALUES (${assetId},${projectId},${owner.userId},'original.png','Private original','image/png',${imageWidth},${imageHeight},
        ${sourcePixels.length},${checksum(sourcePixels)},${original},${thumbnail})`;
    const seed = buildCaptureDraft("document", "Frozen exported guide", "Published procedure", [{
      assetId, width: imageWidth, height: imageHeight, instruction: "Inspect the example image", altText: "Example image", sourceUrl: null,
      click: { x: 0.5, y: 0.5 },
    }]);
    if (seed.canonical.kind !== "document") throw new Error("Expected a Document fixture.");
    const stepId = seed.canonical.sections[0].blocks[0].id;
    const native = new Y.Doc();
    try {
      Y.applyUpdate(native, seed.state);
      const body = getDocumentBody(native, stepId), text = new Y.XmlText();
      text.insert(0, "Read **the saved procedure** before continuing.");
      (body.get(0) as Y.XmlElement).insert(0, [text]);
      seed.state = Y.encodeStateAsUpdate(native); seed.canonical = decodeDraft(seed.state);
    } finally { native.destroy(); }
    const created = await fixture.db.begin(tx => createContent(tx, auth,
      { id: projectId, organizationId }, seed, "capture", [assetId]));
    const contentId = String(created.content.id);
    const published = await createDocumentPublication(fixture.db, media, auth, contentId, crypto.randomUUID(),
      { generation: 1, revision: 1, draftDigest: extensionDigest(JSON.stringify(created.draft)) });
    const publication = { kind: "publication" as const, content_id: contentId, publication_id: published.operation.publication.id };
    const edit = new Y.Doc();
    let revision = 0;
    try {
      Y.applyUpdate(edit, seed.state); const vector = Y.encodeStateVector(edit);
      editDraftLabel(edit, { type: "draft", field: "title" }, "Newer saved Draft", {});
      revision = (await commitCollaborationUpdate(fixture.db, auth, contentId, 1, Y.encodeStateAsUpdate(edit, vector), 1)).revision;
    } finally { edit.destroy(); }
    const [saved] = await fixture.db`SELECT encoded_state FROM content_drafts WHERE content_id=${contentId}`;
    const currentDraft = decodeDraft(new Uint8Array(saved.encoded_state));
    const draft = { kind: "draft" as const, content_id: contentId, generation: 1, revision,
      draft_digest: extensionDigest(JSON.stringify(currentDraft)) };
    const before = (await fixture.db`SELECT (SELECT count(*)::int FROM content_history) AS history,
      (SELECT count(*)::int FROM audit_events WHERE project_id=${projectId}) AS audits, (SELECT count(*)::int FROM document_publications) AS publications`)[0];
    const limits = { ...documentExportLimits(), maxOutputBytes: 8 * 1024 ** 2, maxConcurrent: 1 };
    const options = { includeContents: true, includeCaptions: true, themeColors: true };
    const htmlInput = { operation_id: crypto.randomUUID(), source: publication, options, format: "html" as const };
    const run = (input: Parameters<typeof runMcpDocumentExport>[2], access = credential, targetStorage = storage) =>
      runMcpDocumentExport(fixture.db, access, input, media, targetStorage, new AbortController().signal, limits);
    const artifact = async (result: Awaited<ReturnType<typeof run>>) => {
      expect(result).toHaveProperty("state", "committed");
      if (!result || !("result" in result) || !result.result) throw new Error("Export omitted its receipt.");
      const receipt: Record<string, unknown> = result.result;
      const file = await withMcpAuthority(fixture.db, credential, (tx, principal) =>
        readMcpArtifactState(tx, principal, String(receipt.artifact_id)));
      const path = mcpArtifactFilePath(storage, file.file_key), bytes = await Bun.file(path).bytes();
      expect(bytes.length).toBe(Number(receipt.bytes));
      expect(checksum(bytes)).toBe(String(receipt.sha256));
      expect((await lstat(path)).mode & 0o077).toBe(0);
      expect(JSON.stringify(receipt)).not.toContain(file.file_key);
      expect(JSON.stringify(receipt)).not.toContain(storage.storageRoot);
      return { receipt, path, bytes };
    };
    const html = await artifact(await run(htmlInput));
    const htmlFiles = unzipSync(html.bytes);
    expect(strFromU8(htmlFiles["index.html"]!)).toContain("Frozen exported guide");
    expect(strFromU8(htmlFiles["index.html"]!)).not.toContain("Newer saved Draft");
    expect(Object.values(htmlFiles).some(bytes => checksum(bytes) === checksum(sourcePixels))).toBe(true);
    const endpoint = `${fixture.origin}/mcp/connections/${credential.connectionId}`;
    const streams = createMcpResourceTransport(fixture.db, fixture.origin, [
      privateExportBinding(fixture.db, media, storage),
    ], privateExportResources(fixture.db, storage));
    const portalDownloads = privateArtifactDownloads(fixture.db, fixture.origin, storage);
    try {
      async function call(method: string, params: object = {}, access = credential) {
        const response = await streams.fetch(new Request(new URL(endpoint).origin + "/mcp/connections/" + access.connectionId, {
          method: "POST", headers: { Authorization: access.authorization,
            Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        }));
        expect(response?.status).toBe(200);
        const text = await response!.text();
        return JSON.parse(text.split("\n").find(line => line.startsWith("data: "))?.slice(6) ?? text);
      }
      const receipt = (await call("tools/call", { name: "export_document", arguments: htmlInput })).result.structuredContent.result;
      expect(receipt.artifact_id).toBe(String(html.receipt.artifact_id));
      const offset = Math.min(25, html.bytes.length - 15);
      const locator = `ossie-export://artifacts/${receipt.artifact_id}/${offset}/15`;
      const part = (await call("resources/read", { uri: locator })).result.contents[0];
      expect(Buffer.from(part.blob, "base64")).toEqual(Buffer.from(html.bytes.subarray(offset, offset + 15)));
      expect((await call("resources/list")).result.resources).toEqual([]);
      const unlinked = await issue();
      expect((await call("resources/read", { uri: locator }, unlinked)).error).toBeTruthy();
      expect((await call("resources/read", { uri: locator.replace(/\/15$/, "/999999") })).error).toBeTruthy();
      await expect(portalDownloads(new Request(receipt.download_url))).rejects.toMatchObject({ status: 401 });
      const download = await portalDownloads(new Request(receipt.download_url, { headers: { cookie: owner.client.cookie } }));
      expect(download?.headers.get("Content-Disposition")).toContain(String(html.receipt.filename));
      expect(checksum(new Uint8Array(await download!.arrayBuffer()))).toBe(checksum(html.bytes));
    } finally {
      await streams.close();
    }
    await fixture.db`UPDATE organizations SET publication_theme='atelier',publication_font_pair='atelier' WHERE id=${organizationId}`;
    const capacity = acquireDocumentExportPreparation(limits);
    expect(capacity).not.toBeNull();
    try {
      expect(await run(htmlInput)).toEqual({ state: "committed", result: html.receipt });
      await expect(run({ ...htmlInput, operation_id: crypto.randomUUID() })).rejects.toMatchObject({ status: 503 });
    } finally { capacity?.(); }
    await expect(run({ ...htmlInput, options: { ...options, includeCaptions: false } })).rejects.toMatchObject({ status: 409 });
    await expect(run(htmlInput, await issue())).rejects.toMatchObject({ status: 404 });
    const markdown = await artifact(await run({ ...htmlInput, operation_id: crypto.randomUUID(), source: draft, format: "markdown" }));
    const markdownFiles = unzipSync(markdown.bytes);
    expect(Object.values(markdownFiles).some(bytes => strFromU8(bytes).includes("Newer saved Draft"))).toBe(true);
    expect(markdown.receipt.resolved_context).toMatchObject({ publicationTheme: "atelier", publicationFontPair: "atelier" });
    const pdf = await artifact(await run({ ...htmlInput, operation_id: crypto.randomUUID(), format: "pdf",
      pdf: { pageSize: "a4", orientation: "portrait", includeCover: false, printBackground: true, imageQuality: "original" } }));
    expect(Buffer.from(pdf.bytes.subarray(0, 5)).toString()).toBe("%PDF-");
    const inspect = Bun.spawn(["pdftotext", pdf.path, "-"], { stdout: "pipe", stderr: "pipe" });
    const [pdfText, pdfErrors, inspectCode] = await Promise.all([
      new Response(inspect.stdout).text(), new Response(inspect.stderr).text(), inspect.exited,
    ]);
    expect(inspectCode, pdfErrors).toBe(0);
    expect(pdfText).toContain("Frozen exported guide");
    expect(pdfText).not.toContain("Newer saved Draft");
    expect((await lstat(storage.storageRoot)).mode & 0o077).toBe(0);
    expect(await readdir(storage.storageRoot)).toHaveLength(3);
    expect((await fixture.db`SELECT state FROM mcp_operation_ledger WHERE tool='export_document'`)).toHaveLength(3);
    expect((await fixture.db`SELECT state FROM mcp_private_artifacts WHERE state='ready'`)).toHaveLength(3);
    expect((await fixture.db`SELECT (SELECT count(*)::int FROM content_history) AS history,
      (SELECT count(*)::int FROM audit_events WHERE project_id=${projectId}) AS audits, (SELECT count(*)::int FROM document_publications) AS publications`)[0]).toEqual(before);
    expect(checksum(await Bun.file(join(media.storageRoot, original)).bytes())).toBe(checksum(sourcePixels));

    const stale = { ...draft, revision: 1, draft_digest: extensionDigest(JSON.stringify(created.draft)) };
    await expect(run({ ...htmlInput, operation_id: crypto.randomUUID(), source: stale })).rejects.toMatchObject({ status: 409 });
    const deniedPolicy = defaultConnectionPolicy(organizationId);
    await expect(run({ ...htmlInput, operation_id: crypto.randomUUID() }, await issue({ ...deniedPolicy,
      capabilities: deniedPolicy.capabilities.filter(value => value !== "exports:read") }))).rejects.toMatchObject({ status: 404 });

    const insecure = await mkdtemp(join(root, "insecure-"));
    await chmod(insecure, 0o755);
    const failedInput = { ...htmlInput, operation_id: crypto.randomUUID() };
    await expect(run(failedInput, credential, { ...storage, storageRoot: insecure })).rejects.toThrow();
    expect((await fixture.db`SELECT state FROM mcp_operation_ledger WHERE operation_id=${failedInput.operation_id}::uuid`)[0].state).toBe("failed");
    expect(await run(failedInput)).toMatchObject({ state: "failed", result: { error: "This private export did not complete." } });
    expect(await readdir(insecure)).toEqual([]);
    expect(await readdir(storage.storageRoot)).toHaveLength(3);
    const progressive = await portalDownloads(browser(`/api/account/private-exports/${html.receipt.artifact_id}`));
    const downloadReader = progressive!.body!.getReader();
    const authorizedChunk = await downloadReader.read();
    expect(authorizedChunk.value?.byteLength).toBe(maxArtifactChunk);
    expect(html.bytes.byteLength).toBeGreaterThan(maxArtifactChunk);
    const detail = await (await manage(browser(`${managementPath}/${credential.connectionId}`)))!.json();
    await manage(browser(managementPath, { operationId: crypto.randomUUID(), proposal: {
      action: "set-policy", connectionId: credential.connectionId, revision: detail.revision,
      policy: { ...defaultConnectionPolicy(organizationId), capabilities: defaultConnectionPolicy(organizationId).capabilities
        .filter(value => value !== "exports:read") },
    } }));
    await expect(downloadReader.read()).rejects.toThrow("This private export is unavailable.");
    await expect(run(failedInput)).rejects.toMatchObject({ status: 404 });
    await expect(run(htmlInput)).rejects.toMatchObject({ status: 404 });

    // The portal has its own session, but a download also requires an OAuth
    // family that can still use an access token or refresh its authorization.
    const oauthPolicy = defaultConnectionPolicy(organizationId);
    const oauthConnection = await createConnection(oauthPolicy);
    const oauthAccess = randomBytes(32).toString("base64url");
    const oauthDigest = checksum(oauthAccess);
    const resource = `${fixture.origin}/mcp/connections/${oauthConnection}`;
    const clientId = "export-fixture-client";
    const subjectId = "export-fixture-subject";
    const familyId = crypto.randomUUID();
    const refreshId = crypto.randomUUID();
    const accessId = crypto.randomUUID();
    await fixture.db.begin(async tx => {
      await tx`INSERT INTO mcp_oauth_users(id,name,email,"emailVerified")
        VALUES (${subjectId},'Export fixture','export-fixture@example.test',true)`;
      await tx`INSERT INTO mcp_oauth_subject_bindings(subject_id,connection_id,owner_id)
        VALUES (${subjectId},${oauthConnection},${owner.userId})`;
      await tx`INSERT INTO mcp_oauth_clients(id,"clientId","redirectUris")
        VALUES (${clientId},${clientId},'["https://agent.example.test/callback"]'::jsonb)`;
      await tx`INSERT INTO mcp_oauth_refresh_tokens
        (id,token,"clientId","userId","authorizationCodeId",resources,"expiresAt","createdAt",scopes)
        VALUES (${refreshId},${checksum(refreshId)},${clientId},${subjectId},${familyId},jsonb_build_array(${resource}::text),
          clock_timestamp()+interval '30 days',clock_timestamp(),'["mcp"]'::jsonb)`;
      await tx`INSERT INTO mcp_oauth_access_tokens
        (id,token,"clientId","userId","authorizationCodeId","refreshId",resources,"expiresAt","createdAt",scopes)
        VALUES (${accessId},${oauthDigest},${clientId},${subjectId},${familyId},${refreshId},jsonb_build_array(${resource}::text),
          clock_timestamp()+interval '15 minutes',clock_timestamp(),'["mcp"]'::jsonb)`;
      const policy = JSON.stringify(oauthPolicy);
      const [grant] = await tx`INSERT INTO mcp_authorizations
        (connection_id,owner_id,kind,resource,oauth_client_id,oauth_family_id,issued_policy,remaining_policy,issued_policy_version,expires_at)
        VALUES (${oauthConnection},${owner.userId},'oauth',${resource},${clientId},${familyId},
          ${policy}::text::jsonb,${policy}::text::jsonb,1,clock_timestamp()+interval '90 days') RETURNING id::text`;
      await tx`INSERT INTO mcp_access_credentials
        (authorization_id,connection_id,owner_id,kind,credential_digest,expires_at,oauth_provider_token_id)
        VALUES (${grant.id},${oauthConnection},${owner.userId},'oauth',${oauthDigest},
          clock_timestamp()+interval '15 minutes',${accessId})`;
    });
    const oauth = { origin: fixture.origin, connectionId: oauthConnection, authorization: `Bearer ${oauthAccess}` };
    const oauthExport = await run({ ...htmlInput, operation_id: crypto.randomUUID() }, oauth);
    if (oauthExport.state !== "committed") throw new Error("The OAuth export did not complete.");
    const oauthDownloadPath = `/api/account/private-exports/${oauthExport.result.artifact_id}`;
    await fixture.db`UPDATE mcp_oauth_access_tokens SET "expiresAt"=clock_timestamp()-interval '1 second' WHERE id=${accessId}`;
    const renewableDownload = await portalDownloads(browser(oauthDownloadPath));
    const renewableReader = renewableDownload!.body!.getReader();
    const firstChunk = await renewableReader.read();
    expect(firstChunk.value?.byteLength).toBe(maxArtifactChunk);
    expect(Number(oauthExport.result.bytes)).toBeGreaterThan(maxArtifactChunk);
    await fixture.db`UPDATE mcp_oauth_refresh_tokens SET "expiresAt"=clock_timestamp()-interval '1 second' WHERE id=${refreshId}`;
    await expect(renewableReader.read()).rejects.toThrow("This private export is unavailable.");
    await expect(portalDownloads(browser(oauthDownloadPath))).rejects.toMatchObject({ status: 404 });
  } finally {
    await fixture.teardown();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);
