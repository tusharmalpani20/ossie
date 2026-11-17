import type { TransactionSQL } from "bun";
import { decodeDraft, type Draft, type DraftBootstrap } from "@ossie/shared";
import { ApiError, assertCurrentSession, type Session } from "./core";
import { projectAccess } from "./projects";
import { protectMediaReference, tombstoneStepScreenshotCaptureOperations } from "./media-assets";
import { unavailableContent } from "./content-validation";

export const contentSelect = `SELECT c.id::text,c.organization_id::text AS "organizationId",c.project_id::text AS "projectId",c.kind,c.title,c.summary,
 'draft' AS status,c.revision,c.generation,c.created_at AS "createdAt",c.updated_at AS "updatedAt",
 json_build_object('id',creator.id::text,'name',creator.name) AS "createdBy",json_build_object('id',editor.id::text,'name',editor.name) AS "updatedBy",
 CASE WHEN c.kind='document' THEN jsonb_array_length(d.projection->'sections') END AS "sectionCount",
 CASE WHEN c.kind='document' THEN (SELECT count(*)::int FROM jsonb_array_elements(d.projection->'sections') section,
   jsonb_array_elements(section->'blocks') block WHERE block->>'type'='step') END AS "stepCount",
 CASE WHEN c.kind='demo' THEN jsonb_array_length(d.projection->'chapters') END AS "chapterCount",
 CASE WHEN c.kind='demo' THEN (SELECT coalesce(sum(jsonb_array_length(chapter->'screens')),0)::int FROM jsonb_array_elements(d.projection->'chapters') chapter) END AS "screenCount"
 FROM contents c JOIN content_drafts d ON d.content_id=c.id JOIN users creator ON creator.id=c.creator_id JOIN users editor ON editor.id=c.editor_id`;
