import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { decodeDraft, DRAFT_MAX_STATE_BYTES, type Draft } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { contentAccess } from "./content-store";
import { unavailableContent } from "./content-validation";
import { protectMediaReference } from "./media-assets";

export type CollaborationDraft = {
  state: Uint8Array; draft: Draft; revision: number; changed: boolean;
  identity: { user: { id: string; name: string } };
};
const invalid = () => new ApiError(422, "This Draft update is invalid or changes unsupported structure.");
const conflict = () => new ApiError(409, "This Draft changed. Reconnect before saving your proposal.");
function checkScope(id: string, generation: number) {
  if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id)) throw unavailableContent();
  if (!Number.isSafeInteger(generation) || generation < 1) throw conflict();
}
async function lockedDraft(tx: TransactionSQL, auth: Session, id: string, generation: number) {
  const session = await tx`SELECT kind FROM sessions WHERE id=${auth.id}`;
  if (session[0]?.kind !== "portal") throw new ApiError(401, "Sign in to continue.");
  await contentAccess(tx, auth, id);
  const rows = await tx`SELECT c.organization_id::text,c.project_id::text,c.kind,c.generation,c.revision,d.encoded_state,
    d.schema_version,d.generation AS draft_generation,d.revision AS draft_revision
    FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id} FOR UPDATE OF c,d`;
  if (!rows[0]) throw unavailableContent();
  const row = rows[0];
  await assertCurrentSession(tx, auth);
  if (row.generation !== generation || row.draft_generation !== generation || row.revision !== row.draft_revision) throw conflict();
  return row;
}
async function identity(tx: TransactionSQL, auth: Session) {
  const user = (await tx`SELECT id::text,name FROM users WHERE id=${auth.user_id}`)[0];
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return { user: { id: user.id as string, name: user.name as string } };
}
function scratch(state: Uint8Array, update?: Uint8Array) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    if (update) Y.applyUpdate(doc, update);
    // Yjs retains out-of-order structures and delete sets outside materialized
    // fields. Accepting them could hide invalid data until a later update.
    if (doc.store.pendingStructs || doc.store.pendingDs) throw invalid();
    const encoded = Y.encodeStateAsUpdate(doc);
    if (encoded.byteLength > DRAFT_MAX_STATE_BYTES) throw new ApiError(413, "This Draft exceeds the supported size.");
    return { state: encoded, draft: decodeDraft(encoded) };
  } catch (error) { if (error instanceof ApiError) throw error; throw invalid(); }
  finally { doc.destroy(); }
}
/** This slice permits labels only. IDs, order, assets, geometry and body stay frozen. */
function structure(draft: Draft) {
  const copy = structuredClone(draft); copy.title = ""; copy.summary = "";
  if (copy.kind === "document") for (const section of copy.sections) {
    section.title = "";
    for (const step of section.blocks) { step.title = ""; step.altText = ""; }
  } else for (const chapter of copy.chapters) {
    chapter.title = "";
    for (const screen of chapter.screens) {
      screen.title = ""; screen.altText = "";
      for (const guide of screen.overlays) { guide.title = ""; guide.accessibleText = ""; }
    }
  }
  return JSON.stringify(copy);
}
function assets(draft: Draft) {
  return [...new Set(draft.kind === "document" ? draft.sections.flatMap(section => section.blocks.map(step => step.assetId))
    : draft.chapters.flatMap(chapter => chapter.screens.map(screen => screen.assetId)))].sort();
}
function changes(before: Draft, after: Draft) {
  const result = { title: before.title !== after.title, summary: before.summary !== after.summary,
    sectionLabels: 0, stepLabels: 0, chapterLabels: 0, screenLabels: 0, guideLabels: 0 };
  // Structure equality has already established identical IDs/order. Record only
  // changed domain counts, never private label text or complete proposals.
  if (before.kind === "document" && after.kind === "document") before.sections.forEach((section, index) => {
    const current = after.sections[index]!;
    if (section.title !== current.title) result.sectionLabels++;
    section.blocks.forEach((step, i) => { const next = current.blocks[i]!; if (step.title !== next.title || step.altText !== next.altText) result.stepLabels++; });
  });
  if (before.kind === "demo" && after.kind === "demo") before.chapters.forEach((chapter, index) => {
    const current = after.chapters[index]!;
    if (chapter.title !== current.title) result.chapterLabels++;
    chapter.screens.forEach((screen, i) => {
      const next = current.screens[i]!;
      if (screen.title !== next.title || screen.altText !== next.altText) result.screenLabels++;
      screen.overlays.forEach((guide, j) => { const other = next.overlays[j]!; if (guide.title !== other.title || guide.accessibleText !== other.accessibleText) result.guideLabels++; });
    });
  });
  return result;
}
async function validateAssets(tx: TransactionSQL, projectId: string, assetIds: string[]) {
  for (const id of assetIds) if (!(await tx`SELECT id FROM media_assets WHERE id=${id} AND project_id=${projectId}`)[0]) throw invalid();
}
export async function loadCollaborationDraft(db: SQL, auth: Session, contentId: string, generation: number, assertOwner?: () => Promise<void>): Promise<CollaborationDraft> {
  checkScope(contentId, generation);
  return authenticatedMutation(db, auth, async tx => {
    const row = await lockedDraft(tx, auth, contentId, generation);
    const current = scratch(new Uint8Array(row.encoded_state));
    if (current.draft.kind !== row.kind || current.draft.schemaVersion !== row.schema_version) throw invalid();
    await validateAssets(tx, row.project_id, assets(current.draft));
    const who = await identity(tx, auth); await assertCurrentSession(tx, auth);
    await assertOwner?.();
    return { ...current, revision: row.revision, changed: false, identity: who };
  });
}
export async function commitCollaborationUpdate(db: SQL, auth: Session, contentId: string, generation: number, update: Uint8Array, expectedRevision: number, assertOwner?: () => Promise<void>): Promise<CollaborationDraft> {
  checkScope(contentId, generation);
  if (!(update instanceof Uint8Array) || !update.byteLength) throw invalid();
  if (update.byteLength > DRAFT_MAX_STATE_BYTES) throw new ApiError(413, "This Draft update exceeds the supported size.");
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw conflict();
  return authenticatedMutation(db, auth, async tx => {
    const row = await lockedDraft(tx, auth, contentId, generation);
    if (row.revision !== expectedRevision) throw conflict();
    const previous = scratch(new Uint8Array(row.encoded_state)), current = scratch(previous.state, update);
    if (current.draft.kind !== row.kind || current.draft.schemaVersion !== row.schema_version || structure(previous.draft) !== structure(current.draft)) throw invalid();
    const assetIds = assets(current.draft); await validateAssets(tx, row.project_id, assetIds);
    const changed = JSON.stringify(previous.draft) !== JSON.stringify(current.draft);
    const revision = row.revision + (changed ? 1 : 0), projection = JSON.stringify(current.draft), state = Buffer.from(current.state);
    if (!state.equals(Buffer.from(row.encoded_state))) await tx`UPDATE content_drafts SET encoded_state=${state},projection=${projection}::text::jsonb,revision=${revision} WHERE content_id=${contentId}`;
    if (changed) {
      await tx`UPDATE contents SET title=${current.draft.title},summary=${current.draft.summary},revision=${revision},editor_id=${auth.user_id},updated_at=clock_timestamp() WHERE id=${contentId}`;
      const audit = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
        VALUES (${auth.user_id},${row.organization_id},${row.project_id},${contentId},'content.draft.edited',${JSON.stringify({ kind: row.kind, generation, revision, changes: changes(previous.draft, current.draft) })}::text::jsonb) RETURNING id::text`)[0];
      const history = (await tx`INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection)
        VALUES (${contentId},${row.project_id},${auth.user_id},${audit.id},${row.schema_version},${generation},${revision},${state},${projection}::text::jsonb) RETURNING id::text`)[0];
      for (const assetId of assetIds) {
        await protectMediaReference(tx, row.project_id, assetId, "draft", contentId);
        await protectMediaReference(tx, row.project_id, assetId, "history", history.id);
      }
      await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${row.project_id}`;
    }
    const who = await identity(tx, auth); await assertCurrentSession(tx, auth);
    // Ownership may be lost while tenant/content locks or SQL writes wait. Keep
    // this final guard inside the transaction so rejection rolls everything back.
    await assertOwner?.();
    return { ...current, revision, changed, identity: who };
  });
}
