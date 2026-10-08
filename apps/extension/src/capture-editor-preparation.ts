import { validateAnyCaptureEditorHint, type AnyCaptureEditorHint } from '@ossie/shared';
import { normalizeInstanceOrigin } from './instance-origin';
export const CAPTURE_EDITOR_PREPARATION_KEY = 'ossie.capture-editor-preparation';
export type CaptureEditorPreparationScope = { instanceId: string; origin: string; userId: string; organizationId: string; projectId: string };
export type CaptureEditorPreparationStorage = {
  get(key: string): Promise<Record<string, unknown>>;
  set(value: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
};
const scopeKeys = ['instanceId', 'origin', 'userId', 'organizationId', 'projectId'] as const;
function plain(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const own = Reflect.ownKeys(value);
  return own.length === keys.length && own.every(key => {
    if (typeof key !== 'string' || !keys.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor?.enumerable === true && Object.hasOwn(descriptor, 'value');
  });
}
function copyScope(value: unknown): CaptureEditorPreparationScope | null {
  try {
    if (!plain(value, scopeKeys) || typeof value.origin !== 'string' || value.origin.length > 2048
      || normalizeInstanceOrigin(value.origin).origin !== value.origin
      || scopeKeys.filter(key => key !== 'origin').some(key => typeof value[key] !== 'string'
        || !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(value[key] as string))) return null;
    return { instanceId: value.instanceId as string, origin: value.origin, userId: value.userId as string,
      organizationId: value.organizationId as string, projectId: value.projectId as string };
  } catch { return null; }
}
const invalid = () => new Error('The editor capture preparation is invalid. Review its destination again.');

/** One owner serializes one session-only proposal; this slot never supplies Start authority. */
export class CaptureEditorPreparation {
  private tail: Promise<void> = Promise.resolve();
  constructor(private storage: CaptureEditorPreparationStorage) {}
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const pending = this.tail.then(operation);
    this.tail = pending.then(() => {}, () => {});
    return pending;
  }
  async read(scope: CaptureEditorPreparationScope): Promise<AnyCaptureEditorHint | null> {
    const expected = copyScope(scope);
    if (!expected) throw invalid();
    return this.enqueue(async () => {
      const values = await this.storage.get(CAPTURE_EDITOR_PREPARATION_KEY);
      const descriptor = Object.getOwnPropertyDescriptor(values, CAPTURE_EDITOR_PREPARATION_KEY);
      if (!descriptor) return null;
      const raw: unknown = Object.hasOwn(descriptor, 'value') ? descriptor.value : null;
      let hint: AnyCaptureEditorHint | null = null;
      if (plain(raw, ['version', 'scope', 'hint']) && raw.version === 1) {
        const storedScope = copyScope(raw.scope);
        if (storedScope && scopeKeys.every(key => storedScope[key] === expected[key])) {
          // The shared grammar both bounds and copies the untrusted descriptor.
          hint = validateAnyCaptureEditorHint(raw.hint, expected);
        }
      }
      if (!hint) await this.storage.remove(CAPTURE_EDITOR_PREPARATION_KEY);
      return hint;
    });
  }
  async prepare(scope: CaptureEditorPreparationScope, hint: AnyCaptureEditorHint): Promise<void> {
    // Snapshot before queueing: caller mutation while an earlier operation awaits cannot retarget it.
    const copiedScope = copyScope(scope);
    const copiedHint = copiedScope && validateAnyCaptureEditorHint(hint, copiedScope);
    if (!copiedScope || !copiedHint) throw invalid();
    const record = { version: 1 as const, scope: copiedScope, hint: copiedHint };
    if (JSON.stringify(record).length > 8192) throw invalid();
    return this.enqueue(() => this.storage.set({ [CAPTURE_EDITOR_PREPARATION_KEY]: record }));
  }
  clear(): Promise<void> {
    return this.enqueue(() => this.storage.remove(CAPTURE_EDITOR_PREPARATION_KEY));
  }
}
