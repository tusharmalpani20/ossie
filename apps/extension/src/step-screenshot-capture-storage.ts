import { validateStepScreenshotCaptureHint, validateStepScreenshotCaptureOperation, type StepScreenshotCaptureOperation, type StepScreenshotCaptureTarget } from '@ossie/shared';
import { CAPTURE_MAX_STORED_BYTES, pngByteSize, type CaptureStorageAdapter } from './capture-storage';
export const STEP_SCREENSHOT_CAPTURE_STORAGE_KEY = 'ossie.step-screenshot-capture';
export type StepScreenshotCaptureRecoveryScope = { instanceId: string; origin: string; actorId: string; organizationId: string; projectId: string };
type Base = { version: 1; scope: StepScreenshotCaptureRecoveryScope; target: StepScreenshotCaptureTarget; operationId: string };
export type StepScreenshotCapturePendingRecord = Base & { recovery: { type: 'pending'; pngDataUrl: string } };
export type StepScreenshotCaptureRecoveryRecord = StepScreenshotCapturePendingRecord | Base & { recovery: { type: 'confirmed'; operation: StepScreenshotCaptureOperation } };
export class StepScreenshotCaptureStorageError extends Error {}

const invalid = () => new StepScreenshotCaptureStorageError('The original screenshot recovery item is unavailable or invalid. Keep it until its outcome is resolved.');
const current = (isCurrent: () => boolean) => { if (!isCurrent()) throw new StepScreenshotCaptureStorageError('This screenshot storage command was retired. Check its original recovery item.'); };
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const id = (value: unknown): value is string => typeof value === 'string' && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value);
function plain(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== keys.length || Reflect.ownKeys(value).some(key => typeof key !== 'string'
      || !keys.includes(key) || Object.getOwnPropertyDescriptor(value, key)?.enumerable !== true
      || !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key)!, 'value'))) throw invalid();
}
function operationCopy(value: unknown, expectedOperationId: string): StepScreenshotCaptureOperation {
  plain(value, ['operationId', 'instanceId', 'origin', 'organizationId', 'projectId', 'target', 'assetId', 'duplicate', 'createdAt']);
  const checked = validateStepScreenshotCaptureOperation(value, { operationId: expectedOperationId, instanceId: value.instanceId as string,
    origin: value.origin as string, organizationId: value.organizationId as string, projectId: value.projectId as string, target: value.target as StepScreenshotCaptureTarget });
  if (!checked) throw invalid();
  return checked;
}
export function validateStepScreenshotCaptureRecoveryRecord(value: unknown): StepScreenshotCaptureRecoveryRecord {
  try {
    plain(value, ['version', 'scope', 'target', 'operationId', 'recovery']);
    plain(value.scope, ['instanceId', 'origin', 'actorId', 'organizationId', 'projectId']);
    if (value.version !== 1 || !uuid(value.operationId) || !id(value.scope.instanceId)) throw invalid();
    const hint = validateStepScreenshotCaptureHint({ version: 1, origin: value.scope.origin, projectId: value.scope.projectId,
      actorUserId: value.scope.actorId, organizationId: value.scope.organizationId, target: value.target },
      { origin: value.scope.origin as string, projectId: value.scope.projectId as string, actorUserId: value.scope.actorId as string, organizationId: value.scope.organizationId as string });
    if (!hint) throw invalid();
    const base: Base = { version: 1, operationId: value.operationId, target: hint.target,
      scope: { instanceId: value.scope.instanceId, origin: hint.origin, actorId: hint.actorUserId, organizationId: hint.organizationId, projectId: hint.projectId } };
    // Inspect descriptors before reading the discriminant; stored accessors never run.
    if (!value.recovery || typeof value.recovery !== 'object') throw invalid();
    const type = Object.getOwnPropertyDescriptor(value.recovery, 'type');
    if (!type || !Object.hasOwn(type, 'value')) throw invalid();
    let result: StepScreenshotCaptureRecoveryRecord;
    if (type.value === 'pending') {
      plain(value.recovery, ['type', 'pngDataUrl']); pngByteSize(value.recovery.pngDataUrl);
      result = { ...base, recovery: { type: 'pending', pngDataUrl: value.recovery.pngDataUrl as string } };
    } else if (type.value === 'confirmed') {
      plain(value.recovery, ['type', 'operation']);
      const checked = validateStepScreenshotCaptureOperation(value.recovery.operation, { ...base.scope, operationId: base.operationId, target: base.target });
      if (!checked) throw invalid();
      result = { ...base, recovery: { type: 'confirmed', operation: checked } };
    } else throw invalid();
    if (new TextEncoder().encode(JSON.stringify(result)).byteLength > CAPTURE_MAX_STORED_BYTES) throw invalid();
    return result;
  } catch { throw invalid(); }
}
export class StepScreenshotCaptureStorage {
  private serial: Promise<unknown> = Promise.resolve();
  constructor(private adapter: CaptureStorageAdapter = chrome.storage.local) {}
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.serial.then(job); this.serial = next.catch(() => {}); return next;
  }
  private async current(): Promise<StepScreenshotCaptureRecoveryRecord | null> {
    let raw: unknown;
    try { raw = (await this.adapter.get(STEP_SCREENSHOT_CAPTURE_STORAGE_KEY))[STEP_SCREENSHOT_CAPTURE_STORAGE_KEY]; }
    catch { throw new StepScreenshotCaptureStorageError('Device storage could not read the original screenshot recovery item.'); }
    return raw === undefined ? null : validateStepScreenshotCaptureRecoveryRecord(raw);
  }
  read(): Promise<StepScreenshotCaptureRecoveryRecord | null> { return this.queue(() => this.current()); }
  savePending(record: StepScreenshotCapturePendingRecord, expectedOperationId: string | null, isCurrent: () => boolean = () => true): Promise<void> {
    let copy: StepScreenshotCaptureRecoveryRecord;
    try {
      copy = validateStepScreenshotCaptureRecoveryRecord(record);
      if (copy.recovery.type !== 'pending' || expectedOperationId !== null && !uuid(expectedOperationId)) throw invalid();
    } catch (error) { return Promise.reject(error); }
    return this.queue(async () => {
      current(isCurrent);
      const prior = await this.current();
      current(isCurrent);
      if ((prior?.operationId ?? null) !== expectedOperationId || prior && (prior.recovery.type !== 'pending' || JSON.stringify(prior) !== JSON.stringify(copy)))
        throw new StepScreenshotCaptureStorageError('Resolve the original screenshot operation before replacing its recovery item.');
      if (prior) return;
      await this.write(copy, isCurrent);
    });
  }
  confirm(expectedOperationId: string, operation: StepScreenshotCaptureOperation, isCurrent: () => boolean = () => true): Promise<void> {
    let copy: StepScreenshotCaptureOperation;
    try { if (!uuid(expectedOperationId)) throw invalid(); copy = operationCopy(operation, expectedOperationId); }
    catch (error) { return Promise.reject(error); }
    return this.queue(async () => {
      current(isCurrent);
      const prior = await this.current();
      current(isCurrent);
      if (!prior || prior.operationId !== expectedOperationId) throw invalid();
      const checked = validateStepScreenshotCaptureOperation(copy, { ...prior.scope, operationId: prior.operationId, target: prior.target });
      if (!checked || prior.recovery.type === 'confirmed' && JSON.stringify(prior.recovery.operation) !== JSON.stringify(checked)) throw invalid();
      if (prior.recovery.type === 'confirmed') return;
      // One durable write replaces bytes with the exact confirmed receipt. A lost reply requires a fresh read.
      await this.write({ ...prior, recovery: { type: 'confirmed', operation: checked } }, isCurrent);
    });
  }
  clear(expectedOperationId: string, isCurrent: () => boolean = () => true): Promise<void> {
    if (!uuid(expectedOperationId)) return Promise.reject(invalid());
    return this.queue(async () => {
      current(isCurrent);
      const prior = await this.current();
      current(isCurrent);
      if (!prior) return;
      if (prior.operationId !== expectedOperationId) throw invalid();
      current(isCurrent);
      try { await this.adapter.remove(STEP_SCREENSHOT_CAPTURE_STORAGE_KEY); }
      catch { throw new StepScreenshotCaptureStorageError('Device storage could not clear the original screenshot recovery item.'); }
    });
  }
  private async write(value: StepScreenshotCaptureRecoveryRecord, isCurrent: () => boolean) {
    // Chrome writes already dispatched cannot be cancelled; lost acknowledgement
    // remains recoverable through a fresh read of the original operation.
    current(isCurrent);
    try { await this.adapter.set({ [STEP_SCREENSHOT_CAPTURE_STORAGE_KEY]: value }); }
    catch { throw new StepScreenshotCaptureStorageError('Device storage could not confirm the screenshot write. Check the original recovery item before continuing.'); }
  }
}
