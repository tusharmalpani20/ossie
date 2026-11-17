import type { SQL, TransactionSQL } from "bun";
import { decodeDraft, DOCUMENT_HISTORY_ANNOTATION_FIELDS, DOCUMENT_HISTORY_EDIT_FIELDS, DOCUMENT_HISTORY_FILTERS, DOCUMENT_HISTORY_OPERATIONS, DOCUMENT_HISTORY_REDACTION_SUMMARY, DOCUMENT_HISTORY_REDACTION_UNDO_SUMMARY, DOCUMENT_HISTORY_REDACTION_REDO_SUMMARY, DOCUMENT_HISTORY_REPLACEMENT_SUMMARY, DOCUMENT_HISTORY_REPLACEMENT_UNDO_SUMMARY, DOCUMENT_HISTORY_REPLACEMENT_REDO_SUMMARY, DOCUMENT_HISTORY_REMOVAL_SUMMARY, DOCUMENT_HISTORY_REMOVAL_UNDO_SUMMARY, DOCUMENT_HISTORY_REMOVAL_REDO_SUMMARY, DOCUMENT_HISTORY_ATTACHMENT_SUMMARY, DOCUMENT_HISTORY_ATTACHMENT_UNDO_SUMMARY, DOCUMENT_HISTORY_ATTACHMENT_REDO_SUMMARY, historyOperationInfo, type DocumentDraft, type DocumentHistoryContext, type DocumentHistoryEvent } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { contentAccess } from "./content-store";
import { requiredDraftId, unavailableContent } from "./content-validation";
import { DEMO_HISTORY_FILTERS, demoHistoryOperationInfo, type DemoHistoryContext, type DemoHistoryEvent, type DemoHistoryPreview, type Draft, type DraftKind } from "@ossie/shared";
import { demoHistoryLabelSql, demoHistorySummarySql, demoHistoryTypeSql } from "./demo-history-sql";
import { MCP_HISTORY_CREATION_SUMMARY } from "@ossie/shared";
type HistoryRow = {
  id: string;
  auditEventId: string;
  actorId: string;
  actorName: string;
  createdAt: Date;
  operation: string;
  summary: unknown;
  documentTitle: string;
  generation: number;
  revision: number;
  schemaVersion: number;
  encodedState?: Uint8Array;
};
// Static mappings shared with the client keep filtering/search labels consistent.
const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
const operationCase = (field: "type" | "label", fallback: string) => `CASE a.operation ${DOCUMENT_HISTORY_OPERATIONS.map(item => `WHEN ${literal(item.operation)} THEN ${literal(item[field])}`).join(" ")} ELSE ${literal(fallback)} END`;
const typeSql = operationCase("type", "other");
const labelSql = operationCase("label", "Saved Draft change");
const fromSql = `FROM content_history h JOIN audit_events a ON a.id=h.audit_event_id AND a.project_id=h.project_id AND a.target_id=h.content_id AND a.actor_id=h.actor_id JOIN users u ON u.id=h.actor_id`;
const scopeSql = `h.content_id=$1::ulid AND h.project_id=$2::ulid AND a.organization_id=$3::ulid`;
const selectSql = `SELECT h.id::text,h.audit_event_id::text AS "auditEventId",h.actor_id::text AS "actorId",u.name AS "actorName",h.created_at AS "createdAt",a.operation,a.summary,h.projection->>'title' AS "documentTitle",h.generation,h.revision,h.schema_version AS "schemaVersion"`;
const fieldParts = (fields: readonly {key:string;kind:string;singular:string;plural:string}[]) => fields.map(field => {
  const value = `a.summary->'changes'->${literal(field.key)}`;
  if (field.kind === "boolean")
    return `CASE WHEN ${value}='true'::jsonb THEN ${literal(field.singular)} END`;
  const count = field.kind === "array" ? `CASE WHEN jsonb_typeof(${value})='array' THEN jsonb_array_length(${value}) ELSE 0 END` : `CASE WHEN jsonb_typeof(${value})='number' AND (${value})::text ~ '^[0-9]+$' THEN (${value})::text::numeric ELSE 0 END`;
  return `CASE WHEN (${count})=1 THEN ${literal(field.singular)} WHEN (${count})>1 THEN (${count})::text || ' ' || ${literal(field.plural)} END`;
});
const editsSql = `concat_ws('; ',${fieldParts(DOCUMENT_HISTORY_EDIT_FIELDS).join(",")})`;
const annotationSql = `concat_ws('; ',${fieldParts(DOCUMENT_HISTORY_ANNOTATION_FIELDS).join(",")})`;
const summarySql = `CASE WHEN a.operation IN ('content.draft.annotations_saved','content.draft.annotations-undone','content.draft.annotations-redone') AND ${annotationSql}<>'' THEN ${annotationSql} || '.'
 WHEN a.operation='content.draft.redacted' THEN ${literal(DOCUMENT_HISTORY_REDACTION_SUMMARY)}
 WHEN a.operation='content.draft.redaction-undone' THEN ${literal(DOCUMENT_HISTORY_REDACTION_UNDO_SUMMARY)}
 WHEN a.operation='content.draft.redaction-redone' THEN ${literal(DOCUMENT_HISTORY_REDACTION_REDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-replaced' THEN ${literal(DOCUMENT_HISTORY_REPLACEMENT_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-replacement-undone' THEN ${literal(DOCUMENT_HISTORY_REPLACEMENT_UNDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-replacement-redone' THEN ${literal(DOCUMENT_HISTORY_REPLACEMENT_REDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-removed' THEN ${literal(DOCUMENT_HISTORY_REMOVAL_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-removal-undone' THEN ${literal(DOCUMENT_HISTORY_REMOVAL_UNDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-removal-redone' THEN ${literal(DOCUMENT_HISTORY_REMOVAL_REDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-attached' THEN ${literal(DOCUMENT_HISTORY_ATTACHMENT_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-attachment-undone' THEN ${literal(DOCUMENT_HISTORY_ATTACHMENT_UNDO_SUMMARY)}
 WHEN a.operation='content.draft.screenshot-attachment-redone' THEN ${literal(DOCUMENT_HISTORY_ATTACHMENT_REDO_SUMMARY)}
 WHEN a.operation='content.draft.edited' AND ${editsSql}<>'' THEN ${editsSql} || '.'
 WHEN a.operation='content.draft.created' THEN CASE WHEN a.summary->>'source'='capture' THEN 'Created from captured Steps.' WHEN a.summary->>'source'='duplicate' THEN 'Created by duplicating a saved Document.' WHEN a.summary->>'source'='mcp' THEN ${literal(MCP_HISTORY_CREATION_SUMMARY)} ELSE 'Created a blank Document.' END
 WHEN a.operation IN ('content.draft.block_moved','content.draft.section_moved') AND a.summary->'changes'->>'fromPosition' ~ '^[1-9][0-9]*$' AND a.summary->'changes'->>'toPosition' ~ '^[1-9][0-9]*$'
 THEN CASE WHEN a.operation='content.draft.block_moved' THEN 'Block' ELSE 'Section' END || ' moved from position ' || (a.summary->'changes'->>'fromPosition') || ' to ' || (a.summary->'changes'->>'toPosition') || '.'
 WHEN a.operation='content.draft.restored' AND a.summary->>'sourceCreatedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' THEN 'Restored the Draft saved at ' || (a.summary->>'sourceCreatedAt') || '.'
 WHEN ${typeSql}='other' THEN 'Saved a Document change.' ELSE ${labelSql} || '.' END`;
