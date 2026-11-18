import { createHmac, timingSafeEqual } from "node:crypto";
import type { TransactionSQL } from "bun";
import type { SourceRef, ToolInput } from "@ossie/mcp/contracts";
import { ApiError } from "../core";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent, readLockedMcpDraft, mcpSourceLocator, readMcpContentSource, sourceFromMcpLocator, type McpContentSnapshot } from "./content-source";
import { mcpEditGuard, mcpScreenshotWriteArgs } from "./edit-guards";
import { lockMcpImageClaim, lockMcpRenderableImageClaim } from "./media-claim";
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
  input: { nodeId?: string; cursor?: string; layout?: boolean }, cursorSecret: string,
) {
  const { nodes, ...metadata } = mcpReadableContent(snapshot.draft, input.layout);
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
    policy, !!input.layout,
  ]);
  let { index, offset } = cursor ? readCursor(cursor, scope, cursorSecret) : { index: 0, offset: 0 };
  type ViewNode = (typeof visible)[number] & {
    markdownOffset?: number; markdownContinues?: boolean; edit_guard?: ReturnType<typeof mcpEditGuard>;
    screenshot_write_args?: ReturnType<typeof mcpScreenshotWriteArgs>;
  };
  const page: ViewNode[] = [];
  const header = { id, ...metadata, ...(metadata.cover && { cover: { ...metadata.cover, node_id: snapshot.content.id } }), projectId: snapshot.content.projectId, source: snapshot.source, version: snapshot.fence, savedAt: snapshot.savedAt };
  let bytes = Buffer.byteLength(JSON.stringify({ ...header, nodes: [], nextCursor: "0".repeat(60) }));
  if (header.cover) bytes += 180;
  // Media locators added below can repeat the exact source fence per image.
  const mayReuse = policy.capabilities.includes("media:reuse");
  const mediaBytes = (mayReuse ? Buffer.byteLength(JSON.stringify(snapshot.source)) + 80 : 0) + (input.layout ? 180 : 0);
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
    const screenshotArgs = offset === 0 ? mcpScreenshotWriteArgs(snapshot, policy, node.id) : undefined;
    const view = { ...excerpt, ...(guard && { edit_guard: guard }), ...(screenshotArgs && { screenshot_write_args: screenshotArgs }) };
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
  const snapshot = await fetchSnapshot(tx, authority, input);
  const page = mcpReadablePage(snapshot, authority, { nodeId: input.node_id, cursor: input.cursor, layout: input.layout }, cursorSecret);
  return enrichMcpReadableImages(tx, snapshot, page, {
    layout: input.layout, offerReuse: effectiveMcpPolicy(authority).capabilities.includes("media:reuse"),
  });
}

type ReadablePage = ReturnType<typeof mcpReadablePage>;
type ReadableImageFields = {
  media_reuse?: { source: SourceRef; node_id: string };
  image?: { width: number; height: number; mimeType: string; redacted: boolean };
};

/** An exact saved reference is required before returning any image metadata. */
export async function enrichMcpReadableImages(
  tx: TransactionSQL, snapshot: McpContentSnapshot, page: ReadablePage,
  { layout, offerReuse = false }: { layout?: boolean; offerReuse?: boolean },
) {
  if (!layout && !offerReuse) return page;
  async function imageDetails(nodeId: string, reusable: boolean): Promise<ReadableImageFields> {
    try {
      const claim = reusable ? await lockMcpImageClaim(tx, snapshot, nodeId)
        : await lockMcpRenderableImageClaim(tx, snapshot, nodeId);
      const [image] = layout ? await tx`SELECT width,height,mime_type,source_type='derivative' AS redacted
        FROM media_assets WHERE id=${claim.assetId} AND project_id=${claim.projectId}` : [];
      return {
        ...(reusable && offerReuse && { media_reuse: { source: snapshot.source, node_id: nodeId } }),
        ...(image && { image: { width: image.width, height: image.height, mimeType: image.mime_type, redacted: image.redacted } }),
      };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      return {};
    }
  }
  const nodes: (ReadablePage["nodes"][number] & ReadableImageFields)[] = [];
  for (const node of page.nodes) {
    const reusable = node.kind === "step" || node.kind === "screen";
    nodes.push(node.hasImage && (layout || reusable)
      ? { ...node, ...(await imageDetails(node.id, reusable)) } : node);
  }
  const cover = layout && page.cover
    ? { ...page.cover, ...(await imageDetails(snapshot.content.id, false)) } : undefined;
  return { ...page, ...(cover && { cover }), nodes };
}

async function fetchSnapshot(tx: TransactionSQL, authority: LockedMcpAuthority, input: ToolInput<"fetch">) {
  if (!("version" in input)) {
    return readMcpContentSource(tx, authority, "fetch", "source" in input ? input.source : sourceFromMcpLocator(input.id));
  }
  if (input.version === "current_draft") {
    const content = await lockMcpContent(tx, authority, "fetch", input.content_id, ["draft:read"]);
    return readLockedMcpDraft(tx, content);
  }
  const content = await lockMcpContent(tx, authority, "fetch", input.content_id, ["content:read"]);
  const table = content.kind === "document" ? "document_publications" : "demo_publications";
  const [latest] = await tx.unsafe(`SELECT id::text FROM ${table} WHERE content_id=$1 AND project_id=$2
    ORDER BY published_at DESC,id DESC LIMIT 1`, [content.id, content.projectId]);
  if (!latest) throw new ApiError(404, "This Publication is unavailable.");
  return readMcpContentSource(tx, authority, "fetch", { kind: "publication", content_id: content.id, publication_id: latest.id });
}
