import type { TransactionSQL } from "bun";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sourceRef, toolInputs, type SourceRef, type ToolInput } from "@ossie/mcp/contracts";
import type { Draft } from "@ossie/shared";
import { ApiError } from "../core";
import { scopedSearchVisibleText } from "../scoped-search";
import { effectiveMcpPolicy, mcpProjectAccess, type LockedMcpAuthority } from "./authority";
import { lockMcpContent, mcpSourceLocator, readLockedMcpDraft, readMcpContentSource } from "./content-source";

const id = z.string().regex(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
const afterSchema = z.strictObject({ id, at: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/).optional() });
const metadataSchema = z.strictObject({
  id, generation: z.number().int().positive(), revision: z.number().int().positive(),
  draftDigest: z.string().regex(/^[0-9a-f]{64}$/), publishedAt: z.iso.datetime(),
  publishedBy: z.strictObject({ id, name: z.string().min(1).max(255) }),
});
const responseBytes = 32 * 1024;
const unavailable = () => new ApiError(404, "This content search scope is unavailable.");
const corrupt = () => new ApiError(503, "This content source could not be checked.");

function signature(secret: string, scope: string, payload: string) {
  return createHmac("sha256", secret).update(JSON.stringify([scope, payload])).digest();
}
function cursor(secret: string, scope: string, after: z.infer<typeof afterSchema>) {
  const payload = Buffer.from(JSON.stringify(afterSchema.parse(after))).toString("base64url");
  return `${payload}.${signature(secret, scope, payload).toString("base64url")}`;
}
function readCursor(secret: string, scope: string, value: string | undefined) {
  if (!value) return null;
  const invalid = () => new ApiError(422, "This content continuation is unavailable.");
  const match = /^([A-Za-z0-9_-]{1,512})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match) throw invalid();
  const supplied = Buffer.from(match[2], "base64url"), expected = signature(secret, scope, match[1]);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw invalid();
  try {
    const bytes = Buffer.from(match[1], "base64url");
    if (bytes.toString("base64url") !== match[1]) throw invalid();
    return afterSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  } catch { throw invalid(); }
}

/** Match the portal's authored fields; never traverse source URLs, link attributes, media or hidden records. */
function visibleFields(draft: Draft) {
  const fields: { text: string; nodeId?: string }[] = [{ text: draft.title }, { text: draft.summary }];
  const append = (text: string, nodeId: string) => fields.push({ text, nodeId });
  const body = (value: unknown, nodeId: string) => {
    if (!value || typeof value !== "object") return;
    const node = value as { type?: string; text?: unknown; content?: unknown[] };
    if ((node.type === "text" || node.type === "markdown") && typeof node.text === "string") append(node.text, nodeId);
    else if (Array.isArray(node.content)) for (const child of node.content) body(child, nodeId);
  };
  if (draft.kind === "document") for (const section of draft.sections) {
    append(section.title, section.id);
    for (const block of section.blocks) {
      if ("title" in block) append(block.title, block.id);
      if ("body" in block) body(block.body, block.id);
    }
  } else for (const chapter of draft.chapters) {
    append(chapter.title, chapter.id);
    for (const screen of chapter.screens) {
      append(screen.title, screen.id);
      if ("body" in screen) body(screen.body, screen.id);
      for (const overlay of screen.overlays) {
        append(overlay.title, overlay.id);
        if (overlay.type === "guide") append(overlay.body, overlay.id);
        if (overlay.type === "text") body(overlay.body, overlay.id);
        if (overlay.type === "highlight") append(overlay.tooltip, overlay.id);
        if ("accessibleText" in overlay) append(overlay.accessibleText, overlay.id);
      }
    }
  }
  return fields;
}

async function searchAuthority(tx: TransactionSQL, authority: LockedMcpAuthority, mode: "draft" | "publication", projectId?: string) {
  const policy = effectiveMcpPolicy(authority), capability = mode === "draft" ? "draft:read" : "content:read";
  if (!policy.tools.includes("search") || !policy.capabilities.includes(capability)) throw unavailable();
  await tx`SELECT id FROM organizations WHERE id=${policy.organizationId} FOR UPDATE`;
  const [membership] = await tx`SELECT role FROM organization_memberships
    WHERE organization_id=${policy.organizationId} AND user_id=${authority.userId} FOR UPDATE`;
  await authority.assertCurrent(tx);
  if (!membership) throw unavailable();
  if (projectId) await mcpProjectAccess(tx, authority, "search", projectId, [capability]);
  return { policy, role: String(membership.role) };
}

type SearchRow = {
  content_id: string; project_id: string; project_name: string; kind: "document" | "demo";
  publication_id: string | null; generation: number; revision: number; field_digest: string;
  excerpt: string; excerpt_start: number; excerpt_before: boolean; excerpt_after: boolean; field: number;
};

