export type StepScreenshotCaptureTarget = { contentId: string; generation: number; stepId: string; baselineDigest: string; causalSequence: string };
export type StepScreenshotCaptureHint = { version: 1; origin: string; projectId: string; actorUserId: string; organizationId: string; target: StepScreenshotCaptureTarget };
export type StepScreenshotCaptureScope = { origin: string; projectId: string; actorUserId: string; organizationId: string; contentId?: string };
export type StepScreenshotCaptureReturn = { projectId: string; contentId: string; stepId: string; captureOperationId: string };
export type StepScreenshotCaptureReturnScope = { origin: string; projectId: string; contentId: string; stepId: string };
export type StepScreenshotCaptureAttachmentDestination = { attachmentAssetId: string; captureOperationId: string };
export const STEP_SCREENSHOT_CAPTURE_HINT_ATTRIBUTE = 'data-ossie-step-screenshot-capture-hint';
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function plainData(value: unknown, keys: string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(key => {
    if (typeof key !== 'string' || !keys.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
}
function canonicalOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false;
  const url = new URL(value), loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.origin !== value || url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || !(url.protocol === 'https:' || url.protocol === 'http:' && loopback)) return false;
  return !!url.hostname && (loopback || url.hostname.includes('.') || url.hostname.startsWith('['))
    && (url.hostname.startsWith('[') || url.hostname.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part)));
}
/** The decimal fence is compared without conversion through a lossy JavaScript number. */
function causalSequence(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 19 && /^(?:0|[1-9][0-9]*)$/.test(value)
    && (value.length < 19 || value <= '9223372036854775807');
}
export function validateStepScreenshotCaptureTarget(value: unknown): StepScreenshotCaptureTarget | null {
  try {
    if (!plainData(value, ['contentId', 'generation', 'stepId', 'baselineDigest', 'causalSequence'])
      || !id(value.contentId) || !id(value.stepId) || typeof value.generation !== 'number'
      || !Number.isInteger(value.generation) || value.generation < 1 || value.generation > 1_000_000_000
      || typeof value.baselineDigest !== 'string' || !/^[a-f0-9]{64}$/.test(value.baselineDigest)
      || !causalSequence(value.causalSequence)) return null;
    return { contentId: value.contentId, generation: value.generation, stepId: value.stepId,
      baselineDigest: value.baselineDigest, causalSequence: value.causalSequence };
  } catch { return null; }
}
/** A copied one-shot intent is never workflow Start, media or attachment authority. */
export function validateStepScreenshotCaptureHint(value: unknown, expected: StepScreenshotCaptureScope): StepScreenshotCaptureHint | null {
  try {
    if (!plainData(value, ['version', 'origin', 'projectId', 'actorUserId', 'organizationId', 'target']) || value.version !== 1
      || !canonicalOrigin(value.origin) || value.origin !== expected.origin
      || !id(value.projectId) || value.projectId !== expected.projectId
      || !id(value.actorUserId) || value.actorUserId !== expected.actorUserId
      || !id(value.organizationId) || value.organizationId !== expected.organizationId) return null;
    const target = validateStepScreenshotCaptureTarget(value.target);
    if (!target || expected.contentId !== undefined && target.contentId !== expected.contentId) return null;
    return { version: 1, origin: value.origin, projectId: value.projectId, actorUserId: value.actorUserId,
      organizationId: value.organizationId, target };
  } catch { return null; }
}
export function parseStepScreenshotCaptureHint(value: unknown, expected: StepScreenshotCaptureScope): StepScreenshotCaptureHint | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try { return validateStepScreenshotCaptureHint(JSON.parse(value), expected); } catch { return null; }
}
/** Receipt identifiers only select the original portal review; the server independently authorizes it. */
export function validateStepScreenshotCaptureReturn(value: unknown, expected: StepScreenshotCaptureReturnScope): StepScreenshotCaptureReturn | null {
  try {
    if (!canonicalOrigin(expected.origin) || !plainData(value, ['projectId', 'contentId', 'stepId', 'captureOperationId'])
      || !id(value.projectId) || value.projectId !== expected.projectId
      || !id(value.contentId) || value.contentId !== expected.contentId
      || !id(value.stepId) || value.stepId !== expected.stepId || !uuid(value.captureOperationId)) return null;
    return { projectId: value.projectId, contentId: value.contentId, stepId: value.stepId, captureOperationId: value.captureOperationId };
  } catch { return null; }
}
export function parseStepScreenshotCaptureReturn(value: unknown, expected: StepScreenshotCaptureReturnScope): StepScreenshotCaptureReturn | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    if (!canonicalOrigin(expected.origin)) return null;
    const url = new URL(value);
    if (url.origin !== expected.origin || url.username || url.password || url.hash || url.href !== value
      || url.pathname !== `/projects/${expected.projectId}`) return null;
    const entries = [...url.searchParams];
    if (entries.length !== 4 || entries.map(([key]) => key).join(',') !== 'view,contentId,stepId,captureOperationId'
      || url.searchParams.get('view') !== 'documents') return null;
    const checked = validateStepScreenshotCaptureReturn({ projectId: expected.projectId, contentId: url.searchParams.get('contentId'),
      stepId: url.searchParams.get('stepId'), captureOperationId: url.searchParams.get('captureOperationId') }, expected);
    if (!checked || value !== `${expected.origin}/projects/${checked.projectId}?view=documents&contentId=${checked.contentId}&stepId=${checked.stepId}&captureOperationId=${checked.captureOperationId}`) return null;
    return checked;
  } catch { return null; }
}
/** Cookie-authorized mapping only; subsequent attachment review independently
 * verifies the original receipt, target, image and current author authority. */
