import type { SQL, TransactionSQL } from "bun";
import { randomBytes } from "node:crypto";
import { connectionPolicy, sourceRef, type ToolInput } from "@ossie/mcp/contracts";
import { narrowConnectionPolicy } from "@ossie/mcp/policy";
import { ApiError } from "../core";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent, readMcpContentSource } from "./content-source";

type ExportInput = ToolInput<"export_document">;
type ArtifactRecord = { id: string; fileKey: string; lease: string };
const unavailable = () => new ApiError(404, "This export artifact is unavailable.");
const expired = () => new ApiError(410, "This export artifact expired.");

export function mcpExportStorageBudget(raw = Bun.env.MCP_EXPORT_STORAGE_BYTES) {
  const budget = raw === undefined ? 2 * 1024 ** 3 : Number(raw);
  if ((raw !== undefined && !/^[1-9][0-9]*$/.test(raw)) || !Number.isSafeInteger(budget) || budget < 1) {
    throw new Error("Invalid MCP_EXPORT_STORAGE_BYTES.");
  }
  return budget;
}

export async function reserveMcpArtifact(
  tx: TransactionSQL, principal: LockedMcpAuthority,
  input: { operationId: string; digest: string; source: ExportInput["source"]; projectId: string; format: ExportInput["format"];
    resolved: Record<string, unknown>; maxBytes: number; budget: number },
) {
  await principal.assertCurrent(tx);
  if (!Number.isSafeInteger(input.maxBytes) || input.maxBytes < 1 || !Number.isSafeInteger(input.budget) || input.budget < 1) {
    throw new Error("Invalid export storage limits.");
  }
  const snapshot = await readMcpContentSource(tx, principal, "export_document", input.source);
  if (snapshot.content.kind !== "document" || snapshot.content.projectId !== input.projectId) throw unavailable();
  await tx`SELECT pg_advisory_xact_lock(hashtextextended('mcp-export-storage-budget',0))`;
  const [usage] = await tx`SELECT
    COALESCE((SELECT sum(allocated_bytes) FROM mcp_private_artifacts WHERE state IN ('reserved','running','ready')),0)
    + COALESCE((SELECT sum(allocated_bytes) FROM mcp_artifact_cleanup),0)
    + ${input.maxBytes}::bigint <= ${input.budget}::bigint AS allowed`;
  if (!usage.allowed) throw new ApiError(503, "Private export storage is busy. Try again after existing downloads expire.");
  const target = JSON.stringify({ content_id: input.source.content_id });
  const fileKey = randomBytes(32).toString("hex");
  // The export dispatcher checks exact recovery before asking to reserve.
  await tx`INSERT INTO mcp_operation_ledger (actor_id,operation_id,connection_id,authorization_id,
    authorization_kind,tool,proposal_digest,target,resolved_context,state)
    VALUES (${principal.userId},${input.operationId}::uuid,${principal.connectionId},${principal.lineage.authorizationId},
      ${principal.lineage.kind},'export_document',${input.digest},${target}::text::jsonb,
      ${JSON.stringify(input.resolved)}::text::jsonb,'running')`;
  const [artifact] = await tx`INSERT INTO mcp_private_artifacts (owner_id,operation_id,connection_id,authorization_id,
    authorization_kind,content_id,project_id,source,format,file_key,allocated_bytes)
    VALUES (${principal.userId},${input.operationId}::uuid,${principal.connectionId},${principal.lineage.authorizationId},
      ${principal.lineage.kind},${input.source.content_id},${input.projectId},
      ${JSON.stringify(input.source)}::text::jsonb,${input.format},${fileKey},${input.maxBytes})
    RETURNING id::text`;
  return { id: artifact.id as string, fileKey };
}

async function assertArtifactIssuer(tx: TransactionSQL, principal: LockedMcpAuthority, id: string) {
  const [entry] = await tx`SELECT content_id::text,project_id::text,source FROM mcp_private_artifacts WHERE id=${id}
    AND owner_id=${principal.userId} AND connection_id=${principal.connectionId} AND authorization_id=${principal.lineage.authorizationId}`;
  if (!entry?.content_id) throw unavailable();
  const source = sourceRef.parse(entry.source);
  if (source.kind === "history" || source.content_id !== entry.content_id) throw unavailable();
  const snapshot = await readMcpContentSource(tx, principal, "export_document", source);
  if (snapshot.content.kind !== "document" || snapshot.content.projectId !== entry.project_id) throw unavailable();
}