/** Default search is latest Publication per content. Draft search is explicit; no source fallback occurs. */
export async function mcpSearchSources(
  tx: TransactionSQL, authority: LockedMcpAuthority, value: ToolInput<"search">, secret: string,
) {
  const parsed = toolInputs.search.safeParse(value);
  if (!parsed.success) throw new ApiError(422, "Choose a valid content search.");
  const input = parsed.data, query = input.query?.trim() ?? "", mode = input.source ?? "publication", limit = input.limit ?? 25;
  const { policy, role } = await searchAuthority(tx, authority, mode, input.project_id);
  const scope = JSON.stringify(["search", authority.userId, authority.connectionId, authority.lineage.authorizationId,
    policy, role, mode, query, input.project_id ?? null, input.kind ?? null, limit]);
  const after = readCursor(secret, scope, input.cursor);
  if (after?.at) throw new ApiError(422, "This search continuation is unavailable.");
  const selected = policy.projects.mode === "selected" ? JSON.stringify(policy.projects.projectIds) : null;
  const rows = await tx.unsafe(`WITH authorized_content AS MATERIALIZED (
    SELECT c.id,c.project_id,c.kind,c.generation,c.revision,p.name AS project_name
    FROM contents c JOIN projects p ON p.id=c.project_id AND p.organization_id=c.organization_id
    LEFT JOIN project_memberships pm ON pm.project_id=p.id AND pm.user_id=$1::ulid
    WHERE c.organization_id=$2::ulid AND c.deleted_at IS NULL AND p.deleted_at IS NULL
      AND ($3='admin' OR pm.user_id IS NOT NULL)
      AND ($4::text IS NULL OR p.id::text IN (SELECT jsonb_array_elements_text($4::jsonb)))
      AND ($5::ulid IS NULL OR p.id=$5::ulid) AND ($6::text IS NULL OR c.kind=$6)
      AND ($7::ulid IS NULL OR c.id<$7::ulid)
  ), versions AS (
    SELECT c.*,v.id AS publication_id,v.published_at,v.source_generation,v.source_revision,v.canonical_text FROM authorized_content c
      JOIN document_publications v ON v.content_id=c.id AND v.project_id=c.project_id WHERE c.kind='document' AND $8='publication'
    UNION ALL SELECT c.*,v.id,v.published_at,v.source_generation,v.source_revision,v.canonical_text FROM authorized_content c
      JOIN demo_publications v ON v.content_id=c.id AND v.project_id=c.project_id WHERE c.kind='demo' AND $8='publication'
  ), latest AS (
    SELECT DISTINCT ON(id) * FROM versions ORDER BY id,published_at DESC,publication_id DESC
  ), sources AS (
    SELECT c.id,c.project_id,c.project_name,c.kind,c.generation,c.revision,NULL::ulid AS publication_id,d.projection
      FROM authorized_content c JOIN content_drafts d ON d.content_id=c.id AND d.project_id=c.project_id WHERE $8='draft'
    UNION ALL SELECT id,project_id,project_name,kind,source_generation,source_revision,publication_id,canonical_text::jsonb FROM latest
  ) SELECT d.id::text AS content_id,d.project_id::text,d.project_name,d.kind,d.publication_id::text,d.generation,d.revision,
    encode(sha256(convert_to(m.text,'UTF8')),'hex') AS field_digest,m.priority AS field,
    substring(m.text FROM greatest(1,m.position-80) FOR 320) AS excerpt,
    greatest(1,m.position-80)-1 AS excerpt_start,m.position>81 AS excerpt_before,
    length(m.text)>=greatest(1,m.position-80)+320 AS excerpt_after
  FROM sources d CROSS JOIN LATERAL (
    SELECT text,priority,strpos(lower(text),lower($9)) AS position FROM (
      SELECT d.projection->>'title' AS text,0 AS priority
      UNION ALL SELECT d.projection->>'summary',1
      UNION ALL SELECT text,2 FROM (${scopedSearchVisibleText}) visible
    ) fields WHERE strpos(lower(text),lower($9))>0 ORDER BY priority,text COLLATE "C" LIMIT 1
  ) m ORDER BY d.id DESC LIMIT $10`,
  [authority.userId, policy.organizationId, role, selected, input.project_id ?? null, input.kind ?? null, after?.id ?? null, mode, query, limit + 1]) as SearchRow[];
  const results = [];
  let bytes = Buffer.byteLength(JSON.stringify({ query, source: mode, results: [], nextCursor: "x".repeat(512) }));
  for (const row of rows.slice(0, limit)) {
    const content = await lockMcpContent(tx, authority, "search", row.content_id, [mode === "draft" ? "draft:read" : "content:read"]);
    const snapshot = mode === "draft" ? await readLockedMcpDraft(tx, content)
      : await readMcpContentSource(tx, authority, "search", sourceRef.parse({ kind: "publication", content_id: row.content_id, publication_id: row.publication_id }));
    const fields = visibleFields(snapshot.draft);
    const matchedFields = row.field === 0 ? fields.slice(0, 1) : row.field === 1 ? fields.slice(1, 2) : fields.slice(2);
    const matched = matchedFields.find(field => createHash("sha256").update(field.text).digest("hex") === row.field_digest);
    if (content.kind !== row.kind || snapshot.fence.generation !== row.generation || snapshot.fence.revision !== row.revision || !matched) throw corrupt();
    const result = { id: mcpSourceLocator(snapshot.source), source: snapshot.source, kind: row.kind,
      ...(matched.nodeId ? { matchedNodeId: matched.nodeId } : {}),
      title: snapshot.draft.title, project: { id: row.project_id, name: row.project_name }, sourceLabel: mode === "draft" ? "Saved Draft" : "Publication",
      version: snapshot.fence, savedAt: snapshot.savedAt, matchedField: row.field === 0 ? "title" : row.field === 1 ? "summary" : "body",
      excerpt: row.excerpt, excerptOffset: row.excerpt_start, excerptContinuesBefore: row.excerpt_before, excerptContinuesAfter: row.excerpt_after };
    const size = Buffer.byteLength(JSON.stringify(result));
    if (bytes + size > responseBytes) break;
    bytes += size; results.push(result);
  }
  await authority.assertCurrent(tx);
  const last = results.at(-1);
  return { query, source: mode, results,
    nextCursor: last && (rows.length > results.length) ? cursor(secret, scope, { id: last.source.content_id }) : null };
}

