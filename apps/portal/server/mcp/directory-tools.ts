import type { SQL } from "bun";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { effectiveMcpPolicy } from "./authority";
import { withMcpAuthority } from "./access-credentials";
import { mcpConnectionInfo, mcpListProjects } from "./project-directory";

export type McpResourceRequest = Parameters<typeof withMcpAuthority>[1];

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
      run: async principal => asToolResult(await withMcpAuthority(db, principal, mcpConnectionInfo)),
    }),
    bindTool<McpResourceRequest, "list_projects">("list_projects", {
      authorize: principal => authorize(principal, "list_projects"),
      run: async (principal, input) => asToolResult(await withMcpAuthority(db, principal,
        (tx, authority) => mcpListProjects(tx, authority, input, cursorSecret))),
    }),
  ];
}
