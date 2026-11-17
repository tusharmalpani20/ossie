import { createHmac, timingSafeEqual } from "node:crypto";
import type { TransactionSQL } from "bun";
import type { ToolInput } from "@ossie/mcp/contracts";
import { ApiError } from "../core";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { mcpSourceLocator, readMcpContentSource, sourceFromMcpLocator, type McpContentSnapshot } from "./content-source";
import { mcpEditGuard } from "./edit-guards";
import { lockMcpImageClaim } from "./media-claim";
import { mcpReadableContent } from "./readable-content";

const pageBytes = 32 * 1024;
const markdownUnits = 4096;
const maxNodes = 24;

function cursorSignature(secret: string, scope: string, position: string) {
  return createHmac("sha256", secret).update(JSON.stringify([scope, position])).digest();
}

function readCursor(cursor: string, scope: string, secret: string) {
  const match = /^(\d{1,7})\.(\d{1,7})\.([A-Za-z0-9_-]{43})$/.exec(cursor);
  const invalid = () => new ApiError(422, "This content continuation is unavailable.");
  if (!match) throw invalid();
  const found = Buffer.from(match[3], "base64url");
  const expected = cursorSignature(secret, scope, `${match[1]}.${match[2]}`);
  if (found.byteLength !== expected.byteLength || !timingSafeEqual(found, expected)) throw invalid();
  return { index: Number(match[1]), offset: Number(match[2]) };
}

export function mcpReadablePage(
  snapshot: McpContentSnapshot, authority: LockedMcpAuthority,
  input: { nodeId?: string; cursor?: string }, cursorSecret: string,
) {
  const { nodes, ...metadata } = mcpReadableContent(snapshot.draft);
  const { nodeId, cursor } = input;
  const subtree = new Set(nodeId ? [nodeId] : []);
  if (nodeId && !nodes.some(node => node.id === nodeId)) throw new ApiError(404, "This content node is unavailable.");
  const visible = nodeId ? nodes.filter(node => {
    if (node.parentId && subtree.has(node.parentId)) subtree.add(node.id);
    return subtree.has(node.id);
  }) : nodes;
  const id = mcpSourceLocator(snapshot.source);
  const policy = effectiveMcpPolicy(authority);
  const scope = JSON.stringify([
    authority.userId, authority.connectionId, authority.lineage.authorizationId, id, snapshot.fence, nodeId ?? null,
    policy,
  ]);
  let { index, offset } = cursor ? readCursor(cursor, scope, cursorSecret) : { index: 0, offset: 0 };
  type ViewNode = (typeof visible)[number] & {
    markdownOffset?: number; markdownContinues?: boolean; edit_guard?: ReturnType<typeof mcpEditGuard>;
  };
  const page: ViewNode[] = [];
  const header = { id, ...metadata, projectId: snapshot.content.projectId, source: snapshot.source, version: snapshot.fence, savedAt: snapshot.savedAt };
  let bytes = Buffer.byteLength(JSON.stringify({ ...header, nodes: [], nextCursor: "0".repeat(60) }));
  // Media locators added below can repeat the exact source fence per image.
  const mayReuse = policy.capabilities.includes("media:reuse");
  const mediaBytes = mayReuse ? Buffer.byteLength(JSON.stringify(snapshot.source)) + 80 : 0;
  while (index < visible.length && page.length < maxNodes) {
    const node = visible[index];
    const markdown = node.markdown;
    let end = Math.min(offset + markdownUnits, markdown?.length ?? 0);
    if (markdown && end < markdown.length && /[\uD800-\uDBFF]/u.test(markdown.charAt(end - 1)) &&
      /[\uDC00-\uDFFF]/u.test(markdown.charAt(end))) end--;
    const partial = markdown !== undefined && (offset > 0 || end < markdown.length);
    const excerpt = partial
      ? { ...node, markdown: markdown.slice(offset, end), markdownOffset: offset, markdownContinues: end < markdown.length }
      : node;
    const guard = offset === 0 ? mcpEditGuard(snapshot, policy, node.id) : undefined;
    const view = guard ? { ...excerpt, edit_guard: guard } : excerpt;
    const size = Buffer.byteLength(JSON.stringify(view)) + 1 + (node.hasImage ? mediaBytes : 0);
    if (bytes + size > pageBytes) {
      if (!page.length) throw new ApiError(503, "This content node exceeds the response size limit.");
      break;
    }
    page.push(view);
    bytes += size;
    if (markdown && end < markdown.length) offset = end;
    else { index++; offset = 0; }
  }
  const position = `${index}.${offset}`;
  const nextCursor = index < visible.length ? position + "." + cursorSignature(cursorSecret, scope, position).toString("base64url") : null;
  return { ...header, nodes: page, nextCursor };
}

export async function readMcpFetchedPage(
  tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<"fetch">, cursorSecret: string,
) {
  const source = "source" in input ? input.source : sourceFromMcpLocator(input.id);
  const snapshot = await readMcpContentSource(tx, authority, "fetch", source);
  const page = mcpReadablePage(snapshot, authority, { nodeId: input.node_id, cursor: input.cursor }, cursorSecret);
  if (!effectiveMcpPolicy(authority).capabilities.includes("media:reuse")) return page;
  const nodes = [];
  for (const node of page.nodes) {
    if (!node.hasImage || (node.kind !== "step" && node.kind !== "screen")) {
      nodes.push(node);
      continue;
    }
    try {
      await lockMcpImageClaim(tx, snapshot, node.id);
      nodes.push({ ...node, media_reuse: { source, node_id: node.id } });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      nodes.push(node);
    }
  }
  return { ...page, nodes };
}
