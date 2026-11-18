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

export function operationStatusIdentity(input: StatusInput): OperationIdentity {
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

export function operationStatusBinding(db: SQL, receipts: OperationReceiptGuards) {
  const unavailable = () => new ApiError(404, "This operation is unavailable.");
  async function read(request: McpResourceRequest, identity: OperationIdentity) {
    const guard = receipts[identity.tool];
    if (!guard) throw unavailable();
    return withMcpAuthority(db, request, (tx, principal) => readStatus(tx, principal, identity, guard, request.hasOtherAdmissions));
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
      const identity = operationStatusIdentity(input);
      try {
        const result = await read(request, identity);
        const guard = receipts[identity.tool];
        if ("result" in result && result.result && guard) {
          request.guardOutput(async (tx, authority) => {
            const current = await readStatus(tx, authority, identity, guard, request.hasOtherAdmissions);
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
