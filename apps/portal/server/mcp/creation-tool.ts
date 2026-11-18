import type { SQL } from "bun";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import type { MediaStorage } from "../media-storage";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectAccess } from "./authority";
import { authorizeMcpDemoCreationResult, mcpCreateDemo } from "./demo-create";
import { authorizeMcpDocumentCreationResult, mcpCreateDocument } from "./document-create";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

export const createDraftReceiptGuard: OperationReceiptGuard = (tx, authority, result, policy) => {
  if (result.kind === "document") return authorizeMcpDocumentCreationResult(tx, authority, result, policy);
  if (result.kind === "demo") return authorizeMcpDemoCreationResult(tx, authority, result, policy);
  throw new ApiError(503, "This saved creation outcome is unavailable.");
};

export function draftCreationBinding(db: SQL, options: { origin: string; storage?: MediaStorage; secret?: string }) {
  return bindTool<McpResourceRequest, "create_draft">("create_draft", {
    async authorize(request, input) {
      try {
        await withMcpAuthority(db, request, (tx, authority) => mcpProjectAccess(tx, authority, "create_draft", input.project_id, ["draft:write"]));
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) return false;
        throw error;
      }
    },
    async run(request, input, { signal }) {
      try {
        const outcome = await withMcpAuthority(db, request, async (tx, authority) => {
          signal.throwIfAborted();
          const result = input.kind === "document" ? await mcpCreateDocument(tx, authority, input, options)
            : await mcpCreateDemo(tx, authority, input, options);
          signal.throwIfAborted();
          return result;
        });
        const saved = outcome.result;
        if (saved) request.guardOutput(async (tx, authority) => {
          await createDraftReceiptGuard(tx, authority, saved, effectiveMcpPolicy(authority));
        });
        return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "Draft creation is temporarily unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}
