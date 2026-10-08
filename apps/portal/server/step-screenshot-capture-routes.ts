import type { SQL } from 'bun';
import { ApiError, type Session } from './core';
import { requiredDraftId } from './content-validation';
import { extensionOperationPattern } from './extension-protocol';
import type { MediaStorage } from './media-storage';
import { readStepScreenshotCaptureOperation, saveStepScreenshotCaptureOperation } from './step-screenshot-capture-media';
import { captureReadNotAborted } from './capture-destination-source';

/** Extension-auth supplies only its original Bearer session; no cookie fallback or arbitrary asset proxy. */
export async function stepScreenshotCaptureRoutes(db: SQL, storage: MediaStorage, request: Request, auth: Session | null, instanceId: string, origin: string): Promise<Response | null> {
  const url = new URL(request.url), match = /^\/api\/extension\/projects\/([^/]+)\/step-screenshot-capture-operations\/([^/]+)$/.exec(url.pathname);
  if (!match) return null;
  if (!auth) throw new ApiError(401, 'Sign in to this instance from the extension.');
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
