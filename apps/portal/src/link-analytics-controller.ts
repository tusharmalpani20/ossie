import { defaultDocumentLinkAnalyticsDateRange, validateDocumentLinkAnalyticsDateRange, type DocumentLinkAnalyticsDateRange } from '@ossie/shared';
export type LinkAnalyticsReceiptScope = DocumentLinkAnalyticsDateRange & { link: { id: string; contentId: string; projectId: string } };
export type LinkAnalyticsTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type LinkAnalyticsView<T> = { data: T | null; range: DocumentLinkAnalyticsDateRange; loading: boolean; error: string; denied: boolean; verified: boolean };
/** Private read results are bound to the requested Link, Project and UTC cohort. */
export class LinkAnalyticsController<T extends LinkAnalyticsReceiptScope> {
  view: LinkAnalyticsView<T> = { data: null, range: defaultDocumentLinkAnalyticsDateRange(), loading: false, error: '', denied: false, verified: false };
  private active = true; private sequence = 0; private abort: AbortController | null = null;
  constructor(private contentId: string, private projectId: string, private linkId: string, private changed: () => void, private accessLost: () => void,
    private transport: LinkAnalyticsTransport = (input, init) => globalThis.fetch(input, init),
    private validate: (value: unknown) => T | null) {}
  async load(range: DocumentLinkAnalyticsDateRange = this.view.range): Promise<void> {
    if (!this.active || this.view.denied) return;
    const selected = validateDocumentLinkAnalyticsDateRange(range);
    if (!selected) return;
    this.abort?.abort(); this.abort = new AbortController(); const sequence = ++this.sequence; const signal = this.abort.signal;
    const current = () => this.active && sequence === this.sequence;
    this.view = { ...this.view, range: selected, loading: true, verified: false, error: '' }; this.changed();
    try {
      if (!current()) return;
      const query = new URLSearchParams(selected);
      const response = await this.transport(`/api/contents/${encodeURIComponent(this.contentId)}/links/${encodeURIComponent(this.linkId)}/analytics?${query}`, { credentials: 'same-origin', cache: 'no-store', signal });
      if (!current()) { void response.body?.cancel().catch(() => {}); return; }
      if ([401, 403, 404].includes(response.status)) {
        void response.body?.cancel().catch(() => {});
        this.view = { data: null, range: selected, loading: false, verified: false, denied: true, error: '' };
        this.changed(); this.accessLost(); return;
      }
      if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new Error('Analytics could not be loaded. Try again.'); }
      if (!response.body) throw new Error('Analytics could not be confirmed. Try again.');
      const reader = response.body.getReader(); let text = '', size = 0; const decoder = new TextDecoder();
      try {
        while (true) {
          const part = await reader.read(); if (!current()) { await reader.cancel(); return; }
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 8 * 1024 * 1024) throw new Error('Analytics could not be confirmed. Try again.');
          text += decoder.decode(part.value, { stream: true });
        }
        text += decoder.decode();
      } catch (error) { await reader.cancel().catch(() => {}); throw error; }
      finally { reader.releaseLock(); }
      const data = this.validate(JSON.parse(text));
      if (!data || data.link.id !== this.linkId || data.link.contentId !== this.contentId || data.link.projectId !== this.projectId || data.from !== selected.from || data.to !== selected.to) throw new Error('Analytics could not be confirmed. Try again.');
      if (current()) this.view = { ...this.view, data, verified: true };
    } catch {
      if (current()) this.view = { ...this.view, verified: false, error: 'Analytics could not be loaded or confirmed. Try again. Your Link and date range are preserved.' };
    } finally {
      if (current()) { this.abort = null; this.view = { ...this.view, loading: false }; this.changed(); }
    }
  }
  dispose() { this.active = false; this.sequence++; this.abort?.abort(); this.abort = null; }
}
