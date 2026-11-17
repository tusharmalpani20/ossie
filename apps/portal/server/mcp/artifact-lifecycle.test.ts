import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defaultConnectionPolicy } from "@ossie/mcp/policy";
import { testDatabaseEnvironment } from "../../../../scripts/test";
import { purgeProjectContents } from "../content-store";
import { extensionDigest } from "../extension-protocol";
import { createHttpFixture } from "../http-test-fixture";
import { withMcpAuthority } from "./access-credentials";
import { claimMcpArtifact, finalizeMcpArtifact, readMcpArtifactState, reserveMcpArtifact, retireMcpArtifacts } from "./artifact-lifecycle";
import { cleanupMcpExportFiles } from "./artifact-maintenance";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { migrateMcp } from "./migrate";
import { createMcpPersonalTokens } from "./personal-tokens";

test("private artifact state enforces exact credentials, leases, expiry, quota and purge cleanup", async () => {
  const env = testDatabaseEnvironment(Bun.env);
  if (Bun.env.DATABASE_URL !== env.DATABASE_URL) throw new Error("Use the isolated integration test lane.");
  const fixture = createHttpFixture(undefined, { schemaPrefix: "ossie_mcp_artifacts" });
  const files = await mkdtemp(join(tmpdir(), "ossie-mcp-artifacts-"));
  try {
    await fixture.setup();
    await migrateMcp(fixture.db);
    await migrateMcp(fixture.db);
    const owner = await fixture.signup("mcp-artifact-owner");
    const organization = await fixture.organization(owner.client, "mcp-artifacts");
    const project = await fixture.request(`/api/organizations/${organization}/projects`, owner.client, { name: "Exports", slug: "exports" });
    const projectId = project.data.project.id as string;
    const content = await fixture.request(`/api/projects/${projectId}/contents`, owner.client, {
      operationId: crypto.randomUUID(), kind: "document", title: "Private export source", summary: "Saved Document",
    });
    expect(content.status).toBe(201);
    const source = { kind: "draft" as const, content_id: content.data.content.id as string, generation: 1, revision: 1,
      draft_digest: extensionDigest(JSON.stringify(content.data.draft)) };
    const management = "/api/account/agent-connections";
    const admission = createMcpManagementAdmission();
    const manage = createMcpConnectionManagement(fixture.db, fixture.origin, admission);
    const tokens = createMcpPersonalTokens(fixture.db, fixture.origin, admission);
    const browser = (path: string, input: object) => new Request(fixture.origin + path, {
      method: "POST", body: JSON.stringify(input),
      headers: { "Content-Type": "application/json", Origin: fixture.origin, cookie: owner.client.cookie },
    });
    const created = await (await manage(browser(management, { operationId: crypto.randomUUID(),
      proposal: { action: "create", name: "Export connection", agentLabel: "Other", policy: defaultConnectionPolicy(organization) },
    })))!.json();
    const connectionId = created.receipt.connectionId as string;
    const issue = async (label: string) => {
      const issued = await (await tokens(browser(`${management}/${connectionId}/tokens`, {
        operationId: crypto.randomUUID(), proposal: { action: "issue", policyVersion: 1, label },
      })))!.json();
      return { origin: fixture.origin, connectionId, authorization: `Bearer ${issued.secret}` };
    };
    const original = await issue("Original");
    const unrelated = await issue("Unlinked");
    const reserve = (maxBytes: number, budget: number, operationId = crypto.randomUUID()) =>
      withMcpAuthority(fixture.db, original, (tx, principal) =>
        reserveMcpArtifact(tx, principal, { operationId, digest: extensionDigest(operationId), source, projectId,
          format: "html", resolved: { theme: "iris" }, maxBytes, budget }));
    const opId = crypto.randomUUID();
    const reserved = await reserve(400, 400, opId);
    const read = (id: string, credential = original) => withMcpAuthority(fixture.db, credential,
      (tx, principal) => readMcpArtifactState(tx, principal, id));
    const claim = (id: string, credential = original) => withMcpAuthority(fixture.db, credential,
      (tx, principal) => claimMcpArtifact(tx, principal, id));
    await expect(read(reserved.id)).rejects.toMatchObject({ status: 404 });
    await expect(reserve(1, 400)).rejects.toMatchObject({ status: 503 });
    await expect(claim(reserved.id, unrelated)).rejects.toMatchObject({ status: 404 });
    const job = await claim(reserved.id);
    await expect(claim(reserved.id)).rejects.toMatchObject({ status: 404 });
    await expect(read(reserved.id)).rejects.toMatchObject({ status: 404 });
    const bytes = "Isolated artifact lifecycle fixture";
    const checksum = extensionDigest(bytes);
    const finish = (lease: string) => withMcpAuthority(fixture.db, original, (tx, principal) =>
      finalizeMcpArtifact(tx, principal, { ...job, lease },
        { bytes: Buffer.byteLength(bytes), checksum, filename: "private-export.zip" }, { operation_id: opId },
        async () => { await Bun.write(join(files, job.fileKey), bytes); }));
    await expect(finish(crypto.randomUUID())).rejects.toMatchObject({ status: 404 });
    expect(await Bun.file(join(files, job.fileKey)).exists()).toBe(false);
    const ready = await finish(job.lease);
    expect(ready).toMatchObject({ artifact_id: reserved.id, bytes: Buffer.byteLength(bytes), sha256: checksum });
    expect(await (await read(reserved.id)).expires_at.getTime()).toBeGreaterThan(Date.now() + 23 * 3600000);
    await expect(read(reserved.id, unrelated)).rejects.toMatchObject({ status: 404 });
    expect((await fixture.db`SELECT state FROM mcp_operation_ledger WHERE operation_id=${opId}::uuid`)[0].state).toBe("committed");

    await fixture.db`WITH stamp AS (SELECT clock_timestamp()-interval '25 hours' AS at)
      UPDATE mcp_private_artifacts SET finalized_at=stamp.at,expires_at=stamp.at+interval '24 hours' FROM stamp WHERE id=${reserved.id}`;
    await expect(read(reserved.id)).rejects.toMatchObject({ status: 410 });
    await retireMcpArtifacts(fixture.db);
    expect((await fixture.db`SELECT file_key FROM mcp_artifact_cleanup`)[0].file_key).toBe(job.fileKey);
    await expect(reserve(400, 400)).rejects.toMatchObject({ status: 503 });
    const staleTemp = join(files, job.fileKey + "." + job.lease + ".tmp");
    await Bun.write(staleTemp, bytes);
    await cleanupMcpExportFiles(fixture.db, { storageRoot: files, budgetBytes: 400 });
    expect(await Bun.file(staleTemp).exists()).toBe(false);
    expect(await Bun.file(join(files, job.fileKey)).exists()).toBe(false);
    const abandoned = await reserve(400, 400);
    await claim(abandoned.id);
    await fixture.db`UPDATE mcp_private_artifacts SET lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=${abandoned.id}`;
    await retireMcpArtifacts(fixture.db);
    expect((await fixture.db`SELECT state FROM mcp_private_artifacts WHERE id=${abandoned.id}`)[0].state).toBe("failed");
    expect((await fixture.db`SELECT state FROM mcp_operation_ledger WHERE state='failed'`)).toHaveLength(1);
    await cleanupMcpExportFiles(fixture.db, { storageRoot: files, budgetBytes: 400 });
    const purged = await reserve(400, 400);
    await fixture.db.begin(tx => purgeProjectContents(tx, projectId));
    await expect(read(purged.id)).rejects.toMatchObject({ status: 404 });
    await retireMcpArtifacts(fixture.db);
    expect((await fixture.db`SELECT file_key FROM mcp_artifact_cleanup`)[0].file_key).toBe(purged.fileKey);
  } finally {
    await fixture.teardown();
    await rm(files, { recursive: true, force: true });
  }
}, 30_000);
