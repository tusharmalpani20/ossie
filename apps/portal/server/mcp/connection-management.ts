import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { narrowConnectionPolicy, type ConnectionPolicy } from "@ossie/mcp/policy";
import { z } from "zod";
import { lockAccountPassword } from "../account-password";
import { ApiError, assertCurrentSession, audit, jsonBody, type Session } from "../core";
import { readPortalSession } from "../portal-session";
import { mcpConnectionResource } from "./access-credentials";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const operationId = z.uuid();
const name = z.string().trim().min(1).max(120).refine(value => !/[\u0000-\u001f\uD800-\uDFFF]/u.test(value));
const identity = { connectionId: id, revision: z.number().int().min(1).max(2_147_483_647) };
const proposal = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), name, agentLabel: name, policy: connectionPolicy }),
  z.strictObject({ action: z.literal("rename"), ...identity, name }),
  z.strictObject({ action: z.literal("set-policy"), ...identity, policy: connectionPolicy }),
  z.strictObject({ action: z.literal("revoke"), ...identity }),
]);
const command = z.strictObject({ operationId, proposal });
type Proposal = z.infer<typeof proposal>;
type ConnectionRow = {
  id: string; organization_id: string; name: string; agent_label: string;
  policy: unknown; revision: number; policy_version: number; revoked_at: Date | null;
};
export type ManagementReceipt = Record<string, unknown>;
const unavailable = () => new ApiError(404, "This Agent Connection is unavailable.");
const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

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
  if (policy.projects.mode === "all" || !policy.projects.projectIds.length) return;
  const available = await tx`SELECT p.id FROM projects p
    WHERE p.organization_id=${policy.organizationId} AND p.deleted_at IS NULL
      AND p.id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(policy.projects.projectIds)}::text::jsonb))
      AND (${membership.role}='admin' OR EXISTS(SELECT 1 FROM project_memberships pm
        WHERE pm.project_id=p.id AND pm.user_id=${actor.user_id}))
    ORDER BY p.id FOR UPDATE OF p`;
  if (available.length !== policy.projects.projectIds.length) throw unavailable();
}

export async function lockConnection(tx: TransactionSQL, actor: Session, connectionId: string) {
  const [connection] = await tx`SELECT id::text,organization_id::text,name,agent_label,policy,revision,policy_version,revoked_at
    FROM mcp_connections WHERE id=${connectionId} AND owner_id=${actor.user_id} FOR UPDATE`;
  if (!connection) throw unavailable();
  return connection as ConnectionRow;
}

