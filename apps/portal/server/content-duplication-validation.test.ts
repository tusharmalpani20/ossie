import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { ApiError } from './core';
import { contentDuplicateProposal, contentDuplicateProposalDigest } from './content-duplication-validation';

const sourceContentId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const projectId = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const proposal = { sourceContentId, kind: 'document' as const, generation: 2, revision: 7,
  sourceDigest: 'a'.repeat(64), sourceTitle: '  Saved\nDraft  ', title: '  New copy  ' };

describe('reviewed whole-content duplicate proposal', () => {
  test('keeps the literal saved title and freezes independent normalized input', () => {
    const value = { ...proposal };
    const normalized = contentDuplicateProposal(value);
    expect(normalized).toEqual({ ...proposal, title: 'New copy' });
    expect(value.title).toBe('  New copy  ');
    value.sourceTitle = 'Peer edit';
    expect(normalized.sourceTitle).toBe('  Saved\nDraft  ');
    expect(contentDuplicateProposal({ ...proposal, kind: 'demo', sourceTitle: ' ' }).kind).toBe('demo');
    expect(contentDuplicateProposal({ ...proposal, sourceTitle: 's'.repeat(255), title: 'c'.repeat(255) }).title.length).toBe(255);
  });

  test('rejects malformed scope, stale-review grammar and invalid names with a safe validation error', () => {
    const bad = [null, [], {}, { ...proposal, extra: true }, { ...proposal, sourceContentId: '8'.repeat(26) },
      { ...proposal, kind: 'publication' }, ...[0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '2', NaN].flatMap(value =>
        [{ ...proposal, generation: value }, { ...proposal, revision: value }]),
      ...['A'.repeat(64), 'a'.repeat(63), 'x'.repeat(64)].map(sourceDigest => ({ ...proposal, sourceDigest })),
      ...['', 's'.repeat(256), 'a\0b', null].map(sourceTitle => ({ ...proposal, sourceTitle })),
      ...['', '   ', 'c'.repeat(256), 'a\0b', null].map(title => ({ ...proposal, title }))];
    for (const value of bad) {
      try { contentDuplicateProposal(value); throw new Error('Invalid proposal accepted'); }
      catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(422); }
    }
  });

  test('proposal identity ignores key order and new-name padding but binds every reviewed field and Project', () => {
    const normalized = { ...proposal, title: 'New copy' };
    const expected = createHash('sha256').update(JSON.stringify({ projectId, proposal: normalized })).digest('hex');
    expect(contentDuplicateProposalDigest(projectId, proposal)).toBe(expected);
    expect(contentDuplicateProposalDigest(projectId, { title: 'New copy', sourceTitle: proposal.sourceTitle,
      sourceDigest: proposal.sourceDigest, revision: 7, generation: 2, kind: 'document', sourceContentId })).toBe(expected);
    for (const changed of [{ ...proposal, sourceContentId: projectId }, { ...proposal, kind: 'demo' },
      { ...proposal, generation: 3 }, { ...proposal, revision: 8 }, { ...proposal, sourceDigest: 'b'.repeat(64) },
      { ...proposal, sourceTitle: 'Saved Draft' }, { ...proposal, title: 'Other copy' }])
      expect(contentDuplicateProposalDigest(projectId, changed)).not.toBe(expected);
    expect(contentDuplicateProposalDigest(sourceContentId, proposal)).not.toBe(expected);
    expect(() => contentDuplicateProposalDigest('invalid', proposal)).toThrow(ApiError);
  });
});
