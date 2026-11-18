import type { SQL, TransactionSQL } from "bun";
import { sourceRef, type SourceRef, type ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent, readMcpContentSource } from "./content-source";
import { lockMcpImageClaim } from "./media-claim";
import { readMcpFetchedPage } from "./readable-page";
import { mcpListPublications, mcpSearchSources } from "./source-search";
import type { McpResourceRequest } from "./transport";

/** Resolves exact source locators to the portal's authenticated reader. */
export type PrivateCitation = (locator: { source: SourceRef; projectId: string; nodeId?: string }) => URL;
type SourceTool = "search" | "fetch" | "list_publications";
type Result = { body: Record<string, unknown>; guard: (tx: TransactionSQL, authority: LockedMcpAuthority) => Promise<void> };

export function mcpCitationUrl(citation: PrivateCitation, authority: LockedMcpAuthority, source: SourceRef, projectId: string, nodeId?: string) {
  const url = citation({ source, projectId, nodeId });
  if (url.origin !== new URL(authority.resource).origin || url.username || url.password) {
    throw new Error("Invalid private citation origin.");
  }
  return url.href;
}

export function sourceToolBindings(db: SQL, secret: string, citation: PrivateCitation) {
  function binding<Id extends SourceTool>(id: Id,
    read: (tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<Id>) => Promise<Result>) {
    return bindTool<McpResourceRequest, Id>(id, {
      async authorize(request) {
        return withMcpAuthority(db, request, async (_tx, authority) => effectiveMcpPolicy(authority).tools.includes(id));
      },
      async run(request, input) {
        try {
          const { body, guard } = await withMcpAuthority(db, request, (tx, authority) => read(tx, authority, input));
          request.guardOutput(guard);
          return { content: [{ type: "text", text: JSON.stringify(body) }], structuredContent: body };
        } catch (error) {
          const current = error instanceof ApiError && error.status === 409 && sourceRef.safeParse(error.data?.currentSource);
          const source = current && current.success ? current.data : undefined;
          if (source) request.guardOutput(async (tx, authority) => {
            await readMcpContentSource(tx, authority, id, source);
          });
          const failure = error instanceof ApiError && error.status < 500
            ? { error: error.message, ...(source && { currentSource: source }) }
            : { error: "This content source is temporarily unavailable." };
          return { isError: true, content: [{ type: "text", text: JSON.stringify(failure) }], structuredContent: failure };
        }
      },
    });
  }
  return [
    binding("search", async (tx, authority, input) => {
      const page = await mcpSearchSources(tx, authority, input, secret);
      const results = page.results.map(result => ({ ...result, url: mcpCitationUrl(citation, authority, result.source, result.project.id) }));
      return { body: { ...page, results }, async guard(current, grant) {
        for (const result of results) await readMcpContentSource(current, grant, "search", result.source);
      } };
    }),
    binding("fetch", async (tx, authority, input) => {
      const page = await readMcpFetchedPage(tx, authority, input, secret);
      const text = [page.title, page.summary, ...page.nodes.flatMap(node => [node.title, node.markdown, node.accessibilityText, node.tooltip, node.altText])]
        .filter(value => !!value).join("\n\n");
      return { body: { ...page, text, url: mcpCitationUrl(citation, authority, page.source, page.projectId, input.node_id) },
        async guard(current, grant) {
          const snapshot = await readMcpContentSource(current, grant, "fetch", page.source);
          for (const node of page.nodes) {
            if ("media_reuse" in node && node.media_reuse) await lockMcpImageClaim(current, snapshot, node.id);
          }
        } };
    }),
    binding("list_publications", async (tx, authority, input) => {
      const current = await lockMcpContent(tx, authority, "list_publications", input.content_id, ["content:read"]);
      const page = await mcpListPublications(tx, authority, input, secret);
      const publications = page.publications.map(version => ({ ...version, url: mcpCitationUrl(citation, authority, version.source, current.projectId) }));
      return { body: { ...page, publications }, async guard(gate, grant) {
        await lockMcpContent(gate, grant, "list_publications", input.content_id, ["content:read"]);
      } };
    }),
  ];
}
