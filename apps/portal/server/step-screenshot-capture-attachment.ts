import type { TransactionSQL } from 'bun';
import { validateStepScreenshotCaptureTarget, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { assertStepScreenshotCaptureTarget } from './step-screenshot-capture-target';

type CaptureAttachmentRow = {
  instanceId: string | null; origin: string | null; organizationId: string | null; projectId: string | null;
  contentId: string | null; generation: number | null; stepId: string | null; baselineDigest: string | null;
  causalSequence: string | null; assetId: string | null;
};
export type CaptureAttachmentScope = {
  instanceId: string; origin: string; organizationId: string; projectId: string;
  contentId: string; generation: number; stepId: string; attachmentAssetId: string;
};
/** Stored receipt facts select the original target; caller supplies only its capture UUID. */
export function checkedStepScreenshotCaptureAttachment(row: CaptureAttachmentRow | undefined, expected: CaptureAttachmentScope): StepScreenshotCaptureTarget {
  if (!row) throw new ApiError(409, 'Confirm the original screenshot before reviewing its attachment.');
  if (!row.projectId) throw new ApiError(410, 'This screenshot operation is no longer available.');
  if (row.instanceId !== expected.instanceId || row.origin !== expected.origin
    || row.organizationId !== expected.organizationId || row.projectId !== expected.projectId
    || row.contentId !== expected.contentId || row.generation !== expected.generation
    || row.stepId !== expected.stepId || row.assetId !== expected.attachmentAssetId)
    throw new ApiError(409, 'This screenshot belongs to another attachment target. Review its original Step.');
  const target = validateStepScreenshotCaptureTarget({ contentId: row.contentId, generation: row.generation,
    stepId: row.stepId, baselineDigest: row.baselineDigest, causalSequence: row.causalSequence });
  if (!target) throw new ApiError(503, 'The original screenshot target could not be checked.');
  return target;
}
/** Caller already holds portal Organization/Project/Draft locks. Do not take the capture
 * operation advisory lock here: Bearer save acquires it before tenant locks. Project locks
 * serialize receipt tombstoning/deletion; an absent committed receipt authorizes nothing. */
export async function resolveStepScreenshotCaptureAttachment(tx: TransactionSQL, auth: Session,
  scope: Omit<CaptureAttachmentScope, 'instanceId' | 'origin'>, operationId: string, origin?: string): Promise<StepScreenshotCaptureTarget> {
  if (!origin) throw new ApiError(503, 'Screenshot attachment is temporarily unavailable.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operationId))
    throw new ApiError(422, 'Review the original screenshot operation.');
  const instanceId = (await tx`SELECT id::text FROM deployment_identity WHERE singleton=true`)[0]?.id;
  if (!instanceId) throw new ApiError(503, 'Screenshot attachment is temporarily unavailable.');
  const row = (await tx`SELECT instance_id::text AS "instanceId",origin,organization_id::text AS "organizationId",
    project_id::text AS "projectId",content_id::text AS "contentId",generation,step_id::text AS "stepId",
    baseline_digest AS "baselineDigest",causal_sequence::text AS "causalSequence",asset_id::text AS "assetId"
    FROM step_screenshot_capture_operations WHERE actor_id=${auth.user_id} AND operation_id=${operationId}::uuid`)[0] as CaptureAttachmentRow | undefined;
  const target = checkedStepScreenshotCaptureAttachment(row, { ...scope, instanceId, origin });
  await assertStepScreenshotCaptureTarget(tx, auth, scope.projectId, target);
  return target;
}
