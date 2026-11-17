import type { SQL, TransactionSQL } from "bun";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { ApiError, assertCurrentSession, type Session } from "../core";
import { lockAccountPassword } from "../account-password";
import { assertPolicyTargets, lockConnection } from "./connection-management";
import { mcpConnectionResource } from "./access-credentials";
import { oauthCredentialDigest } from "./oauth-config";

const invalidGrant = () => new ApiError(400, "This OAuth grant is unavailable.");
type CodeRequest = { code: string; resource: string; clientId: string };
type TokenRedemption = { response: Response; accessToken?: string };

type ApprovedCode = { connectionId: string; policyVersion: number; code: string; clientId: string };

export async function storeApprovedOAuthCode(
  tx: TransactionSQL, actor: Session, origin: string, input: ApprovedCode,
) {
  const connection = await lockConnection(tx, actor, input.connectionId);
  if (connection.revoked_at || connection.policy_version !== input.policyVersion) throw invalidGrant();
  const policy = connectionPolicy.parse(connection.policy);
  await assertPolicyTargets(tx, actor, policy);
  const [binding] = await tx`SELECT b.subject_id FROM mcp_oauth_subject_bindings b
    JOIN mcp_oauth_sessions s ON s."userId"=b.subject_id
    JOIN mcp_oauth_portal_bindings p ON p.provider_session_id=s.id
    WHERE b.connection_id=${input.connectionId} AND b.owner_id=${actor.user_id}
      AND p.portal_session_id=${actor.id}`;
  if (!binding) throw invalidGrant();
  await tx`INSERT INTO mcp_oauth_code_approvals
    (code_digest,connection_id,owner_id,portal_session_id,provider_subject_id,client_id,resource,policy,policy_version)
    VALUES (${oauthCredentialDigest(input.code)},${input.connectionId},${actor.user_id},${actor.id},
      ${binding.subject_id},${input.clientId},${mcpConnectionResource(origin, input.connectionId)},
      ${JSON.stringify(policy)}::text::jsonb,${input.policyVersion})`;
}

async function providerAccess(
  tx: TransactionSQL,
  token: string,
  subject: string,
  client: string,
  resource: string,
  codeDigest: string,
) {
  const digest = oauthCredentialDigest(token);
  const [providerToken] = await tx`SELECT id,"expiresAt" AS expires_at
    FROM mcp_oauth_access_tokens WHERE token=${digest}
      AND "userId"=${subject} AND "clientId"=${client}
      AND resources=jsonb_build_array(${resource}::text)
      AND "authorizationCodeId"=${codeDigest}
      AND revoked IS NULL AND "expiresAt">clock_timestamp() FOR UPDATE`;
  if (!providerToken) throw invalidGrant();
  return { id: providerToken.id as string, expiresAt: providerToken.expires_at as Date, digest };
}

async function saveProviderAccess(
  tx: TransactionSQL,
  token: Awaited<ReturnType<typeof providerAccess>>,
  binding: { id: string; owner: string; connection: string },
) {
  await tx`INSERT INTO mcp_access_credentials
    (authorization_id,connection_id,owner_id,kind,credential_digest,expires_at,oauth_provider_token_id)
    VALUES (${binding.id},${binding.connection},${binding.owner},'oauth',${token.digest},${token.expiresAt},${token.id})`;
}

/**
 * The provider validates OAuth client authentication, redirect URI and PKCE.
 * Ossie consumes its separate connection approval before releasing the token
 * response. If app commit fails, the provider token has no app access binding.
 */
