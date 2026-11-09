import type { ProjectDocumentAnalyticsQuery } from '@ossie/shared';
import { defaultAnalyticsDeadline, abortableAnalyticsRead, type AnalyticsReadDeadline } from './analytics-read';
export type AnalyticsRollupTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
type RollupReceipt = ProjectDocumentAnalyticsQuery & { projectId: string };
export type AnalyticsRollupView<Q,T> = { data: T | null; query: Q; loading: boolean; error: string; denied: boolean; verified: boolean };
export type AnalyticsRollupProtocol<Q,T> = {
  defaultQuery: Q; endpoint: string; includeKind?: boolean;
  validateQuery(value: unknown): Q | null;
  validateReceipt(value: unknown): T | null;
  matches(data: T, query: Q): boolean;
};

/** Every receipt belongs to one authorized Project or Document, filter and selected page size. */
export class AnalyticsRollupController<Q extends ProjectDocumentAnalyticsQuery, T extends RollupReceipt> {
  view: AnalyticsRollupView<Q,T>;
  private active = true;
  private sequence = 0;
  private abort: AbortController | null = null;

  constructor(private readonly projectId: string, private changed: () => void, private accessLost: () => void,
    private readonly protocol: AnalyticsRollupProtocol<Q,T>,
    private readonly transport: AnalyticsRollupTransport = (input, init) => globalThis.fetch(input, init),
    private readonly deadline: AnalyticsReadDeadline = defaultAnalyticsDeadline) {
    this.view = { data: null, query: protocol.defaultQuery, loading: false, error: '', denied: false, verified: false };
  }

  async load(query: Q = this.view.query): Promise<void> {
    if (!this.active || this.view.denied) return;
    const selected = this.protocol.validateQuery(query);
    if (!selected) return;
    this.abort?.abort();
    const abort = new AbortController(); this.abort = abort;
    const signal = abort.signal, sequence = ++this.sequence;
    const current = () => this.active && sequence === this.sequence;
    const previousQuery: Record<string, unknown> = { ...this.view.query, pageSize: this.view.query.pageSize ?? 25 };
    const nextQuery: Record<string, unknown> = { ...selected, pageSize: selected.pageSize ?? 25 };
    const sameQuery = Object.keys(previousQuery).length === Object.keys(nextQuery).length
      && Object.entries(nextQuery).every(([key, value]) => previousQuery[key] === value);
    // A refresh must not collapse the current report. Changed filters/pages still
    // withhold the old receipt; failures and authority loss clear it below.
    const retained = sameQuery && this.view.verified ? this.view.data : null;
    this.view = { data: retained, query: selected, loading: true, error: '', denied: false, verified: !!retained };
    let settled = false, denied = false;
    const cancelDeadline = this.deadline(() => { if (!settled) abort.abort(); });
    try {
      this.changed();
      if (!current()) return;
      const params = new URLSearchParams();
      for (const [key,value] of Object.entries(selected)) {
        if (key !== 'kind' || this.protocol.includeKind) params.set(key,String(value));
      }
      const pending = this.transport(`${this.protocol.endpoint}?${params}`, {
        credentials: 'same-origin', cache: 'no-store', signal,
      });
      pending.then(response => { if (signal.aborted || !current()) void response.body?.cancel().catch(() => {}); }, () => {});
      const response = await abortableAnalyticsRead(pending, signal);
      if (!current()) { void response.body?.cancel().catch(() => {}); return; }
      if (signal.aborted) { void response.body?.cancel().catch(() => {}); throw new Error('Interrupted analytics read'); }
      if ([401, 403, 404].includes(response.status)) {
        void response.body?.cancel().catch(() => {});
        this.view = { data: null, query: selected, loading: false, error: '', denied: true, verified: false };
        denied = true; return;
      }
      if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => {});
        throw new Error('Analytics unavailable');
      }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let text = '', size = 0;
      try {
        for (;;) {
          const part = await abortableAnalyticsRead(reader.read(), signal);
          if (!current()) { void reader.cancel().catch(() => {}); return; }
          if (signal.aborted) throw new Error('Interrupted analytics read');
          if (part.done) break;
          size += part.value.byteLength;
          // Up to one hundred bounded Link rows and 366 daily counts fit within this fence.
          if (size > 1024 * 1024) throw new Error('Oversized analytics response');
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } catch (error) { void reader.cancel().catch(() => {}); throw error; }
      finally { reader.releaseLock(); }
      const value: unknown = JSON.parse(text);
      const data = this.protocol.validateReceipt(value);
      if (!data || data.projectId !== this.projectId || data.from !== selected.from || data.to !== selected.to
        || data.status !== selected.status || data.page !== selected.page || (data.pageSize ?? 25) !== (selected.pageSize ?? 25) || !this.protocol.matches(data, selected))
        throw new Error('Analytics scope mismatch');
      if (current() && !signal.aborted) this.view = { ...this.view, data, verified: true };
    } catch {
      if (current()) this.view = {
        ...this.view, data: null, verified: false,
        error: 'Analytics could not be loaded or confirmed. Try again. Your dates, status and page are preserved.',
      };
    } finally {
      settled = true; cancelDeadline();
      if (current()) {
        if (this.abort === abort) this.abort = null;
        this.view = { ...this.view, loading: false }; this.changed();
        if (denied && current()) this.accessLost();
      }
    }
  }

  dispose() {
    this.active = false; this.sequence++; this.abort?.abort(); this.abort = null;
    this.view = { ...this.view, data: null, verified: false, loading: false };
  }
}
