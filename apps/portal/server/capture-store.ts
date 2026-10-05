import type { TransactionSQL } from "bun";
import { ApiError, assertCurrentSession, type Session } from "./core";
import { projectAccess } from "./projects";
import { readStoredCaptureDestination } from "./capture-session-destination";
import { readAsset } from "./media-assets";

export const unavailableCapture = () => new ApiError(404, "This Capture Session is unavailable.");
export const expiredCapture = () => new ApiError(410, "This capture operation is no longer available. Start a new Capture Session.");
export async function captureOperationLock(tx: TransactionSQL, actorId: string, operationId: string, kind: "create" | "action") {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`${actorId}:capture-${kind}:${operationId}`},0))`;
}
export async function captureReceipt(tx: TransactionSQL, id: string) {
  const rows = await tx`SELECT id::text,instance_id::text AS "instanceId",origin,organization_id::text AS "organizationId",project_id::text AS "projectId",kind,
    CASE WHEN state<>'finished' AND recovery_deadline<=clock_timestamp() THEN 'expired' ELSE state END AS state,
    finished_content_id::text AS "contentId",finished_at AS "finishedAt",
    destination_type AS "destinationType",frozen_destination AS "frozenDestination",
    revision,confirmed_count AS "confirmedCount",started_at AS "startedAt",updated_at AS "updatedAt",recovery_deadline AS "recoveryDeadline"
    FROM capture_sessions WHERE id=${id}`;
  if (!rows[0]) throw unavailableCapture();
  const {destinationType,frozenDestination,...receipt}=rows[0];
  const destination=readStoredCaptureDestination({...receipt,destinationType,frozenDestination});
  return destination ? {...receipt,destination} : receipt;
}
export async function captureAccess(tx: TransactionSQL, auth: Session, id: string, instanceId: string, origin: string) {
  const scope = await tx`SELECT project_id::text,actor_id::text,instance_id::text,origin FROM capture_sessions WHERE id=${id}`;
  if (!scope[0] || scope[0].actor_id !== auth.user_id || scope[0].instance_id !== instanceId || scope[0].origin !== origin) throw unavailableCapture();
  const project = await projectAccess(tx, auth, scope[0].project_id);
  const rows = await tx`SELECT actor_id::text,instance_id::text,origin FROM capture_sessions WHERE id=${id} FOR UPDATE`;
  await assertCurrentSession(tx, auth);
  if (!rows[0] || rows[0].actor_id !== auth.user_id || rows[0].instance_id !== instanceId || rows[0].origin !== origin) throw unavailableCapture();
  const captureSession = await captureReceipt(tx, id);
  await assertCurrentSession(tx, auth);
  return { project, captureSession };
}
export async function requireLiveCapture(tx: TransactionSQL, id: string) {
  const rows = await tx`SELECT id FROM capture_sessions WHERE id=${id} AND state NOT IN ('expired','finished') AND recovery_deadline>clock_timestamp()`;
  if (!rows[0]) throw expiredCapture();
}
export async function actionReceipt(tx: TransactionSQL, actionId: string) {
  const actions = await tx`SELECT id::text,session_id::text AS "captureSessionId",project_id::text AS "projectId",sequence,asset_id::text AS "assetId",
    instruction,page_title AS "pageTitle",source_url AS "sourceUrl",json_build_object('width',viewport_width,'height',viewport_height) AS viewport,
    json_build_object('x',click_x,'y',click_y) AS click,json_build_object('tag',target_tag,'role',target_role) AS target,captured_at AS "capturedAt",created_at AS "createdAt"
    FROM capture_actions WHERE id=${actionId}`;
  if (!actions[0]) throw expiredCapture();
  const captureSession = await captureReceipt(tx, actions[0].captureSessionId);
  return { action: actions[0], asset: actions[0].assetId ? await readAsset(tx, actions[0].projectId, actions[0].assetId) : null, confirmedCount: captureSession.confirmedCount };
}
