import type { SQL, TransactionSQL } from 'bun';
import { canonicalAttachmentBaseline, validateStepScreenshotCaptureTarget, type DocumentDraft, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { annotationDigest } from './document-annotations';
import { documentStep, screenshotAuthority, screenshotCurrent } from './document-screenshot';
import { unavailableContent } from './content-validation';

function checkedTarget(value: unknown): StepScreenshotCaptureTarget {
  const checked = validateStepScreenshotCaptureTarget(value);
  if (!checked) throw new ApiError(422, 'Review the original empty Step before taking a screenshot.');
  return checked;
}
/** Match031's empty attachment baseline; title, prose, source and order are not screenshot state. */
export function stepScreenshotCaptureTarget(draft: DocumentDraft, contentId: string, generation: number, stepId: string, causalSequence: string): StepScreenshotCaptureTarget {
  const step = documentStep(draft, stepId);
  if (step.assetId !== null) throw new ApiError(409, 'This Step already has a screenshot. Review its current saved state.');
  return checkedTarget({ contentId, generation, stepId, causalSequence,
    baselineDigest: annotationDigest(canonicalAttachmentBaseline({ assetId: null, annotations: [], altText: step.altText, decorative: false })) });
}
export function assertMatchingStepScreenshotCaptureTarget(current: StepScreenshotCaptureTarget, expected: StepScreenshotCaptureTarget): void {
  const a = checkedTarget(current), b = checkedTarget(expected);
  if (a.contentId !== b.contentId || a.generation !== b.generation || a.stepId !== b.stepId
    || a.baselineDigest !== b.baselineDigest || a.causalSequence !== b.causalSequence)
    throw new ApiError(409, 'This Step changed. Review its current saved state before taking a screenshot.');
}
/** Caller holds the authenticated session transaction. Existing authority is portal/room-only,
 * not a Bearer media permission. Its Draft lock serializes screenshot watermark writers. */
export async function readStepScreenshotCaptureTarget(tx: TransactionSQL, auth: Session, projectId: string, contentId: string, generation: number, stepId: string): Promise<StepScreenshotCaptureTarget> {
  // Validate bounded identifiers before SQL; placeholders are not claimed saved state.
  checkedTarget({ contentId, generation, stepId, baselineDigest: '0'.repeat(64), causalSequence: '0' });
  const row = await screenshotAuthority(tx, auth, contentId);
  if (row.project_id !== projectId) throw unavailableContent();
  if (row.generation !== generation) throw new ApiError(409, 'This Draft changed generation. Reopen its current saved state.');
  const saved = screenshotCurrent(row, contentId);
  // Include every actor, including the author: attach/remove or alt edit/restore must not revive old intent.
  const watermark = (await tx`SELECT COALESCE(MAX(sequence),0)::text AS sequence FROM document_screenshot_watermarks
    WHERE content_id=${contentId} AND generation=${generation} AND step_id=${stepId}`)[0];
  return stepScreenshotCaptureTarget(saved.draft, contentId, generation, stepId, watermark?.sequence);
}
/** Use inside a caller's transaction and perform its final session/owner checks before commit. */
export async function assertStepScreenshotCaptureTarget(tx: TransactionSQL, auth: Session, projectId: string, expected: StepScreenshotCaptureTarget): Promise<StepScreenshotCaptureTarget> {
  const checked = checkedTarget(expected);
  const current = await readStepScreenshotCaptureTarget(tx, auth, projectId, checked.contentId, checked.generation, checked.stepId);
  assertMatchingStepScreenshotCaptureTarget(current, checked);
  return current;
}
/** Read-only portal preparation; no receipt, media write or attachment is created. */
export async function prepareStepScreenshotCaptureTarget(db: SQL, auth: Session, projectId: string, contentId: string, generation: number, stepId: string, assertOwner: () => Promise<void>): Promise<StepScreenshotCaptureTarget> {
  return authenticatedMutation(db, auth, async tx => {
    const target = await readStepScreenshotCaptureTarget(tx, auth, projectId, contentId, generation, stepId);
    await assertOwner();
    await assertCurrentSession(tx, auth);
    return target;
  });
}