export async function claimMcpArtifact(tx: TransactionSQL, principal: LockedMcpAuthority, id: string): Promise<ArtifactRecord> {
  await principal.assertCurrent(tx);
  await assertArtifactIssuer(tx, principal, id);
  const lease = crypto.randomUUID();
  const [artifact] = await tx`UPDATE mcp_private_artifacts SET state='running',
    lease_id=${lease}::uuid,lease_expires_at=clock_timestamp()+interval '10 minutes'
    WHERE id=${id} AND owner_id=${principal.userId} AND connection_id=${principal.connectionId}
    AND authorization_id=${principal.lineage.authorizationId} AND content_id IS NOT NULL AND state='reserved'
    RETURNING file_key`;
  if (!artifact) throw unavailable();
  return { id, fileKey: artifact.file_key, lease };
}

/** Place the verified file while the ready transition still holds the artifact row. */
export async function finalizeMcpArtifact(
  tx: TransactionSQL, principal: LockedMcpAuthority, job: ArtifactRecord,
  file: { bytes: number; checksum: string; filename: string },
  result: Record<string, unknown>, placeFile: () => Promise<void>,
) {
  await principal.assertCurrent(tx);
  await assertArtifactIssuer(tx, principal, job.id);
  const [artifact] = await tx`WITH stamp AS MATERIALIZED (SELECT clock_timestamp() AS at)
    UPDATE mcp_private_artifacts SET state='ready',byte_size=${file.bytes},allocated_bytes=${file.bytes},
      checksum=${file.checksum},filename=${file.filename},finalized_at=stamp.at,expires_at=stamp.at+interval '24 hours',
      lease_id=NULL,lease_expires_at=NULL FROM stamp
    WHERE id=${job.id} AND file_key=${job.fileKey} AND lease_id=${job.lease}::uuid AND lease_expires_at>stamp.at
      AND owner_id=${principal.userId} AND connection_id=${principal.connectionId} AND authorization_id=${principal.lineage.authorizationId}
      AND state='running' AND content_id IS NOT NULL AND allocated_bytes>=${file.bytes}::bigint
    RETURNING operation_id::text,expires_at`;
  if (!artifact) throw unavailable();
  await placeFile();
  const value = { ...result, artifact_id: job.id, bytes: file.bytes, sha256: file.checksum,
    filename: file.filename, expires_at: (artifact.expires_at as Date).toISOString() };
  const matched = await tx`UPDATE mcp_operation_ledger SET state='committed',result=${JSON.stringify(value)}::text::jsonb,
    completed_at=clock_timestamp() WHERE actor_id=${principal.userId} AND operation_id=${artifact.operation_id}::uuid
    AND tool='export_document' AND state='running' RETURNING operation_id`;
  if (!matched.length) throw unavailable();
  return value;
}

/** Retire the caller's current export lease without exposing render failures. */
export async function failMcpArtifact(tx: TransactionSQL, principal: LockedMcpAuthority, job: ArtifactRecord) {
  await principal.assertCurrent(tx);
  const [abandoned] = await tx`UPDATE mcp_private_artifacts SET state='failed',lease_id=NULL,lease_expires_at=NULL
    WHERE id=${job.id} AND file_key=${job.fileKey} AND lease_id=${job.lease}::uuid AND state='running'
      AND owner_id=${principal.userId} AND connection_id=${principal.connectionId}
      AND authorization_id=${principal.lineage.authorizationId} RETURNING operation_id::text,allocated_bytes`;
  if (!abandoned) return;
  await tx`INSERT INTO mcp_artifact_cleanup(file_key,allocated_bytes)
    VALUES (${job.fileKey},${abandoned.allocated_bytes}) ON CONFLICT(file_key) DO NOTHING`;
  await tx`UPDATE mcp_operation_ledger SET state='failed',completed_at=clock_timestamp(),
    result=jsonb_build_object('error','This private export did not complete.')
    WHERE actor_id=${principal.userId} AND operation_id=${abandoned.operation_id}::uuid AND state='running'`;
}