const searchSql = `position(lower($4) in lower(concat_ws(' ',${labelSql},u.name,h.projection->>'title',${summarySql})))>0`;
const filteredSql = `${scopeSql} AND ${searchSql} AND ($5='all' OR ${typeSql}=$5) AND ($6='' OR h.actor_id::text=$6)`;
function event(row: HistoryRow, kind: DraftKind = "document"): DocumentHistoryEvent | DemoHistoryEvent {
  if (kind === "demo") {
    const info = demoHistoryOperationInfo(row.operation, row.summary);
    return { id: row.id, auditEventId: row.auditEventId, actor: { id: row.actorId, name: row.actorName }, createdAt: row.createdAt.toISOString(), operation: row.operation, type: info.type, label: info.label, summary: info.summary, contentTitle: row.documentTitle, generation: row.generation, revision: row.revision };
  }
  const info = historyOperationInfo(row.operation, row.summary);
  return { id: row.id, auditEventId: row.auditEventId, actor: { id: row.actorId, name: row.actorName }, createdAt: row.createdAt.toISOString(), operation: row.operation, type: info.type, label: info.label, summary: info.summary, documentTitle: row.documentTitle, generation: row.generation, revision: row.revision };
}
function snapshot(row: HistoryRow): DocumentDraft;
function snapshot(row: HistoryRow, kind: DraftKind): Draft;
function snapshot(row: HistoryRow, kind: DraftKind = "document"): Draft {
  if (row.schemaVersion !== 1 || !row.encodedState)
    throw unavailableContent();
  try {
    const draft = decodeDraft(new Uint8Array(row.encodedState));
    if (draft.kind !== kind)
      throw unavailableContent();
    return draft;
  }
  catch {
    throw unavailableContent();
  }
}
function parameters(url: URL, actors: boolean, kind: DraftKind) {
  const allowed = new Set(actors ? ["q", "page", "pageSize"] : ["q", "type", "actorId", "page", "pageSize"]);
  for (const key of url.searchParams.keys())
    if (!allowed.has(key) || url.searchParams.getAll(key).length !== 1)
      throw new ApiError(422, "Choose valid history filters.");
  const q = (url.searchParams.get("q") || "").trim(), type = url.searchParams.get("type") || "all", actorId = url.searchParams.get("actorId") || "";
  const page = Number(url.searchParams.get("page") || 1), pageSize = Number(url.searchParams.get("pageSize") || 25);
  const choices = kind === "demo" ? DEMO_HISTORY_FILTERS : DOCUMENT_HISTORY_FILTERS;
  if (q.length > 2000 || q.includes("\0") || !choices.some(item => item.value === type) || (actorId !== "" && !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(actorId)) || !Number.isSafeInteger(page) || page < 1 || page > 1000000 || ![25, 50, 100].includes(pageSize))
    throw new ApiError(422, "Choose valid history search and pagination.");
  return { q, type, actorId, page, pageSize };
}
function context(content: Record<string, unknown>): DocumentHistoryContext | DemoHistoryContext {
  if (content.kind !== "document" && content.kind !== "demo")
    throw unavailableContent();
  return { id: content.id as string, projectId: content.projectId as string, kind: content.kind, title: content.title as string, revision: content.revision as number, generation: content.generation as number };
}
export async function documentHistoryRoutes(db: SQL, request: Request, auth: Session | null): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/contents\/([^/]+)\/history(?:\/([^/]+)(\/preview)?)?$/.exec(url.pathname);
  if (!match)
    return null;
  if (!auth)
    throw new ApiError(401, "Sign in to continue.");
  if (request.method !== "GET")
    throw unavailableContent();
  const id = requiredDraftId(match[1]!), suffix = match[2], preview = !!match[3];
  const historyId = suffix && suffix !== "actors" ? requiredDraftId(suffix) : null;
  const result = await authenticatedMutation(db, auth, async (tx) => {
    // These saved reads share the session -> Organization -> Project lock order
    // with mutations; no live room/lease or mutable Draft is involved.
    const current = await contentAccess(tx, auth, id), content = context(current);
    if (preview && (content.kind !== "demo" || !historyId)) throw unavailableContent();
    if (preview && url.searchParams.size) throw new ApiError(422, "Choose a historical Demo without query parameters.");
    const filters = suffix && suffix !== "actors" ? null : parameters(url, suffix === "actors", content.kind);
    const scope = [id, content.projectId, current.organizationId as string];
    let response: unknown;
    if (preview && historyId && content.kind === "demo") {
      // Playback needs only the selected immutable point; a corrupt predecessor
      // must not make an independently valid historical Demo unavailable.
      const source = await readContentHistoryPoint(tx, { id, projectId: content.projectId, organizationId: current.organizationId as string }, historyId, "demo");
      if (source.draft.kind !== "demo") throw unavailableContent();
      const value: DemoHistoryPreview = { content, event: source.event as DemoHistoryEvent, draft: source.draft };
      response = value;
    }
    else if (historyId) {
      const comparison = await readContentHistoryComparison(tx,
        { id, projectId: content.projectId, organizationId: current.organizationId as string }, historyId, content.kind);
      response = { content, event: comparison.selected.event, before: comparison.preceding?.draft ?? null, after: comparison.selected.draft };
    }
    else if (suffix === "actors") {
      const { q, page, pageSize } = filters!;
      const actorScope = `${scopeSql} AND position(lower($4) in lower(u.name))>0`;
      const counts = await tx.unsafe(`SELECT count(DISTINCT h.actor_id)::int AS total ${fromSql} WHERE ${actorScope}`, [...scope, q]);
      const total = counts[0].total as number, effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
      const items = await tx.unsafe(`SELECT h.actor_id::text AS id,u.name,count(*)::int AS count ${fromSql} WHERE ${actorScope} GROUP BY h.actor_id,u.name ORDER BY lower(u.name),h.actor_id LIMIT $5 OFFSET $6`, [...scope, q, pageSize, (effectivePage - 1) * pageSize]);
      response = { items, total, page: effectivePage, pageSize };
    }
    else {
      const { q, type, actorId, page, pageSize } = filters!;
      const args = [...scope, q, type, actorId];
      const demoSearchSql = `position(lower($4) in lower(concat_ws(' ',${demoHistoryLabelSql},u.name,h.projection->>'title',${demoHistorySummarySql})))>0`;
      const filterSql = content.kind === "demo" ? `${scopeSql} AND ${demoSearchSql} AND ($5='all' OR ${demoHistoryTypeSql}=$5) AND ($6='' OR h.actor_id::text=$6)` : filteredSql;
      const totals = await tx.unsafe(`SELECT count(*)::int AS total ${fromSql} WHERE ${filterSql}`, args);
      const all = await tx.unsafe(`SELECT count(*)::int AS total ${fromSql} WHERE ${scopeSql}`, scope);
      const total = totals[0].total as number, effectivePage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
      const rows: HistoryRow[] = await tx.unsafe(`${selectSql} ${fromSql} WHERE ${filterSql} ORDER BY h.created_at DESC,h.id DESC LIMIT $7 OFFSET $8`, [...args, pageSize, (effectivePage - 1) * pageSize]);
      response = { content, items: rows.map(row => event(row, content.kind)), total, totalAll: all[0].total, page: effectivePage, pageSize };
    }
    // A lock wait may cross expiry. No private result leaves after that expiry.
    await assertCurrentSession(tx, auth);
    return response;
  });
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}

