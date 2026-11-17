import {persistDemoTextNoteSaveCausality} from './collaboration-demo-text-note-save-causality';
import {persistDemoTextNoteCausality} from './collaboration-demo-text-note-causality';
import {persistDemoHighlightCausality} from './collaboration-demo-highlight-causality';
import {persistDemoCtaSaveCausality} from './collaboration-demo-cta-save-causality';
import {persistDemoGuideCausality} from './collaboration-demo-guide-causality';
import {persistDemoCtaCausality} from './collaboration-demo-cta-causality';
import {persistDemoDestinationCausality} from './collaboration-demo-destination-causality';
import { persistDemoChapterCausality } from './collaboration-demo-chapter-causality';
import { persistDemoScreenCausality } from "./collaboration-demo-screen-causality";
import { persistSectionCausality } from "./collaboration-section-causality";
import { persistTextCausality } from "./collaboration-text-causality";
import { retainedDraftAssets } from "./draft-media-references";
import { persistHeaderCausality } from "./collaboration-header-causality";
import { persistStepCausality } from "./collaboration-step-causality";
import { persistCalloutCausality } from "./collaboration-callout-causality";
import { persistScreenshotCausality } from "./collaboration-screenshot-causality";
import type { SQL, TransactionSQL } from "bun";
import * as Y from "yjs";
import { prepareDemoGuideBodies, decodeDraft, demoChapterRecords, demoScreenRecords, documentGifRecords, documentDividerRecords, documentHeaderRecords, documentCalloutRecords, documentStepRecords, documentTextRecords, documentSectionRecords, DRAFT_MAX_STATE_BYTES, type Draft } from "@ossie/shared";
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from "./core";
import { contentAccess } from "./content-store";
import { unavailableContent } from "./content-validation";
import { protectMediaReference } from "./media-assets";
import { verifiedLibraryScreenshot } from "./document-screenshot";
import type { MediaStorage } from "./media-storage";
import { assertRawDraftRecords } from "./collaboration-records";
import { supportedCollaborationChange, collaborationChanges } from "./collaboration-differences";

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
export type LockedCollaborationDraft = {
  organization_id: string; project_id: string; kind: Draft["kind"]; generation: number; revision: number;
  encoded_state: Uint8Array; schema_version: number; draft_generation: number; draft_revision: number;
};
export async function lockedDraft(tx: TransactionSQL, auth: Session, id: string, generation: number) {
  const session = await tx`SELECT kind FROM sessions WHERE id=${auth.id}`;
  if (session[0]?.kind !== "portal") throw new ApiError(401, "Sign in to continue.");
  await contentAccess(tx, auth, id);
  const rows = await tx`SELECT c.organization_id::text,c.project_id::text,c.kind,c.generation,c.revision,d.encoded_state,
    d.schema_version,d.generation AS draft_generation,d.revision AS draft_revision
    FROM contents c JOIN content_drafts d ON d.content_id=c.id WHERE c.id=${id} FOR UPDATE OF c,d`;
  if (!rows[0]) throw unavailableContent();
  const row = rows[0] as LockedCollaborationDraft;
  await assertCurrentSession(tx, auth);
  if (row.generation !== generation || row.draft_generation !== generation || row.revision !== row.draft_revision) throw conflict();
  return row;
}
async function collaborationIdentity(tx: TransactionSQL, userId: string) {
  const user = (await tx`SELECT id::text,name FROM users WHERE id=${userId}`)[0];
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return { user: { id: user.id as string, name: user.name as string } };
}
export function collaborationScratch(state: Uint8Array, update?: Uint8Array) {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    if (update) Y.applyUpdate(doc, update);
    // Yjs retains out-of-order structures and delete sets outside materialized
    // fields. Accepting them could hide invalid data until a later update.
    if (doc.store.pendingStructs || doc.store.pendingDs) throw invalid();
    const encoded = Y.encodeStateAsUpdate(doc);
    if (encoded.byteLength > DRAFT_MAX_STATE_BYTES) throw new ApiError(413, "This Draft exceeds the supported size.");
    return { state: encoded, draft: decodeDraft(encoded), texts: documentTextRecords(doc), sections: documentSectionRecords(doc), steps: documentStepRecords(doc), callouts: documentCalloutRecords(doc), headers: documentHeaderRecords(doc), dividers: documentDividerRecords(doc), gifs: documentGifRecords(doc), chapters: demoChapterRecords(doc), screens: demoScreenRecords(doc) };
  } catch (error) { if (error instanceof ApiError) throw error; throw invalid(); }
  finally { doc.destroy(); }
}
async function validateCollaborationAssets(tx: TransactionSQL, projectId: string, assetIds: string[]) {
  for (const id of assetIds) if (!(await tx`SELECT id FROM media_assets WHERE id=${id} AND project_id=${projectId}`)[0]) throw invalid();
}
export async function loadCollaborationDraft(db: SQL, auth: Session, contentId: string, generation: number, assertOwner?: () => Promise<void>, prepareGuideBodies = false): Promise<CollaborationDraft> {
  checkScope(contentId, generation);
  return authenticatedMutation(db, auth, async tx => {
    const row = await lockedDraft(tx, auth, contentId, generation);
    let current = collaborationScratch(new Uint8Array(row.encoded_state));
    // Only the exclusive initial room loader opts in. This storage preparation
    // has no actor effects and never rewrites immutable historical states.
    if (prepareGuideBodies && current.draft.kind === "demo") {
      const doc = new Y.Doc();
      try {
        Y.applyUpdate(doc, current.state);
        if (prepareDemoGuideBodies(doc)) {
          const prepared = collaborationScratch(Y.encodeStateAsUpdate(doc));
          if (JSON.stringify(prepared.draft) !== JSON.stringify(current.draft)) throw invalid();
          await tx`UPDATE content_drafts SET encoded_state=${prepared.state} WHERE content_id=${contentId}`;
          current = prepared;
        }
      } finally { doc.destroy(); }
    }
    if (current.draft.kind !== row.kind || current.draft.schemaVersion !== row.schema_version) throw invalid();
    await validateCollaborationAssets(tx, row.project_id, retainedDraftAssets(current));
    const who = await collaborationIdentity(tx, auth.user_id);
    await assertOwner?.();
    await assertCurrentSession(tx, auth);
    return { ...current, revision: row.revision, changed: false, identity: who };
  });
}
export async function commitCollaborationUpdate(db: SQL, auth: Session, contentId: string, generation: number, update: Uint8Array, expectedRevision: number, assertOwner?: () => Promise<void>, storage?: MediaStorage): Promise<CollaborationDraft> {
  checkScope(contentId, generation);
  if (!(update instanceof Uint8Array) || !update.byteLength) throw invalid();
  if (update.byteLength > DRAFT_MAX_STATE_BYTES) throw new ApiError(413, "This Draft update exceeds the supported size.");
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw conflict();
  return authenticatedMutation(db, auth, async tx => {
    const row = await lockedDraft(tx, auth, contentId, generation);
    if (row.revision !== expectedRevision) throw conflict();
    const previous = collaborationScratch(new Uint8Array(row.encoded_state)), current = collaborationScratch(previous.state, update);
    assertRawDraftRecords(previous,current);
    if (current.draft.kind !== row.kind || current.draft.schemaVersion !== row.schema_version || !supportedCollaborationChange(previous.draft, current.draft)) throw invalid();
    // Cover selection and native inverses must verify a scoped original before
    // any state/history/Audit write. Clearing a broken cover remains possible.
    if (current.draft.cover && JSON.stringify(previous.draft.cover) !== JSON.stringify(current.draft.cover)) {
      if (!storage) throw new ApiError(422, "Cover image could not be verified. Choose an available Project image.");
      try { await verifiedLibraryScreenshot(tx, storage, row.project_id, current.draft.cover.assetId); }
      catch (error) {
        if (!(error instanceof ApiError)) throw error;
        throw new ApiError(422, "Cover image could not be verified. Choose an available Project image.");
      }
    }
    const receipt = await persistCollaborationDraft(tx, auth, contentId, generation, row, previous, current,
      "content.draft.edited", collaborationChanges(previous.draft, current.draft));
    // Ownership may be lost while tenant/content locks or SQL writes wait. Keep
    // this final guard inside the transaction so rejection rolls everything back.
    await assertOwner?.();
    return receipt;
  });
}

