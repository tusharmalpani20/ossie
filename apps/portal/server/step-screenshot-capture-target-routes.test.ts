import { expect, test } from 'bun:test';
import { stepScreenshotCaptureTargetRoutes, type StepScreenshotCaptureTargetService } from './step-screenshot-capture-target-routes';
import type { Session } from './core';
const contentId = '01K6M000000000000000000001', stepId = '01K6M000000000000000000002', projectId = '01K6M000000000000000000003';
const auth: Session = { id: stepId, user_id: contentId, active_organization_id: null, name: 'Author', email: 'author@example.test' };
const path = `http://localhost/api/contents/${contentId}/steps/${stepId}/screenshot-capture-target`;
const target = { contentId, generation: 1, stepId, baselineDigest: 'a'.repeat(64), causalSequence: '0' };
const request = (query = `generation=1&projectId=${projectId}`, signal?: AbortSignal) => new Request(`${path}?${query}`, { signal });
test('exact portal target route delegates original scope through actor admission and returns no-store intent', async () => {
  const calls: unknown[] = [];
  const service: StepScreenshotCaptureTargetService = {
    moveRequest: async (actor, id, work) => { calls.push([actor, id]); return work(); },
    prepareStepScreenshotCapture: async (actor, project, content, generation, step, signal) => { calls.push([actor, project, content, generation, step, signal.aborted]); return target; }
  };
  const result = await stepScreenshotCaptureTargetRoutes(request(), auth, service);
  expect(result?.headers.get('cache-control')).toBe('no-store'); expect(await result?.json()).toEqual({ target });
  expect(calls).toEqual([[auth, contentId], [auth, projectId, contentId, 1, stepId, false]]);
});
test('unauthenticated, malformed, extra and duplicate query scopes cannot reach a target reader', async () => {
  let calls = 0;
  const service = { moveRequest: async () => { calls++; throw Error('Unexpected reader'); } } as Partial<StepScreenshotCaptureTargetService>;
  await expect(stepScreenshotCaptureTargetRoutes(request(), null, service)).rejects.toMatchObject({ status: 401 });
  for (const query of [`generation=01&projectId=${projectId}`, `generation=1000000001&projectId=${projectId}`,
    `generation=1&projectId=${projectId}&generation=1`, `generation=1&projectId=${projectId}&assetId=${stepId}`, 'generation=1'])
    await expect(stepScreenshotCaptureTargetRoutes(request(query), auth, service)).rejects.toMatchObject({ status: 422 });
  expect(calls).toBe(0);
  await expect(stepScreenshotCaptureTargetRoutes(new Request(path, { method: 'POST' }), auth, service)).rejects.toMatchObject({ status: 405 });
  await expect(stepScreenshotCaptureTargetRoutes(request(), auth, service)).rejects.toMatchObject({ status: 503 });
});
test('abort before and after the admitted read withholds the inert response', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(stepScreenshotCaptureTargetRoutes(request(undefined, controller.signal), auth)).rejects.toMatchObject({ status: 408 });
  const pending = new AbortController();
  const service: StepScreenshotCaptureTargetService = { moveRequest: async (_auth, _id, work) => work(),
    prepareStepScreenshotCapture: async () => { pending.abort(); return target; } };
  await expect(stepScreenshotCaptureTargetRoutes(request(undefined, pending.signal), auth, service)).rejects.toMatchObject({ status: 408 });
  expect(await stepScreenshotCaptureTargetRoutes(new Request('http://localhost/other'), auth, service)).toBeNull();
});
