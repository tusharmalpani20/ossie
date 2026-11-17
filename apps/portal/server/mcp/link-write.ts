import type { SQL, TransactionSQL } from "bun";
import { isDeepStrictEqual } from "node:util";
import { toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { publicLinkPath, validateDemoLinkOperation, validateDocumentLinkOperation } from "@ossie/shared";
import { ApiError } from "../core";
import { changeDemoLinkForActor, readDemoLinkReceiptForActor } from "../demo-links";
import { changeDocumentLinkForActor, readDocumentLinkReceiptForActor } from "../document-links";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy } from "./authority";
import { lockMcpContent } from "./content-source";
import { commitMcpOperation, mcpProposalDigest } from "./operation-ledger";
import type { OperationReceiptGuard } from "./operation-status";
import type { McpResourceRequest } from "./transport";

type LinkTool = "create_link" | "revoke_link";
const unavailable = () => new ApiError(404, "This Link operation is unavailable.");
const invalid = () => new ApiError(422, "Submit an exact Link proposal with a valid Publication, slug, expiry or revision.");
function assertRequest(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, "The Link request was interrupted. Check its exact operation status.");
}

function receiptGuard(tool: LinkTool): OperationReceiptGuard {
  return async (tx, authority, result, policy) => {
    if (typeof result.operation_id !== "string" || !/^[0-9a-f-]{36}$/i.test(result.operation_id) ||
        typeof result.content_id !== "string" || !["document", "demo"].includes(String(result.kind))) throw unavailable();
    let receipt;
    try { receipt = result.kind === "document" ? validateDocumentLinkOperation(result.operation) : validateDemoLinkOperation(result.operation); }
    catch { throw unavailable(); }
    const action = tool === "create_link" ? "create" : "revoke", link = receipt.link;
    if (receipt.operationId !== result.operation_id.toLowerCase() || receipt.action !== action || link.contentId !== result.content_id ||
        link.projectId !== result.project_id || link.id !== result.link_id || link.publicationId !== result.publication_id || link.kind !== result.kind) throw unavailable();
    const proposal = tool === "create_link" ? {
      operation_id: result.operation_id, content_id: link.contentId, publication_id: link.publicationId,
      name: link.name, slug: link.slug, ...(link.expiresAt === null ? {} : { expires_at: link.expiresAt }),
    } : { operation_id: result.operation_id, content_id: link.contentId, link_id: link.id, revision: link.revision - 1 };
    if (mcpProposalDigest({ tool, arguments: proposal }) !== result.proposal_digest ||
        result.public_url !== new URL(publicLinkPath(link.path), authority.resource).href) throw unavailable();
    const restricted = { ...authority, configured: policy, issued: policy, remaining: policy };
    const content = await lockMcpContent(tx, restricted, tool, link.contentId, ["links:write"]);
    if (content.kind !== link.kind || content.projectId !== link.projectId) throw unavailable();
    // The immutable native receipt verifies its audit, exact Publication and
    // retained Link identity. Do not take a native advisory lock after Project locks.
    const native = content.kind === "document"
      ? await readDocumentLinkReceiptForActor(tx, authority.userId, content, result.operation_id, action)
      : await readDemoLinkReceiptForActor(tx, authority.userId, content, result.operation_id, action);
    if (!native || !isDeepStrictEqual(native, receipt)) throw unavailable();
    await authority.assertCurrent(tx);
    return result;
  };
}

export const linkReceiptGuards = {
  create_link: receiptGuard("create_link"), revoke_link: receiptGuard("revoke_link"),
} satisfies Record<LinkTool, OperationReceiptGuard>;

