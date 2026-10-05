import { expect, test } from 'bun:test';
import { buildBlankDraft, buildCaptureDraft, decodeDraft, type DraftKind } from '@ossie/shared';
import { ApiError, type Session } from './core';
import type { CaptureReviewSource } from './capture-destination-review';
import { captureDestinationChoiceRoutes } from './capture-destination-choices';

let sequence = 1000;
const id = () => `01K6M000000000000000${String(++sequence).padStart(6, '0')}`;
const projectId = id(), contentId = id();
const auth: Session = { id: id(), user_id: id(), active_organization_id: id(), name: 'Editor', email: 'editor@example.test' };
const prefix = `/api/extension/projects/${projectId}/capture-destinations/${contentId}`;
function fixture(kind: DraftKind, empty = false) {
  const bootstrap = empty ? buildBlankDraft(kind, '  Saved target  ', '') : buildCaptureDraft(kind, '  Saved target  ', 'Private prose',
    Array.from({ length: 26 }, (_, n) => ({ assetId: id(), width: 800, height: 600, instruction: `Action ${n + 1}`, altText: 'Private alt', sourceUrl: 'https://example.test/source', click: { x: .5, y: .5 } })));
  const draft = decodeDraft(bootstrap.state), parent = draft.kind === 'document' ? draft.sections[0]! : draft.chapters[0]!;
  const entries = draft.kind === 'document' ? draft.sections[0]!.blocks : draft.chapters[0]!.screens;
  const source: CaptureReviewSource = { content: { id: contentId, projectId, kind, title: draft.title, generation: 2, revision: 9 }, state: bootstrap.state, schemaVersion: 1 };
  const params = new URLSearchParams({ kind, generation: '2', revision: '9' });
  return { source, parent, entries, params };
}
const request = (mode: 'parents' | 'entries', params: URLSearchParams, method = 'GET', signal?: AbortSignal) => new Request(`https://ossie.example.test${prefix}/${mode}?${params}`, { method, signal });
async function rejects(run: () => Promise<unknown>, status: number) {
  try { await run(); throw Error('Expected rejection'); }
  catch (error) { expect(error).toBeInstanceOf(ApiError); expect((error as ApiError).status).toBe(status); expect((error as ApiError).data).toBeUndefined(); }
}
test('parent and entry reads bind both-kind target and project and expose exact page boundary without private payload', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const { source, parent, entries, params } = fixture(kind), before = new Uint8Array(source.state); let calls = 0;
    const read = async (actor: Session, project: string, target: unknown, signal: AbortSignal) => {
      calls++; expect(actor).toBe(auth); expect(project).toBe(projectId); expect(signal.aborted).toBe(false);
      expect(target).toEqual({ contentId, kind, expectedGeneration: 2, expectedRevision: 9 }); return source;
    };
    const parents = await captureDestinationChoiceRoutes(request('parents', params), auth, read);
    expect(parents?.status).toBe(200); expect(parents?.headers.get('Cache-Control')).toBe('no-store, private');
    expect(await parents?.json()).toEqual({ content: source.content, items: [{ id: parent.id, title: parent.title, position: 1, entryCount: 26 }], total: 1, page: 1, pageSize: 25 });
    params.set('parentId', parent.id); params.set('page', '2');
    const page = await captureDestinationChoiceRoutes(request('entries', params), auth, read);
    const neighbor = (n: number) => ({ id: entries[n - 1]!.id, type: kind === 'document' ? 'step' : 'screen', title: `Action ${n}`, position: n, ordinal: n });
    expect(await page?.json()).toEqual({ content: source.content, parent: { id: parent.id, title: parent.title, position: 1 }, previous: neighbor(25), items: [neighbor(26)], total: 26, page: 2, pageSize: 25 });
    expect(calls).toBe(2); expect(source.state).toEqual(before);
  }
});
test('an empty existing parent is a checked zero-entry result and high pages clamp without choosing a gap', async () => {
  for (const kind of ['document', 'demo'] as const) {
    const { source, parent, params } = fixture(kind, true); params.set('parentId', parent.id); params.set('page', '99');
    const response = await captureDestinationChoiceRoutes(request('entries', params), auth, async () => source);
    expect(await response?.json()).toEqual({ content: source.content, parent: { id: parent.id, title: parent.title, position: 1 }, previous: null, items: [], total: 0, page: 1, pageSize: 25 });
  }
});
test('exact fixed GET queries reject omissions, duplicates, foreign selectors and malformed pagination before source read', async () => {
  const { source, parent, params } = fixture('document'); let calls = 0; const read = async () => { calls++; return source; };
  expect(await captureDestinationChoiceRoutes(new Request(`https://ossie.example.test${prefix}/review`), auth, read)).toBeNull();
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params, 'POST'), auth, read), 404);
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params), null, read), 401);
  for (const [mode, mutate] of [
    ['parents', (p: URLSearchParams) => p.delete('revision')], ['parents', (p: URLSearchParams) => p.append('kind', 'demo')],
    ['parents', (p: URLSearchParams) => p.set('parentId', parent.id)], ['entries', (p: URLSearchParams) => p.delete('parentId')],
    ['entries', (p: URLSearchParams) => p.set('parentId', 'invalid')], ['parents', (p: URLSearchParams) => p.set('page', '01')],
    ['parents', (p: URLSearchParams) => p.set('page', '1000001')], ['parents', (p: URLSearchParams) => p.set('pageSize', '100')],
    ['parents', (p: URLSearchParams) => p.set('generation', '0')], ['parents', (p: URLSearchParams) => p.set('url', 'https://foreign.test')],
  ] as const) {
    const invalid = new URLSearchParams(params); mutate(invalid);
    await rejects(() => captureDestinationChoiceRoutes(request(mode, invalid), auth, read), 422);
  }
  expect(calls).toBe(0);
});
test('stale fences or missing parent reject and wrong-scope, corrupt source and aborted reads cannot become empty choices', async () => {
  const { source, params } = fixture('document');
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params), auth, async () => ({ ...source, content: { ...source.content, revision: 10 } })), 409);
  const missing = new URLSearchParams(params); missing.set('parentId', id());
  await rejects(() => captureDestinationChoiceRoutes(request('entries', missing), auth, async () => source), 409);
  for (const bad of [{ ...source, content: { ...source.content, projectId: id() } }, { ...source, schemaVersion: 2 },
    { ...source, state: new Uint8Array([1, 2]) }, { ...source, content: { ...source.content, title: 'Wrong projection' } }])
    await rejects(() => captureDestinationChoiceRoutes(request('parents', params), auth, async () => bad), 503);
  const early = new AbortController(); early.abort(); let called = false;
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params, 'GET', early.signal), auth, async () => { called = true; return source; }), 408);
  expect(called).toBe(false); const late = new AbortController();
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params, 'GET', late.signal), auth, async () => { late.abort(); return source; }), 408);
  await rejects(() => captureDestinationChoiceRoutes(request('parents', params), auth, async () => { throw new ApiError(404, 'This saved Draft is unavailable.'); }), 404);
});
