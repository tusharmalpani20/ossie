import type { SQL, TransactionSQL } from 'bun';
import { decodeDraft, validateCaptureDestinationCollection, type CaptureDestinationContent, type CaptureTarget } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { unavailableContent } from './content-validation';
import { projectAccess } from './projects';

export type CaptureReviewSource = { content: CaptureDestinationContent; state: Uint8Array; schemaVersion: number };
export const unavailableCaptureDestination = () => new ApiError(503, 'The capture destination could not be checked. Try again.');
export function captureReadNotAborted(signal: AbortSignal) {
  if (signal.aborted) throw new ApiError(408, 'The capture destination check was interrupted.');
}
/** Binds saved source identity and versions; geometry helpers still validate the exact requested parent/gap. */
export function checkedCaptureSource(source: CaptureReviewSource, projectId: string, target: CaptureTarget) {
  const page = validateCaptureDestinationCollection({ items: [source.content], total: 1, totalAll: 1, page: 1, pageSize: 25 },
    { projectId, kind: target.kind, q: '', page: 1, pageSize: 25 });
  const content = page?.items[0];
  if (!content || content.id !== target.contentId || source.schemaVersion !== 1 || !(source.state instanceof Uint8Array)) throw unavailableCaptureDestination();
  if (content.generation !== target.expectedGeneration || content.revision !== target.expectedRevision)
    throw new ApiError(409, 'The Draft changed. Review the current destination again.');
  try {
    const draft = decodeDraft(source.state);
    if (draft.kind !== target.kind || draft.title !== content.title) throw unavailableCaptureDestination();
    return { content, state: source.state };
  } catch { throw unavailableCaptureDestination(); }
}
/** Caller must already hold an authenticated transaction; Project/Content/session checks stay here. */
export async function readCaptureDestinationSourceInTransaction(tx: TransactionSQL, auth: Session, projectId: string,
  target: Pick<CaptureTarget, 'contentId' | 'kind'>, signal: AbortSignal): Promise<CaptureReviewSource> {
  captureReadNotAborted(signal);
  const project = await projectAccess(tx, auth, projectId);
  captureReadNotAborted(signal);
  const row = (await tx`SELECT c.id::text,c.project_id::text AS "projectId",c.organization_id::text AS "organizationId",
    c.kind,c.title,c.generation,c.revision,d.schema_version AS "schemaVersion",d.generation AS "draftGeneration",
    d.revision AS "draftRevision",d.project_id::text AS "draftProjectId",d.encoded_state AS state
    FROM contents c JOIN content_drafts d ON d.content_id=c.id
    WHERE c.id=${target.contentId} AND c.project_id=${projectId} AND c.deleted_at IS NULL FOR UPDATE OF c,d`)[0];
  if (!row || row.kind !== target.kind) throw unavailableContent();
  if (row.organizationId !== project.organizationId || row.draftProjectId !== projectId
    || row.generation !== row.draftGeneration || row.revision !== row.draftRevision) throw unavailableCaptureDestination();
  await assertCurrentSession(tx, auth);
  captureReadNotAborted(signal);
  return { content: { id: row.id, projectId: row.projectId, kind: row.kind, title: row.title, generation: row.generation, revision: row.revision },
    state: new Uint8Array(row.state), schemaVersion: row.schemaVersion };
}
/** Active same-Project encoded snapshot. Does not prepare Guide bodies or write any authoring state. */
export async function readCaptureDestinationSource(db: SQL, auth: Session, projectId: string, target: CaptureTarget, signal: AbortSignal): Promise<CaptureReviewSource> {
  captureReadNotAborted(signal);
  return authenticatedMutation(db, auth, tx => readCaptureDestinationSourceInTransaction(tx, auth, projectId, target, signal));
}
