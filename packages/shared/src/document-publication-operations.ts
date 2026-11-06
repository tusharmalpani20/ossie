import { draftId, draftString, invalidDraft } from './draft-validation';
import type { DocumentDraft } from './draft-types';
import type { DocumentPublicationReadiness, DocumentPublicationReadinessIssue } from './document-publication-readiness';

export type DocumentPublicationProposal = { generation: number; revision: number; draftDigest: string };
export type DocumentPublication = {
  id: string; contentId: string; projectId: string; kind: 'document'; title: string; summary: string;
  publishedAt: string; publishedBy: { id: string; name: string };
  source: DocumentPublicationProposal;
  sectionCount: number; blockCount: number; stepCount: number; mediaCount: number;
};
export type DocumentPublicationOperation = { operationId: string; publication: DocumentPublication };
export type DocumentPublicationStatus = { operation: DocumentPublicationOperation | null };
export type DocumentPublicationReviewIssue = DocumentPublicationReadinessIssue | {
  code: 'media-unavailable';
  location: { field: 'cover' };
  assetId: string;
} | {
  code: 'media-unavailable' | 'crop-unpreviewable';
  location: { field: 'image' | 'crop'; sectionId: string; blockId: string };
  assetId: string;
};
export type DocumentPublicationReview = {
  content: { id: string; projectId: string; kind: 'document'; title: string; generation: number; revision: number };
  draft: DocumentDraft;
  source: DocumentPublicationProposal;
  readiness: Omit<DocumentPublicationReadiness, 'issues'> & { issues: DocumentPublicationReviewIssue[] };
  canPublish: boolean;
  /** All retained published versions, newest first. */
  publications: DocumentPublication[];
  latestPublication: DocumentPublication | null;
  changedSincePublication: boolean | null;
};
export type DocumentPublicationDetail = { publication: DocumentPublication; draft: DocumentDraft };

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype)
    return invalidDraft();
  const result = value as Record<string, unknown>;
  if (Object.keys(result).length !== keys.length || Object.keys(result).some(key => !keys.includes(key))) return invalidDraft();
  return result;
}
function integer(value: unknown, minimum = 1): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > 1e9) return invalidDraft();
  return value;
}
function source(value: unknown): DocumentPublicationProposal {
  const p = object(value, ['generation', 'revision', 'draftDigest']);
  if (typeof p.draftDigest !== 'string' || !/^[0-9a-f]{64}$/.test(p.draftDigest)) return invalidDraft();
  return { generation: integer(p.generation), revision: integer(p.revision), draftDigest: p.draftDigest };
}
function label(value: unknown, maximum: number): string {
  const result = draftString(value, 1, maximum);
  if (!result.trim()) return invalidDraft();
  return result;
}

/** A client submits saved-source fences, never a snapshot or publication appearance. */
export function canonicalDocumentPublicationProposal(value: DocumentPublicationProposal & { contentId: string }): string {
  const p = object(value, ['contentId', 'generation', 'revision', 'draftDigest']);
  return JSON.stringify({ contentId: draftId(p.contentId), ...source({ generation: p.generation, revision: p.revision, draftDigest: p.draftDigest }) });
}

/** Validate confirmed metadata before a client treats an unknown Publish as successful. */
export function validateDocumentPublicationOperation(value: unknown): DocumentPublicationOperation {
  const o = object(value, ['operationId', 'publication']);
  if (typeof o.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.operationId)) return invalidDraft();
  const p = object(o.publication, ['id', 'contentId', 'projectId', 'kind', 'title', 'summary', 'publishedAt', 'publishedBy', 'source', 'sectionCount', 'blockCount', 'stepCount', 'mediaCount']);
  if (p.kind !== 'document' || typeof p.publishedAt !== 'string') return invalidDraft();
  const date = new Date(p.publishedAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== p.publishedAt) return invalidDraft();
  const publisher = object(p.publishedBy, ['id', 'name']);
  const sectionCount = integer(p.sectionCount), blockCount = integer(p.blockCount), stepCount = integer(p.stepCount, 0), mediaCount = integer(p.mediaCount, 0);
  // Each image block references at most one original; the optional cover may add one.
  if (stepCount > blockCount || mediaCount > blockCount + 1) return invalidDraft();
  return {
    operationId: o.operationId.toLowerCase(),
    publication: {
      id: draftId(p.id), contentId: draftId(p.contentId), projectId: draftId(p.projectId), kind: 'document',
      title: label(p.title, 255), summary: draftString(p.summary, 0, 2000), publishedAt: p.publishedAt,
      publishedBy: { id: draftId(publisher.id), name: label(publisher.name, 255) }, source: source(p.source),
      sectionCount, blockCount, stepCount, mediaCount,
    },
  };
}
