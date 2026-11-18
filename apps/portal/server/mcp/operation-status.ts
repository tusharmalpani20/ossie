import type { SQL, TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import type { ConnectionPolicy } from "@ossie/mcp/policy";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectAccess, mcpProjectCreationAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent } from "./content-source";
import { mcpProposalDigest, readMcpOperation, type OperationIdentity } from "./operation-ledger";
import type { McpResourceRequest } from "./transport";

type StatusInput = ToolInput<"get_operation_status">;
export type OperationReceiptGuard = (
  tx: TransactionSQL, authority: LockedMcpAuthority, result: Record<string, unknown>, policy: ConnectionPolicy,
) => Promise<Record<string, unknown>>;
export type OperationReceiptGuards = Partial<Record<OperationIdentity["tool"], OperationReceiptGuard>>;

export function operationStatusIdentity(input: Extract<StatusInput, { proposal: unknown } | { proposal_digest: string }>): OperationIdentity {
  if ("proposal_digest" in input) {
    const { tool, ...target } = input.target;
    return { tool, target, operationId: input.operation_id, proposalDigest: input.proposal_digest };
  }
  const proposal = input.proposal;
  const target: OperationIdentity["target"] = proposal.tool === "create_project" ? {}
    : (proposal.tool === "create_draft" || proposal.tool === "upload_screenshot") ? { project_id: proposal.arguments.project_id }
    : { content_id: "source" in proposal.arguments ? proposal.arguments.source.content_id : proposal.arguments.content_id };
  return {
    tool: proposal.tool, target, operationId: proposal.arguments.operation_id,
    proposalDigest: mcpProposalDigest(proposal),
  };
}

export function operationStatusBinding(db: SQL, receipts: OperationReceiptGuards,
  pendingUploadProject?: (authority: LockedMcpAuthority, operationId: string) => string | undefined,
) {
  const unavailable = () => new ApiError(404, "This operation is unavailable.");
  async function resolveStatus(tx: TransactionSQL, authority: LockedMcpAuthority, input: StatusInput, pending: () => boolean,
    protectUpload?: (projectId: string) => void,
  ) {
    if (!effectiveMcpPolicy(authority).tools.includes("get_operation_status")) throw unavailable();
    let identity: OperationIdentity;
    if ("proposal" in input || "proposal_digest" in input) identity = operationStatusIdentity(input);
    else {
      const [row] = await tx`SELECT state,tool,proposal_digest,target FROM mcp_operation_ledger
        WHERE actor_id=${authority.userId} AND operation_id=${input.operation_id}::uuid
          AND (state='gone' OR (connection_id=${authority.connectionId} AND authorization_kind=${authority.lineage.kind}))`;
      // Expiry keeps only the actor's used UUID, without a connection, target, or receipt.
      if (row?.state === "gone") return { state: "gone" } as const;
      if (!row?.tool || !row.proposal_digest || !row.target) {
        const projectId = pendingUploadProject?.(authority, input.operation_id);
        if (projectId) {
          await mcpProjectAccess(tx, authority, "upload_screenshot", projectId, []);
          protectUpload?.(projectId);
          return { state: "running" } as const;
        }
        return { state: pending() ? "running" : "absent" } as const;
      }
      // The stored identity still goes through exact lineage and current source checks.
      identity = { tool: row.tool, proposalDigest: row.proposal_digest, target: row.target, operationId: input.operation_id };
    }
    const guard = receipts[identity.tool];
    if (!guard) throw unavailable();
    return readStatus(tx, authority, identity, guard, pending);
  }
  async function readStatus(
    tx: TransactionSQL, authority: LockedMcpAuthority, identity: OperationIdentity, guard: OperationReceiptGuard, pending: () => boolean,
  ) {
    if (!effectiveMcpPolicy(authority).tools.includes("get_operation_status")) throw unavailable();
    if (identity.tool === "create_project") {
      await mcpProjectCreationAccess(tx, authority);
    } else if (identity.tool === "create_draft" || identity.tool === "upload_screenshot") {
      await mcpProjectAccess(tx, authority, identity.tool, identity.target.project_id, []);
    } else {
      await lockMcpContent(tx, authority, identity.tool, identity.target.content_id, []);
    }
    return readMcpOperation(tx, authority, identity, (result, policy) => guard(tx, authority, result, policy), pending);
  }
  return bindTool<McpResourceRequest, "get_operation_status">("get_operation_status", {
    async authorize(request) {
      return withMcpAuthority(db, request, async (_tx, authority) =>
        effectiveMcpPolicy(authority).tools.includes("get_operation_status"));
    },
    async run(request, input) {
      try {
        const result = await withMcpAuthority(db, request, (tx, authority) =>
          resolveStatus(tx, authority, input, request.hasOtherAdmissions, projectId =>
            request.guardOutput(async (current, principal) => {
              await mcpProjectAccess(current, principal, "upload_screenshot", projectId, []);
            })));
        if ("result" in result && result.result) {
          request.guardOutput(async (tx, authority) => {
            const current = await resolveStatus(tx, authority, input, request.hasOtherAdmissions);
            if (JSON.stringify(current) !== JSON.stringify(result)) throw unavailable();
          });
        }
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "Operation status is temporarily unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}
