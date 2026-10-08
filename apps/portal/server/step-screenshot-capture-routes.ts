import type { SQL } from 'bun';
import { ApiError, type Session } from './core';
import { finishBody, requiredDraftId } from './content-validation';
import { validateStepScreenshotCaptureTarget } from '@ossie/shared';
import { readStepScreenshotCaptureBearerTarget } from './step-screenshot-capture-bearer-target';
import { extensionOperationPattern } from './extension-protocol';
import type { MediaStorage } from './media-storage';
import { readStepScreenshotCaptureOperation, saveStepScreenshotCaptureOperation } from './step-screenshot-capture-media';
import { captureReadNotAborted } from './capture-destination-source';

/** Extension-auth supplies only its original Bearer session; no cookie fallback or arbitrary asset proxy. */
export async function stepScreenshotCaptureRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null, instanceId: string, origin: string): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/step-screenshot-capture-operations\/([^/]+)$/.exec(url.pathname);
  const review = /^\/api\/extension\/projects\/([^/]+)\/step-screenshot-capture-target-review$/.exec(url.pathname);
  if (!match && !review) return null;
  if (!auth) throw new ApiError(401, 'Sign in to this instance from the extension.');
  if (review) {
    if (request.method !== 'POST') throw new ApiError(404, 'This extension endpoint is unavailable.');
    const projectId = requiredDraftId(review[1]!);
    if (url.search) throw new ApiError(422, 'Review only the original empty Step target.');
    captureReadNotAborted(request.signal);
    const body = await finishBody(request, 4096);
    captureReadNotAborted(request.signal);
    if (Object.keys(body).length !== 1 || !Object.hasOwn(body, 'target')) throw new ApiError(422, 'Review only the original empty Step target.');
    const expected = validateStepScreenshotCaptureTarget(body.target);
    if (!expected) throw new ApiError(422, 'Review the original empty Step before taking a screenshot.');
    const target = await readStepScreenshotCaptureBearerTarget(db, auth, projectId, expected, request.signal);
    captureReadNotAborted(request.signal);
    return Response.json({ target }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
  }
  if (!match) return null;
  if (!['GET', 'POST'].includes(request.method)) throw new ApiError(404, 'This extension endpoint is unavailable.');
  const projectId = requiredDraftId(match[1]!);
  if (!extensionOperationPattern.test(match[2]!)) throw new ApiError(422, 'Check the original screenshot operation.');
  if (url.search) throw new ApiError(422, 'Use only the original screenshot operation and its bounded proposal.');
  captureReadNotAborted(request.signal);
  const operationId = match[2]!;
  const result = request.method === 'GET'
    ? await readStepScreenshotCaptureOperation(db, auth, projectId, operationId, instanceId, origin, request.signal)
    : await saveStepScreenshotCaptureOperation(db, storage, request, auth, projectId, operationId, instanceId, origin);
  captureReadNotAborted(request.signal);
  return Response.json(result, { status: request.method === 'POST' && 'recovered' in result && !result.recovered ? 201 : 200,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' } });
}
