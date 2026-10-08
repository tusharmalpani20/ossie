import type { SQL } from 'bun';
import { validateStepScreenshotCaptureAttachmentDestination } from '@ossie/shared';
import { ApiError, assertCurrentSession, authenticatedMutation, type Session } from './core';
import { readStepScreenshotCaptureTarget } from './step-screenshot-capture-target';
import { resolveStepScreenshotCaptureAttachment } from './step-screenshot-capture-attachment';

/** Prepare fresh031 review only. Never insert this lookup before exact recovery
 * of an already submitted attachment proposal, whose Step may now be populated. */
export async function prepareStepScreenshotCaptureAttachment(db: SQL, auth: Session, projectId: string,
  contentId: string, generation: number, stepId: string, captureOperationId: string,
  origin: string | undefined, assertOwner: () => Promise<void>) {
  if (!origin) throw new ApiError(503, 'Screenshot attachment is temporarily unavailable.');
  if (typeof captureOperationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(captureOperationId))
    throw new ApiError(422, 'Review the original screenshot operation.');
  return authenticatedMutation(db, auth, async tx => {
    // Existing Organization→Project→Draft authority locks precede receipt lookup.
    await readStepScreenshotCaptureTarget(tx, auth, projectId, contentId, generation, stepId);
    const organizationId = (await tx`SELECT organization_id::text AS id FROM projects WHERE id=${projectId}`)[0]?.id;
    const row = (await tx`SELECT asset_id::text AS "attachmentAssetId",project_id::text AS "projectId"
      FROM step_screenshot_capture_operations WHERE actor_id=${auth.user_id} AND operation_id=${captureOperationId}::uuid`)[0];
    if (!row) throw new ApiError(409, 'Confirm the original screenshot before reviewing its attachment.');
    if (!row.projectId) throw new ApiError(410, 'This screenshot operation is no longer available.');
    const destination = validateStepScreenshotCaptureAttachmentDestination({ attachmentAssetId: row.attachmentAssetId, captureOperationId }, captureOperationId);
    if (!destination || !organizationId) throw new ApiError(503, 'The original screenshot receipt could not be checked.');
    // Do not acquire the capture-operation advisory lock: Bearer saves acquire
    // it before tenant locks. Project locks already serialize receipt tombstones.
    await resolveStepScreenshotCaptureAttachment(tx, auth, { organizationId, projectId, contentId,
      generation, stepId, attachmentAssetId: destination.attachmentAssetId }, captureOperationId, origin);
    await assertOwner();
    await assertCurrentSession(tx, auth);
    return destination;
  });
}
