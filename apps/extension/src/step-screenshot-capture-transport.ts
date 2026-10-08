import { validateStepScreenshotCaptureHint, validateStepScreenshotCaptureOperation, validateStepScreenshotCaptureTarget,
  type StepScreenshotCaptureOperation, type StepScreenshotCaptureTarget } from '@ossie/shared';
import type { StepScreenshotCaptureRecoveryScope } from './step-screenshot-capture-storage';
import { pngByteSize } from './capture-storage';
import { instanceHostPermission } from './instance-origin';
export type StepScreenshotCaptureTransportAuthority = { scope: StepScreenshotCaptureRecoveryScope; credential: string; expiresAt: number };
export type StepScreenshotCaptureTransportPorts = { fetch?: typeof fetch; hasPermission?: (pattern: string) => Promise<boolean>; now?: () => number; timeoutMs?: number };
export class StepScreenshotCaptureTransportError extends Error { constructor(message: string, public status = 0) { super(message); } }
const failed = () => new StepScreenshotCaptureTransportError('The original screenshot outcome could not be confirmed. Check it before retrying.');
const interrupted = () => new StepScreenshotCaptureTransportError('The screenshot request was interrupted. Check its original outcome before retrying.', 408);
function plain(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
    && Reflect.ownKeys(value).length === keys.length && Reflect.ownKeys(value).every(key => typeof key === 'string' && keys.includes(key)
      && Object.getOwnPropertyDescriptor(value, key)?.enumerable === true && Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, 'value'));
}
function intent(scope: StepScreenshotCaptureRecoveryScope, target: StepScreenshotCaptureTarget) {
  if (!plain(scope, ['instanceId', 'origin', 'actorId', 'organizationId', 'projectId'])
    || typeof scope.instanceId !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(scope.instanceId)) throw failed();
  const hint = validateStepScreenshotCaptureHint({ version: 1, origin: scope.origin, projectId: scope.projectId, actorUserId: scope.actorId, organizationId: scope.organizationId, target },
    { origin: scope.origin, projectId: scope.projectId, actorUserId: scope.actorId, organizationId: scope.organizationId });
  if (!hint) throw failed();
  return { scope: { instanceId: scope.instanceId, origin: hint.origin, actorId: hint.actorUserId, organizationId: hint.organizationId, projectId: hint.projectId }, target: hint.target };
}
function uuid(value: unknown): string { if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw failed(); return value; }
/** Race even ports which ignore AbortSignal. Late completion never resumes a retired request. */
function wait<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(interrupted()); };
    if (signal.aborted) { void promise.catch(() => {}); reject(interrupted()); return; }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(value => { signal.removeEventListener('abort', abort); signal.aborted ? reject(interrupted()) : resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}
async function json(response: Response, signal: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader(), chunks: Uint8Array[] = []; let size = 0;
  const cancel = () => { if (reader) void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (signal.aborted) throw interrupted();
    if (response.redirected || response.headers.get('content-type')?.split(';')[0] !== 'application/json') throw failed();
    if (reader) for (;;) {
      const next = await wait(reader.read(), signal); if (next.done) break;
      size += next.value.byteLength; if (size > 16384) throw failed(); chunks.push(next.value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    if (signal.aborted) throw interrupted();
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) { cancel(); throw error; }
  finally { signal.removeEventListener('abort', cancel); reader?.releaseLock(); }
}
export class StepScreenshotCaptureTransport {
  constructor(private authority: (scope: StepScreenshotCaptureRecoveryScope) => Promise<StepScreenshotCaptureTransportAuthority>, private ports: StepScreenshotCaptureTransportPorts = {}) {}
  private async request(held: ReturnType<typeof intent>, path: string, body?: unknown | FormData, external?: AbortSignal): Promise<unknown> {
    const controller = new AbortController(), signal = controller.signal;
    const timeout = this.ports.timeoutMs ?? 20000;
    if (!Number.isInteger(timeout) || timeout < 1 || timeout > 60000) throw failed();
    const abort = () => controller.abort(); if (external?.aborted) controller.abort();
    external?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeout), now = this.ports.now ?? Date.now;
    const fetcher = this.ports.fetch ?? fetch;
    let openResponse: Response | undefined;
    const fetchResponse = async (url: string, init: RequestInit) => {
      const response = await wait(fetcher(url, init).then(value => {
        if (signal.aborted) void value.body?.cancel().catch(() => {});
        return value;
      }), signal);
      openResponse = response; return response;
    };
    const current = async () => {
      if (signal.aborted) throw interrupted();
      const auth = await wait(this.authority({ ...held.scope }), signal);
      const checked = intent(auth.scope, held.target);
      if (JSON.stringify(checked.scope) !== JSON.stringify(held.scope) || typeof auth.credential !== 'string'
        || !/^[A-Za-z0-9_-]{43}$/.test(auth.credential) || !Number.isFinite(auth.expiresAt) || auth.expiresAt <= now())
        throw new StepScreenshotCaptureTransportError('Restore the original screenshot authority before continuing.', 401);
      return { ...checked, credential: auth.credential, expiresAt: auth.expiresAt };
    };
    try {
      const original = await current();
      const fence = async () => {
        const latest = await current();
        if (latest.credential !== original.credential || latest.expiresAt !== original.expiresAt) throw new StepScreenshotCaptureTransportError('The original screenshot authority changed.', 403);
      };
      const permission = this.ports.hasPermission ?? (pattern => chrome.permissions.contains({ origins: [pattern] }));
      if (!await wait(permission(instanceHostPermission(held.scope.origin)), signal)) throw new StepScreenshotCaptureTransportError('Restore access to the original instance before continuing.', 403);
      await fence();
      const discovery = await fetchResponse(held.scope.origin + '/.well-known/ossie', { credentials: 'omit', redirect: 'error', signal });
      await fence();
      const rawIdentity = await json(discovery, signal) as { instance?: { id?: string; origin?: string }; protocol?: { major?: number } };
      openResponse = undefined;
      await fence();
      if (!discovery.ok || rawIdentity?.instance?.id !== held.scope.instanceId || rawIdentity.instance.origin !== held.scope.origin || rawIdentity.protocol?.major !== 1)
        throw new StepScreenshotCaptureTransportError('This origin no longer identifies the original Ossie instance.', 409);
      if (!await wait(permission(instanceHostPermission(held.scope.origin)), signal)) throw new StepScreenshotCaptureTransportError('Restore access to the original instance before continuing.', 403);
      await fence();
      // The credential enters only the fixed original protected request after deployment and authority checks.
      const response = await fetchResponse(held.scope.origin + path, { method: body === undefined ? 'GET' : 'POST', credentials: 'omit', redirect: 'error', signal,
        headers: { Authorization: `Bearer ${original.credential}`, ...(body === undefined || body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
      await fence(); const data = await json(response, signal); openResponse = undefined; await fence();
      if (!response.ok) throw new StepScreenshotCaptureTransportError('The original instance rejected this screenshot request. Check its exact outcome.', response.status);
      return data;
    } catch (error) { throw error instanceof StepScreenshotCaptureTransportError ? error : failed(); }
    finally { controller.abort(); if (openResponse) void openResponse.body?.cancel().catch(() => {}); clearTimeout(timer); external?.removeEventListener('abort', abort); }
  }
  async reviewTarget(scope: StepScreenshotCaptureRecoveryScope, target: StepScreenshotCaptureTarget, signal?: AbortSignal): Promise<{ target: StepScreenshotCaptureTarget }> {
    const held = intent(scope, target);
    const data = await this.request(held, `/api/extension/projects/${held.scope.projectId}/step-screenshot-capture-target-review`, { target: held.target }, signal);
    const checked = plain(data, ['target']) ? validateStepScreenshotCaptureTarget(data.target) : null;
    if (!checked || JSON.stringify(checked) !== JSON.stringify(held.target)) throw failed();
    return { target: checked };
  }
  async check(scope: StepScreenshotCaptureRecoveryScope, target: StepScreenshotCaptureTarget, operationId: string, signal?: AbortSignal): Promise<{ operation: StepScreenshotCaptureOperation | null }> {
    const held = intent(scope, target), operation = uuid(operationId);
    const data = await this.request(held, `/api/extension/projects/${held.scope.projectId}/step-screenshot-capture-operations/${operation}`, undefined, signal);
    if (!plain(data, ['operation'])) throw failed();
    if (data.operation === null) return { operation: null };
    const checked = validateStepScreenshotCaptureOperation(data.operation, { ...held.scope, target: held.target, operationId: operation });
    if (!checked) throw failed(); return { operation: checked };
  }
  async submit(scope: StepScreenshotCaptureRecoveryScope, target: StepScreenshotCaptureTarget, operationId: string, pngDataUrl: string, signal?: AbortSignal): Promise<{ operation: StepScreenshotCaptureOperation; recovered: boolean }> {
    const held = intent(scope, target), operation = uuid(operationId);
    if (signal?.aborted) throw interrupted();
    try { pngByteSize(pngDataUrl); } catch { throw failed(); }
    const binary = atob(pngDataUrl.slice(22)), bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const form = new FormData(); form.set('metadata', JSON.stringify({ target: held.target })); form.set('screenshot', new Blob([bytes], { type: 'image/png' }), 'Screenshot.png');
    const data = await this.request(held, `/api/extension/projects/${held.scope.projectId}/step-screenshot-capture-operations/${operation}`, form, signal);
    const checked = plain(data, ['operation', 'recovered']) && typeof data.recovered === 'boolean'
      ? validateStepScreenshotCaptureOperation(data.operation, { ...held.scope, target: held.target, operationId: operation }) : null;
    if (!checked) throw failed(); return { operation: checked, recovered: (data as { recovered: boolean }).recovered };
  }
}
