import type { SQL, TransactionSQL } from "bun";
import { createHash } from "node:crypto";
import { connectionPolicy } from "@ossie/mcp/contracts";
import { narrowConnectionPolicy, type ConnectionPolicy, type ToolId } from "@ossie/mcp/policy";
import { ApiError } from "../core";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";

type WriteTool = Extract<ToolId, "upload_screenshot" | "create_project" | "create_draft" | "update_document_block" | "update_demo_screen" |
  "edit_draft_structure" | "edit_draft_screenshot" | "redact_screenshot" | "publish_content" | "create_link" | "revoke_link" | "export_document">;
export type OperationIdentity = {
  operationId: string;
  tool: WriteTool;
  proposalDigest: string;
  target: Record<string, string>;
};
type Terminal = {
  state: "committed" | "no-op" | "failed";
  result: Record<string, unknown>;
  resolvedContext?: Record<string, unknown>;
};
type AuthorizeResult = (row: Record<string, unknown>, policy: ConnectionPolicy) => Promise<Record<string, unknown>>;
type StoredOperation = {
  connection_id: string | null;
  authorization_id: string | null;
  authorization_kind: "oauth" | "pat" | null;
  tool: WriteTool | null;
  proposal_digest: string | null;
  target: Record<string, string> | null;
  state: "running" | "committed" | "no-op" | "failed" | "gone";
  result: Record<string, unknown> | null;
  current: boolean | null;
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    return "{" + entries.map(([key, item]) => JSON.stringify(key) + ":" + canonical(item)).join(",") + "}";
  }
  const literal = JSON.stringify(value);
  if (literal === undefined) throw new Error("An MCP operation must contain JSON values only.");
  return literal;
}

/** Hash only strictly validated proposal fields, not server-resolved rendering parameters. */
export function mcpProposalDigest(proposal: object) {
  return createHash("sha256").update(canonical(proposal)).digest("hex");
}

async function readLocked(tx: TransactionSQL, principal: LockedMcpAuthority, operationId: string) {
  const [row] = await tx`SELECT connection_id::text,authorization_id::text,authorization_kind,tool,proposal_digest,
    target,state,result,completed_at>clock_timestamp()-interval '30 days' AS current
    FROM mcp_operation_ledger WHERE actor_id=${principal.userId} AND operation_id=${operationId}::uuid FOR UPDATE`;
  return row as StoredOperation | undefined;
}

async function exactRecovery(
  tx: TransactionSQL,
  principal: LockedMcpAuthority,
  identity: OperationIdentity,
  row: StoredOperation,
  authorizeResult: AuthorizeResult,
) {
  if (row.state === "gone" || (row.state !== "running" && !row.current)) return { state: "gone" } as const;
  const unavailable = () => new ApiError(404, "This operation is unavailable.");
  if (row.connection_id !== principal.connectionId || row.authorization_kind !== principal.lineage.kind) throw unavailable();
  if (row.authorization_id !== principal.lineage.authorizationId) {
    const [lineage] = await tx`WITH RECURSIVE predecessors AS (
      SELECT id,replaces_id FROM mcp_authorizations WHERE id=${principal.lineage.authorizationId}
      UNION ALL SELECT a.id,a.replaces_id FROM mcp_authorizations a JOIN predecessors p ON a.id=p.replaces_id
      WHERE a.connection_id=${principal.connectionId} AND a.owner_id=${principal.userId} AND a.kind=${principal.lineage.kind}
    ) SELECT id FROM predecessors WHERE id=${row.authorization_id} LIMIT 1`;
    if (!lineage) throw unavailable();
  }
  if (row.tool !== identity.tool || row.proposal_digest !== identity.proposalDigest || canonical(row.target) !== canonical(identity.target)) {
    throw new ApiError(409, "This operation ID belongs to a different proposal.");
  }
  if (row.state === "running") return { state: "running" } as const;
  await principal.assertCurrent(tx);
  if (!row.result) throw new Error("Invalid MCP terminal receipt.");
  // The domain service must recheck current source access before returning
  // any private fields. A stored result is never an authorization proof.
  const [original] = await tx`SELECT COALESCE(portal_approved_policy,issued_policy) AS approved_policy,remaining_policy FROM mcp_authorizations
    WHERE id=${row.authorization_id} AND connection_id=${principal.connectionId} AND owner_id=${principal.userId}`;
  if (!original) throw unavailable();
  const originalPolicy = narrowConnectionPolicy(
    connectionPolicy.parse(original.approved_policy), connectionPolicy.parse(original.remaining_policy),
  );
  const resultPolicy = narrowConnectionPolicy(originalPolicy, effectiveMcpPolicy(principal));
  const visible = await authorizeResult(row.result, resultPolicy);
  await principal.assertCurrent(tx);
  return { state: row.state, result: visible } as const;
}

export async function readMcpOperation(
  tx: TransactionSQL, principal: LockedMcpAuthority, identity: OperationIdentity,
  authorizeResult: AuthorizeResult,
  hasAdmittedRequest: () => boolean,
) {
  await principal.assertCurrent(tx);
  const row = await readLocked(tx, principal, identity.operationId);
  if (row) return exactRecovery(tx, principal, identity, row, authorizeResult);
  return { state: hasAdmittedRequest() ? "running" : "absent" } as const;
}

/**
 * Run a native command inside the caller's locked authority transaction.
 * Its domain effect and receipt must use this same SQL transaction.
 */
export async function commitMcpOperation(
  tx: TransactionSQL, principal: LockedMcpAuthority, identity: OperationIdentity,
  run: () => Promise<Terminal>,
  authorizeResult: AuthorizeResult,
) {
  await principal.assertCurrent(tx);
  const existing = await readLocked(tx, principal, identity.operationId);
  if (existing) return exactRecovery(tx, principal, identity, existing, authorizeResult);
  await tx`INSERT INTO mcp_operation_ledger
    (actor_id,operation_id,connection_id,authorization_id,authorization_kind,tool,proposal_digest,target,state)
    VALUES (${principal.userId},${identity.operationId}::uuid,${principal.connectionId},${principal.lineage.authorizationId},
      ${principal.lineage.kind},${identity.tool},${identity.proposalDigest},${canonical(identity.target)}::text::jsonb,'running')`;

  const receipt = await run();
  await principal.assertCurrent(tx);
  await tx`UPDATE mcp_operation_ledger SET state=${receipt.state},result=${canonical(receipt.result)}::text::jsonb,
    resolved_context=${receipt.resolvedContext ? canonical(receipt.resolvedContext) : null}::text::jsonb,completed_at=clock_timestamp()
    WHERE actor_id=${principal.userId} AND operation_id=${identity.operationId}::uuid`;
  return { state: receipt.state, result: await authorizeResult(receipt.result, effectiveMcpPolicy(principal)) };
}

export async function pruneMcpOperationReceipts(db: SQL) {
  await db`WITH expired AS (
    SELECT actor_id,operation_id FROM mcp_operation_ledger
    WHERE completed_at<=clock_timestamp()-interval '30 days'
    ORDER BY completed_at LIMIT 100 FOR UPDATE SKIP LOCKED
  )
  UPDATE mcp_operation_ledger r SET connection_id=NULL,authorization_id=NULL,authorization_kind=NULL,
    tool=NULL,proposal_digest=NULL,target=NULL,resolved_context=NULL,result=NULL,completed_at=NULL,state='gone'
  FROM expired e WHERE r.actor_id=e.actor_id AND r.operation_id=e.operation_id`;
}
