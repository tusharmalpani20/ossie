import { expect, test } from 'bun:test';
import { canonicalDemoPublicationProposal, validateDemoPublicationOperation } from './demo-publication-operations';

const contentId = '01J00000000000000000000001';
const source = { generation: 2, revision: 17, draftDigest: 'a'.repeat(64) };
function operation() {
  return { operationId: 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE', publication: {
    id: '01J00000000000000000000002', contentId, projectId: '01J00000000000000000000003', kind: 'demo' as const,
    title: '  Café 安全  ', summary: '', publishedAt: '2026-10-04T12:34:56.789Z',
    publishedBy: { id: '01J00000000000000000000004', name: 'Publishing owner' }, source: { ...source },
    chapterCount: 3, screenCount: 4, overlayCount: 2, mediaCount: 2,
  } };
}

test('canonical Demo Publish binds saved source and excludes client snapshots or appearance', () => {
  expect(canonicalDemoPublicationProposal({ draftDigest: source.draftDigest, contentId, revision: 17, generation: 2 }))
    .toBe('{"contentId":"01J00000000000000000000001","generation":2,"revision":17,"draftDigest":"' + 'a'.repeat(64) + '"}');
  for (const extra of [{ draft: {} }, { theme: 'ossie-pop' }, { fontPair: 'atelier' }, { publicationId: contentId }])
    expect(() => canonicalDemoPublicationProposal({ contentId, ...source, ...extra })).toThrow();
  for (const bad of [{ generation: 0 }, { revision: Number.MAX_SAFE_INTEGER }, { draftDigest: 'A'.repeat(64) }, { contentId: 'other-demo' }])
    expect(() => canonicalDemoPublicationProposal({ contentId, ...source, ...bad })).toThrow();
});

test('Demo recovery metadata preserves literal title/source and independent counts', () => {
  const value = operation(), before = JSON.stringify(value);
  const result = validateDemoPublicationOperation(value);
  expect(result.operationId).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  expect(result.publication).toEqual(value.publication);
  expect(JSON.stringify(value)).toBe(before);
  result.publication.source.revision = 99;
  result.publication.publishedBy.name = 'Changed result';
  expect(JSON.stringify(value)).toBe(before);
});

test('wrong-kind, extra appearance, impossible counts and malformed attribution cannot confirm Publish', () => {
  for (const bad of [
    { kind: 'document' }, { theme: 'quiet-current' }, { chapterCount: 0 }, { screenCount: 0 },
    { overlayCount: 0 }, { mediaCount: 6 }, { mediaCount: -1 }, { screenCount: 1.5 },
    { title: '\t ' }, { summary: '\0' }, { publishedAt: '2026-10-04' },
    { source: { ...source, revision: -1 } }, { publishedBy: { id: contentId, name: ' ' } },
    { publishedBy: { id: contentId, name: 'Owner', email: 'private@example.test' } },
  ]) expect(() => validateDemoPublicationOperation({ ...operation(), publication: { ...operation().publication, ...bad } })).toThrow();
  expect(() => validateDemoPublicationOperation({ ...operation(), operationId: 'new-attempt' })).toThrow();
});

test('confirmed Demo counts allow one distinct cover original beyond Screen images', () => {
  const value = operation(); value.publication.mediaCount = 5;
  expect(validateDemoPublicationOperation(value).publication.mediaCount).toBe(5);
  expect(() => validateDemoPublicationOperation({ ...value, publication: { ...value.publication, mediaCount: 6 } })).toThrow();
});

test('card-only publication recovery accepts zero originals while retaining positive Screen and action counts', () => {
  const value = operation();
  value.publication.mediaCount = 0;
  expect(validateDemoPublicationOperation(value).publication).toEqual(value.publication);
  for (const bad of [{ screenCount: 0 }, { overlayCount: 0 }, { mediaCount: -1 }, { mediaCount: 0.5 }]) {
    expect(() => validateDemoPublicationOperation({ ...value, publication: { ...value.publication, ...bad } })).toThrow();
  }
});
