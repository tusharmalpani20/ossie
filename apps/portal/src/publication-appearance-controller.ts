import { validatePublicationAppearance, type PublicationAppearance } from '@ossie/shared';

type Transport = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type Deadline = (expire: () => void) => () => void;
export type PublicationAppearanceView = {
  phase: 'idle' | 'loading' | 'ready' | 'failed' | 'denied';
  receipt: PublicationAppearance | null;
  error: string;
};
export type PublicationAppearanceContext = { canRead(): boolean };
const productionDeadline: Deadline = expire => { const timer = setTimeout(expire, 30000); return () => clearTimeout(timer); };
const interrupted = () => new Error('Publication appearance read interrupted.');

/** Abort also settles transports/readers that do not themselves honor the signal. */
async function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw interrupted();
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => { abort = () => reject(interrupted()); signal.addEventListener('abort', abort, { once: true }); });
  try { return await Promise.race([promise, cancelled]); }
  finally { signal.removeEventListener('abort', abort); }
}

/** Current appearance has its own authenticated receipt; immutable content is never changed. */
export class PublicationAppearanceController {
  view: PublicationAppearanceView = { phase: 'idle', receipt: null, error: '' };
  private active = true;
  private sequence = 0;
  private abort: AbortController | null = null;
  constructor(private readonly contentId: string, private readonly projectId: string,
    private readonly kind: PublicationAppearance['content']['kind'], private readonly context: PublicationAppearanceContext,
    private readonly changed: () => void, private readonly accessLost: () => void = () => {},
    private readonly transport: Transport = (input, init) => globalThis.fetch(input, init),
    private readonly deadline: Deadline = productionDeadline) {}

  private publish(view: PublicationAppearanceView) { if (this.active) { this.view = view; this.changed(); } }
  private deny() {
    if (!this.active || this.view.phase === 'denied') return;
    this.sequence++; this.abort?.abort(); this.abort = null;
    this.publish({ phase: 'denied', receipt: null, error: '' }); this.accessLost();
  }
  private readable(): boolean {
    if (!this.active || this.view.phase === 'denied') return false;
    if (!this.context.canRead()) { this.deny(); return false; }
    return true;
  }
  contextChanged() { this.readable(); }

  async load(): Promise<void> {
    if (!this.readable()) return;
    this.abort?.abort(); const controller = new AbortController(); this.abort = controller;
    const signal = controller.signal, sequence = ++this.sequence;
    const current = () => this.active && sequence === this.sequence && this.readable();
    this.publish({ phase: 'loading', receipt: null, error: '' });
    const cancelDeadline = this.deadline(() => controller.abort());
    // A superseded transport may still return a response. Cancel its body too.
    const responsePromise = Promise.resolve().then(() => {
      if (signal.aborted) throw interrupted();
      return this.transport(`/api/contents/${encodeURIComponent(this.contentId)}/publication-appearance`, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal,
    }); });
    responsePromise.then(response => { if (signal.aborted || !current()) void response.body?.cancel().catch(() => {}); }, () => {});
    try {
      const response = await abortable(responsePromise, signal);
      if (!current()) return;
      if ([401, 403, 404].includes(response.status)) { void response.body?.cancel().catch(() => {}); this.deny(); return; }
      const length = response.headers.get('Content-Length');
      if (!response.ok || response.redirected || !response.body
        || !/^application\/json(?:\s*;|\s*$)/i.test(response.headers.get('Content-Type') ?? '')
        || length !== null && (!/^\d+$/.test(length) || Number(length) > 16384)) {
        void response.body?.cancel().catch(() => {}); throw new Error('Unconfirmed appearance response.');
      }
      const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
      let text = '', bytes = 0;
      try {
        for (;;) {
          const part = await abortable(reader.read(), signal);
          if (!current()) { await reader.cancel(); return; }
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > 16384) throw new Error('Oversized appearance response.');
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      finally { reader.releaseLock(); }
      const receipt = validatePublicationAppearance(JSON.parse(text));
      if (!receipt || receipt.content.id !== this.contentId || receipt.content.projectId !== this.projectId || receipt.content.kind !== this.kind) throw new Error('Appearance scope mismatch.');
      if (current()) this.publish({ phase: 'ready', receipt, error: '' });
    } catch {
      if (current()) this.publish({ phase: 'failed', receipt: null, error: 'Publication appearance could not be loaded or confirmed. Try again.' });
    } finally {
      cancelDeadline(); if (this.abort === controller) this.abort = null;
    }
  }
  dispose() {
    this.active = false; this.sequence++; this.abort?.abort(); this.abort = null;
    this.view = { phase: 'idle', receipt: null, error: '' };
  }
}
