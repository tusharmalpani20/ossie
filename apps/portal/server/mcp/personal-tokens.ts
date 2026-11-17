import type { SQL, TransactionSQL } from "bun";
import { createHash, randomBytes } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { z } from "zod";
import { ApiError, audit, jsonBody, type Session } from "../core";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { readMcpAccountSecurityEpoch } from "./account-revocation";
import { assertPolicyTargets, lockConnection, readReceipt, withPortalAuthority, type McpManagementAdmission } from "./connection-management";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const policyVersion = z.number().int().min(1).max(2_147_483_647);
const duration = z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30);
const label = z.string().trim().min(1).max(120).refine(value => !/[\u0000-\u001f\uD800-\uDFFF]/u.test(value));
const issuance = { label, days: duration, policyVersion };
const command = z.strictObject({
  operationId: z.uuid(),
  proposal: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("issue"), ...issuance }),
    z.strictObject({ action: z.literal("replace"), ...issuance, tokenId: id }),
    z.strictObject({ action: z.literal("revoke"), tokenId: id }),
  ]),
});
type Command = z.infer<typeof command>;
const unavailable = () => new ApiError(404, "This personal token is unavailable.");
const emit = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "no-store" } });

async function requireToken(tx: TransactionSQL, owner: string, connection: string, token: string) {
  const [row] = await tx`SELECT a.id::text,a.revoked_at,a.expires_at>clock_timestamp() AS active
    FROM mcp_authorizations a JOIN mcp_personal_tokens p ON p.authorization_id=a.id
    WHERE a.id=${token} AND a.connection_id=${connection} AND a.owner_id=${owner}
    FOR UPDATE OF a`;
  if (!row) throw unavailable();
  return { id: row.id as string, revoked: row.revoked_at !== null, active: row.active === true && row.revoked_at === null };
}

async function changeToken(tx: TransactionSQL, actor: Session, origin: string, connectionId: string, input: Command) {
  const proposal = input.proposal;
  const digest = createHash("sha256").update(JSON.stringify({ connectionId, ...proposal })).digest("hex");
  const previous = await readReceipt(tx, actor, input.operationId);
  if (previous.status === "gone") throw new ApiError(410, "This operation’s recovery period has ended.");
  if (previous.status === "committed") {
    if (digest !== previous.proposalDigest) throw new ApiError(409, "This operation ID belongs to another change.");
    return { ...previous, ...(proposal.action === "revoke" ? {} : { secretUnavailable: true }) };
  }
  const connection = await lockConnection(tx, actor, connectionId);
  if (connection.revoked_at) throw unavailable();

  let secret: string | undefined;
  let receipt: Record<string, unknown>;
  if (proposal.action === "revoke") {
    const token = await requireToken(tx, actor.user_id, connectionId, proposal.tokenId);
    await tx`UPDATE mcp_authorizations SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=${token.id}`;
    receipt = { connectionId, tokenId: token.id, action: "revoke" };
  } else {
    if (connection.policy_version !== proposal.policyVersion) throw new ApiError(409, "Review the updated connection access before creating a token.");
    const policy = connectionPolicy.parse(connection.policy);
    await assertPolicyTargets(tx, actor, policy);
    const predecessor = proposal.action === "replace" ? await requireToken(tx, actor.user_id, connectionId, proposal.tokenId) : null;
    if (predecessor?.revoked) throw unavailable();
    const [alreadyReplaced] = predecessor
      ? await tx`SELECT id FROM mcp_authorizations WHERE replaces_id=${predecessor.id}`
      : [];
    if (alreadyReplaced) throw new ApiError(409, "This token has already been replaced.");
    const [count] = await tx`SELECT count(*)::int AS active FROM mcp_authorizations
      WHERE connection_id=${connectionId} AND kind='pat' AND revoked_at IS NULL AND expires_at>clock_timestamp()`;
    if (count.active - Number(predecessor?.active === true) >= 5) {
      throw new ApiError(409, "This connection already has five active tokens.");
    }

    secret = randomBytes(32).toString("base64url");
    const suffix = secret.slice(-4);
    const tokenDigest = createHash("sha256").update(secret).digest("hex");
    const policyJson = JSON.stringify(policy);
    const [grant] = await tx`INSERT INTO mcp_authorizations
      (connection_id,owner_id,kind,resource,issued_policy,remaining_policy,issued_policy_version,expires_at,replaces_id)
      VALUES (${connectionId},${actor.user_id},'pat',${mcpConnectionResource(origin, connectionId)},
        ${policyJson}::text::jsonb,${policyJson}::text::jsonb,${proposal.policyVersion},
        clock_timestamp()+${proposal.days}::int*interval '1 day',${predecessor?.id ?? null})
      RETURNING id::text,expires_at`;
    await tx`INSERT INTO mcp_access_credentials
      (authorization_id,connection_id,owner_id,kind,credential_digest,expires_at)
      VALUES (${grant.id},${connectionId},${actor.user_id},'pat',${tokenDigest},${grant.expires_at})`;
    await tx`INSERT INTO mcp_personal_tokens(authorization_id,connection_id,owner_id,label,display_suffix)
      VALUES (${grant.id},${connectionId},${actor.user_id},${proposal.label},${suffix})`;
    if (predecessor) await tx`UPDATE mcp_authorizations SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=${predecessor.id}`;
    receipt = { connectionId, tokenId: grant.id, action: proposal.action, expiresAt: grant.expires_at.toISOString(), suffix };
  }
  await tx`INSERT INTO mcp_connection_operations(owner_id,operation_id,proposal_digest,receipt,completed_at)
    VALUES (${actor.user_id},${input.operationId}::uuid,${digest},${JSON.stringify(receipt)}::text::jsonb,clock_timestamp())`;
  await audit(tx, actor.user_id, null, connectionId, `mcp.personal_token.${proposal.action}`, { tokenId: receipt.tokenId });
  return { status: "committed", proposalDigest: digest, receipt, ...(secret ? { secret } : {}) };
}

