import type { SQL, TransactionSQL } from "bun";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { ApiError, type Session } from "../core";
import { mcpConnectionResource } from "./access-credentials";
import { readMcpAccountSecurityEpoch } from "./account-revocation";
import { assertPolicyTargets, lockConnection, withPortalAuthority } from "./connection-management";
import { oauthCredentialDigest } from "./oauth-config";
import { storeApprovedOAuthCode } from "./oauth-authority";

const unavailable = () => new ApiError(404, "This OAuth approval is unavailable.");
type Interaction = {
  id: string;
  connection_id: string;
  client_id: string;
  policy_version: number;
  resource: string;
  signed_query: string;
  consumed_at: Date | null;
};

export async function openOAuthInteraction(
  db: SQL, actor: Session, origin: string, secret: string,
  connectionId: string, signedQuery: string, expected: { securityEpoch: string; policyVersion: number },
) {
  if (Buffer.byteLength(signedQuery) > 8192 || !await verifyOAuthQueryParams(signedQuery, secret)) throw unavailable();
  const query = new URLSearchParams(signedQuery);
  const resource = mcpConnectionResource(origin, connectionId);
  const clientId = query.get("client_id");
  if (!clientId || query.getAll("resource").length !== 1 || query.get("resource") !== resource) throw unavailable();

  return withPortalAuthority(db, actor, async tx => {
    if (expected.securityEpoch !== await readMcpAccountSecurityEpoch(tx, actor.user_id)) throw unavailable();
    const connection = await lockConnection(tx, actor, connectionId);
    if (connection.revoked_at || connection.policy_version !== expected.policyVersion) throw unavailable();
    await assertPolicyTargets(tx, actor, connectionPolicy.parse(connection.policy));
    const [interaction] = await tx`INSERT INTO mcp_oauth_interactions
      (owner_id,connection_id,portal_session_id,client_id,policy_version,resource,signed_query,query_digest)
      VALUES (${actor.user_id},${connectionId},${actor.id},${clientId},${connection.policy_version},
        ${resource},${signedQuery},${oauthCredentialDigest(signedQuery)})
      ON CONFLICT(query_digest) DO NOTHING RETURNING id::text`;
    if (!interaction) throw unavailable();
    return interaction.id as string;
  });
}

async function currentInteraction(tx: TransactionSQL, actor: Session, id: string): Promise<Interaction> {
  const [interaction] = await tx`SELECT id::text,connection_id::text,client_id,policy_version,resource,signed_query,consumed_at
    FROM mcp_oauth_interactions WHERE id=${id}::uuid AND owner_id=${actor.user_id}
      AND portal_session_id=${actor.id} AND expires_at>clock_timestamp() FOR UPDATE`;
  if (!interaction) throw unavailable();
  return interaction as Interaction;
}

export async function readOAuthInteraction(db: SQL, actor: Session, id: string) {
  return withPortalAuthority(db, actor, async tx => {
    const interaction = await currentInteraction(tx, actor, id);
    const connection = await lockConnection(tx, actor, interaction.connection_id);
    if (connection.revoked_at || connection.policy_version !== interaction.policy_version) throw unavailable();
    const policy = connectionPolicy.parse(connection.policy);
    await assertPolicyTargets(tx, actor, policy);
    if (interaction.consumed_at) return { status: "answered" } as const;
    const [client] = await tx`SELECT name FROM mcp_oauth_clients WHERE "clientId"=${interaction.client_id} AND disabled IS NOT TRUE`;
    if (!client) throw unavailable();
    const [organization] = await tx`SELECT o.id::text,o.name,m.role FROM organizations o
      JOIN organization_memberships m ON m.organization_id=o.id AND m.user_id=${actor.user_id} WHERE o.id=${policy.organizationId}`;
    const projects = policy.projects.mode === "selected" ? await tx`SELECT id::text,name FROM projects
      WHERE organization_id=${policy.organizationId} AND deleted_at IS NULL
        AND id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(policy.projects.projectIds)}::text::jsonb))
      ORDER BY name,id` as { id: string; name: string }[] : [];
    const redirect = new URLSearchParams(interaction.signed_query).get("redirect_uri");
    if (!organization || !redirect) throw unavailable();
    const recipient = new URL(redirect);
    return {
      status: "ready" as const, id, resource: interaction.resource, policyVersion: interaction.policy_version,
      client: { name: client.name as string | null, redirectHost: recipient.host || null, redirectScheme: recipient.protocol.slice(0, -1) },
      organization: { id: organization.id as string, name: organization.name as string, role: organization.role as string },
      projects,
      connection: { id: connection.id, name: connection.name, policy },
    };
  });
}

export async function confirmOAuthInteraction(
  db: SQL, actor: Session, origin: string, id: string, accept: boolean,
  submit: (signedQuery: string, accept: boolean, resource: string) => Promise<string>,
): Promise<string> {
  return withPortalAuthority(db, actor, async tx => {
    const interaction = await currentInteraction(tx, actor, id);
    if (interaction.consumed_at) throw unavailable();
    const connection = await lockConnection(tx, actor, interaction.connection_id);
    if (connection.revoked_at || connection.policy_version !== interaction.policy_version) throw unavailable();

    const redirect = await submit(interaction.signed_query, accept, interaction.resource);
    const target = new URL(redirect);
    const redirectUri = new URLSearchParams(interaction.signed_query).get("redirect_uri");
    if (!redirectUri) throw unavailable();
    const expected = new URL(redirectUri);
    if (target.protocol !== expected.protocol || target.host !== expected.host ||
        target.pathname !== expected.pathname || target.hash !== expected.hash ||
        target.username !== expected.username || target.password !== expected.password) throw unavailable();
    for (const key of new Set(expected.searchParams.keys())) {
      if (JSON.stringify(target.searchParams.getAll(key)) !== JSON.stringify(expected.searchParams.getAll(key))) {
        throw unavailable();
      }
    }
    const code = target.searchParams.get("code");
    if (accept && code) {
      await storeApprovedOAuthCode(tx, actor, origin, {
        code, clientId: interaction.client_id, connectionId: interaction.connection_id, policyVersion: interaction.policy_version,
      });
    } else if (!accept && code) {
      throw unavailable();
    }
    await tx`UPDATE mcp_oauth_interactions SET consumed_at=clock_timestamp() WHERE id=${id}::uuid`;
    return target.href;
  });
}
