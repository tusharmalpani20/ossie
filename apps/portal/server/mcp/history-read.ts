import type { SQL, TransactionSQL } from "bun";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sourceRef, toolInputs, type ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { DEMO_HISTORY_FILTERS, DOCUMENT_HISTORY_FILTERS } from "@ossie/shared";
import { ApiError } from "../core";
import { readContentHistoryComparison, readContentHistoryMetadataPage, readContentHistoryPoint } from "../document-history";
import { extensionDigest } from "../extension-protocol";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, type LockedMcpAuthority } from "./authority";
import { lockMcpContent, mcpSourceLocator, type McpContentSnapshot } from "./content-source";
import { mcpReadableContent } from "./readable-content";
import { enrichMcpReadableImages, mcpReadablePage } from "./readable-page";
import { mcpCitationUrl, type PrivateCitation } from "./source-tools";
import type { McpResourceRequest } from "./transport";

type Input = ToolInput<"get_history">;
type Point = Awaited<ReturnType<typeof readContentHistoryPoint>>;
const listBytes = 32 * 1024, selectedBytes = 48 * 1024;
const unavailable = () => new ApiError(404, "This history source is unavailable.");
const invalidCursor = () => new ApiError(422, "This history continuation is unavailable.");
const cursorData = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("list"), beforeId: z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/) }),
  z.strictObject({ mode: z.literal("snapshot"), page: z.string().min(1).max(512) }),
  z.strictObject({ mode: z.literal("comparison"), side: z.enum(["before", "after"]), page: z.string().min(1).max(512).optional() }),
]);
type Cursor = z.infer<typeof cursorData>;

function signCursor(value: Cursor, scope: string, secret: string) {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  const signature = createHmac("sha256", secret).update(JSON.stringify([scope, payload])).digest("base64url");
  return `history1.${payload}.${signature}`;
}
function readCursor(value: string, scope: string, secret: string) {
  const match = /^history1\.([A-Za-z0-9_-]{1,1024})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match) throw invalidCursor();
  const expected = createHmac("sha256", secret).update(JSON.stringify([scope, match[1]])).digest();
  const signature = Buffer.from(match[2], "base64url");
  if (signature.byteLength !== expected.byteLength || !timingSafeEqual(signature, expected)) throw invalidCursor();
  try { return cursorData.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.from(match[1], "base64url")))); }
  catch { throw invalidCursor(); }
}
function historySource(contentId: string, historyId: string) {
  const source = sourceRef.parse({ kind: "history", content_id: contentId, history_id: historyId });
  if (source.kind !== "history") throw unavailable();
  return source;
}
function snapshot(content: Awaited<ReturnType<typeof lockMcpContent>>, point: Point): McpContentSnapshot {
  return { content, source: historySource(content.id, point.event.id), draft: point.draft, savedAt: point.event.createdAt,
    fence: { generation: point.event.generation, revision: point.event.revision, draftDigest: extensionDigest(JSON.stringify(point.draft)) } };
}
function hasNode(point: Point, nodeId?: string, layout?: boolean) {
  return !nodeId || mcpReadableContent(point.draft, layout).nodes.some(node => node.id === nodeId);
}
function bounded<Result extends Record<string, unknown>>(result: Result, bytes = selectedBytes) {
  if (Buffer.byteLength(JSON.stringify(result)) > bytes) throw new ApiError(503, "This history response exceeds its bounded page limit.");
  return result;
}

