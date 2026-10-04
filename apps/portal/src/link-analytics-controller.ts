import { defaultDocumentLinkAnalyticsDateRange, validateDocumentLinkAnalyticsDateRange, type DocumentLinkAnalyticsDateRange } from '@ossie/shared';
export type LinkAnalyticsReceiptScope = DocumentLinkAnalyticsDateRange & { link: { id: string; contentId: string; projectId: string } };
export type LinkAnalyticsTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type LinkAnalyticsView<T> = { data: T | null; range: DocumentLinkAnalyticsDateRange; loading: boolean; error: string; denied: boolean; verified: boolean };
export type LinkAnalyticsDeadline = (expire: () => void) => () => void;
const defaultDeadline: LinkAnalyticsDeadline = expire => {
  const timer = setTimeout(expire, 30_000);
  return () => clearTimeout(timer);
};
async function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw new Error('Analytics read cancelled.');
  let rejectAbort!: (error: Error) => void;
  const cancelled = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
  const cancel = () => rejectAbort(new Error('Analytics read cancelled.'));
  signal.addEventListener('abort', cancel, { once: true });
  try { return await Promise.race([pending, cancelled]); }
  finally { signal.removeEventListener('abort', cancel); }
}
/** Private read results are bound to the requested Link, Project and UTC cohort. */
export class LinkAnalyticsController<T extends LinkAnalyticsReceiptScope> {
  view: LinkAnalyticsView<T> = { data: null, range: defaultDocumentLinkAnalyticsDateRange(), loading: false, error: '', denied: false, verified: false };
  private active = true; private sequence = 0; private abort: AbortController | null = null;
  constructor(private contentId: string, private projectId: string, private linkId: string, private changed: () => void, private accessLost: () => void,
    private transport: LinkAnalyticsTransport = (input, init) => globalThis.fetch(input, init),
    private validate: (value: unknown) => T | null,
    private deadline: LinkAnalyticsDeadline = defaultDeadline) {}
  async load(range: DocumentLinkAnalyticsDateRange = this.view.range): Promise<void> {
    if (!this.active || this.view.denied) return;
    const selected = validateDocumentLinkAnalyticsDateRange(range);
    if (!selected) return;
    this.abort?.abort(); const abort = new AbortController(); this.abort = abort; const sequence = ++this.sequence; const signal = abort.signal;
    const current = () => this.active && sequence === this.sequence;
    let settled = false, denied = false;
    const cancelDeadline = this.deadline(() => { if (!settled) abort.abort(); });
    this.view = { ...this.view, range: selected, loading: true, verified: false, error: '' };
    try {
      this.changed();
      if (!current()) return;
      const query = new URLSearchParams(selected);
      const pending = this.transport(`/api/contents/${encodeURIComponent(this.contentId)}/links/${encodeURIComponent(this.linkId)}/analytics?${query}`, { credentials: 'same-origin', cache: 'no-store', signal });
      // An ignored abort must still retire and cancel any eventual response body.
      pending.then(response => { if (signal.aborted || !current()) void response.body?.cancel().catch(() => {}); }, () => {});
      const response = await abortable(pending, signal);
      if (!current()) { void response.body?.cancel().catch(() => {}); return; }
      if ([401, 403, 404].includes(response.status)) {
        void response.body?.cancel().catch(() => {});
        this.view = { data: null, range: selected, loading: false, verified: false, denied: true, error: '' };
        denied = true; return;
      }
      if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new Error('Analytics could not be loaded. Try again.'); }
      if (!response.body) throw new Error('Analytics could not be confirmed. Try again.');
      const reader = response.body.getReader(); let text = '', size = 0; const decoder = new TextDecoder();
      try {
        while (true) {
          const part = await abortable(reader.read(), signal); if (!current()) { void reader.cancel().catch(() => {}); return; }
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 8 * 1024 * 1024) throw new Error('Analytics could not be confirmed. Try again.');
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } catch (error) { void reader.cancel().catch(() => {}); throw error; }
      finally { reader.releaseLock(); }
      const data = this.validate(JSON.parse(text));
      if (!data || data.link.id !== this.linkId || data.link.contentId !== this.contentId || data.link.projectId !== this.projectId || data.from !== selected.from || data.to !== selected.to) throw new Error('Analytics could not be confirmed. Try again.');
      if (current() && !signal.aborted) this.view = { ...this.view, data, verified: true };
    } catch {
      if (current()) this.view = { ...this.view, verified: false, error: 'Analytics could not be loaded or confirmed. Try again. Your Link and date range are preserved.' };
    } finally {
      settled = true; cancelDeadline();
      if (current()) {
        if (this.abort === abort) this.abort = null;
        this.view = { ...this.view, loading: false }; this.changed();
        if (denied && current()) this.accessLost();
      }
    }
  }
  dispose() { this.active = false; this.sequence++; this.abort?.abort(); this.abort = null; }
}
