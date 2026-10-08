import { validateAnyCaptureEditorHint, validateCaptureDestinationReview, type AnyCaptureEditorHint, type CaptureDestinationReview } from '@ossie/shared';
import type { CaptureEditorPreparation, CaptureEditorPreparationScope } from './capture-editor-preparation';
export type CaptureEditorAuthority = { scope: CaptureEditorPreparationScope; credential: string; expiresAt: number };
export type CaptureEditorBrokerPorts = { preparation: CaptureEditorPreparation; authority(): Promise<CaptureEditorAuthority>;
  captureRecord(): Promise<unknown | null>; readHint(scope: CaptureEditorPreparationScope): Promise<AnyCaptureEditorHint | null>;
  review(hint: AnyCaptureEditorHint): Promise<unknown> };
export class CaptureEditorBrokerError extends Error {
  constructor(public status = 0) { super('The editor capture destination could not be confirmed. Review it again before recording.'); }
}
export function captureEditorCommand(value: unknown): 'captureEditorPrepare' | 'captureEditorReview' | 'captureEditorClear' {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || Reflect.ownKeys(value).length !== 1) throw new CaptureEditorBrokerError(422);
  const action = Object.getOwnPropertyDescriptor(value, 'action');
  if (!action?.enumerable || !Object.hasOwn(action, 'value')
    || !['captureEditorPrepare', 'captureEditorReview', 'captureEditorClear'].includes(action.value)) throw new CaptureEditorBrokerError(422);
  return action.value;
}
export class CaptureEditorBroker {
  private generation = 0;
  private tail: Promise<void> = Promise.resolve();
  constructor(private ports: CaptureEditorBrokerPorts) {}
  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const job = this.tail.then(operation); this.tail = job.then(() => {}, () => {}); return job;
  }
  private current(generation: number) {
    if (generation !== this.generation) throw new CaptureEditorBrokerError(409);
  }
  private async authority(generation: number): Promise<CaptureEditorAuthority> {
    const value = structuredClone(await this.ports.authority()); this.current(generation);
    if (!value.credential || !Number.isFinite(value.expiresAt) || value.expiresAt <= Date.now()) throw new CaptureEditorBrokerError(401);
    return value;
  }
  private async fence(original: CaptureEditorAuthority, generation: number) {
    const current = await this.authority(generation);
    if (JSON.stringify(current) !== JSON.stringify(original)) throw new CaptureEditorBrokerError(403);
    const record = await this.ports.captureRecord(); this.current(generation);
    if (record !== null) throw new CaptureEditorBrokerError(409);
    const after = await this.authority(generation);
    if (JSON.stringify(after) !== JSON.stringify(original)) throw new CaptureEditorBrokerError(403);
  }
  private run(fromEditor: boolean): Promise<{ hint: AnyCaptureEditorHint; review: CaptureDestinationReview } | null> {
    const generation = ++this.generation;
    return this.enqueue(async () => {
      try {
        const original = await this.authority(generation); await this.fence(original, generation);
        const raw = fromEditor ? await this.ports.readHint(original.scope) : await this.ports.preparation.read(original.scope);
        await this.fence(original, generation);
        if (raw === null) { await this.ports.preparation.clear(); await this.fence(original, generation); return null; }
        const hint = validateAnyCaptureEditorHint(raw, original.scope);
        if (!hint) throw new CaptureEditorBrokerError(422);
        const rawReview = await this.ports.review(structuredClone(hint));
        await this.fence(original, generation);
        const review = validateCaptureDestinationReview(rawReview, { projectId: original.scope.projectId, destination: hint.destination });
        if (!review) throw new CaptureEditorBrokerError(409);
        if (fromEditor) { await this.ports.preparation.prepare(original.scope, hint); await this.fence(original, generation); }
        return { hint, review };
      } catch (failure) {
        // A newer operation owns its own proposal; queued Clear handles retirement.
        if (generation === this.generation) await this.ports.preparation.clear();
        throw failure instanceof CaptureEditorBrokerError ? failure : new CaptureEditorBrokerError(
          typeof (failure as { status?: unknown })?.status === 'number' ? (failure as { status: number }).status : 0);
      }
    });
  }
  prepare() { return this.run(true); }
  review() { return this.run(false); }
  clear(): Promise<void> {
    ++this.generation;
    // Native reads can remain pending; retirement must not delay Clear or sign-out.
    return this.ports.preparation.clear();
  }
}
