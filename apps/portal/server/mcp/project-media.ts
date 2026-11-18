import type { SQL, TransactionSQL } from "bun";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { ToolInput } from "@ossie/mcp/contracts";
import { bindTool } from "@ossie/mcp/server";
import { ApiError } from "../core";
import { withMcpAuthority } from "./access-credentials";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import type { McpResourceRequest } from "./transport";

const unavailable = () => new ApiError(404, "This Project media reference is unavailable.");
const ulid = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const allowedMime = ["image/png", "image/jpeg", "image/webp", "image/gif"];
function scope(authority: LockedMcpAuthority, projectId: string, context: string) {
  return JSON.stringify(["ossie-mcp-library-1", authority.userId, authority.connectionId,
    authority.lineage.authorizationId, projectId, context]);
}

function seal(secret: string, context: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).update(":mcp-library").digest(), iv);
  cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

function open(secret: string, context: string, token: string) {
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.length !== 54 || bytes.toString("base64url") !== token) throw unavailable();
    const decipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(secret).update(":mcp-library").digest(), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const id = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    if (!ulid.test(id)) throw unavailable();
    return id;
  } catch { throw unavailable(); }
}

export async function lockMcpLibraryImage(
  tx: TransactionSQL, authority: LockedMcpAuthority, projectId: string, token: string, secret: string,
) {
  await mcpProjectAccess(tx, authority, "list_project_media", projectId, []);
  const id = open(secret, scope(authority, projectId, "asset"), token);
  const [asset] = await tx`SELECT a.id::text,a.alt_text,a.width,a.height,a.mime_type FROM media_assets a
    WHERE a.project_id=${projectId} AND a.id=${id} AND a.mime_type IN ('image/png','image/jpeg','image/webp','image/gif')
      AND NOT EXISTS (SELECT 1 FROM media_assets d WHERE d.project_id=a.project_id AND d.source_asset_id=a.id AND d.source_type='derivative')
    FOR SHARE OF a`;
  if (!asset) throw unavailable();
  return { kind: "library" as const, assetId: asset.id as string, projectId, mimeType: asset.mime_type as string,
    node: { altText: asset.alt_text as string, crop: undefined, width: asset.width as number, height: asset.height as number } };
}

type ListInput = ToolInput<"list_project_media">;
type MediaRow = {
  id: string; title: string; filename: string; alt_text: string; mime_type: string;
  width: number; height: number; revision: number; source_type: string; alt_text_truncated: boolean;
};
async function read(tx: TransactionSQL, authority: LockedMcpAuthority, input: ListInput, secret: string) {
  await mcpProjectAccess(tx, authority, "list_project_media", input.project_id, []);
  const limit = input.limit ?? 20, query = input.query?.trim() ?? "", mime = input.mime_type ?? null;
  if (mime && !allowedMime.includes(mime)) throw unavailable();
  const cursorScope = scope(authority, input.project_id, JSON.stringify(["cursor", query, mime, limit, effectiveMcpPolicy(authority)]));
  const after = input.cursor ? open(secret, cursorScope, input.cursor) : null;
  const rows = await tx`SELECT a.id::text,left(a.title,255) AS title,left(a.filename,255) AS filename,
    left(a.alt_text,1000) AS alt_text,length(a.alt_text)>1000 AS alt_text_truncated,a.mime_type,a.width,a.height,
    a.revision, a.source_type FROM media_assets a
    WHERE a.project_id=${input.project_id} AND a.mime_type IN ('image/png','image/jpeg','image/webp','image/gif')
      AND (${mime}::text IS NULL OR a.mime_type=${mime}) AND (${after}::ulid IS NULL OR a.id<${after}::ulid)
      AND (position(lower(${query}) in lower(a.title))>0 OR position(lower(${query}) in lower(a.filename))>0 OR ${query}='')
      AND NOT EXISTS (SELECT 1 FROM media_assets d WHERE d.project_id=a.project_id AND d.source_asset_id=a.id AND d.source_type='derivative')
    ORDER BY a.id DESC LIMIT ${limit + 1}` as MediaRow[];
  const snapshot: [string, number][] = [];
  const items = [];
  let budget = 32 * 1024 - 256;
  for (const asset of rows.slice(0, limit)) {
    const item = {
      image: { library_token: seal(secret, scope(authority, input.project_id, "asset"), asset.id) },
      title: asset.title, filename: asset.filename, alt_text: asset.alt_text, mime_type: asset.mime_type,
      ...(asset.alt_text_truncated && { alt_text_truncated: true }),
      width: asset.width, height: asset.height, redacted: asset.source_type === "derivative",
    };
    const bytes = Buffer.byteLength(JSON.stringify(item)) + 1;
    if (bytes > budget) break;
    budget -= bytes;
    items.push(item);
    snapshot.push([asset.id, asset.revision]);
  }
  const last = snapshot.at(-1);
  return {
    snapshot,
    result: { project_id: input.project_id, items, nextCursor: last && rows.length > items.length ? seal(secret, cursorScope, last[0]) : null },
  };
}

export function projectMediaBinding(db: SQL, secret: string) {
  return bindTool<McpResourceRequest, "list_project_media">("list_project_media", {
    async authorize(request, input) {
      await withMcpAuthority(db, request, (tx, authority) => mcpProjectAccess(tx, authority, "list_project_media", input.project_id, []));
      return true;
    },
    async run(request, input) {
      const { snapshot, result } = await withMcpAuthority(db, request, (tx, authority) => read(tx, authority, input, secret));
      request.guardOutput(async (tx, authority) => {
        const current = await read(tx, authority, input, secret);
        if (JSON.stringify(current.snapshot) !== JSON.stringify(snapshot)) throw unavailable();
      });
      return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
    },
  });
}
