import type { SQL } from "bun";
import type { Pool } from "pg";
import type { ToolBinding } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { privateArtifactDownloads, privateExportDownloadRoot } from "./artifact-download";
import { createMcpConnectionManagement, createMcpManagementAdmission } from "./connection-management";
import { mcpDiscovery } from "./discovery";
import type { McpExportStorage } from "./export-run";
import { privateExportResources } from "./export-tools";
import { createMcpOAuthRoutes } from "./oauth-routes";
import { createMcpPersonalTokens } from "./personal-tokens";
import { privateCitationReadPath, readPrivateCitation } from "./private-citations";
import { createMcpSignOutEverywhere, signOutEverywherePath } from "./sign-out-everywhere";
import { createMcpResourceTransport, type McpResourceRequest } from "./transport";

const accountRoot = "/api/account/agent-connections";
const noStore = { "Cache-Control": "no-store" };

/** Compose the routes for an instance whose MCP and provider tables have been migrated. */
export function createMcpHttpRoutes(
  db: SQL, providerDb: Pool, origin: string, secret: string,
  bindings: readonly ToolBinding<McpResourceRequest>[],
  fetchClientMetadataResource?: Parameters<typeof createMcpOAuthRoutes>[4],
  exportStorage?: McpExportStorage,
  binaryUpload?: (request: Request) => Promise<Response | null>,
) {
  const admission = createMcpManagementAdmission();
  const oauth = createMcpOAuthRoutes(db, providerDb, origin, secret, fetchClientMetadataResource);
  const manage = createMcpConnectionManagement(db, origin, admission);
  const personalTokens = createMcpPersonalTokens(db, origin, admission);
  const signOutEverywhere = createMcpSignOutEverywhere(db, origin, admission);
  const downloads = exportStorage ? privateArtifactDownloads(db, origin, exportStorage) : null;
  const transport = createMcpResourceTransport(db, origin, bindings, exportStorage && privateExportResources(db, exportStorage));

  return {
    async fetch(request: Request): Promise<Response | null> {
      const { pathname } = new URL(request.url);
      const reserved = pathname === signOutEverywherePath || pathname === privateCitationReadPath ||
        pathname === accountRoot || pathname.startsWith(accountRoot + "/") ||
        pathname.startsWith(privateExportDownloadRoot) ||
        pathname === "/mcp" || pathname.startsWith("/mcp/") ||
        pathname.startsWith("/.well-known/oauth-protected-resource/mcp/") ||
        pathname === "/.well-known/oauth-authorization-server/mcp/oauth";
      if (!reserved) return null;
      try {
        if (pathname === privateCitationReadPath) return await readPrivateCitation(db, request, origin);
        return mcpDiscovery(request, origin) ??
          await binaryUpload?.(request) ??
          await transport.fetch(request) ??
          await oauth(request) ??
          await downloads?.(request) ??
          await personalTokens(request) ??
          await signOutEverywhere(request) ??
          await manage(request) ??
          new Response(null, { status: 404, headers: noStore });
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) {
          return Response.json({ error: error.message, ...error.data }, { status: error.status, headers: noStore });
        }
        return Response.json({ error: "Agent Connections are temporarily unavailable." }, { status: 503, headers: noStore });
      }
    },
    close: () => transport.close(),
  };
}
