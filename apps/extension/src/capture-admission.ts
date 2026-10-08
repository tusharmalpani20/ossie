import { CaptureError } from './capture-transport';
import type { StepScreenshotCaptureRecoveryRecord } from './step-screenshot-capture-storage';
export type CaptureAdmissionPorts = {
  workflowRecord(): Promise<unknown | null>;
  stepScreenshotRecord(): Promise<StepScreenshotCaptureRecoveryRecord | null>;
};
/** A single worker owns this reservation for both popup and side-panel commands.
 * Claim before any storage await; two independently awaited empty checks race. */
export class CaptureAdmission {
  private owner: object | null = null;
  constructor(private ports: CaptureAdmissionPorts) {}
  private async run<T>(kind: 'workflow' | 'step-screenshot', work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.owner) throw new CaptureError('Another capture is being prepared. Resolve it before starting another.', 409);
    const owner = {}; this.owner = owner;
    const assert = () => {
      if (signal?.aborted || this.owner !== owner) throw new CaptureError('This capture preparation was interrupted.', 408);
    };
    const wait = <R>(promise: Promise<R>): Promise<R> => new Promise((resolve, reject) => {
      const abort = () => { signal?.removeEventListener('abort', abort); reject(new CaptureError('This capture preparation was interrupted.', 408)); };
      if (signal?.aborted) { void promise.catch(() => {}); abort(); return; }
      signal?.addEventListener('abort', abort, { once: true });
      promise.then(value => { signal?.removeEventListener('abort', abort); try { assert(); resolve(value); } catch (error) { reject(error); } },
        error => { signal?.removeEventListener('abort', abort); reject(error); });
    });
    try {
      assert();
      if (kind === 'step-screenshot' && await wait(this.ports.workflowRecord()) !== null)
        throw new CaptureError('Resolve the workflow capture before taking a separate screenshot.', 409);
      const record = await wait(this.ports.stepScreenshotRecord());
      if (record && (kind === 'step-screenshot' || record.recovery.type === 'pending'))
        throw new CaptureError('Resolve the original screenshot recovery item before starting another capture.', 409);
      assert();
      return await wait(work());
    } finally {
      // The acquiring controller also retires native authority. An ignored late
      // read cannot run work or release a newer reservation after interruption.
      if (this.owner === owner) this.owner = null;
    }
  }
  workflowStart<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> { return this.run('workflow', work, signal); }
  stepScreenshot<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> { return this.run('step-screenshot', work, signal); }
}
