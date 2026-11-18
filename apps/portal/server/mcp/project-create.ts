import type { SQL } from "bun";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { insertProjectForActor, projectAccessForActor } from "../projects";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectCreationAccess } from "./authority";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

export const createProjectReceiptGuard: OperationReceiptGuard = async (tx, authority, result, policy) => {
  await mcpProjectCreationAccess(tx, authority, policy);
  if (typeof result.project_id !== "string" || result.organization_id !== policy.organizationId) {
    throw new ApiError(404, "This Project is unavailable.");
  }
  await projectAccessForActor(tx, authority, result.project_id, { organizationId: policy.organizationId });
  return result;
};

export function projectCreationBinding(db: SQL) {
  return bindTool<McpResourceRequest, "create_project">("create_project", {
    annotations: { idempotentHint: true },
    async authorize(request) {
      await withMcpAuthority(db, request, (tx, authority) => mcpProjectCreationAccess(tx, authority));
      return true;
    },
    async run(request, input, { signal }) {
      try {
        const outcome = await withMcpAuthority(db, request, async (tx, authority) => {
          signal.throwIfAborted();
          await mcpProjectCreationAccess(tx, authority);
          const organizationId = authority.configured.organizationId;
          const identity = { tool: "create_project" as const, target: {}, operationId: input.operation_id,
            proposalDigest: mcpProposalDigest({ tool: "create_project", arguments: input }) };
          const result = await commitMcpOperation(tx, authority, identity, async () => {
            const project = await insertProjectForActor(tx, authority.userId, organizationId, {
              name: input.name.trim(), slug: input.slug, description: input.description ?? "",
            });
            const projectId = String(project.id);
            return { state: "committed", result: {
              operation_id: input.operation_id, proposal_digest: identity.proposalDigest,
              organization_id: organizationId, project_id: projectId,
              name: project.name, slug: project.slug, description: project.description,
              project_url: new URL(`/projects/${projectId}`, request.origin).href,
            } };
          }, (result, policy) => createProjectReceiptGuard(tx, authority, result, policy));
          signal.throwIfAborted();
          return result;
        });
        const result = "result" in outcome ? outcome.result : undefined;
        if (result) request.guardOutput(async (tx, authority) => {
          await createProjectReceiptGuard(tx, authority, result, effectiveMcpPolicy(authority));
        });
        return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "Project creation is temporarily unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}
