import {
  validateContentDeleteProposal, validateContentRestoreProposal, validateContentLifecycleReceipt,
  type ContentLifecycleReceipt, type ContentLifecycleKind,
} from '@ossie/shared';
import { ApiError } from './core';
import { extensionDigest } from './extension-protocol';

export type ContentLifecycleStoredRecord = {
  actor_id: string; operation_id: string; project_id: string; content_id: string;
  kind: ContentLifecycleKind; action: ContentLifecycleReceipt['action']; proposal_digest: string;
  receipt_text: string; receipt_digest: string; audit_event_id: string;
};
export type ContentLifecycleAuditRecord = {
  id: string; actor_id: string; organization_id: string; project_id: string;
  target_id: string; operation: string; summary: unknown;
};
export type ContentLifecycleExpectedScope = {
  actorId?: string; operationId?: string; contentId: string; projectId: string;
  organizationId: string; kind: ContentLifecycleKind; action?: ContentLifecycleReceipt['action'];
};
export type ContentLifecycleAuditSummary = {
  operationId: string; kind: ContentLifecycleKind; previousLifecycleRevision: number;
  previousLifecycleAuditId: string | null; proposalDigest: string; receiptDigest: string;
};
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
const digest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const conflict = () => new ApiError(409, 'This lifecycle operation could not be confirmed. Check the current state.');
function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

/** Only the validated proposal grammar and key order participate in its identity. */
export function contentLifecycleProposalDigest(contentId: string, action: ContentLifecycleReceipt['action'], proposal: unknown): string {
  const normalized = action === 'delete' ? validateContentDeleteProposal(proposal)
    : action === 'restore' ? validateContentRestoreProposal(proposal) : null;
  if (!id(contentId) || !normalized) throw new ApiError(422, 'Review a valid Content lifecycle proposal.');
  return extensionDigest(JSON.stringify({ contentId, action, proposal: normalized }));
}
function receiptProposalDigest(receipt: ContentLifecycleReceipt): string {
  const { content, dependencies } = receipt.review;
  const source = { kind: content.kind, expectedGeneration: content.generation,
    expectedRevision: content.revision, expectedLifecycleRevision: content.lifecycleRevision - 1 };
  return contentLifecycleProposalDigest(content.id, receipt.action, receipt.action === 'delete'
    ? { ...source, confirmationTitle: content.title, dependencies } : source);
}
export function contentLifecycleAuditSummary(
  receipt: ContentLifecycleReceipt, proposalDigest: string, receiptDigest: string, previousAuditId: string | null,
): ContentLifecycleAuditSummary {
  const validated = validateContentLifecycleReceipt(receipt);
  if (!validated || !digest(proposalDigest) || !digest(receiptDigest)
    || receiptProposalDigest(validated) !== proposalDigest) throw conflict();
  const firstDelete = validated.action === 'delete' && validated.review.content.lifecycleRevision === 2;
  if (firstDelete ? previousAuditId !== null : !id(previousAuditId)) throw conflict();
  return { operationId: validated.operationId, kind: validated.review.content.kind,
    previousLifecycleRevision: validated.review.content.lifecycleRevision - 1,
    previousLifecycleAuditId: previousAuditId, proposalDigest, receiptDigest };
}

