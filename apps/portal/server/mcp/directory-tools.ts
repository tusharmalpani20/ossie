import type { SQL } from "bun";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { effectiveMcpPolicy } from "./authority";
import { withMcpAuthority } from "./access-credentials";
import { mcpConnectionInfo, mcpListProjects } from "./project-directory";
import type { McpResourceRequest } from "./transport";

export function directoryToolBindings(db: SQL, cursorSecret: string) {
  const authorize = (principal: McpResourceRequest, tool: "get_connection_info" | "list_projects") =>
    withMcpAuthority(db, principal, async (_tx, authority) => {
      const policy = effectiveMcpPolicy(authority);
      return policy.tools.includes(tool) && policy.capabilities.includes("connection:read");
    }).catch(error => {
      if (error instanceof ApiError && error.status < 500) return false;
      throw error;
    });
  const asToolResult = (value: Record<string, unknown>) => ({
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
    structuredContent: value,
  });
  return [
    bindTool<McpResourceRequest, "get_connection_info">("get_connection_info", {
      authorize: principal => authorize(principal, "get_connection_info"),
      run: async (principal, input) => {
        const result = await withMcpAuthority(db, principal, (tx, authority) => mcpConnectionInfo(tx, authority, input.project_id));
        principal.guardOutput(async (tx, authority) => {
          await tx`SELECT id FROM organizations WHERE id=${authority.configured.organizationId} FOR UPDATE`;
          const current = await mcpConnectionInfo(tx, authority, input.project_id);
          if (JSON.stringify(current) !== JSON.stringify(result)) throw new ApiError(403, "This request is unavailable.");
        });
        return asToolResult(result);
      },
    }),
    bindTool<McpResourceRequest, "list_projects">("list_projects", {
      authorize: principal => authorize(principal, "list_projects"),
      run: async (principal, input) => {
        const result = await withMcpAuthority(db, principal, (tx, authority) => mcpListProjects(tx, authority, input, cursorSecret));
        principal.guardOutput(async (tx, authority) => {
          await tx`SELECT id FROM organizations WHERE id=${authority.configured.organizationId} FOR UPDATE`;
          const current = await mcpListProjects(tx, authority, input, cursorSecret);
          if (JSON.stringify(current) !== JSON.stringify(result)) throw new ApiError(403, "This request is unavailable.");
        });
        return asToolResult(result);
      },
    }),
  ];
}