async function tokenList(tx: TransactionSQL, actor: Session, connectionId: string) {
  await lockConnection(tx, actor, connectionId);
  const tokens = await tx`SELECT a.id::text,p.label,p.display_suffix AS suffix,a.expires_at AS "expiresAt",
    a.revoked_at AS "revokedAt",a.replaces_id::text AS "replacesId"
    FROM mcp_personal_tokens p JOIN mcp_authorizations a ON a.id=p.authorization_id
    WHERE p.connection_id=${connectionId} AND p.owner_id=${actor.user_id}
    ORDER BY a.created_at DESC,a.id DESC LIMIT 100`;
  return { tokens };
}

export function createMcpPersonalTokens(db: SQL, origin: string, admission: McpManagementAdmission) {
  return async (request: Request): Promise<Response | null> => {
    const route = /^\/api\/account\/agent-connections\/([^/]+)\/tokens$/.exec(new URL(request.url).pathname);
    if (!route) return null;
    const connection = id.safeParse(route[1]);
    if (!connection.success) throw unavailable();
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to continue.");
    if (request.method === "GET") return emit(await withPortalAuthority(db, actor, tx => tokenList(tx, actor, connection.data)));
    if (request.method !== "POST") throw new ApiError(405, "This request method is unavailable.");
    return admission.run(actor.user_id, async () => {
      const epoch = await withPortalAuthority(db, actor, tx => readMcpAccountSecurityEpoch(tx, actor.user_id));
      const parsed = command.safeParse(await jsonBody(request, origin));
      if (!parsed.success) throw new ApiError(422, "Check the personal token settings.");
      const value = await withPortalAuthority(db, actor, async tx => {
        if (parsed.data.proposal.action !== "revoke" && epoch !== await readMcpAccountSecurityEpoch(tx, actor.user_id)) {
          throw new ApiError(409, "Account security changed. Review the personal token settings and try again.");
        }
        return changeToken(tx, actor, origin, connection.data, parsed.data);
      });
      return emit(value);
    });
  };
}