export async function readMcpArtifactState(tx: TransactionSQL, principal: LockedMcpAuthority, id: string) {
  const [candidate] = await tx`SELECT content_id::text,project_id::text,source,authorization_id::text
    FROM mcp_private_artifacts WHERE id=${id} AND owner_id=${principal.userId}
      AND connection_id=${principal.connectionId} AND authorization_kind=${principal.lineage.kind}`;
  if (!candidate?.content_id) throw unavailable();
  if (candidate.authorization_id !== principal.lineage.authorizationId) {
    const [predecessor] = await tx`WITH RECURSIVE lineage AS (
      SELECT id,replaces_id FROM mcp_authorizations WHERE id=${principal.lineage.authorizationId}
      UNION ALL SELECT a.id,a.replaces_id FROM mcp_authorizations a JOIN lineage p ON p.replaces_id=a.id
        WHERE a.connection_id=${principal.connectionId} AND a.owner_id=${principal.userId} AND a.kind=${principal.lineage.kind}
    ) SELECT id FROM lineage WHERE id=${candidate.authorization_id}`;
    if (!predecessor) throw unavailable();
  }
  const [original] = await tx`SELECT COALESCE(portal_approved_policy,issued_policy) AS approved_policy,remaining_policy FROM mcp_authorizations
    WHERE id=${candidate.authorization_id} AND connection_id=${principal.connectionId} AND owner_id=${principal.userId}`;
  if (!original) throw unavailable();
  const previous = narrowConnectionPolicy(connectionPolicy.parse(original.approved_policy), connectionPolicy.parse(original.remaining_policy));
  const policy = narrowConnectionPolicy(previous, effectiveMcpPolicy(principal));
  const source = sourceRef.parse(candidate.source);
  if (source.kind === "history" || source.content_id !== candidate.content_id) throw unavailable();
  const restricted = { ...principal, configured: policy, issued: policy, remaining: policy };
  const content = await lockMcpContent(tx, restricted, "export_document", candidate.content_id,
    [source.kind === "draft" ? "draft:read" : "content:read"]);
  if (content.kind !== "document" || content.projectId !== candidate.project_id) throw unavailable();
  const [row] = await tx`SELECT owner_id::text,connection_id::text,authorization_id::text,authorization_kind,
    state,content_id::text,project_id::text,format,file_key,filename,checksum,byte_size::float8,
    expires_at,expires_at>clock_timestamp() AS current
    FROM mcp_private_artifacts WHERE id=${id} AND content_id=${content.id} AND authorization_id=${candidate.authorization_id} FOR UPDATE`;
  if (!row || row.state === "failed" || row.state === "running" || row.state === "reserved") throw unavailable();
  if (row.state === "expired" || !row.current || !row.content_id) throw expired();
  const verified = row as {
    owner_id: string; connection_id: string; authorization_id: string; authorization_kind: "oauth" | "pat";
    content_id: string; project_id: string; format: ExportInput["format"];
    file_key: string; filename: string; checksum: string; byte_size: number; expires_at: Date;
  };
  await principal.assertCurrent(tx);
  return { ...verified, source };
}

/** Queue incomplete and expired files by their private key and close abandoned operations. */
export async function retireMcpArtifacts(db: SQL) {
  await db.begin(async tx => {
    const rows = await tx`SELECT id::text,owner_id::text,operation_id::text,file_key,allocated_bytes,state,expires_at
      FROM mcp_private_artifacts WHERE (state IN ('reserved','running','ready') AND content_id IS NULL)
        OR (state='ready' AND expires_at<=clock_timestamp())
        OR (state='running' AND lease_expires_at<=clock_timestamp())
        OR (state='reserved' AND created_at<=clock_timestamp()-interval '10 minutes')
      ORDER BY created_at,id LIMIT 100 FOR UPDATE SKIP LOCKED`;
    for (const row of rows) {
      const state = row.state === "ready" ? "expired" : "failed";
      await tx`INSERT INTO mcp_artifact_cleanup(file_key,allocated_bytes) VALUES (${row.file_key},${row.allocated_bytes})
        ON CONFLICT(file_key) DO NOTHING`;
      await tx`UPDATE mcp_private_artifacts SET state=${state},lease_id=NULL,lease_expires_at=NULL,
        byte_size=NULL,checksum=NULL,filename=NULL,finalized_at=NULL,expires_at=NULL WHERE id=${row.id}`;
      if (state === "failed") await tx`UPDATE mcp_operation_ledger SET state='failed',completed_at=clock_timestamp(),
        result=jsonb_build_object('error','This private export did not complete.')
        WHERE actor_id=${row.owner_id} AND operation_id=${row.operation_id}::uuid AND state='running'`;
    }
  });
}
