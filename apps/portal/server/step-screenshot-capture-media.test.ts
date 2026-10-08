import { expect, test } from 'bun:test';
import { stepScreenshotCaptureProposalDigest } from './step-screenshot-capture-media';
const id = '01K6M000000000000000000001';
const proposal = () => ({ actorId: id, instanceId: id, origin: 'https://ossie.example', organizationId: id, projectId: id,
  target: { contentId: id, generation: 1, stepId: id, baselineDigest: 'a'.repeat(64), causalSequence: '0' }, sha256: 'b'.repeat(64) });
test('one-shot proposal binds original scope, exact target fence and actual image SHA independently of field order', () => {
  const input = proposal(), digest = stepScreenshotCaptureProposalDigest(input);
  expect(digest).toMatch(/^[a-f0-9]{64}$/);
  expect(stepScreenshotCaptureProposalDigest({ ...input, target: { causalSequence: '0', baselineDigest: 'a'.repeat(64), stepId: id, generation: 1, contentId: id } })).toBe(digest);
  for (const change of [{ actorId: id.replace(/1$/, '2') }, { instanceId: id.replace(/1$/, '2') }, { origin: 'https://other.example' },
    { organizationId: id.replace(/1$/, '2') }, { projectId: id.replace(/1$/, '2') }, { sha256: 'c'.repeat(64) }, { target: { ...input.target, causalSequence: '1' } }]) expect(stepScreenshotCaptureProposalDigest({ ...input, ...change })).not.toBe(digest);
});
test('digest rejects malformed and foreign workflow/page metadata rather than silently including or dropping it', () => {
  for (const input of [{ ...proposal(), sha256: 'not a SHA' }, { ...proposal(), target: { ...proposal().target, causalSequence: '01' } },
    { ...proposal(), sourceUrl: 'https://private.example' }, { ...proposal(), actorId: 'bad' }]) expect(() => stepScreenshotCaptureProposalDigest(input)).toThrow();
});

test('dedicated route rejects query proxies, malformed scope/UUID, cookie-only admission and interruption before SQL', async () => {
  const { stepScreenshotCaptureRoutes } = await import('./step-screenshot-capture-routes');
  const operationId = '8465ef57-1081-4244-b68b-94e5982248ef';
  const url = `https://ossie.example/api/extension/projects/${id}/step-screenshot-capture-operations/${operationId}`;
  const auth = { id, user_id: id } as import('./core').Session;
  const invoke = (request: Request, actor: import('./core').Session | null = auth) => stepScreenshotCaptureRoutes(null as never, null as never, request, actor, id, 'https://ossie.example');
  await expect(invoke(new Request(url), null)).rejects.toMatchObject({ status: 401 });
  for (const invalid of [url + '?assetId=' + id, url + '?target=x', url.replace(operationId, 'bad')]) await expect(invoke(new Request(invalid))).rejects.toMatchObject({ status: 422 });
  await expect(invoke(new Request(url, { method: 'DELETE' }))).rejects.toMatchObject({ status: 404 });
  await expect(invoke(new Request(url.replace(id, 'bad')))).rejects.toMatchObject({ status: 404 });
  const controller = new AbortController(); controller.abort();
  await expect(invoke(new Request(url, { signal: controller.signal }))).rejects.toMatchObject({ status: 408 });
  expect(await invoke(new Request('https://ossie.example/api/extension/capture'))).toBeNull();
});
