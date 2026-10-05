import { ApiError } from './core';
import { draftIdPattern } from './content-validation';
import { extensionDigest } from './extension-protocol';

export type ContentDuplicateProposal = {
  sourceContentId: string; kind: 'document' | 'demo'; generation: number; revision: number;
  sourceDigest: string; sourceTitle: string; title: string;
};
const fields = ['sourceContentId', 'kind', 'generation', 'revision', 'sourceDigest', 'sourceTitle', 'title'];
const invalid = () => new ApiError(422, 'Review the exact saved Draft before duplicating it.');
export function contentDuplicateProposal(value: unknown): ContentDuplicateProposal {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const body = value as Record<string, unknown>;
  if (Object.keys(body).length !== fields.length || !fields.every(field => Object.hasOwn(body, field))) throw invalid();
  if (typeof body.sourceContentId !== 'string' || !draftIdPattern.test(body.sourceContentId)
    || (body.kind !== 'document' && body.kind !== 'demo')
    || !Number.isSafeInteger(body.generation) || Number(body.generation) < 1
    || !Number.isSafeInteger(body.revision) || Number(body.revision) < 1
    || typeof body.sourceDigest !== 'string' || !/^[0-9a-f]{64}$/.test(body.sourceDigest)
    || typeof body.sourceTitle !== 'string' || !body.sourceTitle.length || body.sourceTitle.length > 255
    || body.sourceTitle.includes('\0')) throw invalid();
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 255 || typeof body.title !== 'string' || body.title.includes('\0'))
    throw new ApiError(422, 'Check the highlighted field.', { title: 'Enter a title of 1–255 characters.' });
  // Saved labels remain literal; only the newly created name uses creation trimming.
  return { sourceContentId: body.sourceContentId, kind: body.kind, generation: Number(body.generation),
    revision: Number(body.revision), sourceDigest: body.sourceDigest, sourceTitle: body.sourceTitle, title };
}
export function contentDuplicateProposalDigest(projectId: string, value: unknown): string {
  if (!draftIdPattern.test(projectId)) throw invalid();
  return extensionDigest(JSON.stringify({ projectId, proposal: contentDuplicateProposal(value) }));
}
