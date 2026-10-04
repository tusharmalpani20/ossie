import {
 validateProjectLinkTargetsQuery, validateProjectLinkTargets,
 type ProjectLinkTargetsQuery, type ProjectLinkTargets,
} from '@ossie/shared';
export type LinkTargetsTransport = (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => ReturnType<typeof fetch>;
export type LinkTargetsDeadline = (expire: () => void) => () => void;
export type LinkTargetsView = {
 query: ProjectLinkTargetsQuery; data: ProjectLinkTargets | null;
 loading: boolean; verified: boolean; denied: boolean; error: string;
};
const defaultDeadline: LinkTargetsDeadline = expire => {
 const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer);
};
async function interrupted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
 if (signal.aborted) throw new Error('Publication discovery interrupted.');
 let reject!: (error: Error) => void;
 const cancelled = new Promise<never>((_resolve, fail) => { reject = fail; });
 const abort = () => reject(new Error('Publication discovery interrupted.'));
 signal.addEventListener('abort', abort, { once: true });
 try { return await Promise.race([pending, cancelled]); }
 finally { signal.removeEventListener('abort', abort); }
}
/** Discovery never owns the selected target or its uncertain Create operation. */
export class ProjectLinkTargetsController {
 view: LinkTargetsView = { query: { kind: 'all', q: '', page: 1 }, data: null,
  loading: false, verified: false, denied: false, error: '' };
 private active = true;
 private sequence = 0;
 private abort: AbortController | null = null;
 constructor(private readonly projectId: string, private changed: () => void, private accessLost: () => void,
  private transport: LinkTargetsTransport = (input, init) => globalThis.fetch(input, init),
  private deadline: LinkTargetsDeadline = defaultDeadline) {}
 async load(query: ProjectLinkTargetsQuery = this.view.query): Promise<void> {
  if (!this.active || this.view.denied) return;
  const selected = validateProjectLinkTargetsQuery(query);
  if (!selected) return;
  this.abort?.abort();
  const abort = new AbortController(), sequence = ++this.sequence;
  this.abort = abort;
  const signal = abort.signal, current = () => this.active && sequence === this.sequence;
  this.view = { query: selected, data: null, loading: true, verified: false, denied: false, error: '' };
  let settled = false, denied = false;
  const retireDeadline = this.deadline(() => { if (!settled) abort.abort(); });
  try {
   this.changed();
   if (!current()) return;
   const params = new URLSearchParams({ kind: selected.kind, q: selected.q, page: String(selected.page) });
   const pending = this.transport(`/api/projects/${encodeURIComponent(this.projectId)}/link-targets?${params}`, {
    credentials: 'same-origin', cache: 'no-store', signal,
   });
   pending.then(response => { if (signal.aborted || !current()) void response.body?.cancel().catch(() => {}); }, () => {});
   const response = await interrupted(pending, signal);
   if (!current()) { void response.body?.cancel().catch(() => {}); return; }
   if (signal.aborted) { void response.body?.cancel().catch(() => {}); throw new Error('Interrupted discovery'); }
   if ([401,403,404].includes(response.status)) {
    void response.body?.cancel().catch(() => {});
    this.view = { ...this.view, data: null, loading: false, verified: false, denied: true, error: '' };
    denied = true; return;
   }
   if (!response.ok || !response.body) {
    void response.body?.cancel().catch(() => {}); throw new Error('Discovery unavailable');
   }
   const reader = response.body.getReader(), decoder = new TextDecoder();
   let text = '', bytes = 0;
   try {
    for (;;) {
     const part = await interrupted(reader.read(), signal);
     if (!current()) { void reader.cancel().catch(() => {}); return; }
     if (signal.aborted) throw new Error('Interrupted discovery');
     if (part.done) break;
     bytes += part.value.byteLength;
     // Only25 bounded identity/title/time descriptors belong in this receipt.
     if (bytes > 128 * 1024) throw new Error('Oversized discovery response');
     text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
   } catch (error) { void reader.cancel().catch(() => {}); throw error; }
   finally { reader.releaseLock(); }
   const data = validateProjectLinkTargets(JSON.parse(text));
   if (!data || data.projectId !== this.projectId || data.kind !== selected.kind || data.q !== selected.q || data.page !== selected.page)
    throw new Error('Discovery scope mismatch');
   if (current() && !signal.aborted) this.view = { ...this.view, data, verified: true };
  } catch {
   if (current()) this.view = { ...this.view, data: null, verified: false,
    error: 'Published targets could not be loaded or confirmed. Retry with the same search, type and page.' };
  } finally {
   settled = true; retireDeadline();
   if (current()) {
    if (this.abort === abort) this.abort = null;
    this.view = { ...this.view, loading: false }; this.changed();
    if (denied && current()) this.accessLost();
   }
  }
 }
 dispose() {
  this.active = false; this.sequence++; this.abort?.abort(); this.abort = null;
  this.view = { ...this.view, data: null, loading: false, verified: false };
 }
}
