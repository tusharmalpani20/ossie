import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { connectionCommand, serializeConnectionProposal, type ConnectionProposal } from "@ossie/mcp/management";
import { narrowConnectionPolicy, sameConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import { z } from "zod";
import { lockAccountPassword } from "../account-password";
import { ApiError, assertCurrentSession, audit, jsonBody, type Session } from "../core";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";
import { authorizationState } from "./authorization-state";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const operationId = z.uuid();
type ConnectionRow = {
  id: string; organization_id: string; name: string; agent_label: string;
  policy: unknown; revision: number; policy_version: number; revoked_at: Date | null;
};
export type ManagementReceipt = Record<string, unknown>;
const unavailable = () => new ApiError(404, "This Agent Connection is unavailable.");
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

const eligibleForApproval = `(${authorizationState})='authorized' AND (a.kind='oauth' OR EXISTS(
  SELECT 1 FROM mcp_access_credentials ac WHERE ac.authorization_id=a.id AND ac.kind='pat'
    AND ac.revoked_at IS NULL AND ac.expires_at>clock_timestamp()
))`;

export async function withPortalAuthority<T>(
  db: SQL, actor: Session, work: (tx: TransactionSQL) => Promise<T>,
): Promise<T> {
  return db.begin(async tx => {
    await lockAccountPassword(tx, actor.user_id);
    const [session] = await tx`SELECT id FROM sessions WHERE id=${actor.id} AND user_id=${actor.user_id} AND kind='portal' FOR UPDATE`;
    if (!session) throw new ApiError(401, "Sign in to continue.");
    await assertCurrentSession(tx, actor);
    const value = await work(tx);
    await assertCurrentSession(tx, actor);
    return value;
  });
}

export async function assertPolicyTargets(tx: TransactionSQL, actor: Pick<Session, "user_id">, policy: ConnectionPolicy) {
  await tx`SELECT id FROM organizations WHERE id=${policy.organizationId} FOR UPDATE`;
  const [membership] = await tx`SELECT role FROM organization_memberships
    WHERE organization_id=${policy.organizationId} AND user_id=${actor.user_id} FOR UPDATE`;
  if (!membership) throw unavailable();
  const role = membership.role as string;
  if (policy.projects.mode === "all" || !policy.projects.projectIds.length) return role;
  const available = await tx`SELECT p.id FROM projects p
    WHERE p.organization_id=${policy.organizationId} AND p.deleted_at IS NULL
      AND p.id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(policy.projects.projectIds)}::text::jsonb))
      AND (${role}='admin' OR EXISTS(SELECT 1 FROM project_memberships pm
        WHERE pm.project_id=p.id AND pm.user_id=${actor.user_id}))
    ORDER BY p.id FOR UPDATE OF p`;
  if (available.length !== policy.projects.projectIds.length) throw unavailable();
  return role;
}

export async function lockConnection(tx: TransactionSQL, actor: Session, connectionId: string) {
  const [connection] = await tx`SELECT id::text,organization_id::text,name,agent_label,policy,revision,policy_version,revoked_at
    FROM mcp_connections WHERE id=${connectionId} AND owner_id=${actor.user_id} FOR UPDATE`;
  if (!connection) throw unavailable();
  return connection as ConnectionRow;
}

async function updatedPolicy(
  tx: TransactionSQL, actor: Session, current: ConnectionRow, next: Extract<ConnectionProposal, { action: "set-policy" }>,
): Promise<ConnectionPolicy> {
  const configured = connectionPolicy.parse(current.policy);
  const { policy } = next;
  if (policy.projects.mode === "all" || configured.projects.mode === "all") {
    await assertPolicyTargets(tx, actor, policy);
    return policy;
  }
  // The portal only receives visible Projects. Apply explicit removals to the
  // saved selection so access restored while the form is open stays selected.
  const previous = new Set(configured.projects.projectIds);
  const requested = new Set(policy.projects.projectIds);
  const added = [...requested].filter(id => !previous.has(id));
  const role = await assertPolicyTargets(tx, actor, { ...policy, projects: { mode: "selected", projectIds: added } });
  const explicitSelection = next.applyToAllActive && next.removedProjectIds !== undefined;
  let visibleIds: string[] = [];
  if (!next.removedProjectIds || next.removeUnavailableProjects || explicitSelection) {
    const visibility = await visibleProjectSelection(tx, actor, role, configured);
    if (visibility.mode === "selected") visibleIds = [...visibility.projectIds];
  }
  // Older forms submit a replacement of the visible selection.
  const excluded = new Set(next.removedProjectIds ?? visibleIds.filter(id => !requested.has(id)));
  // A newly visible Project may look unchecked in a form opened before
  // access returned. Require a fresh review before applying that draft.
  if (explicitSelection && visibleIds.some(id => !requested.has(id) && !excluded.has(id))) {
    throw new ApiError(409, "Project access changed. Refresh and review the selected Projects.",
      undefined, { code: "approval_policy_changed" });
  }
  const visible = new Set(visibleIds);
  const projectIds = [...configured.projects.projectIds.filter(id => !excluded.has(id) &&
    (!next.removeUnavailableProjects || visible.has(id))), ...added];
  if (projectIds.length > 1000) throw new ApiError(422, "Select up to 1,000 Projects, including unavailable Projects.");
  return { ...policy, projects: { mode: "selected", projectIds } };
}

async function applyProposal(tx: TransactionSQL, actor: Session, origin: string, next: ConnectionProposal) {
  if (next.action === "create") {
    await assertPolicyTargets(tx, actor, next.policy);
    const [connection] = await tx`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
      VALUES (${actor.user_id},${next.policy.organizationId},${next.name},${next.agentLabel},
        ${JSON.stringify(next.policy)}::text::jsonb) RETURNING id::text,revision`;
    return { connectionId: connection.id, action: next.action, revision: connection.revision };
  }
  const current = await lockConnection(tx, actor, next.connectionId);
  if (current.revoked_at) throw unavailable();
  if (current.revision !== next.revision) {
    throw new ApiError(409, "Refresh the Agent Connection before changing it.", undefined,
      next.action === "set-policy" ? { code: "approval_policy_changed" } : undefined);
  }
  const revision = current.revision + 1;

  switch (next.action) {
    case "rename":
      await tx`UPDATE mcp_connections SET name=${next.name},revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      break;
    case "set-policy": {
      if (next.policy.organizationId !== current.organization_id) throw unavailable();
      const proposal = await updatedPolicy(tx, actor, current, next);
      const configured = connectionPolicy.parse(current.policy);
      const policyChanged = !sameConnectionPolicy(configured, proposal);
      const policy = policyChanged ? proposal : configured;
      const approvedIds = new Set(next.approvedAuthorizationIds);
      const policyJson = JSON.stringify(policy);
      // Pending OAuth consent binds the configured policy version, not changes
      // to the individual credentials already issued under that policy.
      const policyVersion = current.policy_version + Number(policyChanged);
      if (next.applyToAllActive) {
        // The visible saved settings apply to the whole connection. Previously
        // selected unavailable Projects still require current membership at use.
        const approved = await tx.unsafe(`UPDATE mcp_authorizations a SET
            portal_approved_policy=$3::text::jsonb,portal_approved_policy_version=$4,remaining_policy=$3::text::jsonb
          WHERE a.connection_id=$1::ulid AND a.owner_id=$2::ulid
            AND a.resource=$5 AND ${eligibleForApproval} RETURNING a.id::text`,
        [current.id, actor.user_id, policyJson, policyVersion, mcpConnectionResource(origin, current.id)]);
        for (const grant of approved) approvedIds.add(String(grant.id));
      } else if (approvedIds.size) {
        // A hidden or newly restored Project must be reviewed before approval.
        if (policy.projects.mode === "selected" && next.policy.projects.mode === "selected") {
          const reviewed = new Set(next.policy.projects.projectIds);
          if (policy.projects.projectIds.some(id => !reviewed.has(id))) {
            throw new ApiError(409, "Refresh the connection and review all selected Projects before approving access.",
              undefined, { code: "approval_policy_changed" });
          }
        }
        await assertPolicyTargets(tx, actor, policy);
        const approved = await tx.unsafe(`UPDATE mcp_authorizations a
          SET portal_approved_policy=$4::text::jsonb,portal_approved_policy_version=$5,remaining_policy=$4::text::jsonb
          WHERE a.connection_id=$1::ulid AND a.owner_id=$2::ulid AND a.id IN (
            SELECT value::ulid FROM jsonb_array_elements_text($3::text::jsonb)
          ) AND a.resource=$6 AND ${eligibleForApproval} RETURNING a.id::text`,
        [current.id, actor.user_id, JSON.stringify([...approvedIds]), policyJson, policyVersion, mcpConnectionResource(origin, current.id)]);
        if (approved.length !== approvedIds.size) {
          throw new ApiError(409, "One or more selected credentials are no longer available. Refresh and review your selection.",
            undefined, { code: "approval_credentials_changed" });
        }
      }
      if (policyChanged) {
        const authorizations = await tx`SELECT id,remaining_policy FROM mcp_authorizations
          WHERE connection_id=${current.id} AND revoked_at IS NULL ORDER BY id FOR UPDATE`;
        for (const grant of authorizations) {
          if (approvedIds.has(String(grant.id))) continue;
          const remaining = connectionPolicy.parse(grant.remaining_policy);
          const restricted = narrowConnectionPolicy(remaining, policy);
          await tx`UPDATE mcp_authorizations SET remaining_policy=${JSON.stringify(restricted)}::text::jsonb WHERE id=${grant.id}`;
        }
      }
      await tx`UPDATE mcp_connections SET policy=${policyJson}::text::jsonb,
        policy_version=${policyVersion},revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      return { connectionId: current.id, action: next.action, revision,
        ...(next.applyToAllActive ? { approvedAuthorizationCount: approvedIds.size, policyVersion }
          : approvedIds.size ? { approvedAuthorizationIds: [...approvedIds], policyVersion } : {}) };
    }
    case "revoke-oauth": {
      const [grant] = await tx`SELECT id::text FROM mcp_authorizations WHERE id=${next.authorizationId}
        AND connection_id=${current.id} AND owner_id=${actor.user_id} AND kind='oauth' FOR UPDATE`;
      if (!grant) throw unavailable();
      await tx`UPDATE mcp_authorizations SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=${grant.id}`;
      await tx`UPDATE mcp_connections SET revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      return { connectionId: current.id, action: next.action, revision, authorizationId: next.authorizationId };
    }
    case "revoke":
      await tx`UPDATE mcp_connections SET revoked_at=clock_timestamp(),revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      await tx`UPDATE mcp_authorizations SET revoked_at=clock_timestamp() WHERE connection_id=${current.id} AND revoked_at IS NULL`;
      break;
  }
  return { connectionId: current.id, action: next.action, revision };
}

export async function readReceipt(tx: TransactionSQL, actor: Session, operation: string) {
  const [record] = await tx`SELECT proposal_digest, receipt, completed_at>clock_timestamp()-interval '30 days' AS current
    FROM mcp_connection_operations WHERE owner_id=${actor.user_id} AND operation_id=${operation}::uuid`;
  if (!record) return { status: "absent" } as const;
  if (!record.current) return { status: "gone" } as const;
  const receipt = record.receipt as ManagementReceipt;
  return {
    status: "committed", proposalDigest: String(record.proposal_digest), receipt,
    ...(receipt.action === "issue" || receipt.action === "replace" ? { secretUnavailable: true } : {}),
  } as const;
}

async function changeConnection(tx: TransactionSQL, actor: Session, origin: string, input: z.infer<typeof connectionCommand>) {
  const digest = createHash("sha256").update(serializeConnectionProposal(input.proposal)).digest("hex");
  const existing = await readReceipt(tx, actor, input.operationId);
  if (existing.status === "gone") throw new ApiError(410, "This operation’s recovery period has ended.");
  if (existing.status === "committed") {
    if (existing.proposalDigest !== digest) throw new ApiError(409, "This operation ID belongs to another change.");
    return existing;
  }
  const receipt = await applyProposal(tx, actor, origin, input.proposal);
  await tx`INSERT INTO mcp_connection_operations(owner_id,operation_id,proposal_digest,receipt,completed_at)
    VALUES (${actor.user_id},${input.operationId}::uuid,${digest},${JSON.stringify(receipt)}::text::jsonb,clock_timestamp())`;
  await audit(tx, actor.user_id, null, receipt.connectionId, `mcp.connection.${receipt.action}`, {
    revision: receipt.revision, approvedAuthorizationIds: "approvedAuthorizationIds" in receipt ? receipt.approvedAuthorizationIds : undefined,
    approvedAuthorizationCount: "approvedAuthorizationCount" in receipt ? receipt.approvedAuthorizationCount : undefined,
    policyVersion: "policyVersion" in receipt ? receipt.policyVersion : undefined,
  });
  return { status: "committed", proposalDigest: digest, receipt } as const;
}

type ListedConnection = ConnectionRow & {
  role: string | null; organization_name: string | null; authorization_state: string | null;
};

const ownedConnections = `SELECT c.id::text,c.name,c.agent_label,c.organization_id::text,
    c.revision,c.policy_version,c.revoked_at,c.updated_at,om.role,o.name AS organization_name,auth_summary.state AS authorization_state
    FROM mcp_connections c
    LEFT JOIN organization_memberships om ON om.organization_id=c.organization_id AND om.user_id=c.owner_id
    LEFT JOIN organizations o ON o.id=om.organization_id
    LEFT JOIN LATERAL (
      SELECT min(${authorizationState}) AS state FROM mcp_authorizations a
      WHERE a.connection_id=c.id AND a.owner_id=c.owner_id
    ) auth_summary ON true
    WHERE c.owner_id=$1::ulid`;

function listedConnection(row: ListedConnection, origin: string) {
  return {
    id: row.id, name: row.name, agentLabel: row.agent_label, revision: row.revision,
    policyVersion: row.policy_version, revoked: row.revoked_at !== null,
    authorizationState: row.authorization_state,
    organization: row.role ? { id: row.organization_id, name: row.organization_name } : null,
    endpoint: mcpConnectionResource(origin, row.id),
  };
}

async function listConnections(tx: TransactionSQL, actor: Session, origin: string, cursor: string | null) {
  const rows = await tx.unsafe(`${ownedConnections} AND ($2::ulid IS NULL OR c.id<$2::ulid)
    ORDER BY c.id DESC LIMIT 101`, [actor.user_id, cursor]) as ListedConnection[];
  return {
    connections: rows.slice(0, 100).map(row => listedConnection(row, origin)),
    nextCursor: rows.length > 100 ? rows[99].id : null,
  };
}

const collectionQuery = z.object({
  q: z.string().trim().max(120).default(""),
  status: z.enum(["all", "awaiting", "authorized", "expired", "revoked", "unavailable"]).default("all"),
  agent: z.string().trim().min(1).max(120).default("all"),
  organization: z.union([z.literal("all"), id]).default("all"),
  sort: z.enum(["updated", "name"]).default("updated"),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.enum(["25", "50", "100"]).default("25").transform(Number),
});

async function pageConnections(tx: TransactionSQL, actor: Session, origin: string, query: z.infer<typeof collectionQuery>) {
  const order = query.sort === "name" ? "lower(name), id" : "updated_at DESC, id DESC";
  const [result] = await tx.unsafe(`WITH owned AS (${ownedConnections}), filtered AS (
    SELECT * FROM owned WHERE ($2='' OR position(lower($2) in lower(concat_ws(' ', name, agent_label, organization_name)))>0)
    AND ($3='all' OR agent_label=$3)
    AND ($4='all' OR (role IS NOT NULL AND organization_id=$4))
    AND ($5='all' OR $5=CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN role IS NULL THEN 'unavailable'
      ELSE coalesce(authorization_state, 'awaiting') END)
  ), counts AS (
    SELECT count(*)::int AS total, (SELECT count(*)::int FROM owned) AS "totalAll" FROM filtered
  ), bounds AS (
    SELECT *,least($6::int, greatest(1,ceil(total::numeric / $7::int)::int)) AS page FROM counts
  )
  SELECT bounds.*, coalesce((SELECT jsonb_agg(to_jsonb(rows) ORDER BY ${order}) FROM (
    SELECT * FROM filtered ORDER BY ${order}
    LIMIT $7::int OFFSET ((SELECT page FROM bounds)-1)*$7::int
  ) rows), '[]'::jsonb) AS items FROM bounds`, [
    actor.user_id, query.q, query.agent, query.organization, query.status, query.page, query.pageSize,
  ]);
  return { connections: (result.items as ListedConnection[]).map(row => listedConnection(row, origin)),
    total: result.total, totalAll: result.totalAll, page: result.page, pageSize: query.pageSize };
}

async function visibleProjectSelection(
  tx: TransactionSQL, actor: Session, role: string, policy: ConnectionPolicy,
): Promise<ConnectionPolicy["projects"]> {
  if (policy.projects.mode === "all") return policy.projects;
  const accessible = await tx`SELECT p.id::text FROM projects p WHERE p.organization_id=${policy.organizationId}
    AND p.deleted_at IS NULL AND p.id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(policy.projects.projectIds)}::text::jsonb))
    AND (${role}='admin' OR EXISTS(SELECT 1 FROM project_memberships pm
      WHERE pm.project_id=p.id AND pm.user_id=${actor.user_id})) ORDER BY p.id FOR UPDATE OF p`;
  return { mode: "selected", projectIds: accessible.map((row: { id: string }) => row.id) } as const;
}

async function authorizationAccess(tx: TransactionSQL, actor: Session, connectionId: string, authorizationId: string) {
  const connection = await lockConnection(tx, actor, connectionId);
  const [authorization] = await tx.unsafe(`SELECT a.issued_policy,a.remaining_policy,
    COALESCE(a.portal_approved_policy,a.issued_policy) AS approved_policy,${authorizationState} AS state
    FROM mcp_authorizations a
    WHERE a.id=$1::ulid AND a.connection_id=$2::ulid AND a.owner_id=$3::ulid
    FOR UPDATE OF a`, [authorizationId, connection.id, actor.user_id]);
  if (!authorization) throw unavailable();
  await tx`SELECT id FROM organizations WHERE id=${connection.organization_id} FOR UPDATE`;
  const [organization] = await tx`SELECT role FROM organization_memberships
    WHERE organization_id=${connection.organization_id} AND user_id=${actor.user_id} FOR UPDATE`;
  if (!organization) return { issued: null, effective: null };
  const issued = connectionPolicy.parse(authorization.issued_policy);
  const approved = connectionPolicy.parse(authorization.approved_policy);
  const remaining = narrowConnectionPolicy(narrowConnectionPolicy(approved, connectionPolicy.parse(authorization.remaining_policy)),
    connectionPolicy.parse(connection.policy));
  const visible = await visibleProjectSelection(tx, actor, organization.role, issued);
  const current = !connection.revoked_at && authorization.state === "authorized"
    ? await visibleProjectSelection(tx, actor, organization.role, remaining) : null;
  return {
    issued: { ...issued, projects: visible, selectedCount: issued.projects.mode === "selected" ? issued.projects.projectIds.length : null },
    effective: current ? { ...remaining, projects: current } : null,
  };
}

async function oauthSignIns(tx: TransactionSQL, actor: Session, connectionId: string, cursor: string | null = null) {
  const rows = await tx.unsafe(`SELECT a.id::text,COALESCE(left(client.name,120),'Unnamed OAuth client') AS "clientName",
      ${authorizationState} AS state,a.created_at AS "createdAt",a.expires_at AS "expiresAt",
      COALESCE(a.portal_approved_policy_version,a.issued_policy_version) AS "policyVersion"
    FROM mcp_authorizations a LEFT JOIN mcp_oauth_clients client ON client."clientId"=a.oauth_client_id
    WHERE a.connection_id=$1::ulid AND a.owner_id=$2::ulid AND a.kind='oauth'
      AND ($3::ulid IS NULL OR a.id<$3::ulid)
    ORDER BY a.id DESC LIMIT 101`, [connectionId, actor.user_id, cursor]);
  return { authorizations: rows.slice(0, 100), authorizationCursor: rows.length > 100 ? rows[99].id as string : null };
}

async function approvalCredentials(tx: TransactionSQL, actor: Session, origin: string, connectionId: string, cursor: string | null) {
  const connection = await lockConnection(tx, actor, connectionId);
  if (connection.revoked_at) throw unavailable();
  await assertPolicyTargets(tx, actor, { ...connectionPolicy.parse(connection.policy), projects: { mode: "all" } });
  const rows = await tx.unsafe(`SELECT a.id::text,a.kind,
      COALESCE(p.label,left(client.name,120),'Unnamed OAuth client') AS label,
      p.display_suffix AS suffix,a.expires_at AS "expiresAt"
    FROM mcp_authorizations a
    LEFT JOIN mcp_oauth_clients client ON client."clientId"=a.oauth_client_id
    LEFT JOIN mcp_personal_tokens p ON p.authorization_id=a.id
    WHERE a.connection_id=$1::ulid AND a.owner_id=$2::ulid AND a.resource=$4 AND ${eligibleForApproval}
      AND ($3::ulid IS NULL OR a.id<$3::ulid)
    ORDER BY a.id DESC LIMIT 101`, [connectionId, actor.user_id, cursor, mcpConnectionResource(origin, connectionId)]);
  return { credentials: rows.slice(0, 100), nextCursor: rows.length > 100 ? rows[99].id as string : null };
}

async function connectionDetail(tx: TransactionSQL, actor: Session, origin: string, connectionId: string) {
  const connection = await lockConnection(tx, actor, connectionId);
  await tx`SELECT id FROM organizations WHERE id=${connection.organization_id} FOR UPDATE`;
  const [organization] = await tx`SELECT o.id::text,o.name,om.role FROM organizations o
    JOIN organization_memberships om ON om.organization_id=o.id AND om.user_id=${actor.user_id}
    WHERE o.id=${connection.organization_id} FOR UPDATE OF om`;
  let policy: ConnectionPolicy | null = null;
  let unavailableProjects = 0;
  if (organization) {
    const configured = connectionPolicy.parse(connection.policy);
    const projects = await visibleProjectSelection(tx, actor, organization.role, configured);
    if (configured.projects.mode === "selected" && projects.mode === "selected")
      unavailableProjects = configured.projects.projectIds.length - projects.projectIds.length;
    policy = { ...configured, projects };
  }
  return {
    id: connection.id, name: connection.name, agentLabel: connection.agent_label,
    organization: organization ? { id: organization.id, name: organization.name } : null,
    policy, unavailableProjects, ...await oauthSignIns(tx, actor, connectionId),
    revision: connection.revision, policyVersion: connection.policy_version,
    revoked: connection.revoked_at !== null, endpoint: mcpConnectionResource(origin, connection.id),
  };
}

export function createMcpManagementAdmission() {
  const pending = new Map<string, number>();
  let active = 0;
  return {
    has: (actorId: string) => pending.has(actorId),
    async run<T>(actorId: string, work: () => Promise<T>): Promise<T> {
      const own = pending.get(actorId) ?? 0;
      if (active >= 128 || own >= 4) throw new ApiError(429, "Too many Agent Connection changes are in progress.");
      active++;
      pending.set(actorId, own + 1);
      try {
        return await work();
      } finally {
        active--;
        const remaining = pending.get(actorId)! - 1;
        if (remaining) pending.set(actorId, remaining);
        else pending.delete(actorId);
      }
    },
  };
}

export type McpManagementAdmission = ReturnType<typeof createMcpManagementAdmission>;

export function createMcpConnectionManagement(db: SQL, origin: string, admission: McpManagementAdmission) {
  return async function mcpConnectionManagement(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    const path = url.pathname;
    const operation = /^\/api\/account\/agent-connections\/operations\/([^/]+)$/.exec(path);
    const detail = /^\/api\/account\/agent-connections\/([^/]+)$/.exec(path);
    const authorization = /^\/api\/account\/agent-connections\/([^/]+)\/authorizations\/([^/]+)\/access$/.exec(path);
    const signIns = /^\/api\/account\/agent-connections\/([^/]+)\/authorizations$/.exec(path);
    const approvals = /^\/api\/account\/agent-connections\/([^/]+)\/approval-credentials$/.exec(path);
    if (path !== "/api/account/agent-connections" && !operation && !detail && !authorization && !signIns && !approvals) return null;
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to continue.");

    if (request.method === "GET") {
      if (approvals) {
        const connectionId = id.safeParse(approvals[1]), cursor = id.nullable().safeParse(url.searchParams.get("cursor"));
        if (!connectionId.success || !cursor.success) throw unavailable();
        return respond(await withPortalAuthority(db, actor, tx => approvalCredentials(tx, actor, origin, connectionId.data, cursor.data)));
      }
      if (signIns) {
        const connectionId = id.safeParse(signIns[1]), cursor = id.safeParse(url.searchParams.get("cursor"));
        if (!connectionId.success || !cursor.success) throw unavailable();
        return respond(await withPortalAuthority(db, actor, async tx => {
          await lockConnection(tx, actor, connectionId.data);
          return oauthSignIns(tx, actor, connectionId.data, cursor.data);
        }));
      }
      if (authorization) {
        const connectionId = id.safeParse(authorization[1]), authorizationId = id.safeParse(authorization[2]);
        if (!connectionId.success || !authorizationId.success) throw unavailable();
        return respond(await withPortalAuthority(db, actor, tx => authorizationAccess(tx, actor, connectionId.data, authorizationId.data)));
      }
      if (operation) {
        const parsedId = operationId.safeParse(operation[1]);
        if (!parsedId.success) throw new ApiError(404, "This operation is unavailable.");
        const result = await withPortalAuthority(db, actor, tx => readReceipt(tx, actor, parsedId.data));
        if (result.status === "absent" && admission.has(actor.user_id)) return respond({ status: "pending" });
        return respond(result);
      }
      if (detail) {
        const parsedId = id.safeParse(detail[1]);
        if (!parsedId.success) throw unavailable();
        return respond(await withPortalAuthority(db, actor, tx => connectionDetail(tx, actor, origin, parsedId.data)));
      }
      const cursor = url.searchParams.get("cursor");
      if (["q", "status", "agent", "organization", "sort", "page", "pageSize"].some(key => url.searchParams.has(key))) {
        const query = collectionQuery.safeParse(Object.fromEntries(url.searchParams));
        if (cursor !== null || !query.success) throw new ApiError(422, "The Agent Connections filters are invalid.");
        return respond(await withPortalAuthority(db, actor, tx => pageConnections(tx, actor, origin, query.data)));
      }
      if (cursor !== null && !id.safeParse(cursor).success) throw new ApiError(422, "The Agent Connections page is invalid.");
      return respond(await withPortalAuthority(db, actor, tx => listConnections(tx, actor, origin, cursor)));
    }
    if (request.method !== "POST" || operation || detail || authorization || signIns || approvals) throw new ApiError(405, "This request method is unavailable.");
    return admission.run(actor.user_id, async () => {
      // The policy can carry separate lists of selected Projects, removals and approvals.
      const parsed = connectionCommand.safeParse(await jsonBody(request, origin, 96 * 1024));
      if (!parsed.success) throw new ApiError(422, "Check the Agent Connection settings and try again.");
      return respond(await withPortalAuthority(db, actor, tx => changeConnection(tx, actor, origin, parsed.data)));
    });
  };
}

/** Remove private receipt content while retaining the owner-scoped used ID. */
export async function pruneMcpConnectionReceipts(db: SQL) {
  await db`WITH expired AS (
    SELECT owner_id,operation_id FROM mcp_connection_operations
    WHERE completed_at<=clock_timestamp()-interval '30 days'
    ORDER BY completed_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )
  UPDATE mcp_connection_operations r SET proposal_digest=NULL,receipt=NULL,completed_at=NULL
  FROM expired e WHERE r.owner_id=e.owner_id AND r.operation_id=e.operation_id`;
}