/** Internal authorized source read: Restore does not depend on an unrelated predecessor. */
export async function readContentHistoryPoint(tx: TransactionSQL, content: { id: string; projectId: string; organizationId: string }, historyId: string, kind: DraftKind) {
  const rows: HistoryRow[] = await tx.unsafe(`${selectSql},h.encoded_state AS "encodedState" ${fromSql} WHERE ${scopeSql} AND h.id=$4::ulid`, [content.id, content.projectId, content.organizationId, historyId]);
  const row = rows[0];
  if (!row) throw unavailableContent();
  const draft = snapshot(row, kind), selectedEvent = event(row, kind);
  if ("documentTitle" in selectedEvent) selectedEvent.documentTitle = draft.title;
  else selectedEvent.contentTitle = draft.title;
  return { event: selectedEvent, draft, state: new Uint8Array(row.encodedState!) };
}
export async function readDocumentHistoryPoint(tx: TransactionSQL, content: { id: string; projectId: string; organizationId: string }, historyId: string) {
  const source = await readContentHistoryPoint(tx, content, historyId, "document");
  return { ...source, event: source.event as DocumentHistoryEvent, draft: source.draft as DocumentDraft };
}

/** Caller holds current content/Project authority; only bounded event metadata is selected. */
export async function readContentHistoryMetadataPage(tx: TransactionSQL,
  content: { id: string; projectId: string; organizationId: string; kind: DraftKind },
  input: { type: string; limit: number; beforeId?: string }) {
  const filters = content.kind === "document" ? DOCUMENT_HISTORY_FILTERS : DEMO_HISTORY_FILTERS;
  if (!filters.some(filter => filter.value === input.type) || !Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
    throw new ApiError(422, "Choose a valid history kind and page size.");
  if (input.beforeId) {
    const [anchor] = await tx`SELECT id FROM content_history WHERE id=${input.beforeId}
      AND content_id=${content.id} AND project_id=${content.projectId}`;
    if (!anchor) throw new ApiError(422, "This history continuation is unavailable.");
  }
  const family = content.kind === "document" ? typeSql : demoHistoryTypeSql;
  const rows: HistoryRow[] = await tx.unsafe(`${selectSql} ${fromSql} WHERE ${scopeSql}
    AND ($4='all' OR ${family}=$4) AND ($5::ulid IS NULL OR (h.created_at,h.id)<
      (SELECT created_at,id FROM content_history WHERE id=$5::ulid AND content_id=$1::ulid AND project_id=$2::ulid))
    ORDER BY h.created_at DESC,h.id DESC LIMIT $6`,
  [content.id, content.projectId, content.organizationId, input.type, input.beforeId ?? null, input.limit + 1]);
  return rows.map(row => event(row, content.kind));
}

/** Validate exactly the immediate PostgreSQL predecessor, without skipping bad linkage/bytes. */
export async function readContentHistoryComparison(tx: TransactionSQL,
  content: { id: string; projectId: string; organizationId: string }, historyId: string, kind: DraftKind) {
  const selected = await readContentHistoryPoint(tx, content, historyId, kind);
  const [previous] = await tx`SELECT id::text FROM content_history WHERE content_id=${content.id}
    AND (created_at,id)<(SELECT created_at,id FROM content_history WHERE id=${historyId})
    ORDER BY created_at DESC,id DESC LIMIT 1`;
  const preceding = previous ? await readContentHistoryPoint(tx, content, previous.id, kind) : null;
  return { selected, preceding };
}
