import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { lockAccountPassword } from "../account-password";
import { ApiError } from "../core";
import type { LockedMcpAuthority } from "./authority";

const invalid = () => new ApiError(401, "This MCP credential is unavailable.");
const ulid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const bearer = /^Bearer ([A-Za-z0-9_-]{32,256})$/i;

type AccessRow = {
  id: string;
  authorization_id: string;
  connection_id: string;
  owner_id: string;
  organization_id: string;
  kind: "oauth" | "pat";
  oauth_client_id: string | null;
  oauth_family_id: string | null;
  configured: unknown;
  issued: unknown;
  remaining: unknown;
};

/** Only call with the instance's configured canonical origin. */
export function mcpConnectionResource(origin: string, connectionId: string): string {
  if (!ulid.test(connectionId)) throw invalid();
  return new URL(`/mcp/connections/${connectionId}`, origin).href;
}

async function currentAccess(
  tx: TransactionSQL, connectionId: string, digest: string, resource: string,
): Promise<AccessRow | undefined> {
  // The account lock serializes against password lifecycle. Lock the named
  // connection before its authorization/credential, then enter the tenant
  // lock order only in the owning domain service.
  const [row] = await tx`SELECT b.id::text, b.authorization_id::text, b.connection_id::text, b.owner_id::text,
    b.kind, a.oauth_client_id, a.oauth_family_id, c.organization_id::text,
    c.policy AS configured, COALESCE(a.portal_approved_policy,a.issued_policy) AS issued, a.remaining_policy AS remaining
    FROM mcp_access_credentials b
    JOIN mcp_authorizations a ON a.id=b.authorization_id
    JOIN mcp_connections c ON c.id=b.connection_id
    LEFT JOIN mcp_oauth_access_tokens t ON t.id=b.oauth_provider_token_id
    WHERE b.connection_id=${connectionId} AND b.credential_digest=${digest}
      AND a.resource=${resource} AND c.revoked_at IS NULL
      AND b.revoked_at IS NULL AND a.revoked_at IS NULL
      AND (b.oauth_provider_token_id IS NULL OR (t.revoked IS NULL AND t."expiresAt">clock_timestamp()))
      AND b.expires_at>clock_timestamp() AND a.expires_at>clock_timestamp()`;
  return row as AccessRow | undefined;
}

function parsePolicy(candidate: unknown, organizationId: string) {
  const parsed = connectionPolicy.safeParse(candidate);
  if (!parsed.success || parsed.data.organizationId !== organizationId) throw invalid();
  return parsed.data;
}

/** Bind a verified bearer to one resource and hold its authority through a domain transaction. */
export async function withMcpAuthority<T>(
  db: SQL,
  input: { origin: string; connectionId: string; authorization: string | null },
  work: (tx: TransactionSQL, principal: LockedMcpAuthority) => Promise<T>,
): Promise<T> {
  const { origin, connectionId, authorization } = input;
  const token = authorization && bearer.exec(authorization)?.[1];
  if (!token) throw invalid();
  const resource = mcpConnectionResource(origin, connectionId);
  const digest = createHash("sha256").update(token).digest("hex");
  const [candidate] = await db`SELECT owner_id::text FROM mcp_access_credentials
    WHERE connection_id=${connectionId} AND credential_digest=${digest}`;
  if (!candidate) throw invalid();

  return db.begin(async tx => {
    await lockAccountPassword(tx, candidate.owner_id);
    const [connection] = await tx`SELECT id FROM mcp_connections
      WHERE id=${connectionId} AND owner_id=${candidate.owner_id} FOR UPDATE`;
    if (!connection) throw invalid();
    const row = await currentAccess(tx, connectionId, digest, resource);
    if (!row || row.owner_id !== candidate.owner_id) throw invalid();

    const [grant] = await tx`SELECT id FROM mcp_authorizations WHERE id=${row.authorization_id} FOR UPDATE`;
    const [credential] = await tx`SELECT id FROM mcp_access_credentials WHERE id=${row.id} FOR UPDATE`;
    if (!grant || !credential) throw invalid();
    const assertCurrent = async (current: TransactionSQL) => {
      if (current !== tx) throw invalid();
      const fresh = await currentAccess(current, connectionId, digest, resource);
      if (!fresh || fresh.id !== row.id || fresh.authorization_id !== row.authorization_id) throw invalid();
    };
    await assertCurrent(tx);
    const principal: LockedMcpAuthority = {
      userId: row.owner_id, connectionId, resource, assertCurrent,
      configured: parsePolicy(row.configured, row.organization_id),
      issued: parsePolicy(row.issued, row.organization_id),
      remaining: parsePolicy(row.remaining, row.organization_id),
      lineage: row.kind === "pat"
        ? { kind: "pat", authorizationId: row.authorization_id, credentialId: row.id }
        : { kind: "oauth", authorizationId: row.authorization_id, familyId: row.oauth_family_id!, clientId: row.oauth_client_id! },
    };
    const result = await work(tx, principal);
    await assertCurrent(tx);
    return result;
  });
}
