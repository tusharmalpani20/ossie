import type { SQL, TransactionSQL } from "bun";
import { createHash, randomBytes } from "node:crypto";
import { queueInvitationEmail, emailConfigured, type EmailConfiguration } from "./email-delivery";
import { ApiError, assertCurrentSession, audit, authenticatedMutation, jsonBody, requiredId, value, type Session } from "./core";

const operationPattern = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9A-HJKMNP-TV-Z]{26})$/i;
const invitationSelect = `SELECT i.id::text,i.role,i.created_at AS "createdAt",i.expires_at AS "expiresAt",
  i.accepted_at AS "acceptedAt",i.revoked_at AS "revokedAt",i.recipient_email AS "recipientEmail",
  (SELECT e.state FROM email_messages e WHERE e.invitation_id=i.id ORDER BY e.created_at DESC,e.id DESC LIMIT 1) AS "emailState",
  json_build_object('id',u.id::text,'name',u.name,'email',u.email) AS creator,
  CASE WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.accepted_at IS NOT NULL THEN 'used'
    WHEN i.expires_at<=statement_timestamp() THEN 'expired' ELSE 'ready' END AS status
  FROM invitations i JOIN users u ON u.id=i.creator_id WHERE i.organization_id=$1::ulid`;

async function requireAdmin(tx: TransactionSQL, auth: Session, organizationId: string) {
  await tx`SELECT id FROM organizations WHERE id=${organizationId} FOR UPDATE`;
  await assertCurrentSession(tx, auth);
  const rows = await tx`SELECT role FROM organization_memberships WHERE user_id=${auth.user_id} AND organization_id=${organizationId} FOR UPDATE`;
  if (rows[0]?.role !== "admin") throw new ApiError(403, "You do not have permission to manage these invitations.");
}
async function readInvitation(tx: TransactionSQL, organizationId: string, id: string) {
  const rows = await tx.unsafe(`${invitationSelect} AND i.id=$2::ulid`, [organizationId, id]);
  return rows[0] || null;
}
async function lockOperation(tx: TransactionSQL, auth: Session, operationId: string) {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${auth.user_id}:invitation:${operationId}`},0))`;
  // A different session/scope may hold this lock past the actor's expiry.
  await assertCurrentSession(tx, auth);
}

