import type { TransactionSQL } from "bun";

/** Caller holds the account password lock, including when no epoch row exists yet. */
export async function readMcpAccountSecurityEpoch(tx: TransactionSQL, userId: string): Promise<string> {
  const [row] = await tx`SELECT COALESCE((SELECT epoch::text FROM mcp_account_security_epochs
    WHERE owner_id=${userId}), '0') AS epoch`;
  return row.epoch as string;
}

/** Caller holds the account password lock and is changing account authority. */
export async function revokeMcpAccountCredentials(tx: TransactionSQL, userId: string) {
  // MCP schema is activated separately from the base application schema. An
  // instance that has not enabled MCP still offers ordinary password flows.
  const [schema] = await tx`SELECT to_regclass('mcp_schema_migrations') IS NOT NULL AS enabled`;
  if (!schema.enabled) return 0;
  // Pending issuance may still be reading its body while the initiating portal
  // session survives a password change. Retire those admissions in the same commit.
  await tx`INSERT INTO mcp_account_security_epochs(owner_id,epoch) VALUES (${userId},1)
    ON CONFLICT(owner_id) DO UPDATE SET epoch=mcp_account_security_epochs.epoch+1`;
  const grants = await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp()
    WHERE owner_id=${userId} AND revoked_at IS NULL RETURNING id`;
  await tx`DELETE FROM mcp_oauth_code_approvals WHERE owner_id=${userId}`;
  await tx`DELETE FROM mcp_oauth_interactions WHERE owner_id=${userId}`;
  return grants.length;
}
