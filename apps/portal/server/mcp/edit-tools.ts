import type { SQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy } from "./authority";
import { lockMcpContent } from "./content-source";
import { authorizeMcpDemoEditResult, mcpUpdateDemoScreen } from "./demo-edit";
import { authorizeMcpDocumentEditResult, mcpUpdateDocumentBlock } from "./document-edit";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

type Edit = "update_document_block" | "update_demo_screen";
type Rooms = Parameters<typeof mcpUpdateDocumentBlock>[1];

export function draftEditBindings(db: SQL, rooms: Rooms) {
  function binding<Id extends Edit>(
    id: Id, kind: "document" | "demo",
    edit: (db: SQL, rooms: Rooms, request: McpResourceRequest, input: ToolInput<Id>, signal: AbortSignal) => Promise<{
      state: string; result?: Record<string, unknown>;
    }>,
    guard: OperationReceiptGuard,
  ) {
    return bindTool<McpResourceRequest, Id>(id, {
      annotations: { destructiveHint: id === "update_demo_screen", idempotentHint: true },
      async authorize(request, input) {
        try {
          const content = await withMcpAuthority(db, request, (tx, authority) =>
            lockMcpContent(tx, authority, id, input.content_id, ["draft:write"]));
          return content.kind === kind;
        } catch (error) {
          if (error instanceof ApiError && error.status < 500) return false;
          throw error;
        }
      },
      async run(request, input, { signal }) {
        try {
          const { state, result } = await edit(db, rooms, request, input, signal);
          const outcome = { state, ...(result && { result }) };
          if (result) request.guardOutput(async (tx, authority) => {
            await guard(tx, authority, result, effectiveMcpPolicy(authority));
          });
          return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
        } catch (error) {
          const message = error instanceof ApiError && error.status < 500 ? error.message : "This Draft edit is temporarily unavailable.";
          const failure = { error: message, code: error instanceof ApiError && error.status === 409 ? "stale_edit" : "edit_unavailable",
            ...(error instanceof ApiError && error.status === 409 && {
              next: { tool: "fetch", arguments: { content_id: input.content_id, version: "current_draft" } },
            }) };
          return { isError: true, content: [{ type: "text", text: JSON.stringify(failure) }], structuredContent: failure };
        }
      },
    });
  }
  return [
    binding("update_document_block", "document", mcpUpdateDocumentBlock, authorizeMcpDocumentEditResult),
    binding("update_demo_screen", "demo", mcpUpdateDemoScreen, authorizeMcpDemoEditResult),
  ];
}
