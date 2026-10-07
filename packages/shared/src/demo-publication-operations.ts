import { draftId, draftString, invalidDraft } from './draft-validation';
import type { DemoDraft } from './draft-types';
import type { DemoPublicationReadiness, DemoPublicationReadinessIssue } from './demo-publication-readiness';

export type DemoPublicationProposal = { generation: number; revision: number; draftDigest: string };
export type DemoPublication = {
  id: string; contentId: string; projectId: string; kind: 'demo'; title: string; summary: string;
  publishedAt: string; publishedBy: { id: string; name: string }; source: DemoPublicationProposal;
  chapterCount: number; screenCount: number; overlayCount: number; mediaCount: number;
};
export type DemoPublicationOperation = { operationId: string; publication: DemoPublication };
export type DemoPublicationStatus = { operation: DemoPublicationOperation | null };
export type DemoPublicationReviewIssue = DemoPublicationReadinessIssue | {
  code: 'media-unavailable';
  location: { field: 'cover' };
  assetId: string;
} | {
  code: 'media-unavailable' | 'image-dimensions-mismatch';
  location: { field: 'image'; chapterId: string; screenId: string };
  assetId: string;
} | {
  code: 'presentation-unavailable';
  location: { field: 'crop'; chapterId: string; screenId: string };
  assetId: string;
};
export type DemoPublicationReview = {
  content: { id: string; projectId: string; kind: 'demo'; title: string; generation: number; revision: number };
  draft: DemoDraft; source: DemoPublicationProposal;
  readiness: Omit<DemoPublicationReadiness, 'issues'> & { issues: DemoPublicationReviewIssue[] };
  canPublish: boolean; latestPublication: DemoPublication | null; changedSincePublication: boolean | null;
};
export type DemoPublicationDetail = { publication: DemoPublication; draft: DemoDraft };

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
function source(value: unknown): DemoPublicationProposal {
  const p = object(value, ['generation', 'revision', 'draftDigest']);
  if (typeof p.draftDigest !== 'string' || !/^[0-9a-f]{64}$/.test(p.draftDigest)) return invalidDraft();
  return { generation: integer(p.generation), revision: integer(p.revision), draftDigest: p.draftDigest };
}
function label(value: unknown, maximum: number): string {
  const result = draftString(value, 1, maximum);
  if (!result.trim()) return invalidDraft();
  return result;
}

/** Publish submits exact saved-source fences; the server supplies content and current appearance. */
export function canonicalDemoPublicationProposal(value: DemoPublicationProposal & { contentId: string }): string {
  const p = object(value, ['contentId', 'generation', 'revision', 'draftDigest']);
  return JSON.stringify({ contentId: draftId(p.contentId), ...source({ generation: p.generation, revision: p.revision, draftDigest: p.draftDigest }) });
}

/** A recovered operation is confirmed only after its immutable metadata passes this boundary. */
export function validateDemoPublicationOperation(value: unknown): DemoPublicationOperation {
  const o = object(value, ['operationId', 'publication']);
  if (typeof o.operationId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.operationId)) return invalidDraft();
  const p = object(o.publication, ['id', 'contentId', 'projectId', 'kind', 'title', 'summary', 'publishedAt', 'publishedBy', 'source', 'chapterCount', 'screenCount', 'overlayCount', 'mediaCount']);
  if (p.kind !== 'demo' || typeof p.publishedAt !== 'string') return invalidDraft();
  const date = new Date(p.publishedAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== p.publishedAt) return invalidDraft();
  const publisher = object(p.publishedBy, ['id', 'name']);
  const chapterCount = integer(p.chapterCount), screenCount = integer(p.screenCount), overlayCount = integer(p.overlayCount), mediaCount = integer(p.mediaCount, 0);
  // Screenshot Screens reference originals; authored cards need none. The optional cover may add one.
  // Repeated originals still count once.
  if (mediaCount > screenCount + 1) return invalidDraft();
  return { operationId: o.operationId.toLowerCase(), publication: {
    id: draftId(p.id), contentId: draftId(p.contentId), projectId: draftId(p.projectId), kind: 'demo',
    title: label(p.title, 255), summary: draftString(p.summary, 0, 2000), publishedAt: p.publishedAt,
    publishedBy: { id: draftId(publisher.id), name: label(publisher.name, 255) }, source: source(p.source),
    chapterCount, screenCount, overlayCount, mediaCount,
  } };
}