export function validateStepScreenshotCaptureAttachmentDestination(value: unknown, operationId: string): StepScreenshotCaptureAttachmentDestination | null {
  try {
    if (!uuid(operationId) || !plainData(value, ['attachmentAssetId', 'captureOperationId'])
      || !id(value.attachmentAssetId) || value.captureOperationId !== operationId) return null;
    return { attachmentAssetId: value.attachmentAssetId, captureOperationId: operationId };
  } catch { return null; }
}

export type StepScreenshotCaptureOperationScope = {
  instanceId: string; origin: string; organizationId: string; projectId: string;
  operationId: string; target: StepScreenshotCaptureTarget;
};
export type StepScreenshotCaptureOperation = StepScreenshotCaptureOperationScope & {
  assetId: string; duplicate: boolean; createdAt: string;
};
/** Protected reply validation only. Actor/session authority remains with the caller's private frozen scope. */
export function validateStepScreenshotCaptureOperation(value: unknown, expected: StepScreenshotCaptureOperationScope): StepScreenshotCaptureOperation | null {
  try {
    if (!plainData(value, ['operationId', 'instanceId', 'origin', 'organizationId', 'projectId', 'target', 'assetId', 'duplicate', 'createdAt'])
      || !uuid(value.operationId) || value.operationId !== expected.operationId
      || !id(value.instanceId) || value.instanceId !== expected.instanceId
      || !canonicalOrigin(value.origin) || value.origin !== expected.origin
      || !id(value.organizationId) || value.organizationId !== expected.organizationId
      || !id(value.projectId) || value.projectId !== expected.projectId
      || !id(value.assetId) || typeof value.duplicate !== 'boolean'
      || typeof value.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.createdAt)) return null;
    const date = new Date(value.createdAt);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== value.createdAt) return null;
    const target = validateStepScreenshotCaptureTarget(value.target), original = validateStepScreenshotCaptureTarget(expected.target);
    if (!target || !original || target.contentId !== original.contentId || target.generation !== original.generation
      || target.stepId !== original.stepId || target.baselineDigest !== original.baselineDigest || target.causalSequence !== original.causalSequence) return null;
    return { operationId: value.operationId, instanceId: value.instanceId, origin: value.origin, organizationId: value.organizationId,
      projectId: value.projectId, target, assetId: value.assetId, duplicate: value.duplicate, createdAt: value.createdAt };
  } catch { return null; }
}
