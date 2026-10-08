export type PublicDocumentShareView = { pending: boolean; url: string; message: string };
type Read = (input: string, init: RequestInit) => Promise<Response>;
type Deadline = (expire: () => void) => () => void;
const failure = () => { throw Error('The Link URL could not be confirmed.'); };
const defaultDeadline: Deadline = expire => { const timer = setTimeout(expire, 30_000); return () => clearTimeout(timer); };
async function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return failure();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(Error('Copy did not finish.'));
    signal.addEventListener('abort', cancel, { once: true });
  });
  try { return await Promise.race([pending, cancelled]); }
  finally { signal.removeEventListener('abort', cancel); }
}

/** The server supplies its configured origin; only the original Link path may be copied. */
export function validatePublicDocumentShareUrl(raw: unknown, address: string): string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== 1 || !Object.hasOwn(raw, 'url')) return failure();
  const value = (raw as { url: unknown }).url;
  if (typeof value !== 'string' || value.length > 2048 || /[\s\u0000-\u001f\u007f]/u.test(value)) return failure();
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== address || url.href !== value) return failure();
  return value;
}

/** A copy attempt has its own lifetime, separate from reading or analytics. */
export class PublicDocumentShareController {
  view: PublicDocumentShareView = { pending: false, url: '', message: '' };
  private active = true;
  private abort: AbortController | null = null;
  constructor(private path: string, private address: string, private changed: () => void, private unavailable: () => void,
    private read: Read = (input, init) => globalThis.fetch(input, init),
    private write: (value: string) => Promise<void> = value => navigator.clipboard.writeText(value),
    private deadline: Deadline = defaultDeadline) {}

  async copy(): Promise<void> {
    if (!this.active || this.view.pending) return;
    const abort = new AbortController(); this.abort = abort;
    const current = () => this.active && this.abort === abort;
    const cancelDeadline = this.deadline(() => abort.abort());
    let checkedUrl = '';
    this.view = { pending: true, url: '', message: '' }; this.changed();
    try {
      const pending = this.read(this.path + '/share-url', { credentials: 'omit', cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: abort.signal });
      pending.then(response => { if (abort.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
      const response = await abortable(pending, abort.signal);
      if (!current()) return;
      if (abort.signal.aborted) return failure();
      if (response.status === 404) { this.unavailable(); return; }
      if (!response.ok || response.redirected) return failure();
      const url = validatePublicDocumentShareUrl(await abortable(response.json(), abort.signal), this.address);
      if (!current()) return;
      if (abort.signal.aborted) return failure();
      checkedUrl = url;
      try {
        if (abort.signal.aborted) return failure();
        await abortable(this.write(url), abort.signal);
        if (!current()) return;
        if (abort.signal.aborted) return failure();
        this.view = { pending: false, url: '', message: 'Link copied.' };
      } catch {
        if (!current()) return;
        if (abort.signal.aborted) return failure();
        this.view = { pending: false, url, message: 'Copy was not allowed. Select the full URL and copy it manually.' };
      }
    } catch {
      if (current()) this.view = { pending: false, url: checkedUrl, message: checkedUrl
        ? 'Copy did not finish. Select the full URL and copy it manually.'
        : 'We could not confirm this Link. Check your connection and try again.' };
    } finally {
      cancelDeadline();
      if (current()) { this.view = { ...this.view, pending: false }; this.changed(); }
    }
  }
  dispose(): void { this.active = false; this.abort?.abort(); this.changed = () => {}; this.unavailable = () => {}; }
}