export async function contentOperationLock(tx: TransactionSQL, actorId: string, operationId: string, kind: "create" | "finish") {
  const prefix = kind === "create" ? "content-create" : "capture-finish";
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:${prefix}:${operationId}`},0))`;
}
export function contentSummary(row: Record<string, unknown>) {
  const result = { ...row };
  for (const field of ["sectionCount", "stepCount", "chapterCount", "screenCount"]) if (result[field] === null) delete result[field];
  return result;
}
export async function readContent(tx: TransactionSQL, id: string) {
  // Deleted Content has a separate management-only lifecycle review. Ordinary
  // reads and retained creation receipts must not become a private Trash grant.
  const rows = await tx.unsafe(`${contentSelect} WHERE c.id=$1::ulid AND c.deleted_at IS NULL`, [id]);
  if (!rows[0]) throw unavailableContent();
  return contentSummary(rows[0]);
}
export async function contentAccess(tx: TransactionSQL, auth: Session, id: string) {
  const scope = await tx`SELECT project_id::text FROM contents WHERE id=${id}`;
  if (!scope[0]) throw unavailableContent();
  // Keep target denial generic; Project identity is returned only after authority.
  try { await projectAccess(tx, auth, scope[0].project_id); }
  catch (error) { if (error instanceof ApiError && (error.status === 403 || error.status === 404)) throw unavailableContent(); throw error; }
  const content = await readContent(tx, id);
  await assertCurrentSession(tx, auth);
  return content;
}
export async function readDraft(tx: TransactionSQL, id: string): Promise<Draft> {
  const rows = await tx`SELECT encoded_state FROM content_drafts WHERE content_id=${id}`;
  if (!rows[0]) throw unavailableContent();
  // Encoded Yjs is authoritative. Never serve separately editable projection JSON.
  return decodeDraft(new Uint8Array(rows[0].encoded_state));
}
export type ContentCreationSource = "blank" | "capture" | {
  type: "duplicate"; contentId: string; generation: number; revision: number;
} | {
  type: "mcp"; connectionId: string; operationId: string;
};
export async function createContent(tx: TransactionSQL, auth: Session, project: { id: string; organizationId: string }, bootstrap: DraftBootstrap, source: ContentCreationSource, assetIds: readonly string[] = []) {
  return createContentForActor(tx, {
    userId: auth.user_id, assertCurrent: current => assertCurrentSession(current, auth),
  }, project, bootstrap, source, assetIds);
}
/** Caller holds its real credential and Project authority through this transaction. */
export async function createContentForActor(tx: TransactionSQL, actor: {
  userId: string; assertCurrent(tx: TransactionSQL): Promise<void>;
}, project: { id: string; organizationId: string }, bootstrap: DraftBootstrap, source: ContentCreationSource, assetIds: readonly string[] = []) {
  const draft = decodeDraft(bootstrap.state);
  const projection = JSON.stringify(draft);
  const state = Buffer.from(bootstrap.state);
  const rows = await tx`INSERT INTO contents(organization_id,project_id,kind,title,summary,creator_id,editor_id)
    VALUES (${project.organizationId},${project.id},${draft.kind},${draft.title},${draft.summary},${actor.userId},${actor.userId}) RETURNING id::text`;
  const contentId = rows[0].id;
  const provenance = typeof source === "string" ? { source } : source.type === "mcp" ? {
    source: "mcp", connectionId: source.connectionId, operationId: source.operationId,
  } : {
    source: source.type, sourceContentId: source.contentId, sourceGeneration: source.generation, sourceRevision: source.revision,
  };
  await tx`INSERT INTO content_drafts(content_id,project_id,schema_version,generation,revision,encoded_state,projection)
    VALUES (${contentId},${project.id},1,1,1,${state},${projection}::text::jsonb)`;
  const audits = await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
    VALUES (${actor.userId},${project.organizationId},${project.id},${contentId},'content.draft.created',${JSON.stringify({ kind: draft.kind, ...provenance, generation: 1, revision: 1 })}::text::jsonb) RETURNING id::text`;
  const history = await tx`INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection)
    VALUES (${contentId},${project.id},${actor.userId},${audits[0].id},1,1,1,${state},${projection}::text::jsonb) RETURNING id::text`;
  for (const assetId of [...new Set(assetIds)].sort()) {
    await protectMediaReference(tx, project.id, assetId, "draft", contentId);
    await protectMediaReference(tx, project.id, assetId, "history", history[0].id);
  }
  await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${project.id}`;
  await actor.assertCurrent(tx);
  return { content: await readContent(tx, contentId), draft, historyId: history[0].id as string, auditEventId: audits[0].id as string };
}
export async function purgeProjectContents(tx: TransactionSQL, projectId: string) {
  await tombstoneStepScreenshotCaptureOperations(tx, projectId);
  // Retain only actor/UUID tombstones before removing their source/copy/history dependencies.
  await tx`UPDATE content_duplicate_operations SET project_id=NULL,source_content_id=NULL,content_id=NULL,kind=NULL,
    source_generation=NULL,source_revision=NULL,source_digest=NULL,source_title=NULL,title=NULL,proposal_digest=NULL,
    history_id=NULL,audit_event_id=NULL,receipt_text=NULL,receipt_digest=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE content_lifecycle_operations SET project_id=NULL,content_id=NULL,kind=NULL,action=NULL,proposal_digest=NULL,
    receipt_text=NULL,receipt_digest=NULL,audit_event_id=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_link_events WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_link_visits WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_link_events WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_link_visits WHERE project_id=${projectId}`;
  // Only public slug reservations survive purge; no private Link facts remain.
  await tx`UPDATE document_link_operations SET project_id=NULL,content_id=NULL,link_id=NULL,action=NULL,proposal_digest=NULL,
    receipt_text=NULL,receipt_digest=NULL,audit_event_id=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_links WHERE project_id=${projectId}`;
  await tx`UPDATE demo_link_operations SET project_id=NULL,content_id=NULL,link_id=NULL,action=NULL,proposal_digest=NULL,
    receipt_text=NULL,receipt_digest=NULL,audit_event_id=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_links WHERE project_id=${projectId}`;
  await tx`UPDATE document_publication_operations SET project_id=NULL,content_id=NULL,publication_id=NULL,proposal_digest=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_publication_operations SET project_id=NULL,content_id=NULL,publication_id=NULL,proposal_digest=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM media_references WHERE project_id=${projectId} AND reference_kind='publication'`;
  // Publications link their exact immutable source History point; remove copies first.
  await tx`DELETE FROM document_publications WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_publications WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_guide_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`DELETE FROM demo_cta_save_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_cta_save_operations SET project_id=NULL,content_id=NULL,generation=NULL,cta_id=NULL,action=NULL,before_bundle=NULL,after_bundle=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_text_note_save_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_text_note_save_operations SET project_id=NULL,content_id=NULL,generation=NULL,note_id=NULL,action=NULL,before_bundle=NULL,after_bundle=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_text_note_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_text_note_operations SET project_id=NULL,content_id=NULL,generation=NULL,note_id=NULL,action=NULL,placement=NULL,note_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_note=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_highlight_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_highlight_operations SET project_id=NULL,content_id=NULL,generation=NULL,highlight_id=NULL,action=NULL,placement=NULL,highlight_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_highlight=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_highlight_save_operations SET project_id=NULL,content_id=NULL,generation=NULL,highlight_id=NULL,action=NULL,before_bundle=NULL,after_bundle=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_cta_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_cta_operations SET project_id=NULL,content_id=NULL,generation=NULL,cta_id=NULL,action=NULL,placement=NULL,cta_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_cta=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_guide_operations SET project_id=NULL,content_id=NULL,generation=NULL,guide_id=NULL,action=NULL,placement=NULL,guide_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_guide=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_guide_destination_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_guide_destination_operations SET project_id=NULL,content_id=NULL,generation=NULL,guide_id=NULL,action=NULL,before_destination=NULL,after_destination=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_screen_move_operations SET project_id=NULL,content_id=NULL,generation=NULL,screen_id=NULL,action=NULL,from_placement=NULL,to_placement=NULL,screen_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_screen=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_chapter_move_operations SET project_id=NULL,content_id=NULL,generation=NULL,chapter_id=NULL,action=NULL,from_placement=NULL,to_placement=NULL,chapter_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_chapter=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_chapter_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_chapter_operations SET project_id=NULL,content_id=NULL,generation=NULL,chapter_id=NULL,action=NULL,placement=NULL,chapter_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_chapter=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM demo_screen_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE demo_screen_crop_operations SET project_id=NULL,content_id=NULL,generation=NULL,screen_id=NULL,action=NULL,before_digest=NULL,after_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,before_screen=NULL,after_screen=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_screen_replacement_operations SET project_id=NULL,content_id=NULL,generation=NULL,screen_id=NULL,action=NULL,before_digest=NULL,after_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,before_screen=NULL,after_screen=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE demo_screen_operations SET project_id=NULL,content_id=NULL,generation=NULL,screen_id=NULL,action=NULL,placement=NULL,screen_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_screen=NULL,causal_anchor=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_callout_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE document_callout_operations SET project_id=NULL,content_id=NULL,generation=NULL,block_id=NULL,callout_type=NULL,action=NULL,placement=NULL,block_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_block=NULL,causal_anchor=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_header_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`DELETE FROM document_step_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE document_gif_operations SET project_id=NULL,content_id=NULL,generation=NULL,gif_id=NULL,action=NULL,placement=NULL,gif_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_gif=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_divider_operations SET project_id=NULL,content_id=NULL,generation=NULL,divider_id=NULL,action=NULL,placement=NULL,divider_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_header_operations SET project_id=NULL,content_id=NULL,generation=NULL,header_id=NULL,action=NULL,placement=NULL,header_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_header=NULL,causal_anchor=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE capture_batch_operations SET project_id=NULL,content_id=NULL,generation=NULL,action=NULL,source_operation_id=NULL,expected_operation_id=NULL,proposal_digest=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_step_operations SET project_id=NULL,content_id=NULL,generation=NULL,step_id=NULL,action=NULL,placement=NULL,step_digest=NULL,proposal_digest=NULL,revision=NULL,source_operation_id=NULL,initial_step=NULL,causal_anchor=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_screenshot_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE document_redaction_history_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,source_operation_id=NULL,action=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_attachment_history_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,source_operation_id=NULL,action=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_removal_history_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,source_operation_id=NULL,action=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_replacement_history_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,source_operation_id=NULL,action=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_annotation_history_operations SET project_id=NULL,content_id=NULL,step_id=NULL,asset_id=NULL,source_operation_id=NULL,action=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_attachment_operations SET project_id=NULL,content_id=NULL,step_id=NULL,asset_id=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL,before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_removal_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL,before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_replacement_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL,before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_redaction_operations SET project_id=NULL,content_id=NULL,step_id=NULL,source_asset_id=NULL,asset_id=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL,before_state=NULL,after_state=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_annotation_operations SET project_id=NULL,content_id=NULL,step_id=NULL,asset_id=NULL,proposal_digest=NULL,state_digest=NULL,generation=NULL,revision=NULL,changed=NULL,before_baseline=NULL,after_baseline=NULL,causal_anchor=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_restore_operations SET project_id=NULL,content_id=NULL,source_history_id=NULL,history_id=NULL,proposal_digest=NULL,previous_generation=NULL,previous_revision=NULL,generation=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_section_operations SET project_id=NULL,content_id=NULL,generation=NULL,section_id=NULL,action=NULL,placement=NULL,title_digest=NULL,section_digest=NULL,protocol=NULL,source_operation_id=NULL,initial_section=NULL,causal_anchor=NULL,proposal_digest=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_section_move_operations SET project_id=NULL,content_id=NULL,generation=NULL,section_id=NULL,proposal_digest=NULL,before_placement=NULL,after_placement=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM document_section_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`DELETE FROM document_text_watermarks WHERE content_id IN(SELECT id FROM contents WHERE project_id=${projectId})`;
  await tx`UPDATE document_text_operations SET project_id=NULL,content_id=NULL,generation=NULL,block_id=NULL,action=NULL,placement=NULL,body_digest=NULL,proposal_digest=NULL,revision=NULL,protocol=NULL,source_operation_id=NULL,initial_body=NULL,causal_anchor=NULL,duplicate_source=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE document_move_operations SET project_id=NULL,content_id=NULL,generation=NULL,block_id=NULL,proposal_digest=NULL,before_placement=NULL,after_placement=NULL,revision=NULL WHERE project_id=${projectId}`;
  await tx`UPDATE content_create_operations SET project_id=NULL,content_id=NULL,proposal_digest=NULL WHERE project_id=${projectId}`;
  await tx`DELETE FROM media_references WHERE project_id=${projectId} AND reference_kind IN ('draft','history')`;
  await tx`DELETE FROM content_history WHERE project_id=${projectId}`;
  await tx`DELETE FROM content_drafts WHERE project_id=${projectId}`;
  await tx`DELETE FROM contents WHERE project_id=${projectId}`;
}
