import type { SQL, TransactionSQL } from 'bun';
import { decodeDraft, validateCaptureDestinationCollection, validateStepScreenshotCaptureTarget, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { captureReadNotAborted, readCaptureDestinationSourceInTransaction, unavailableCaptureDestination, type CaptureReviewSource } from './capture-destination-source';
import { assertMatchingStepScreenshotCaptureTarget, stepScreenshotCaptureTarget } from './step-screenshot-capture-target';

function checkedTarget(value: unknown): StepScreenshotCaptureTarget {
  const checked = validateStepScreenshotCaptureTarget(value);
  if (!checked) throw new ApiError(422, 'Review the original empty Step before taking a screenshot.');
  return checked;
}
/** A checked locked snapshot supplies saved state, never the hint's claimed media authority.
 * Current Content revision may advance for unrelated prose/order; screenshot fences must match. */
export function checkedStepScreenshotCaptureBearerTarget(source: CaptureReviewSource, projectId: string, expected: StepScreenshotCaptureTarget, causalSequence: string, signal: AbortSignal): StepScreenshotCaptureTarget {
  captureReadNotAborted(signal);
  const target = checkedTarget(expected);
  const page = validateCaptureDestinationCollection({ items: [source.content], total: 1, totalAll: 1, page: 1, pageSize: 25 },
    { projectId, kind: 'document', q: '', page: 1, pageSize: 25 });
  const content = page?.items[0];
  if (!content || content.id !== target.contentId || source.schemaVersion !== 1 || !(source.state instanceof Uint8Array)) throw unavailableCaptureDestination();
  if (content.generation !== target.generation) throw new ApiError(409, 'This Draft changed generation. Reopen its current saved state.');
  let draft: ReturnType<typeof decodeDraft>;
  try { draft = decodeDraft(source.state); } catch { throw unavailableCaptureDestination(); }
  if (draft.kind !== 'document' || draft.title !== content.title) throw unavailableCaptureDestination();
  const current = stepScreenshotCaptureTarget(draft, content.id, content.generation, target.stepId, causalSequence);
  assertMatchingStepScreenshotCaptureTarget(current, target);
  captureReadNotAborted(signal);
  return current;
}
/** Caller owns the authenticated transaction and any final write/response gates.
 * Independent extension-compatible source locks avoid portal-only lockedDraft entirely. */
export async function readStepScreenshotCaptureBearerTargetInTransaction(tx: TransactionSQL, auth: Session, projectId: string, expected: StepScreenshotCaptureTarget, signal: AbortSignal): Promise<StepScreenshotCaptureTarget> {
  captureReadNotAborted(signal);
  const target = checkedTarget(expected); // Own a copy before the first await.
  const source = await readCaptureDestinationSourceInTransaction(tx, auth, projectId, { contentId: target.contentId, kind: 'document' }, signal);
  captureReadNotAborted(signal);
  // Content/Draft locks held by the source read serialize every screenshot watermark writer.
  const row = (await tx`SELECT COALESCE(MAX(sequence),0)::text AS sequence FROM document_screenshot_watermarks
    WHERE content_id=${target.contentId} AND generation=${target.generation} AND step_id=${target.stepId}`)[0];
  const current = checkedStepScreenshotCaptureBearerTarget(source, projectId, target, row?.sequence, signal);
  await assertCurrentSession(tx, auth);
  captureReadNotAborted(signal);
  return current;
}
export async function readStepScreenshotCaptureBearerTarget(db: SQL, auth: Session, projectId: string, expected: StepScreenshotCaptureTarget, signal: AbortSignal): Promise<StepScreenshotCaptureTarget> {
  captureReadNotAborted(signal);
  const target = checkedTarget(expected);
  return authenticatedMutation(db, auth, async tx => {
    const session = (await tx`SELECT kind FROM sessions WHERE id=${auth.id}`)[0];
    if (session?.kind !== 'extension') throw new ApiError(401, 'Sign in to this instance from the extension.');
    captureReadNotAborted(signal);
    return readStepScreenshotCaptureBearerTargetInTransaction(tx, auth, projectId, target, signal);
  });
}
