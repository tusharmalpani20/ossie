import { expect, test } from 'bun:test';
import { demoScreenCropRoutes, type DemoScreenCropService } from './demo-screen-crop-routes';
import { ApiError, type Session } from './core';
import { buildCaptureDraft, type DemoScreenCropOperation } from '@ossie/shared';
const origin = 'http://127.0.0.1:3000', id = '01K6M000000000000000000001', uuid = 'abcdef01-2345-0000-0000-123456789abc';
const auth: Session = { id, user_id: '01K6M000000000000000000002', name: 'Editor', email: 'editor@example.test', active_organization_id: null };
const initial = buildCaptureDraft('demo', 'Route fixture', '', [{ assetId: id, width: 800, height: 600, instruction: 'Finish', altText: 'Workspace', sourceUrl: null, click: { x: .5, y: .5 } }]);
if (initial.canonical.kind !== 'demo') throw Error('Expected Demo');
const draft = initial.canonical, before = draft.chapters[0]!.screens[0]!;
if ('cardKind' in before) throw Error('Expected screenshot');
const crop = { x: .1, y: .2, width: .7, height: .6 };
const proposal = { generation: 1, action: 'save', screenId: before.id, expectedScreenDigest: 'a'.repeat(64), crop, expectedRevision: 1, sourceOperationId: null, expectedOperationId: null };
const operation: DemoScreenCropOperation = { operationId: uuid, action: 'save', screenId: before.id, beforeDigest: 'a'.repeat(64), afterDigest: 'b'.repeat(64), sourceOperationId: null, generation: 1, revision: 2, history: { before, after: { ...before, crop } } };
const envelope = { content: { id, projectId: id, kind: 'demo' as const, title: draft.title, revision: 2, generation: 1 }, draft, stateBase64: Buffer.from(initial.state).toString('base64') };
const path = `${origin}/api/contents/${id}/demo-screen-crop-operations/${uuid}`;
function fixture() {
  const calls: string[] = [], received: unknown[] = [];
  const service: DemoScreenCropService = {
    async moveRequest(actor, scope, work) { expect(actor).toBe(auth); expect(scope).toBe(id); calls.push('admit'); try { return await work(); } finally { calls.push('release'); } },
    async readDemoScreenCropOperation(_actor, _scope, generation, operationId) { expect(generation).toBe(1); expect(operationId).toBe(uuid); calls.push('read'); return { ...envelope, operation }; },
    async changeDemoScreenCropOperation(_actor, _scope, operationId, body) { expect(operationId).toBe(uuid); calls.push('write'); received.push(body); return { ...envelope, operation, recovered: false }; },
  };
  return { service, calls, received };
}
function post(body: unknown = proposal, extra = '') { return new Request(path + extra, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
// Injected service proves request admission/parsing, not database authorization.
test('Crop admits before reading JSON; rejected admission leaves body unconsumed', async () => {
  const f = fixture(), request = post(); let reads = 0;
  request.text = async () => { reads++; throw Error('Body must remain unread'); };
  f.service.moveRequest = async () => { throw new ApiError(429, 'Synthetic full queue'); };
  await expect(demoScreenCropRoutes(request, auth, f.service, origin)).rejects.toMatchObject({ status: 429 });
  expect(reads).toBe(0); expect(f.received).toEqual([]);
});
test('Crop Save and exact GET share admission, strict dispatch and uncached response', async () => {
  const f = fixture();
  const saved = await demoScreenCropRoutes(post(), auth, f.service, origin);
  expect(saved!.headers.get('cache-control')).toBe('no-store'); expect((await saved!.json()).operation).toEqual(operation);
  const read = await demoScreenCropRoutes(new Request(path + '?generation=1'), auth, f.service, origin);
  expect(read!.headers.get('cache-control')).toBe('no-store'); expect(f.received).toEqual([proposal]);
  expect(f.calls).toEqual(['admit', 'write', 'release', 'admit', 'read', 'release']);
});
test('Crop refuses inexact recovery, widened geometry/scope, origin and bounded-body violations before dispatch', async () => {
  const f = fixture();
  for (const suffix of ['', '?generation=01', '?generation=1&generation=1', '?generation=1&extra=1']) await expect(demoScreenCropRoutes(new Request(path + suffix), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  for (const body of [{ ...proposal, contentId: id }, { ...proposal, crop: { ...crop, x: .9 } }, { ...proposal, crop: { ...crop, clamp: true } }]) await expect(demoScreenCropRoutes(post(body), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  await expect(demoScreenCropRoutes(post(proposal, '?generation=1'), auth, f.service, origin)).rejects.toMatchObject({ status: 422 });
  await expect(demoScreenCropRoutes(post({ ...proposal, padding: 'x'.repeat(17000) }), auth, f.service, origin)).rejects.toMatchObject({ status: 413 });
  await expect(demoScreenCropRoutes(new Request(path, { method: 'POST', headers: { origin: 'https://foreign.example.test' } }), auth, f.service, origin)).rejects.toMatchObject({ status: 403 });
  await expect(demoScreenCropRoutes(new Request(path), null, f.service, origin)).rejects.toMatchObject({ status: 401 });
  expect(f.received).toEqual([]);
});


test('Crop dispatch retains explicit confirmed overlay IDs and rejects duplicate or inverse removal declarations', async () => {
  const f=fixture(),removeOverlayIds=[before.overlays[0]!.id];
  await demoScreenCropRoutes(post({...proposal,removeOverlayIds}),auth,f.service,origin);
  expect(f.received).toEqual([{...proposal,removeOverlayIds}]);
  await expect(demoScreenCropRoutes(post({...proposal,removeOverlayIds:[...removeOverlayIds,...removeOverlayIds]}),auth,f.service,origin)).rejects.toMatchObject({status:422});
  await expect(demoScreenCropRoutes(post({...proposal,action:'undo',crop:null,expectedRevision:null,sourceOperationId:uuid,expectedOperationId:uuid,removeOverlayIds}),auth,f.service,origin)).rejects.toMatchObject({status:422});
  expect(f.received).toHaveLength(1);
});
