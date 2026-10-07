import type { DocumentCrop } from './draft-types';
import { validateDocumentCrop } from './document-annotations';
import { draftDimension, draftId, invalidDraft } from './draft-validation';

export type CaptureRedactionProposal = {
  actionId: string;
  sourceAssetId: string;
  region: DocumentCrop;
  confirmation: true;
};
export type CaptureRedactionOperation = {
  operationId: string;
  captureSessionId: string;
  actionId: string;
  sourceAssetId: string;
  assetId: string;
  proposalDigest: string;
  width: number;
  height: number;
  createdAt: string;
};
export type CaptureRedactionScope = Pick<CaptureRedactionOperation,
  'operationId' | 'captureSessionId' | 'actionId' | 'sourceAssetId' | 'proposalDigest'>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = /^[0-9a-f]{64}$/;

/** Do not execute accessors while checking untrusted proposal/receipt data. */
function exact(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return invalidDraft();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return invalidDraft();
  const descriptors = Object.getOwnPropertyDescriptors(value), fields = Reflect.ownKeys(value);
  if (fields.length !== keys.length || fields.some(key => typeof key !== 'string' || !keys.includes(key)
    || !descriptors[key]?.enumerable || !('value' in descriptors[key]!))) return invalidDraft();
  return value as Record<string, unknown>;
}
function operationId(value: unknown): string {
  if (typeof value !== 'string' || !uuid.test(value)) return invalidDraft();
  return value.toLowerCase();
}
function proposalDigest(value: unknown): string {
  if (typeof value !== 'string' || !digest.test(value)) return invalidDraft();
  return value;
}
function instant(value: unknown): string {
  if (typeof value !== 'string' || value.length > 40 || !Number.isFinite(Date.parse(value))
    || new Date(value).toISOString() !== value) return invalidDraft();
  return value;
}

/** Copy transient review intent before any asynchronous storage or network work. */
export function validateCaptureRedactionProposal(value: unknown): CaptureRedactionProposal {
  const p = exact(value, ['actionId', 'sourceAssetId', 'region', 'confirmation']);
  if (p.confirmation !== true) return invalidDraft();
  const region = validateDocumentCrop(exact(p.region, ['x', 'y', 'width', 'height']));
  return { actionId: draftId(p.actionId), sourceAssetId: draftId(p.sourceAssetId), region, confirmation: true };
}

/** Fixed intent binds the immutable confirmed action; no replacement asset is admitted. */
export function canonicalCaptureRedactionProposal(value: CaptureRedactionProposal & { captureSessionId: string }): string {
  const p = exact(value, ['captureSessionId', 'actionId', 'sourceAssetId', 'region', 'confirmation']);
  const proposal = validateCaptureRedactionProposal({ actionId: p.actionId, sourceAssetId: p.sourceAssetId, region: p.region, confirmation: p.confirmation });
  return JSON.stringify({ captureSessionId: draftId(p.captureSessionId), ...proposal });
}

/** A receipt is selectable only after every frozen actor-held scope fact matches. */
export function validateCaptureRedactionOperation(value: unknown, scope: CaptureRedactionScope): CaptureRedactionOperation | null {
  try {
    const frozen = exact(scope, ['operationId', 'captureSessionId', 'actionId', 'sourceAssetId', 'proposalDigest']);
    const expected = { operationId: operationId(frozen.operationId), captureSessionId: draftId(frozen.captureSessionId),
      actionId: draftId(frozen.actionId), sourceAssetId: draftId(frozen.sourceAssetId), proposalDigest: proposalDigest(frozen.proposalDigest) };
    const row = exact(value, ['operationId', 'captureSessionId', 'actionId', 'sourceAssetId', 'assetId', 'proposalDigest', 'width', 'height', 'createdAt']);
    const result = { operationId: operationId(row.operationId), captureSessionId: draftId(row.captureSessionId),
      actionId: draftId(row.actionId), sourceAssetId: draftId(row.sourceAssetId), assetId: draftId(row.assetId),
      proposalDigest: proposalDigest(row.proposalDigest), width: draftDimension(row.width), height: draftDimension(row.height), createdAt: instant(row.createdAt) };
    if (result.sourceAssetId === result.assetId || result.operationId !== expected.operationId
      || result.captureSessionId !== expected.captureSessionId || result.actionId !== expected.actionId
      || result.sourceAssetId !== expected.sourceAssetId || result.proposalDigest !== expected.proposalDigest) return null;
    return result;
  } catch { return null; }
}
