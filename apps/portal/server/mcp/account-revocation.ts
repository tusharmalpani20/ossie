import type { TransactionSQL } from "bun";

/** Caller holds the account password lock and is changing account authority. */
export async function revokeMcpAccountCredentials(tx: TransactionSQL, userId: string) {
  // MCP schema is activated separately from the base application schema. An
  // instance that has not enabled MCP still offers ordinary password flows.
  const [schema] = await tx`SELECT to_regclass('mcp_schema_migrations') IS NOT NULL AS enabled`;
  if (!schema.enabled) return 0;
  const grants = await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp()
    WHERE owner_id=${userId} AND revoked_at IS NULL RETURNING id`;
  await tx`DELETE FROM mcp_oauth_code_approvals WHERE owner_id=${userId}`;
  await tx`DELETE FROM mcp_oauth_interactions WHERE owner_id=${userId}`;
  return grants.length;
}
