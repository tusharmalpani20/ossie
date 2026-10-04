import {
  defaultDocumentLinkAnalyticsDateRange, validateProjectDocumentAnalytics, validateProjectDocumentAnalyticsQuery,
  validateDocumentAnalyticsSummary,
  type ProjectDocumentAnalyticsQuery, type ProjectDocumentAnalytics, type DocumentAnalyticsSummary,
} from '@ossie/shared';

type Transport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type ProjectDocumentAnalyticsView = {
  data: (ProjectDocumentAnalytics & { content?: DocumentAnalyticsSummary['content'] }) | null;
  query: ProjectDocumentAnalyticsQuery;
  loading: boolean; error: string; denied: boolean; verified: boolean;
};

/** Every receipt belongs to one authorized Project or Document, filter and fixed-size page. */
export class ProjectDocumentAnalyticsController {
  view: ProjectDocumentAnalyticsView = {
    data: null, query: { ...defaultDocumentLinkAnalyticsDateRange(), status: 'all', page: 1 },
    loading: false, error: '', denied: false, verified: false,
  };
  private active = true;
  private sequence = 0;
  private abort: AbortController | null = null;

  constructor(private readonly projectId: string, private changed: () => void, private accessLost: () => void,
    private readonly transport: Transport = (input, init) => globalThis.fetch(input, init),
    private readonly contentId?: string) {}

  async load(query: ProjectDocumentAnalyticsQuery = this.view.query): Promise<void> {
    if (!this.active || this.view.denied) return;
    const selected = validateProjectDocumentAnalyticsQuery(query);
    if (!selected) return;
    this.abort?.abort();
    this.abort = new AbortController();
    const signal = this.abort.signal, sequence = ++this.sequence;
    const current = () => this.active && sequence === this.sequence;
    this.view = { data: null, query: selected, loading: true, error: '', denied: false, verified: false };
    this.changed();
    const timeout = setTimeout(() => this.abort?.signal === signal && this.abort.abort(), 30000);
    try {
      const params = new URLSearchParams({ from: selected.from, to: selected.to, status: selected.status, page: String(selected.page) });
      const endpoint = this.contentId === undefined
        ? `/api/projects/${encodeURIComponent(this.projectId)}/document-analytics`
        : `/api/contents/${encodeURIComponent(this.contentId)}/analytics`;
      const response = await this.transport(`${endpoint}?${params}`, {
        credentials: 'same-origin', cache: 'no-store', signal,
      });
      if (!current()) { void response.body?.cancel().catch(() => {}); return; }
      if (signal.aborted) { void response.body?.cancel().catch(() => {}); throw new Error('Interrupted analytics read'); }
      if ([401, 403, 404].includes(response.status)) {
        void response.body?.cancel().catch(() => {});
        this.view = { data: null, query: selected, loading: false, error: '', denied: true, verified: false };
        this.changed(); this.accessLost(); return;
      }
      if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => {});
        throw new Error('Analytics unavailable');
      }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let text = '', size = 0;
      try {
        for (;;) {
          const part = await reader.read();
          if (!current()) { await reader.cancel(); return; }
          if (signal.aborted) throw new Error('Interrupted analytics read');
          if (part.done) break;
          size += part.value.byteLength;
          // Twenty-five bounded Link rows and 366 daily counts fit within this fence.
          if (size > 1024 * 1024) throw new Error('Oversized analytics response');
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      finally { reader.releaseLock(); }
      const value: unknown = JSON.parse(text);
      const summary = this.contentId === undefined ? null : validateDocumentAnalyticsSummary(value);
      const data = this.contentId === undefined ? validateProjectDocumentAnalytics(value) : summary;
      if (!data || data.projectId !== this.projectId || data.from !== selected.from || data.to !== selected.to
        || data.status !== selected.status || data.page !== selected.page) throw new Error('Analytics scope mismatch');
      if (this.contentId !== undefined && (!summary || summary.content.id !== this.contentId
        || summary.content.projectId !== this.projectId)) throw new Error('Document analytics scope mismatch');
      if (current()) this.view = { ...this.view, data, verified: true };
    } catch {
      if (current()) this.view = {
        ...this.view, data: null, verified: false,
        error: 'Analytics could not be loaded or confirmed. Try again. Your dates, status and page are preserved.',
      };
    } finally {
      clearTimeout(timeout);
      if (current()) { this.abort = null; this.view = { ...this.view, loading: false }; this.changed(); }
    }
  }

  dispose() {
    this.active = false; this.sequence++; this.abort?.abort(); this.abort = null;
    this.view = { ...this.view, data: null, verified: false, loading: false };
  }
}