/** Compare only the immediate historical transition; current authorization stays with the caller. */
export function validateContentLifecyclePredecessor(
  receiptValue: ContentLifecycleReceipt, previousValue: ContentLifecycleReceipt | null,
): void {
  const receipt = validateContentLifecycleReceipt(receiptValue);
  if (!receipt) throw conflict();
  if (previousValue === null) {
    if (receipt.action !== 'delete' || receipt.review.content.lifecycleRevision !== 2) throw conflict();
    return;
  }
  const previous = validateContentLifecycleReceipt(previousValue);
  if (!previous) throw conflict();
  const currentContent = receipt.review.content, previousContent = previous.review.content;
  if (currentContent.id !== previousContent.id || currentContent.projectId !== previousContent.projectId
    || currentContent.organizationId !== previousContent.organizationId || currentContent.kind !== previousContent.kind
    || currentContent.lifecycleRevision !== previousContent.lifecycleRevision + 1
    || receipt.action === previous.action
    || Date.parse(receipt.review.asOf) < Date.parse(previous.review.asOf)) throw conflict();
  if (currentContent.generation < previousContent.generation || currentContent.revision < previousContent.revision
    || (currentContent.generation === previousContent.generation && currentContent.revision === previousContent.revision
      && currentContent.title !== previousContent.title)) throw conflict();
  if (receipt.action === 'restore' && (currentContent.generation !== previousContent.generation
    || currentContent.revision !== previousContent.revision || currentContent.title !== previousContent.title
    || previousContent.recoveryDeadline === null
    || Date.parse(receipt.review.asOf) >= Date.parse(previousContent.recoveryDeadline))) throw conflict();
}

/** Sealed historical facts only: callers establish current authority and inspect one prior record separately. */
export function validateContentLifecycleRecord(
  rowValue: unknown, auditValue: unknown, expected?: ContentLifecycleExpectedScope, proposalDigest?: string,
): ContentLifecycleReceipt {
  try {
    const row = object(rowValue), audit = object(auditValue);
    if (!row || !audit || !digest(row.proposal_digest) || !digest(row.receipt_digest)
      || !id(row.audit_event_id) || typeof row.receipt_text !== 'string'
      || Buffer.byteLength(row.receipt_text, 'utf8') > 16384
      || extensionDigest(row.receipt_text) !== row.receipt_digest) throw conflict();
    const receipt = validateContentLifecycleReceipt(JSON.parse(row.receipt_text));
    if (!receipt) throw conflict();
    const content = receipt.review.content;
    if (row.actor_id !== receipt.actorId || row.operation_id !== receipt.operationId
      || row.content_id !== content.id || row.project_id !== content.projectId
      || row.kind !== content.kind || row.action !== receipt.action
      || receiptProposalDigest(receipt) !== row.proposal_digest) throw conflict();
    if (proposalDigest !== undefined && (!digest(proposalDigest) || proposalDigest !== row.proposal_digest)) throw conflict();
    if (expected && (expected.contentId !== content.id || expected.projectId !== content.projectId
      || expected.organizationId !== content.organizationId || expected.kind !== content.kind
      || expected.actorId !== undefined && expected.actorId !== receipt.actorId
      || expected.operationId !== undefined && expected.operationId !== receipt.operationId
      || expected.action !== undefined && expected.action !== receipt.action)) throw conflict();
    if (audit.id !== row.audit_event_id || audit.actor_id !== receipt.actorId
      || audit.organization_id !== content.organizationId || audit.project_id !== content.projectId
      || audit.target_id !== content.id
      || audit.operation !== `content.${content.kind}.${receipt.action === 'delete' ? 'deleted' : 'restored'}`) throw conflict();
    const summary = object(audit.summary);
    const keys = ['operationId', 'kind', 'previousLifecycleRevision', 'previousLifecycleAuditId', 'proposalDigest', 'receiptDigest'];
    if (!summary || Object.getPrototypeOf(summary) !== Object.prototype
      || Reflect.ownKeys(summary).length !== keys.length
      || Reflect.ownKeys(summary).some(key => typeof key !== 'string' || !keys.includes(key))) throw conflict();
    const previous = summary.previousLifecycleAuditId;
    if (previous !== null && !id(previous)) throw conflict();
    const required = contentLifecycleAuditSummary(receipt, row.proposal_digest, row.receipt_digest, previous);
    for (const key of keys as Array<keyof ContentLifecycleAuditSummary>) if (summary[key] !== required[key]) throw conflict();
    return receipt;
  } catch { throw conflict(); }
}