/** Native Link writes do not touch the Draft or require a collaboration room/browser review. */
export async function mcpChangeLink(
  db: SQL, credential: Parameters<typeof withMcpAuthority>[1], tool: LinkTool, value: ToolInput<LinkTool>, signal: AbortSignal,
) {
  const parsed = tool === "create_link" ? toolInputs.create_link.safeParse(value) : toolInputs.revoke_link.safeParse(value);
  if (!parsed.success) throw invalid();
  const input = parsed.data;
  assertRequest(signal);
  return withMcpAuthority(db, credential, async (tx, authority) => {
    const identity = { operationId: input.operation_id, tool,
      proposalDigest: mcpProposalDigest({ tool, arguments: input }), target: { content_id: input.content_id } };
    return commitMcpOperation(tx, authority, identity, async () => {
      const [target] = await tx`SELECT kind FROM contents WHERE id=${input.content_id}
        AND organization_id=${authority.configured.organizationId}`;
      if (!target || !["document", "demo"].includes(target.kind)) throw unavailable();
      const [user] = await tx`SELECT name FROM users WHERE id=${authority.userId}`;
      if (!user) throw unavailable();
      const actor = { userId: authority.userId, name: user.name as string, async assertCurrent(current: TransactionSQL) {
        await authority.assertCurrent(current); assertRequest(signal);
      } };
      const authorize = async (current: TransactionSQL, id: string) => {
        const content = await lockMcpContent(current, authority, tool, id, ["links:write"]);
        if (content.kind !== target.kind) throw unavailable();
        const [path] = await current`SELECT o.slug AS "organizationSlug",p.slug AS "projectSlug"
          FROM projects p JOIN organizations o ON o.id=p.organization_id
          WHERE p.id=${content.projectId} AND o.id=${content.organizationId}`;
        if (!path) throw unavailable();
        return { ...content, organizationSlug: path.organizationSlug as string, projectSlug: path.projectSlug as string, canManage: true };
      };
      const action = tool === "create_link" ? "create" : "revoke";
      const proposal = "publication_id" in input
        ? { publicationId: input.publication_id, name: input.name, slug: input.slug, expiresAt: input.expires_at ?? null }
        : { linkId: input.link_id, revision: input.revision };
      const { operation } = target.kind === "document"
        ? await changeDocumentLinkForActor(tx, actor, input.content_id, input.operation_id, action, proposal, authorize, signal)
        : await changeDemoLinkForActor(tx, actor, input.content_id, input.operation_id, action, proposal, authorize, signal);
      const link = operation.link;
      return { state: "committed", result: {
        operation_id: input.operation_id, proposal_digest: identity.proposalDigest, content_id: link.contentId,
        project_id: link.projectId, kind: link.kind, link_id: link.id, publication_id: link.publicationId,
        public_url: new URL(publicLinkPath(link.path), authority.resource).href, operation,
      } };
    }, (result, policy) => linkReceiptGuards[tool](tx, authority, result, policy));
  });
}

export function linkWriteBindings(db: SQL) {
  function binding<Id extends LinkTool>(tool: Id) {
    return bindTool<McpResourceRequest, Id>(tool, {
      annotations: { destructiveHint: tool === "revoke_link", idempotentHint: true, openWorldHint: true },
      async authorize(request, input) {
        try {
          await withMcpAuthority(db, request, (tx, authority) => lockMcpContent(tx, authority, tool, input.content_id, ["links:write"]));
          return true;
        } catch (error) { if (error instanceof ApiError && error.status < 500) return false; throw error; }
      },
      async run(request, input, { signal }) {
        try {
          const outcome = await mcpChangeLink(db, request, tool, input, signal);
          if (outcome.result) request.guardOutput((tx, authority) =>
            linkReceiptGuards[tool](tx, authority, outcome.result!, effectiveMcpPolicy(authority)).then(() => {}));
          return { content: [{ type: "text", text: JSON.stringify(outcome) }], structuredContent: outcome };
        } catch (error) {
          const message = error instanceof ApiError && error.status < 500 ? error.message : "Link changes are temporarily unavailable. Check the exact operation status.";
          return { isError: true, content: [{ type: "text", text: message }] };
        }
      },
    });
  }
  return [binding("create_link"), binding("revoke_link")];
}
