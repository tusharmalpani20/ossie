import type { DemoDraft, DemoLinkAnalyticsEvent } from '@ossie/shared';
import { documentVisitKey } from './public-document-analytics';

type Transport = (path: string, init: RequestInit) => Promise<Response>;
type Schedule = (callback: () => void, delay: number) => () => void;
const schedule: Schedule = (callback, delay) => { const timer = setTimeout(callback, delay); return () => clearTimeout(timer); };

/** A mounted public reader owns one random memory-only visit. Private previews
 * never instantiate this collector. Screen-ready and Finish are explicit inputs. */
export class PublicDemoAnalytics {
  private active = false;
  private terminal = false;
  private viewed = false;
  private completed = false;
  private generation = 0;
  private request: AbortController | null = null;
  private cancelRetry: (() => void) | null = null;
  private attempts = 0;
  private pendingFinish: { screenId: string; guideId: string } | null = null;
  private readonly pending = new Set<string>();
  private readonly delivered = new Set<string>();
  private readonly allowed = new Map<string, Set<string>>();

  constructor(private readonly path: string, draft: DemoDraft, private readonly visitKey = documentVisitKey(),
    private readonly transport: Transport = (url, init) => globalThis.fetch(url, init),
    private readonly timers: Schedule = schedule) {
    for (const chapter of draft.chapters) for (const screen of chapter.screens)
      this.allowed.set(screen.id, new Set(screen.overlays.filter(guide => (guide.type === 'guide' || guide.type === 'cta') && guide.destination.type === 'finish').map(guide => guide.id)));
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
    this.cancelRetry?.();
    this.cancelRetry = null;
  }
  reached(screenId: string) {
    if (!this.active || this.terminal || !this.allowed.has(screenId) || this.delivered.has(screenId)) return;
    this.pending.add(screenId);
    this.send();
  }
  finish(screenId: string, guideId: string) {
    if (!this.active || this.terminal || this.completed || !this.allowed.get(screenId)?.has(guideId)
      || !this.pending.has(screenId) && !this.delivered.has(screenId)) return;
    this.pendingFinish ??= { screenId, guideId };
    this.send();
  }

  private send() {
    if (!this.active || this.terminal || this.request || this.cancelRetry !== null) return;
    const screenId = this.pending.values().next().value as string | undefined;
    const event: DemoLinkAnalyticsEvent | null = !this.viewed ? { kind: 'view', visitKey: this.visitKey }
      : screenId !== undefined ? { kind: 'reached', visitKey: this.visitKey, screenId }
      : this.pendingFinish ? { kind: 'finish', visitKey: this.visitKey, ...this.pendingFinish } : null;
    if (!event) return;
    const request = new AbortController(), generation = this.generation;
    this.request = request;
    void this.deliver(event, request, generation);
  }

  private async deliver(event: DemoLinkAnalyticsEvent, request: AbortController, generation: number) {
    let retry = false, timedOut = false;
    let interrupted!: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      interrupted = () => reject(new Error('The viewing event was interrupted.'));
      request.signal.addEventListener('abort', interrupted, { once: true });
    });
    const cancelTimeout = this.timers(() => { timedOut = true; request.abort(); }, 15000);
    try {
      const pending = this.transport(`${this.path}/analytics`, { method: 'POST', credentials: 'omit', cache: 'no-store',
        mode: 'same-origin', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(event), signal: request.signal });
      // A transport ignoring abort cannot hold the queue or install a late acknowledgement.
      pending.then(response => { if (request.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
      const response = await Promise.race([pending, cancelled]);
      void response.body?.cancel().catch(() => {});
      if (generation !== this.generation || request.signal.aborted) return;
      if (response.status === 204 && !response.redirected) {
        if (event.kind === 'view') this.viewed = true;
        else if (event.kind === 'reached') { this.pending.delete(event.screenId); this.delivered.add(event.screenId); }
        else { this.completed = true; this.pendingFinish = null; }
        this.attempts = 0;
      } else if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        this.terminal = true;
        this.pending.clear();
        this.pendingFinish = null;
      } else retry = true;
    } catch { if (generation === this.generation && (timedOut || !request.signal.aborted)) retry = true; }
    finally {
      cancelTimeout();
      request.signal.removeEventListener('abort', interrupted);
      if (generation === this.generation) {
        this.request = null;
        if (retry && this.active && ++this.attempts < 3) {
          this.cancelRetry = this.timers(() => { this.cancelRetry = null; this.send(); }, this.attempts * 1000);
        } else if (!retry) this.send();
      }
    }
  }

  dispose() { this.pause(); this.terminal = true; this.pending.clear(); this.pendingFinish = null; this.allowed.clear(); }
}