export async function invitationAdminRoutes(db: SQL, request: Request, auth: Session | null, origin?: string, emailConfig?: EmailConfiguration): Promise<Response | null> {
  const url = new URL(request.url);
  const route = /^\/api\/organizations\/([^/]+)\/invitations(?:\/([^/]+)(?:\/(revoke))?)?$/.exec(url.pathname);
  const operation = /^\/api\/organizations\/([^/]+)\/invitation-operations\/([^/]+)$/.exec(url.pathname);
  if (!route && !operation) return null;
  if (!auth) throw new ApiError(401, "Sign in to continue.");
  const organizationId = requiredId((route || operation)![1]!);
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET" && operation) {
    const operationId = operation[2]!;
    if (!operationPattern.test(operationId)) throw new ApiError(404, "This invitation operation is unavailable.");
    const invitation = await authenticatedMutation(db, auth, async tx => {
      await requireAdmin(tx, auth, organizationId);
      await lockOperation(tx, auth, operationId);
      const operations = await tx`SELECT op.invitation_id::text FROM invitation_create_operations op JOIN invitations i ON i.id=op.invitation_id
        WHERE op.actor_id=${auth.user_id} AND op.operation_id=${operationId} AND i.organization_id=${organizationId}`;
      return operations[0] ? await readInvitation(tx, organizationId, operations[0].invitation_id) : null;
    });
    return respond({ invitation });
  }
  if (request.method === "GET" && route && !route[3]) {
    if (route[2]) {
      const id = requiredId(route[2]);
      return respond({ invitation: await authenticatedMutation(db, auth, async tx => {
        await requireAdmin(tx, auth, organizationId);
        return await readInvitation(tx, organizationId, id);
      }) });
    }
    const q = (url.searchParams.get("q") || "").trim();
    const role = url.searchParams.get("role") || "all";
    const status = url.searchParams.get("status") || "all";
    const sort = url.searchParams.get("sort") || "newest";
    const page = Number(url.searchParams.get("page") || 1);
    const pageSize = Number(url.searchParams.get("pageSize") || 25);
    if (!["all", "admin", "member"].includes(role) || !["all", "ready", "used", "expired", "revoked"].includes(status) || !["newest", "oldest"].includes(sort) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize)) {
      throw new ApiError(422, "Choose valid invitation filters and pagination.");
    }
    return respond(await authenticatedMutation(db, auth, async tx => {
      await requireAdmin(tx, auth, organizationId);
      // A single statement classifies expiry once for rows, counts and pagination.
      const rows = await tx.unsafe(`WITH all_invitations AS (${invitationSelect}),
        matched AS (SELECT * FROM all_invitations WHERE ($2='all' OR role=$2) AND ($3='all' OR status=$3)
          AND (position(lower($4) in lower(id))>0 OR position(lower($4) in lower(creator->>'name'))>0 OR position(lower($4) in lower(creator->>'email'))>0 OR position(lower($4) in coalesce(lower("recipientEmail"),''))>0)),
        totals AS (SELECT count(*)::int AS total FROM matched),
        paging AS (SELECT total,least($5::int,greatest(1,ceil(total::numeric/$6::int)::int)) AS page FROM totals)
        SELECT coalesce((SELECT json_agg(items) FROM (SELECT * FROM matched ORDER BY "createdAt" ${sort === "newest" ? "DESC" : "ASC"},id ${sort === "newest" ? "DESC" : "ASC"} LIMIT $6 OFFSET ((SELECT page FROM paging)-1)*$6) items),'[]'::json) AS invitations,
          (SELECT total FROM paging) AS total,(SELECT count(*)::int FROM all_invitations) AS "totalAll",(SELECT page FROM paging) AS page,$6::int AS "pageSize"`,
        [organizationId, role, status, q, page, pageSize]);
      return rows[0];
    }));
  }
  if (request.method !== "POST" || !route || (route[2] && !route[3])) throw new ApiError(404, "This endpoint is unavailable.");
  const body = await jsonBody(request, origin);
  if (route[3] === "revoke") {
    const id = requiredId(route[2]!);
    await authenticatedMutation(db, auth, async tx => {
      await requireAdmin(tx, auth, organizationId);
      const rows = await tx`SELECT accepted_at,revoked_at FROM invitations WHERE id=${id} AND organization_id=${organizationId} FOR UPDATE`;
      if (!rows[0]) throw new ApiError(404, "This invitation is unavailable.");
      if (rows[0].accepted_at) throw new ApiError(409, "This invitation has already been used.");
      if (!rows[0].revoked_at) {
        await tx`UPDATE invitations SET revoked_at=now() WHERE id=${id}`;
        await tx`UPDATE email_messages SET state='cancelled',encrypted_payload=NULL WHERE invitation_id=${id} AND state IN ('pending','processing')`;
        await audit(tx, auth.user_id, organizationId, id, "invitation.revoked");
      }
    });
    return respond({ ok: true });
  }
  const role = value(body, "role");
  if (role !== "admin" && role !== "member") throw new ApiError(422, "Choose an invitation role.", { role: "Choose Admin or Member." });
  const recipientEmail = value(body, "recipientEmail").trim().toLowerCase();
  if ((body.recipientEmail !== undefined && typeof body.recipientEmail !== "string") || (recipientEmail && (recipientEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)))) {
    throw new ApiError(422, "Check the highlighted fields.", { recipientEmail: "Enter a valid email address or leave this field blank to copy a link." });
  }
  const operationId = value(body, "operationId");
  if (body.operationId !== undefined && !operationPattern.test(operationId)) throw new ApiError(422, "The operation identity is invalid.");
  const result = await authenticatedMutation(db, auth, async tx => {
    await requireAdmin(tx, auth, organizationId);
    if (operationId) {
      await lockOperation(tx, auth, operationId);
      const prior = await tx`SELECT i.id::text,i.organization_id::text,i.role,i.recipient_email FROM invitation_create_operations op JOIN invitations i ON i.id=op.invitation_id
        WHERE op.actor_id=${auth.user_id} AND op.operation_id=${operationId}`;
      if (prior[0]) {
        if (prior[0].organization_id !== organizationId || prior[0].role !== role || (prior[0].recipient_email ?? "") !== recipientEmail) throw new ApiError(409, "This operation was already used for a different invitation. Review it before retrying.");
        return { invitation: await readInvitation(tx, organizationId, prior[0].id), url: null, recovered: true };
      }
    }
    if (recipientEmail && !emailConfigured(emailConfig)) throw new ApiError(422, "Email delivery is not configured on this Ossie instance.", { recipientEmail: "Ask the instance operator to configure email delivery, or leave this blank to copy a link." });
    const credential = randomBytes(32).toString("base64url");
    const digest = createHash("sha256").update(credential).digest("hex");
    const rows = await tx`INSERT INTO invitations(organization_id,creator_id,role,credential_digest,recipient_email) VALUES (${organizationId},${auth.user_id},${role},${digest},${recipientEmail || null}) RETURNING id::text`;
    const id = rows[0].id;
    if (operationId) await tx`INSERT INTO invitation_create_operations(actor_id,operation_id,invitation_id) VALUES (${auth.user_id},${operationId},${id})`;
    if (recipientEmail) {
      const organizations = await tx`SELECT name FROM organizations WHERE id=${organizationId}`;
      await queueInvitationEmail(tx, { invitationId: id, recipient: recipientEmail, credential, organizationName: organizations[0].name }, emailConfig!);
    }
    await audit(tx, auth.user_id, organizationId, id, "invitation.created", { role, emailDelivery: !!recipientEmail });
    await assertCurrentSession(tx, auth);
    return { invitation: await readInvitation(tx, organizationId, id), url: recipientEmail ? null : `${origin || url.origin}/invitations/${credential}` };
  });
  return respond(result, "recovered" in result ? 200 : 201);
}
