import type { SQL } from "bun";
import { lstat, opendir, unlink } from "node:fs/promises";
import { join } from "node:path";
import { retireMcpArtifacts } from "./artifact-lifecycle";
import { pruneMcpConnectionReceipts } from "./connection-management";
import type { McpExportStorage } from "./export-run";
import { pruneMcpOperationReceipts } from "./operation-ledger";

const ownedName = /^([0-9a-f]{64})(?:\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.tmp)?$/;

export async function cleanupMcpExportFiles(db: SQL, storage: McpExportStorage) {
  await retireMcpArtifacts(db);
  const root = await lstat(storage.storageRoot);
  if (!root.isDirectory() || root.isSymbolicLink() || (root.mode & 0o077) !== 0) throw new Error("Private export storage is unavailable.");
  const queue = await db`SELECT file_key FROM mcp_artifact_cleanup ORDER BY queued_at,file_key LIMIT 100` as { file_key: string }[];
  const pending = new Set(queue.map(row => row.file_key));
  const failed = new Set<string>();
  const dir = await opendir(storage.storageRoot);
  for await (const entry of dir) {
    const match = ownedName.exec(entry.name);
    if (!match) continue;
    const [, key, lease] = match;
    if (entry.isDirectory()) {
      if (pending.has(key)) failed.add(key);
      continue;
    }
    if (!pending.has(key)) {
      if (!lease) continue;
      // If a renderer crashed after a retired job's first cleanup, retire
      // only its temporary filename. A current job keeps its exact lease.
      const [active] = await db`SELECT id FROM mcp_private_artifacts WHERE file_key=${key} AND state='running'
        AND lease_id=${lease}::uuid AND lease_expires_at>clock_timestamp()`;
      if (active) continue;
    }
    try { await unlink(join(storage.storageRoot, entry.name)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") failed.add(key); }
  }
  const removed = [...pending].filter(key => !failed.has(key));
  await db`DELETE FROM mcp_artifact_cleanup WHERE file_key IN (SELECT jsonb_array_elements_text(${JSON.stringify(removed)}::text::jsonb))`;
}

export async function maintainMcpState(db: SQL, storage: McpExportStorage) {
  // Keep active consent and provider replay state. Only the expired portal
  // interaction and one-use code approval records can be removed here.
  await db`WITH expired AS (
    SELECT id FROM mcp_oauth_interactions WHERE expires_at<=statement_timestamp()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  ) DELETE FROM mcp_oauth_interactions i USING expired e WHERE i.id=e.id`;
  await db`WITH expired AS (
    SELECT code_digest FROM mcp_oauth_code_approvals WHERE expires_at<=statement_timestamp()
    ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
  ) DELETE FROM mcp_oauth_code_approvals a USING expired e WHERE a.code_digest=e.code_digest`;
  await cleanupMcpExportFiles(db, storage);
  await pruneMcpConnectionReceipts(db);
  await pruneMcpOperationReceipts(db);
  await db`DELETE FROM mcp_private_artifacts a USING mcp_operation_ledger l
    WHERE a.owner_id=l.actor_id AND a.operation_id=l.operation_id AND l.state='gone'
      AND a.state IN ('failed','expired')`;
}
