import type { SQL, TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { toolPolicies } from "@ossie/mcp/policy";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { mcpAnalytics } from "./analytics";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { mcpListLinks } from "./link-directory";
import type { McpResourceRequest } from "./transport";

type DistributionRead = "list_links" | "get_analytics";

async function guardContent(
  tx: TransactionSQL, authority: LockedMcpAuthority, tool: DistributionRead,
  projectId: string, contentIds: readonly string[],
) {
  await mcpProjectAccess(tx, authority, tool, projectId, []);
  const distinct = [...new Set(contentIds)];
  if (!distinct.length) return;
  const current = await tx`SELECT id FROM contents WHERE project_id=${projectId} AND organization_id=${authority.configured.organizationId}
    AND deleted_at IS NULL AND id::text IN (SELECT jsonb_array_elements_text(${JSON.stringify(distinct)}::text::jsonb)) FOR UPDATE`;
  if (current.length !== distinct.length) throw new ApiError(403, "This request is unavailable.");
}

export function distributionToolBindings(db: SQL, cursorSecret: string) {
  function readBinding<Id extends DistributionRead, Result extends Record<string, unknown>>(
    id: Id,
    read: (tx: TransactionSQL, principal: LockedMcpAuthority, input: ToolInput<Id>, secret: string) => Promise<Result>,
    guard: (tx: TransactionSQL, authority: LockedMcpAuthority, result: Result) => Promise<void>,
  ) {
    return bindTool<McpResourceRequest, Id>(id, {
      async authorize(principal) {
        try {
          return await withMcpAuthority(db, principal, async (_tx, authority) => {
            const policy = effectiveMcpPolicy(authority);
            return policy.tools.includes(id) && toolPolicies[id].require.every(scope => policy.capabilities.includes(scope));
          });
        } catch (error) {
          if (error instanceof ApiError && error.status < 500) return false;
          throw error;
        }
      },
      async run(principal, input) {
        try {
          const result = await withMcpAuthority(db, principal, (tx, authority) => read(tx, authority, input, cursorSecret));
          principal.guardOutput((tx, authority) => guard(tx, authority, result));
          return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
        } catch (error) {
          const message = error instanceof ApiError && error.status < 500
            ? error.message : "The requested report is temporarily unavailable.";
          return { isError: true, content: [{ type: "text", text: message }] };
        }
      },
    });
  }
  return [
    readBinding("list_links", mcpListLinks, async (tx, authority, result) => {
      const projects = new Map<string, string[]>();
      for (const link of result.links) {
        const ids = projects.get(link.projectId) ?? [];
        ids.push(link.contentId);
        projects.set(link.projectId, ids);
      }
      for (const [projectId, contentIds] of projects) {
        await guardContent(tx, authority, "list_links", projectId, contentIds);
      }
    }),
    readBinding("get_analytics", mcpAnalytics, async (tx, authority, result) => {
      await guardContent(tx, authority, "get_analytics", result.projectId,
        "links" in result ? result.links.map(link => link.contentId) : [result.contentId]);
    }),
  ];
}