export async function redeemApprovedOAuthCode(
  db: SQL, request: CodeRequest, redeem: () => Promise<TokenRedemption>,
): Promise<Response> {
  const hash = oauthCredentialDigest(request.code);
  const [candidate] = await db`SELECT owner_id::text FROM mcp_oauth_code_approvals WHERE code_digest=${hash}`;
  if (!candidate) throw invalidGrant();
  return db.begin(async tx => {
    await lockAccountPassword(tx, candidate.owner_id);
    const [approval] = await tx`SELECT connection_id::text,owner_id::text,portal_session_id::text,provider_subject_id,
      policy,policy_version FROM mcp_oauth_code_approvals
      WHERE code_digest=${hash} AND client_id=${request.clientId} AND resource=${request.resource}
        AND consumed_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`;
    if (!approval || approval.owner_id !== candidate.owner_id || !approval.portal_session_id) throw invalidGrant();
    const [session] = await tx`SELECT id::text,user_id::text FROM sessions
      WHERE id=${approval.portal_session_id} AND kind='portal' AND user_id=${approval.owner_id} FOR UPDATE`;
    if (!session) throw invalidGrant();
    const [connection] = await tx`SELECT organization_id::text,policy_version,revoked_at FROM mcp_connections
      WHERE id=${approval.connection_id} AND owner_id=${approval.owner_id} FOR UPDATE`;
    if (!connection || connection.revoked_at || connection.policy_version !== approval.policy_version) throw invalidGrant();
    const portalActor = { id: session.id as string, user_id: session.user_id as string };
    const policy = connectionPolicy.parse(approval.policy);
    if (policy.organizationId !== connection.organization_id) throw invalidGrant();
    await assertCurrentSession(tx, portalActor);
    await assertPolicyTargets(tx, portalActor, policy);

    const issued = await redeem();
    if (!issued.response.ok) return issued.response;
    if (!issued.accessToken) throw invalidGrant();
    const token = await providerAccess(tx, issued.accessToken, approval.provider_subject_id, request.clientId, request.resource, hash);
    const [predecessor] = await tx`SELECT id::text FROM mcp_authorizations
      WHERE connection_id=${approval.connection_id} AND owner_id=${approval.owner_id}
        AND kind='oauth' AND oauth_client_id=${request.clientId} AND revoked_at IS NULL
      ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE`;
    const policyJson = JSON.stringify(policy);
    const [authorization] = await tx`INSERT INTO mcp_authorizations
      (connection_id,owner_id,kind,resource,oauth_client_id,oauth_family_id,
       issued_policy,remaining_policy,issued_policy_version,expires_at,replaces_id)
      VALUES (${approval.connection_id},${approval.owner_id},'oauth',${request.resource},${request.clientId},
        ${hash},${policyJson}::text::jsonb,${policyJson}::text::jsonb,${approval.policy_version},
        clock_timestamp()+interval '90 days',${predecessor?.id ?? null})
      RETURNING id::text`;
    await saveProviderAccess(tx, token, { id: authorization.id, owner: approval.owner_id, connection: approval.connection_id });
    if (predecessor) {
      await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE id=${predecessor.id}`;
    }
    await assertCurrentSession(tx, portalActor);
    await tx`UPDATE mcp_oauth_code_approvals SET consumed_at=clock_timestamp() WHERE code_digest=${hash}`;
    return issued.response;
  });
}

type RefreshRequest = { refreshToken: string; resource: string; clientId: string };

async function refreshFamily(tx: SQL | TransactionSQL, digest: string, request: RefreshRequest) {
  const [row] = await tx`SELECT a.id::text,a.owner_id::text,a.connection_id::text,
    a.oauth_family_id,r."userId" AS subject_id
    FROM mcp_oauth_refresh_tokens r
    JOIN mcp_authorizations a ON a.oauth_family_id=r."authorizationCodeId"
    JOIN mcp_connections c ON c.id=a.connection_id
    JOIN mcp_oauth_subject_bindings b ON b.subject_id=r."userId"
      AND b.owner_id=a.owner_id AND b.connection_id=a.connection_id
    WHERE r.token=${digest} AND r."clientId"=${request.clientId} AND a.oauth_client_id=${request.clientId}
      AND a.resource=${request.resource} AND r.resources=jsonb_build_array(${request.resource}::text)
      AND a.kind='oauth' AND a.revoked_at IS NULL AND c.revoked_at IS NULL
      AND a.expires_at>clock_timestamp() AND r."expiresAt">clock_timestamp()`;
  return row as {
    id: string; owner_id: string; connection_id: string; oauth_family_id: string; subject_id: string;
  } | undefined;
}

/** Serialize provider refresh and the application credential under the same account lock. */
export async function refreshApprovedOAuthGrant(
  db: SQL, request: RefreshRequest, redeem: () => Promise<TokenRedemption>,
): Promise<Response> {
  const digest = oauthCredentialDigest(request.refreshToken);
  const candidate = await refreshFamily(db, digest, request);
  if (!candidate) throw invalidGrant();
  return db.begin(async tx => {
    await lockAccountPassword(tx, candidate.owner_id);
    const [connection] = await tx`SELECT id FROM mcp_connections
      WHERE id=${candidate.connection_id} AND revoked_at IS NULL FOR UPDATE`;
    if (!connection) throw invalidGrant();
    const [grant] = await tx`SELECT id FROM mcp_authorizations
      WHERE id=${candidate.id} AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`;
    if (!grant) throw invalidGrant();
    const binding = await refreshFamily(tx, digest, request);
    if (!binding || candidate.id !== binding.id) throw invalidGrant();

    const issued = await redeem();
    if (!issued.response.ok) {
      // Provider replay detection removes the refresh family after validating
      // the OAuth client. Ordinary invalid requests leave the row intact.
      const [stillPresent] = await tx`SELECT id FROM mcp_oauth_refresh_tokens WHERE token=${digest}`;
      if (!stillPresent) {
        await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE id=${binding.id}`;
      }
      return issued.response;
    }
    if (!issued.accessToken) throw invalidGrant();
    const token = await providerAccess(tx, issued.accessToken, binding.subject_id,
      request.clientId, request.resource, binding.oauth_family_id);
    const [current] = await tx`SELECT id FROM mcp_authorizations WHERE id=${binding.id} AND expires_at>clock_timestamp()`;
    if (!current) throw invalidGrant();
    await saveProviderAccess(tx, token, { id: binding.id, owner: binding.owner_id, connection: binding.connection_id });
    return issued.response;
  });
}