/** Trusted callers validate the permitted change and finish with a lease guard inside this transaction. */
export async function persistCollaborationDraft(tx: TransactionSQL, auth: Session, contentId: string, generation: number,
  row: LockedCollaborationDraft, previous: {state: Uint8Array; draft: Draft}, current: ReturnType<typeof collaborationScratch>,
  operation: string, summary: object): Promise<CollaborationDraft> {
  return persistCollaborationDraftForActor(tx, {
    userId: auth.user_id, assertCurrent: current => assertCurrentSession(current, auth),
  }, contentId, generation, row, previous, current, operation, summary);
}

/** Actor authority is verified by the caller; portal and delegated commands share native persistence. */
export async function persistCollaborationDraftForActor(tx: TransactionSQL,
  actor: { userId: string; assertCurrent(tx: TransactionSQL): Promise<void> }, contentId: string, generation: number,
  row: LockedCollaborationDraft, previous: {state: Uint8Array; draft: Draft}, current: ReturnType<typeof collaborationScratch>,
  operation: string, summary: object): Promise<CollaborationDraft> {
  const assetIds = retainedDraftAssets(current); await validateCollaborationAssets(tx, row.project_id, assetIds);
  // Causal metadata shares even canonical-equal encoded-state transactions.
  await persistScreenshotCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistStepCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistHeaderCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistCalloutCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistTextCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoChapterCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoGuideCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoCtaSaveCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoCtaCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoTextNoteSaveCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoTextNoteCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoHighlightCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoScreenCausality(tx, actor.userId, contentId, generation, previous, current);
  await persistDemoDestinationCausality(tx,actor.userId,contentId,generation,previous,current);
  await persistSectionCausality(tx, actor.userId, contentId, generation, previous, current);
  const changed = JSON.stringify(previous.draft) !== JSON.stringify(current.draft);
  const revision = row.revision + (changed ? 1 : 0), projection = JSON.stringify(current.draft), state = Buffer.from(current.state);
  if (!state.equals(Buffer.from(row.encoded_state))) await tx`UPDATE content_drafts SET encoded_state=${state},projection=${projection}::text::jsonb,revision=${revision} WHERE content_id=${contentId}`;
  if (changed) {
    await tx`UPDATE contents SET title=${current.draft.title},summary=${current.draft.summary},revision=${revision},editor_id=${actor.userId},updated_at=clock_timestamp() WHERE id=${contentId}`;
    const audit = (await tx`INSERT INTO audit_events(actor_id,organization_id,project_id,target_id,operation,summary)
      VALUES (${actor.userId},${row.organization_id},${row.project_id},${contentId},${operation},${JSON.stringify({ kind: row.kind, generation, revision, changes: summary })}::text::jsonb) RETURNING id::text`)[0];
    const history = (await tx`INSERT INTO content_history(content_id,project_id,actor_id,audit_event_id,schema_version,generation,revision,encoded_state,projection)
      VALUES (${contentId},${row.project_id},${actor.userId},${audit.id},${row.schema_version},${generation},${revision},${state},${projection}::text::jsonb) RETURNING id::text`)[0];
    // Only current Draft claims change. Retained history/Publication claims stay
    // protected even when a Step switches to a derivative or another screenshot.
    const existing = await tx`SELECT asset_id::text FROM media_references WHERE project_id=${row.project_id} AND reference_kind='draft' AND reference_id=${contentId}`;
    for (const reference of existing) if (!assetIds.includes(reference.asset_id))
      await tx`DELETE FROM media_references WHERE asset_id=${reference.asset_id} AND project_id=${row.project_id} AND reference_kind='draft' AND reference_id=${contentId}`;
    for (const assetId of assetIds) {
      await protectMediaReference(tx, row.project_id, assetId, "draft", contentId);
      await protectMediaReference(tx, row.project_id, assetId, "history", history.id);
    }
    await tx`UPDATE projects SET revision=revision+1,updated_at=clock_timestamp() WHERE id=${row.project_id}`;
  }
  const who = await collaborationIdentity(tx, actor.userId); await actor.assertCurrent(tx);
  return { ...current, revision, changed, identity: who };
}