async function applyProposal(tx: TransactionSQL, actor: Session, next: Proposal) {
  if (next.action === "create") {
    await assertPolicyTargets(tx, actor, next.policy);
    const [connection] = await tx`INSERT INTO mcp_connections(owner_id,organization_id,name,agent_label,policy)
      VALUES (${actor.user_id},${next.policy.organizationId},${next.name},${next.agentLabel},
        ${JSON.stringify(next.policy)}::text::jsonb) RETURNING id::text,revision`;
    return { connectionId: connection.id, action: next.action, revision: connection.revision };
  }
  const current = await lockConnection(tx, actor, next.connectionId);
  if (current.revoked_at) throw unavailable();
  if (current.revision !== next.revision) throw new ApiError(409, "Refresh the Agent Connection before changing it.");
  const revision = current.revision + 1;

  switch (next.action) {
    case "rename":
      await tx`UPDATE mcp_connections SET name=${next.name},revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      break;
    case "set-policy": {
      if (next.policy.organizationId !== current.organization_id) throw unavailable();
      await assertPolicyTargets(tx, actor, next.policy);
      const authorizations = await tx`SELECT id,remaining_policy FROM mcp_authorizations
        WHERE connection_id=${current.id} AND revoked_at IS NULL ORDER BY id FOR UPDATE`;
      for (const grant of authorizations) {
        const remaining = connectionPolicy.parse(grant.remaining_policy);
        const restricted = narrowConnectionPolicy(remaining, next.policy);
        await tx`UPDATE mcp_authorizations SET remaining_policy=${JSON.stringify(restricted)}::text::jsonb WHERE id=${grant.id}`;
      }
      await tx`UPDATE mcp_connections SET policy=${JSON.stringify(next.policy)}::text::jsonb,
        policy_version=policy_version+1,revision=${revision},updated_at=clock_timestamp() WHERE id=${current.id}`;
      break;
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

async function changeConnection(tx: TransactionSQL, actor: Session, input: z.infer<typeof command>) {
  const digest = createHash("sha256").update(JSON.stringify(input.proposal)).digest("hex");
  const existing = await readReceipt(tx, actor, input.operationId);
  if (existing.status === "gone") throw new ApiError(410, "This operation’s recovery period has ended.");
  if (existing.status === "committed") {
    if (existing.proposalDigest !== digest) throw new ApiError(409, "This operation ID belongs to another change.");
    return existing;
  }
  const receipt = await applyProposal(tx, actor, input.proposal);
  await tx`INSERT INTO mcp_connection_operations(owner_id,operation_id,proposal_digest,receipt,completed_at)
    VALUES (${actor.user_id},${input.operationId}::uuid,${digest},${JSON.stringify(receipt)}::text::jsonb,clock_timestamp())`;
  await audit(tx, actor.user_id, null, receipt.connectionId, `mcp.connection.${receipt.action}`, { revision: receipt.revision });
  return { status: "committed", proposalDigest: digest, receipt } as const;
}

type ListedConnection = ConnectionRow & { role: string | null; organization_name: string | null };

async function listConnections(tx: TransactionSQL, actor: Session, origin: string, cursor: string | null) {
  const rows = await tx`SELECT c.id::text,c.name,c.agent_label,c.organization_id::text,
    c.policy,c.revision,c.policy_version,c.revoked_at,om.role,o.name AS organization_name
    FROM mcp_connections c
    LEFT JOIN organization_memberships om ON om.organization_id=c.organization_id AND om.user_id=c.owner_id
    LEFT JOIN organizations o ON o.id=om.organization_id
    WHERE c.owner_id=${actor.user_id} AND (${cursor}::ulid IS NULL OR c.id<${cursor}::ulid)
    ORDER BY c.id DESC LIMIT 101` as ListedConnection[];
  return {
    connections: rows.slice(0, 100).map(row => ({
      id: row.id, name: row.name, agentLabel: row.agent_label, revision: row.revision,
      policyVersion: row.policy_version, revoked: row.revoked_at !== null,
      organization: row.role ? { id: row.organization_id, name: row.organization_name } : null,
      endpoint: mcpConnectionResource(origin, row.id),
    })),
    nextCursor: rows.length > 100 ? rows[99].id : null,
  };
}

async function connectionDetail(tx: TransactionSQL, actor: Session, origin: string, connectionId: string) {
  const connection = await lockConnection(tx, actor, connectionId);
  const [organization] = await tx`SELECT o.id::text,o.name,om.role FROM organizations o
    JOIN organization_memberships om ON om.organization_id=o.id AND om.user_id=${actor.user_id}
    WHERE o.id=${connection.organization_id}`;
  let policy: ConnectionPolicy | null = null;
  if (organization) {
    policy = connectionPolicy.parse(connection.policy);
    if (policy.projects.mode === "selected") {
      const accessible = await tx`SELECT p.id::text FROM projects p WHERE p.organization_id=${connection.organization_id}
        AND p.deleted_at IS NULL AND p.id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(policy.projects.projectIds)}::text::jsonb))
        AND (${organization.role}='admin' OR EXISTS(SELECT 1 FROM project_memberships pm
          WHERE pm.project_id=p.id AND pm.user_id=${actor.user_id}))`;
      policy = { ...policy, projects: { mode: "selected", projectIds: accessible.map((row: { id: string }) => row.id) } };
    }
  }
  return {
    id: connection.id, name: connection.name, agentLabel: connection.agent_label,
    organization: organization ? { id: organization.id, name: organization.name } : null,
    policy, revision: connection.revision, policyVersion: connection.policy_version,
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
    if (path !== "/api/account/agent-connections" && !operation && !detail) return null;
    const actor = await readPortalSession(db, request);
    if (!actor) throw new ApiError(401, "Sign in to continue.");

    if (request.method === "GET") {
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
      if (cursor !== null && !id.safeParse(cursor).success) throw new ApiError(422, "The Agent Connections page is invalid.");
      return respond(await withPortalAuthority(db, actor, tx => listConnections(tx, actor, origin, cursor)));
    }
    if (request.method !== "POST" || operation || detail) throw new ApiError(405, "This request method is unavailable.");
    return admission.run(actor.user_id, async () => {
      const parsed = command.safeParse(await jsonBody(request, origin));
      if (!parsed.success) throw new ApiError(422, "Check the Agent Connection settings and try again.");
      return respond(await withPortalAuthority(db, actor, tx => changeConnection(tx, actor, parsed.data)));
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
