import { expect, test } from 'bun:test';
import { buildCaptureDraft, decodeDraft, type DraftKind } from '@ossie/shared';
import { ApiError, type Session } from './core';
import { captureDestinationReviewRoutes, type CaptureReviewSource, type ExistingCaptureDestination } from './capture-destination-review';

let sequence = 0;
const ulid = () => `01K6M000000000000000000${String(++sequence).padStart(3, '0')}`;
const projectId = ulid(), contentId = ulid();
const auth: Session = { id: ulid(), user_id: ulid(), active_organization_id: ulid(), name: 'Editor', email: 'editor@example.test' };
const path = `/api/extension/projects/${projectId}/capture-destinations/${contentId}/review`;
function fixture(kind: DraftKind) {
  const bootstrap = buildCaptureDraft(kind, '  Article references  ', 'Private summary', ['Before', 'After'].map(instruction => ({
    assetId: ulid(), width: 800, height: 600, instruction, altText: 'Private alt', sourceUrl: 'https://example.test/private', click: { x: .5, y: .5 },
  })));
  const draft = decodeDraft(bootstrap.state);
  const parent = draft.kind === 'document' ? draft.sections[0]! : draft.chapters[0]!;
  const entries = draft.kind === 'document' ? draft.sections[0]!.blocks : draft.chapters[0]!.screens;
  const params = new URLSearchParams({ kind, generation: '2', revision: '9', parentId: parent.id, previousId: entries[0]!.id, nextId: entries[1]!.id });
  const source: CaptureReviewSource = { content: { id: contentId, projectId, kind, title: draft.title, generation: 2, revision: 9 }, state: bootstrap.state, schemaVersion: 1 };
  return { source, params, parent, entries };
}
const request = (params: URLSearchParams, method = 'GET', signal?: AbortSignal) => new Request(`https://ossie.example.test${path}?${params}`, { method, signal });
async function rejects(run: () => Promise<unknown>, status: number) {
  try { await run(); throw Error('Expected rejection'); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); expect((error as ApiError).data).toBeUndefined(); }
}

test('fixed review GET binds actor and exact scope and derives minimal both-kind gaps from authoritative encoded bytes', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const { source, params, parent, entries } = fixture(kind); const before = new Uint8Array(source.state); let calls = 0;
    const response = await captureDestinationReviewRoutes(request(params), auth, async (actor, project, target, signal) => {
      calls++; expect(actor).toBe(auth); expect(project).toBe(projectId); expect(signal.aborted).toBe(false);
      const expected: ExistingCaptureDestination = kind === 'document'
        ? { type: 'existing', kind, contentId, expectedGeneration: 2, expectedRevision: 9,
          placement: { sectionId: parent.id, previousBlockId: entries[0]!.id, nextBlockId: entries[1]!.id } }
        : { type: 'existing', kind, contentId, expectedGeneration: 2, expectedRevision: 9,
          placement: { chapterId: parent.id, previousScreenId: entries[0]!.id, nextScreenId: entries[1]!.id } };
      expect(target).toEqual(expected);
      return source;
    });
    expect(calls).toBe(1); expect(response?.status).toBe(200); expect(response?.headers.get('Cache-Control')).toBe('no-store, private');
    expect(await response?.json()).toEqual({ content: source.content, gap: { kind, parent: { id: parent.id, title: parent.title, position: 1 }, position: 2,
      previous: { id: entries[0]!.id, type: kind === 'document' ? 'step' : 'screen', title: 'Before', position: 1, ordinal: 1 },
      next: { id: entries[1]!.id, type: kind === 'document' ? 'step' : 'screen', title: 'After', position: 2, ordinal: 2 } } });
    expect(source.state).toEqual(before);
  }
});
test('only exact GET and complete bounded single query values can reach the review reader', async () => {
  const { params, source } = fixture('document'); let calls = 0; const read = async () => { calls++; return source; };
  expect(await captureDestinationReviewRoutes(new Request(`https://ossie.example.test${path}/extra`), auth, read)).toBeNull();
  await rejects(() => captureDestinationReviewRoutes(request(params, 'POST'), auth, read), 404);
  await rejects(() => captureDestinationReviewRoutes(request(params), null, read), 401);
  for (const mutate of [(p: URLSearchParams) => p.delete('nextId'), (p: URLSearchParams) => p.append('kind', 'demo'),
    (p: URLSearchParams) => p.set('revision', '01'), (p: URLSearchParams) => p.set('generation', '1000000001'),
    (p: URLSearchParams) => p.set('kind', 'pdf'), (p: URLSearchParams) => p.set('url', 'https://other.test'),
    (p: URLSearchParams) => p.set('parentId', 'not-an-id'), (p: URLSearchParams) => p.set('nextId', p.get('previousId')!)]) {
    const invalid = new URLSearchParams(params); mutate(invalid);
    await rejects(() => captureDestinationReviewRoutes(request(invalid), auth, read), 422);
  }
  expect(calls).toBe(0);
});
test('changed fences, missing neighbor and wrong-scope or inconsistent encoded source never disclose target facts', async () => {
  const { params, source } = fixture('document');
  for (const content of [{ ...source.content, generation: 3 }, { ...source.content, revision: 10 }])
    await rejects(() => captureDestinationReviewRoutes(request(params), auth, async () => ({ ...source, content })), 409);
  const moved = new URLSearchParams(params); moved.set('nextId', ulid());
  await rejects(() => captureDestinationReviewRoutes(request(moved), auth, async () => source), 409);
  for (const invalid of [{ ...source, content: { ...source.content, projectId: ulid() } }, { ...source, content: { ...source.content, id: ulid() } },
    { ...source, content: { ...source.content, title: 'Different projection' } }, { ...source, schemaVersion: 2 },
    { ...source, state: fixture('demo').source.state }, { ...source, state: new Uint8Array([1, 2]) }])
    await rejects(() => captureDestinationReviewRoutes(request(params), auth, async () => invalid), 503);
});
test('abort before or during read suppresses late geometry and authority errors remain generic', async () => {
  const { params, source } = fixture('document'); const early = new AbortController(); early.abort(); let called = false;
  await rejects(() => captureDestinationReviewRoutes(request(params, 'GET', early.signal), auth, async () => { called = true; return source; }), 408);
  expect(called).toBe(false); const late = new AbortController();
  await rejects(() => captureDestinationReviewRoutes(request(params, 'GET', late.signal), auth, async (_, __, ___, signal) => { late.abort(); expect(signal.aborted).toBe(true); return source; }), 408);
  await rejects(() => captureDestinationReviewRoutes(request(params), auth, async () => { throw new ApiError(404, 'This saved Draft is unavailable.'); }), 404);
});
