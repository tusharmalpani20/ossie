import type { SQL, TransactionSQL } from "bun";
import { createHash, randomBytes } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { readMcpAccountSecurityEpoch } from "./account-revocation";
import { assertPolicyTargets, lockConnection, withPortalAuthority } from "./connection-management";

function providerId(id: string, resource: string) {
  return createHash("sha256").update(`${id}\0${resource}`).digest("hex");
}

export async function linkOAuthClientResource(db: SQL | TransactionSQL, client: string, resource: string) {
  await db`INSERT INTO mcp_oauth_client_resources(id,"clientId","resourceId","createdAt")
    SELECT ${crypto.randomUUID()},c."clientId",${resource},clock_timestamp()
    FROM mcp_oauth_clients c WHERE c."clientId"=${client}
    ON CONFLICT("clientId","resourceId") DO NOTHING`;
}

/**
 * An internal provider subject is specific to one connection. The real
 * local account remains authoritative and never gains a second login.
 */
export async function projectOAuthIdentity(
  db: SQL, request: Request, origin: string, connectionId: string, requestedClient?: string,
) {
  const actor = await readPortalSession(db, request);
  if (!actor) return null;
  return withPortalAuthority(db, actor, async tx => {
    const connection = await lockConnection(tx, actor, connectionId);
    if (connection.revoked_at) return null;
    const policy = connectionPolicy.parse(connection.policy);
    await assertPolicyTargets(tx, actor, policy);
    const resource = mcpConnectionResource(origin, connectionId);
    const userId = providerId(actor.user_id, resource);
    const sessionId = providerId(actor.id, resource);
    const [portalSession] = await tx`SELECT created_at,expires_at FROM sessions WHERE id=${actor.id}`;
    if (!portalSession) return null;

    await tx`INSERT INTO mcp_oauth_resources(id,identifier,name,"policyVersion",disabled)
      VALUES (${resource},${resource},'Ossie MCP',1,false) ON CONFLICT(identifier) DO NOTHING`;
    if (requestedClient) {
      // Provider linkage allows this client to request owner consent for the
      // exact resource. The approved Ossie grant is still required to redeem.
      await linkOAuthClientResource(tx, requestedClient, resource);
    }
    await tx`INSERT INTO mcp_oauth_users(id,name,email,"emailVerified")
      VALUES (${userId},'Ossie account',${userId + "@example.invalid"},false) ON CONFLICT(id) DO NOTHING`;
    await tx`INSERT INTO mcp_oauth_subject_bindings(subject_id,connection_id,owner_id)
      VALUES (${userId},${connectionId},${actor.user_id}) ON CONFLICT(subject_id) DO NOTHING`;
    await tx`INSERT INTO mcp_oauth_sessions(id,token,"userId","createdAt","updatedAt","expiresAt")
      VALUES (${sessionId},${randomBytes(32).toString("base64url")},${userId},${portalSession.created_at},
        ${portalSession.created_at},${portalSession.expires_at}) ON CONFLICT(id) DO NOTHING`;
    await tx`INSERT INTO mcp_oauth_portal_bindings(provider_session_id,portal_session_id)
      VALUES (${sessionId},${actor.id}) ON CONFLICT(provider_session_id) DO NOTHING`;

    const [user] = await tx`SELECT u.id,u.name,u.email,u."emailVerified",u."createdAt",u."updatedAt"
      FROM mcp_oauth_users u JOIN mcp_oauth_subject_bindings b ON b.subject_id=u.id
      WHERE u.id=${userId} AND b.connection_id=${connectionId} AND b.owner_id=${actor.user_id}`;
    const [session] = await tx`SELECT s.id,s."userId",s."createdAt",s."updatedAt",s."expiresAt"
      FROM mcp_oauth_sessions s JOIN mcp_oauth_portal_bindings b ON b.provider_session_id=s.id
      WHERE s.id=${sessionId} AND b.portal_session_id=${actor.id} AND s."userId"=${userId}`;
    if (!user || !session) return null;
    const securityEpoch = await readMcpAccountSecurityEpoch(tx, actor.user_id);
    return { user, session, actor, resource, policyVersion: connection.policy_version, securityEpoch };
  });
}
