import type { StepScreenshotCaptureAttachmentDestination } from '@ossie/shared';
import { ApiError } from './api';
import { readStepScreenshotCaptureAttachment, type StepScreenshotReturnReadScope } from './step-screenshot-capture-return';

/** The original native target is retained even when an equal canonical Step returns later. */
export class StepScreenshotCaptureReturnController {
  view = { pending: false, error: '', opened: false };
  private sequence = 0;
  private disposed = false;
  private retired = false;
  private abort: AbortController | null = null;
  private readonly original: StepScreenshotReturnReadScope;
  private readonly identity: object | null;
  constructor(scope: StepScreenshotReturnReadScope, private valid: () => boolean,
    private currentIdentity: () => object | null, private changed: () => void, private denied: () => void,
    private open: (destination: StepScreenshotCaptureAttachmentDestination, valid: () => boolean) => Promise<boolean>,
    private read = readStepScreenshotCaptureAttachment) {
    this.original = { ...scope }; this.identity = currentIdentity();
  }
  isCurrent() { return !this.disposed && !this.retired && !!this.identity && this.valid() && this.currentIdentity() === this.identity; }
  async check() {
    if (this.disposed || this.view.pending || this.view.opened) return;
    if (!this.isCurrent()) { this.retire(); return; }
    const sequence = ++this.sequence, abort = new AbortController(); this.abort = abort;
    this.view = { pending: true, error: '', opened: false }; this.changed();
    try {
      const destination = await this.read(this.original, abort.signal);
      if (sequence !== this.sequence || !this.isCurrent()) return;
      const opened = await this.open(destination, () => sequence === this.sequence && this.isCurrent());
      if (sequence !== this.sequence || !this.isCurrent()) return;
      this.view = { pending: false, error: opened ? '' : 'Resolve the current screenshot operation before reviewing this capture.', opened };
    } catch (error) {
      if (sequence !== this.sequence || !this.isCurrent()) return;
      if (error instanceof ApiError && [401,403].includes(error.status)) this.denied();
      this.view = { pending: false, opened: false, error: error instanceof Error ? error.message : 'The captured screenshot could not be checked.' };
    } finally {
      if (sequence === this.sequence && !this.disposed) { this.abort = null; this.view.pending = false; this.changed(); }
    }
  }
  retire() {
    if (this.disposed || this.retired || this.view.opened) return;
    this.retired = true; ++this.sequence; this.abort?.abort(); this.abort = null;
    this.view = { pending: false, opened: false, error: 'The original Step or editor state changed. Close this check and return from Capture again.' }; this.changed();
  }
  dispose() { this.disposed = true; ++this.sequence; this.abort?.abort(); this.abort = null; }
}
