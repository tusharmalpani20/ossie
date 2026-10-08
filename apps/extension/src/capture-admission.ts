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
  private async run<T>(kind: 'workflow' | 'step-screenshot', work: () => Promise<T>): Promise<T> {
    if (this.owner) throw new CaptureError('Another capture is being prepared. Resolve it before starting another.', 409);
    const owner = {}; this.owner = owner;
    try {
      if (kind === 'step-screenshot' && await this.ports.workflowRecord() !== null)
        throw new CaptureError('Resolve the workflow capture before taking a separate screenshot.', 409);
      const record = await this.ports.stepScreenshotRecord();
      if (record && (kind === 'step-screenshot' || record.recovery.type === 'pending'))
        throw new CaptureError('Resolve the original screenshot recovery item before starting another capture.', 409);
      return await work();
    } finally {
      // Retirement/deadlines belong to the acquiring controller. A late native
      // result cannot authorize pixels; this reservation lasts until work settles.
      if (this.owner === owner) this.owner = null;
    }
  }
  workflowStart<T>(work: () => Promise<T>): Promise<T> { return this.run('workflow', work); }
  stepScreenshot<T>(work: () => Promise<T>): Promise<T> { return this.run('step-screenshot', work); }
}
