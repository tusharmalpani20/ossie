import type { SQL, TransactionSQL } from "bun";
import { lockAccountPassword } from "../account-password";
import { oauthCredentialDigest } from "./oauth-config";

type RevocationTarget = {
  id: string;
  owner_id: string;
  connection_id: string;
  kind: "access_token" | "refresh_token";
};

async function findToken(db: SQL | TransactionSQL, digest: string, client: string, hint: string | null) {
  const rows = await db`WITH candidates AS (
    SELECT c.authorization_id AS id,'access_token'::text AS kind
    FROM mcp_access_credentials c WHERE c.kind='oauth' AND c.credential_digest=${digest} AND c.revoked_at IS NULL
    UNION ALL
    SELECT a.id,'refresh_token'::text AS kind
    FROM mcp_oauth_refresh_tokens r JOIN mcp_authorizations a ON a.oauth_family_id=r."authorizationCodeId"
    WHERE r.token=${digest} AND r."clientId"=${client} AND r.resources=jsonb_build_array(a.resource)
  ) SELECT a.id::text,a.owner_id::text,a.connection_id::text,t.kind
    FROM candidates t JOIN mcp_authorizations a ON a.id=t.id
    JOIN mcp_connections c ON c.id=a.connection_id
    WHERE a.kind='oauth' AND a.oauth_client_id=${client} AND a.revoked_at IS NULL
      AND a.expires_at>clock_timestamp() AND c.revoked_at IS NULL
      AND (${hint}::text IS NULL OR t.kind=${hint})`;
  return rows.length === 1 ? rows[0] as RevocationTarget : null;
}

/**
 * Serialize recognized revocations with use and rotation. Unknown, foreign and
 * retired credentials still go through provider client authentication with an
 * unrelated token. In particular a retired refresh must not affect a newer grant.
 */
export async function revokeMcpOAuthToken(
  db: SQL, token: string, client: string, hint: string | null,
  revoke: (recognized: boolean) => Promise<Response>,
) {
  const type = hint === "access_token" || hint === "refresh_token" ? hint : null;
  const digest = oauthCredentialDigest(token);
  const candidate = await findToken(db, digest, client, type);
  if (!candidate) return revoke(false);
  return db.begin(async tx => {
    await lockAccountPassword(tx, candidate.owner_id);
    await tx`SELECT id FROM mcp_connections WHERE id=${candidate.connection_id} AND owner_id=${candidate.owner_id} FOR UPDATE`;
    await tx`SELECT id FROM mcp_authorizations WHERE id=${candidate.id} FOR UPDATE`;
    const current = await findToken(tx, digest, client, type);
    if (!current || current.id !== candidate.id || current.kind !== candidate.kind) return revoke(false);
    const response = await revoke(true);
    if (response.ok && current.kind === "refresh_token") {
      // Provider revocation can revoke only the supplied rotation's access
      // descendants. The application grant owns all rotations of the family.
      await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE id=${current.id}`;
    }
    return response;
  });
}
