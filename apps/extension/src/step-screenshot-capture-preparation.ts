import { validateStepScreenshotCaptureHint, type StepScreenshotCaptureHint } from '@ossie/shared';
import type { CaptureStorageAdapter } from './capture-storage';
import type { StepScreenshotCaptureRecoveryScope } from './step-screenshot-capture-storage';
export const STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY = 'ossie.step-screenshot-capture-preparation';
export type StepScreenshotCapturePreparationRecord = { version: 1; scope: StepScreenshotCaptureRecoveryScope; hint: StepScreenshotCaptureHint; operationId: string; attempted: boolean };
export class StepScreenshotCapturePreparationError extends Error {}

const invalid = () => new StepScreenshotCapturePreparationError('Keep the original temporary screenshot intent until its outcome is resolved.');
const current = (isCurrent: () => boolean) => { if (!isCurrent()) throw new StepScreenshotCapturePreparationError('This screenshot preparation command was retired. Check its original intent.'); };
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function plain(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string'
      || !keys.includes(key) || Object.getOwnPropertyDescriptor(value, key)?.enumerable !== true
      || !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, 'value'))) throw invalid();
}
export function validateStepScreenshotCapturePreparationRecord(value: unknown): StepScreenshotCapturePreparationRecord {
  try {
    plain(value, ['version', 'scope', 'hint', 'operationId', 'attempted']);
    plain(value.scope, ['instanceId', 'origin', 'actorId', 'organizationId', 'projectId']);
    if (value.version !== 1 || !uuid(value.operationId) || typeof value.attempted !== 'boolean'
      || typeof value.scope.instanceId !== 'string' || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value.scope.instanceId)) throw invalid();
    const hint = validateStepScreenshotCaptureHint(value.hint, { origin: value.scope.origin as string, projectId: value.scope.projectId as string,
      actorUserId: value.scope.actorId as string, organizationId: value.scope.organizationId as string });
    if (!hint) throw invalid();
    const checked: StepScreenshotCapturePreparationRecord = { version: 1, operationId: value.operationId, attempted: value.attempted, hint,
      scope: { instanceId: value.scope.instanceId, origin: hint.origin, actorId: hint.actorUserId, organizationId: hint.organizationId, projectId: hint.projectId } };
    if (new TextEncoder().encode(JSON.stringify(checked)).byteLength > 8192) throw invalid();
    return checked;
  } catch { throw invalid(); }
}
/** Session persistence carries inert intent only. The broker independently supplies authority and acquisition gates. */
export class StepScreenshotCapturePreparation {
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private adapter: CaptureStorageAdapter) {}
  private queue<T>(job: () => Promise<T>): Promise<T> { const next = this.serial.then(job); this.serial = next.catch(() => {}); return next; }
  private async current(): Promise<StepScreenshotCapturePreparationRecord | null> {
    let raw: unknown;
    try { raw = (await this.adapter.get(STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY))[STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY]; }
    catch { throw new StepScreenshotCapturePreparationError('Temporary screenshot storage could not be read.'); }
    return raw === undefined ? null : validateStepScreenshotCapturePreparationRecord(raw);
  }
  read(): Promise<StepScreenshotCapturePreparationRecord | null> { return this.queue(() => this.current()); }
  prepare(scope: StepScreenshotCaptureRecoveryScope, hint: StepScreenshotCaptureHint, operationId: string, isCurrent: () => boolean = () => true): Promise<void> {
    let copy: StepScreenshotCapturePreparationRecord;
    try { copy = validateStepScreenshotCapturePreparationRecord({ version: 1, scope, hint, operationId, attempted: false }); }
    catch (error) { return Promise.reject(error); }
    return this.queue(async () => {
      current(isCurrent);
      const prior = await this.current();
      current(isCurrent);
      if (prior && (prior.attempted || JSON.stringify(prior.scope) !== JSON.stringify(copy.scope))) throw invalid();
      // A replacement intent uses a fresh UUID so an old popup cannot begin a different target under its old identity.
      if (prior?.operationId === copy.operationId && JSON.stringify(prior.hint) !== JSON.stringify(copy.hint)) throw invalid();
      await this.write(copy, isCurrent);
    });
  }
  begin(operationId: string, isCurrent: () => boolean = () => true): Promise<void> {
    if (!uuid(operationId)) return Promise.reject(invalid());
    return this.queue(async () => {
      current(isCurrent);
      const prior = await this.current();
      current(isCurrent);
      if (!prior || prior.operationId !== operationId || prior.attempted) throw invalid();
      await this.write({ ...prior, attempted: true }, isCurrent);
    });
  }
  clear(operationId: string, isCurrent: () => boolean = () => true): Promise<void> {
    if (!uuid(operationId)) return Promise.reject(invalid());
    return this.queue(async () => {
      current(isCurrent); const prior = await this.current(); current(isCurrent);
      if (!prior) return; if (prior.operationId !== operationId) throw invalid(); await this.remove(isCurrent);
    });
  }
  retireReady(): Promise<void> {
    return this.queue(async () => { const prior = await this.current(); if (prior && !prior.attempted) await this.remove(); });
  }
  private async write(record: StepScreenshotCapturePreparationRecord, isCurrent: () => boolean) {
    // Retirement prevents starting a mutation, but cannot retract a dispatched
    // Chrome write; preserve the existing unknown-acknowledgement recovery barrier.
    current(isCurrent);
    try { await this.adapter.set({ [STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY]: record }); }
    catch { throw new StepScreenshotCapturePreparationError('Temporary screenshot storage could not confirm the write. Check the original intent before continuing.'); }
  }
  private async remove(isCurrent: () => boolean = () => true) {
    current(isCurrent);
    try { await this.adapter.remove(STEP_SCREENSHOT_CAPTURE_PREPARATION_KEY); }
    catch { throw new StepScreenshotCapturePreparationError('Temporary screenshot storage could not confirm removal. Check the original intent before continuing.'); }
  }
}
