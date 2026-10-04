type Transport = (path: string, init: RequestInit) => Promise<Response>;

/** Anonymous identity exists only for this mounted reader, never in browser storage. */
export function documentVisitKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Serial delivery preserves view-before-progress, including ambiguous aborted retries. */
export class PublicDocumentAnalytics {
  private active = false;
  private terminal = false;
  private viewed = false;
  private generation = 0;
  private request: AbortController | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private readonly pending = new Set<string>();
  private readonly delivered = new Set<string>();
  private readonly allowed: Set<string>;
  constructor(private readonly path: string, steps: readonly string[], private readonly visitKey = documentVisitKey(),
    private readonly transport: Transport = (url, init) => fetch(url, init)) {
    this.allowed = new Set(steps);
  }
  activate() {
    if (this.terminal) return;
    this.active = true;
    this.attempts = 0;
    this.send();
  }
  pause() {
    this.active = false;
    this.generation++;
    this.request?.abort();
    this.request = null;
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
  }
  reached(stepId: string) {
    if (this.terminal || !this.allowed.has(stepId) || this.delivered.has(stepId)) return;
    this.pending.add(stepId);
    this.send();
  }
  private send() {
    if (!this.active || this.terminal || this.request || this.retry !== null) return;
    const stepId = this.viewed ? this.pending.values().next().value as string | undefined : undefined;
    if (this.viewed && stepId === undefined) return;
    const event = stepId === undefined ? { kind: 'view', visitKey: this.visitKey } : { kind: 'reached', visitKey: this.visitKey, stepId };
    const request = new AbortController(), generation = this.generation;
    this.request = request;
    void (async () => {
      let retry = false, timedOut = false;
      const timeout = setTimeout(() => { timedOut = true; request.abort(); }, 15000);
      request.signal.addEventListener('abort', () => clearTimeout(timeout), { once: true });
      try {
        const response = await this.transport(`${this.path}/analytics`, { method: 'POST', credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(event), signal: request.signal });
        if (generation !== this.generation || request.signal.aborted) return;
        // Ingestion returns no identity or analytics data; release any unexpected body.
        await response.body?.cancel();
        if (response.ok) {
          if (stepId === undefined) this.viewed = true;
          else { this.pending.delete(stepId); this.delivered.add(stepId); }
          this.attempts = 0;
        } else if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          this.terminal = true; this.pending.clear();
        } else retry = true;
      } catch { if (generation === this.generation && (timedOut || !request.signal.aborted)) retry = true; }
      finally {
        clearTimeout(timeout);
        if (generation === this.generation) {
          this.request = null;
          if (retry && this.active && ++this.attempts < 3) {
            this.retry = setTimeout(() => { this.retry = null; this.send(); }, this.attempts * 1000);
          } else if (!retry) this.send();
        }
      }
    })();
  }
}