/** Slim immutable version metadata: no full publication/media readiness review and no Draft text. */
export async function mcpListPublications(
  tx: TransactionSQL, authority: LockedMcpAuthority, value: ToolInput<"list_publications">, secret: string,
) {
  const parsed = toolInputs.list_publications.safeParse(value);
  if (!parsed.success) throw new ApiError(422, "Choose a valid Publication list.");
  const input = parsed.data, limit = input.limit ?? 25;
  const content = await lockMcpContent(tx, authority, "list_publications", input.content_id, ["content:read"]);
  const scope = JSON.stringify(["list_publications", authority.userId, authority.connectionId, authority.lineage.authorizationId,
    effectiveMcpPolicy(authority), content.id, content.projectId, content.kind, limit]);
  const after = readCursor(secret, scope, input.cursor);
  if (after && !after.at) throw new ApiError(422, "This Publications continuation is unavailable.");
  // Table choice comes only from the authorized stored kind.
  const table = content.kind === "document" ? "document_publications" : "demo_publications";
  const rows = await tx.unsafe(`SELECT v.id::text,v.source_generation,v.source_revision,v.draft_digest,v.published_at,
    to_char(v.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_at,
    v.publisher_id::text,v.publisher_name,h.content_id::text AS history_content,h.project_id::text AS history_project,
    h.generation AS history_generation,h.revision AS history_revision,a.actor_id::text,a.operation,a.target_id::text,a.project_id::text AS audit_project,a.summary
    FROM ${table} v LEFT JOIN content_history h ON h.id=v.source_history_id LEFT JOIN audit_events a ON a.id=v.audit_event_id
    WHERE v.content_id=$1::ulid AND v.project_id=$2::ulid
      AND ($3::timestamptz IS NULL OR (v.published_at,v.id)<($3::timestamptz,$4::ulid))
    ORDER BY v.published_at DESC,v.id DESC LIMIT $5`, [content.id, content.projectId, after?.at ?? null, after?.id ?? null, limit + 1]);
  const publications = [];
  let bytes = Buffer.byteLength(JSON.stringify({ contentId: content.id, publications: [], nextCursor: "x".repeat(512) }));
  for (const row of rows.slice(0, limit)) {
    const checked = metadataSchema.safeParse({ id: row.id, generation: row.source_generation, revision: row.source_revision,
      draftDigest: row.draft_digest, publishedAt: row.published_at instanceof Date ? row.published_at.toISOString() : null,
      publishedBy: { id: row.publisher_id, name: row.publisher_name } });
    if (!checked.success || row.history_content !== content.id || row.history_project !== content.projectId ||
        row.history_generation !== row.source_generation || row.history_revision !== row.source_revision || row.actor_id !== row.publisher_id ||
        row.operation !== `content.${content.kind}.published` || row.target_id !== content.id || row.audit_project !== content.projectId ||
        row.summary?.generation !== row.source_generation || row.summary?.revision !== row.source_revision) throw corrupt();
    const metadata = checked.data;
    const source: SourceRef = { kind: "publication", content_id: content.id, publication_id: metadata.id };
    const publication = { id: mcpSourceLocator(source), source, kind: content.kind, publicationId: metadata.id,
      publishedAt: metadata.publishedAt, publishedBy: metadata.publishedBy,
      version: { generation: metadata.generation, revision: metadata.revision, draftDigest: metadata.draftDigest } };
    const size = Buffer.byteLength(JSON.stringify(publication));
    if (bytes + size > responseBytes) break;
    bytes += size; publications.push(publication);
  }
  await authority.assertCurrent(tx);
  const last = publications.length && rows[publications.length - 1];
  return { contentId: content.id, publications, nextCursor: last && rows.length > publications.length
    ? cursor(secret, scope, { id: String(last.id), at: String(last.cursor_at) }) : null };
}