/** Authorized immutable reads only. The citation is a locator requiring regular portal access. */
export async function mcpGetHistory(tx: TransactionSQL, authority: LockedMcpAuthority, value: Input, cursorSecret: string,
  citation?: PrivateCitation) {
  const parsed = toolInputs.get_history.safeParse(value);
  if (!parsed.success) throw new ApiError(422, "Choose valid history arguments.");
  const input = parsed.data;
  const content = await lockMcpContent(tx, authority, "get_history", input.content_id, ["history:read"]);
  function descriptor(event: Point["event"], nodeId?: string) {
    const source = historySource(content.id, event.id);
    return { source, id: mcpSourceLocator(source), event,
      ...(citation ? { url: mcpCitationUrl(citation, authority, source, content.projectId, nodeId) } : {}) };
  }
  const type = input.kind ?? "all", filters = content.kind === "document" ? DOCUMENT_HISTORY_FILTERS : DEMO_HISTORY_FILTERS;
  if (!filters.some(filter => filter.value === type)) throw new ApiError(422, "Choose an existing history change kind.");
  const { layout, node_id: nodeId } = input;
  async function readLayout(point: McpContentSnapshot, cursor?: string) {
    const page = mcpReadablePage(point, authority, { nodeId, layout, cursor }, cursorSecret);
    return enrichMcpReadableImages(tx, point, page, { layout });
  }
  const scope = [authority.userId, authority.connectionId, authority.lineage.authorizationId, effectiveMcpPolicy(authority),
    content.id, type, nodeId ?? null, !!layout];
  if (!input.history_id) {
    const limit = input.limit ?? 25, binding = JSON.stringify([...scope, "list", limit]);
    const cursor = input.cursor ? readCursor(input.cursor, binding, cursorSecret) : undefined;
    if (cursor && cursor.mode !== "list") throw invalidCursor();
    const events = await readContentHistoryMetadataPage(tx, content, { type, limit,
      beforeId: cursor?.mode === "list" ? cursor.beforeId : undefined });
    const items: ReturnType<typeof descriptor>[] = [];
    const header = { detail: "metadata" as const, content_id: content.id, content_kind: content.kind };
    let bytes = Buffer.byteLength(JSON.stringify({ ...header, items: [], nextCursor: "x".repeat(256) }));
    for (const event of events.slice(0, limit)) {
      const item = descriptor(event);
      const size = Buffer.byteLength(JSON.stringify(item)) + 1;
      if (bytes + size > listBytes) break;
      items.push(item); bytes += size;
    }
    if (events.length && !items.length) throw new ApiError(503, "This history entry exceeds the response page limit.");
    const last = items.at(-1);
    const nextCursor = events.length > items.length && last
      ? signCursor({ mode: "list", beforeId: last.event.id }, binding, cursorSecret) : null;
    await authority.assertCurrent(tx);
    return bounded({ ...header, items, nextCursor }, listBytes);
  }
  // Listing counts use limit; selected immutable content uses byte-bounded
  // continuation pages. Reject an inapplicable row limit instead of ignoring it.
  if (input.limit !== undefined) throw new ApiError(422, "Use cursor continuation for a selected snapshot; limit applies to history lists.");
  const detail = input.detail ?? "metadata";
  const comparison = detail === "comparison"
    ? await readContentHistoryComparison(tx, content, input.history_id, content.kind) : null;
  const selected = comparison?.selected ?? await readContentHistoryPoint(tx, content, input.history_id, content.kind);
  if (type !== "all" && selected.event.type !== type) throw unavailable();
  const selectedSnapshot = snapshot(content, selected);
  const selectedDescriptor = descriptor(selected.event, hasNode(selected, nodeId, layout) ? nodeId : undefined);
  if (detail === "metadata") {
    if (input.cursor) throw invalidCursor();
    const node = nodeId ? mcpReadableContent(selected.draft, layout).nodes.find(node => node.id === nodeId) : undefined;
    if (nodeId && !node) throw unavailable();
    const nodeMetadata = node && { id: node.id, kind: node.kind, ...(node.parentId ? { parentId: node.parentId } : {}),
      ...(node.title === undefined ? {} : { title: node.title }), ...(node.hasImage ? { hasImage: true } : {}) };
    await authority.assertCurrent(tx);
    return bounded({ detail, ...selectedDescriptor, ...(nodeMetadata ? { node: nodeMetadata } : {}), nextCursor: null });
  }
  const binding = JSON.stringify([...scope, detail, selectedSnapshot.source, selectedSnapshot.fence,
    comparison?.preceding ? [comparison.preceding.event.id, extensionDigest(JSON.stringify(comparison.preceding.draft))] : null]);
  const cursor = input.cursor ? readCursor(input.cursor, binding, cursorSecret) : undefined;
  if (cursor && cursor.mode !== detail) throw invalidCursor();
  if (detail === "snapshot") {
    const page = await readLayout(selectedSnapshot, cursor?.mode === "snapshot" ? cursor.page : undefined);
    const nextCursor = page.nextCursor ? signCursor({ mode: "snapshot", page: page.nextCursor }, binding, cursorSecret) : null;
    await authority.assertCurrent(tx);
    return bounded({ detail, ...selectedDescriptor, page, nextCursor });
  }
  const preceding = comparison!.preceding;
  const beforePresent = !!preceding && hasNode(preceding, nodeId, layout), afterPresent = hasNode(selected, nodeId, layout);
  if (nodeId && !beforePresent && !afterPresent) throw unavailable();
  const side = cursor?.mode === "comparison" ? cursor.side : preceding ? "before" : "after";
  if (side === "before" && !preceding) throw invalidCursor();
  const point = side === "before" ? preceding! : selected;
  const nodePresent = side === "before" ? beforePresent : afterPresent;
  const page = nodePresent ? await readLayout(snapshot(content, point), cursor?.mode === "comparison" ? cursor.page : undefined) : null;
  const nextCursor = page?.nextCursor ? signCursor({ mode: "comparison", side, page: page.nextCursor }, binding, cursorSecret)
    : side === "before" ? signCursor({ mode: "comparison", side: "after" }, binding, cursorSecret) : null;
  await authority.assertCurrent(tx);
  return bounded({ detail, comparison: { before: preceding ? descriptor(preceding.event, beforePresent ? nodeId : undefined) : null, after: selectedDescriptor },
    side, node_present: nodePresent, page, nextCursor });
}

export function historyReadBinding(db: SQL, cursorSecret: string, citation?: PrivateCitation) {
  return bindTool<McpResourceRequest, "get_history">("get_history", {
    async authorize(request, input) {
      try { await withMcpAuthority(db, request, (tx, authority) => lockMcpContent(tx, authority, "get_history", input.content_id, ["history:read"])); return true; }
      catch (error) { if (error instanceof ApiError && error.status < 500) return false; throw error; }
    },
    async run(request, input) {
      try {
        const result = await withMcpAuthority(db, request, (tx, authority) => mcpGetHistory(tx, authority, input, cursorSecret, citation));
        request.guardOutput(async (tx, authority) => {
          const current = await mcpGetHistory(tx, authority, input, cursorSecret, citation);
          if (JSON.stringify(current) !== JSON.stringify(result)) throw unavailable();
        });
        return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
      } catch (error) {
        const message = error instanceof ApiError && error.status < 500 ? error.message : "History is temporarily unavailable.";
        return { isError: true, content: [{ type: "text", text: message }] };
      }
    },
  });
}
