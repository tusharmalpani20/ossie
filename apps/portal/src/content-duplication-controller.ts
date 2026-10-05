import { validateContentDuplicateReview, validateContentDuplicateProposal, validateContentDuplicateReceiptForProposal,
  type ContentDuplicateReview, type ContentDuplicateProposal, type ContentDuplicateReceipt } from '@ossie/shared';
import { ApiError } from './api';
export type ContentDuplicateScope = { actorId: string; organizationId: string; projectId: string; contentId: string; kind: 'document' | 'demo' };
export type ContentDuplicateView = { phase: 'loading' | 'review' | 'stale' | 'pending' | 'unknown' | 'checking' | 'confirmed' | 'failed';
  review: ContentDuplicateReview | null; currentReview: ContentDuplicateReview | null; title: string; operation: ContentDuplicateReceipt | null;
  error: string; titleError: string; accessDenied: boolean; verified: boolean };
export const initialContentDuplicateView = (): ContentDuplicateView => ({ phase: 'loading', review: null, currentReview: null, title: '', operation: null, error: '', titleError: '', accessDenied: false, verified: false });
type Attempt = { operationId: string; proposal: ContentDuplicateProposal; reviewed: ContentDuplicateReview };
type Context = { actorId(): string | null; canRead(): boolean; online(): boolean };
type Transport = (path: string, init: RequestInit) => Promise<Response>;
type Journal = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const id = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/, uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const blocked = (phase: ContentDuplicateView['phase']) => ['pending', 'unknown', 'checking'].includes(phase);
function sameSource(a: ContentDuplicateReview, b: ContentDuplicateReview) {
  return a.projectId === b.projectId && a.sourceContentId === b.sourceContentId && a.kind === b.kind && a.generation === b.generation
    && a.revision === b.revision && a.sourceDigest === b.sourceDigest && a.sourceTitle === b.sourceTitle;
}
async function abortable<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) throw Error('Duplication request interrupted.');
  let cancel!: () => void;
  const stopped = new Promise<never>((_, reject) => { cancel = () => reject(Error('Duplication request interrupted.')); signal.addEventListener('abort', cancel, { once: true }); });
  try { return await Promise.race([pending, stopped]); } finally { signal.removeEventListener('abort', cancel); }
}
/** One saved-source scope, frozen write identity and GET-only recovery, including refresh recovery. */
export class ContentDuplicateController {
  view = initialContentDuplicateView();
  private attempt: Attempt | null = null;
  private sequence = 0;
  private abort: AbortController | null = null;
  private disposed = false;
  private journalBroken = false;
  readonly storageKey: string;
  constructor(private scope: ContentDuplicateScope, private context: Context, private changed: () => void,
    private journal: Journal, private accessLost: () => void = () => {}, private transport: Transport = (path, init) => fetch(path, init),
    private deadline: (expire: () => void) => () => void = expire => { const timer = setTimeout(expire, 30000); return () => clearTimeout(timer); }) {
    if (![scope.actorId, scope.organizationId, scope.projectId, scope.contentId].every(value => id.test(value)) || !['document', 'demo'].includes(scope.kind)) throw Error('Invalid duplication scope.');
    this.scope = { ...scope };
    this.storageKey = `ossie:content-duplicate:${scope.actorId}:${scope.organizationId}:${scope.projectId}:${scope.contentId}:${scope.kind}`;
    try {
      const saved = journal.getItem(this.storageKey);
      if (saved) {
        if (saved.length > 16384) throw Error();
        const raw = JSON.parse(saved) as Attempt, reviewed = validateContentDuplicateReview(raw.reviewed), proposal = validateContentDuplicateProposal(raw.proposal);
        if (Object.keys(raw).sort().join() !== 'operationId,proposal,reviewed' || !uuid.test(raw.operationId) || !reviewed || !proposal || !this.matches(reviewed)
          || JSON.stringify(this.proposal(reviewed, proposal.title)) !== JSON.stringify(proposal)) throw Error();
        this.attempt = { operationId: raw.operationId, proposal, reviewed };
        this.view = { ...this.view, phase: 'unknown', review: reviewed, title: proposal.title, error: 'Check the saved operation before creating another copy.' };
      }
    } catch { this.journalBroken = true; this.view = { ...this.view, phase: 'failed', error: 'The saved duplication recovery record is unavailable. Another copy cannot be safely started here.' }; }
  }
  get blocked() { return blocked(this.view.phase); }
  private publish(patch: Partial<ContentDuplicateView>) { if (!this.disposed) { this.view = { ...this.view, ...patch }; this.changed(); } }
  private matches(review: ContentDuplicateReview) { return review.projectId === this.scope.projectId && review.sourceContentId === this.scope.contentId && review.kind === this.scope.kind; }
  private proposal(review: ContentDuplicateReview, title: string): ContentDuplicateProposal {
    const { sourceContentId, kind, generation, revision, sourceDigest, sourceTitle } = review;
    return { sourceContentId, kind, generation, revision, sourceDigest, sourceTitle, title };
  }
  private readable() {
    if (this.disposed || this.view.accessDenied) return false;
    if (this.context.actorId() !== this.scope.actorId || !this.context.canRead()) {
      this.sequence++; this.abort?.abort(); this.attempt = null;
      // Recovery belongs to the original actor; a new login never inherits its private facts.
      this.publish({ ...initialContentDuplicateView(), phase: 'failed', accessDenied: true, error: 'This duplication review is unavailable.' }); this.accessLost(); return false;
    }
    return true;
  }
  invalidateReview(message: string) {
    if (this.readable()) this.publish({ verified: false, phase: this.blocked || this.view.phase === 'confirmed' ? this.view.phase : 'failed', error: message });
  }
  contextChanged() { if (!this.readable()) return; if (!this.context.online()) this.invalidateReview('Reconnect to review or check this copy.'); }
  private current(sequence: number) { return sequence === this.sequence && this.readable(); }
  private async receive(path: string, body: unknown, abort: AbortController): Promise<unknown> {
    const stop = this.deadline(() => abort.abort()); let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      if (abort.signal.aborted) throw Error('Duplication request interrupted.');
      const pending = this.transport(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: abort.signal,
        ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
      pending.then(response => { if (abort.signal.aborted) void response.body?.cancel().catch(() => {}); }, () => {});
      const response = await abortable(pending, abort.signal);
      if (!response.ok) { void response.body?.cancel().catch(() => {}); throw new ApiError('This duplication request was rejected. Review the saved source and its original media.', response.status); }
      const length = response.headers.get('Content-Length'); reader = response.body?.getReader();
      if (response.redirected || response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
        || !reader || length !== null && (!/^\d+$/.test(length) || Number(length) > 16384)) throw Error('Unconfirmed duplication response.');
      const chunks: Uint8Array[] = []; let size = 0;
      for (;;) { const { done, value } = await abortable(reader.read(), abort.signal); if (done) break; size += value.byteLength; if (size > 16384) throw Error('Duplication response too large.'); chunks.push(value); }
      const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch (error) { void reader?.cancel().catch(() => {}); throw error; }
    finally { stop(); reader?.releaseLock(); }
  }
  async load(adopt = false): Promise<void> {
    if (!this.readable() || this.journalBroken || this.blocked || this.view.phase === 'confirmed') return;
    // Passive authority refresh cannot adopt a new attempt after failure or absence.
    if (!adopt && this.view.phase === 'failed') return;
    if (!this.context.online()) { this.publish({ verified: false, phase: 'failed', error: 'Reconnect to review the saved Draft.' }); return; }
    const sequence = ++this.sequence, abort = new AbortController(); this.abort?.abort(); this.abort = abort;
    this.publish({ phase: 'loading', verified: false, error: '' });
    try {
      const raw = await this.receive(`/api/contents/${this.scope.contentId}/duplicate-review`, undefined, abort) as Record<string, unknown>;
      if (!this.current(sequence)) return;
      const review = validateContentDuplicateReview(raw?.review);
      if (!raw || Object.keys(raw).join() !== 'review' || !review || !this.matches(review)) throw Error('Unconfirmed source review.');
      if (!adopt && this.view.review && !sameSource(this.view.review, review)) this.publish({ currentReview: review, phase: 'stale', verified: false, error: 'The saved source changed. Review the current source before copying.' });
      else {
        // Suggest only on the first review; an empty edited title is still a proposal.
        const title = this.view.review ? this.view.title : `${review.sourceTitle.trim()} copy`.slice(0, 255);
        this.publish({ review, currentReview: null, phase: 'review', verified: true, title, error: '' });
      }
    } catch (error) { if (!this.current(sequence)) return; this.failure(error, false); }
    finally { if (this.abort === abort) this.abort = null; }
  }
  stageTitle(value: string) { if (this.readable() && !this.blocked && this.view.phase !== 'confirmed') this.publish({ title: value, titleError: '' }); }
  async confirm(): Promise<ContentDuplicateReceipt | null> {
    if (!this.readable() || this.journalBroken || this.blocked || !this.context.online() || !this.view.verified || this.view.phase !== 'review' || !this.view.review) return null;
    const proposal = validateContentDuplicateProposal(this.proposal(this.view.review, this.view.title));
    if (!proposal) { this.publish({ titleError: 'Enter a title of 1–255 characters.' }); return null; }
    const attempt = { operationId: crypto.randomUUID(), proposal, reviewed: structuredClone(this.view.review) };
    try { this.journal.setItem(this.storageKey, JSON.stringify(attempt)); }
    catch { this.publish({ phase: 'failed', verified: false, error: 'Recovery could not be saved. No copy was submitted. Review again when browser storage is available.' }); return null; }
    this.attempt = attempt; this.publish({ phase: 'pending', verified: false, title: proposal.title, titleError: '', error: '' });
    return this.resolve(false);
  }
  async check(): Promise<ContentDuplicateReceipt | null> {
    if (!this.readable() || !this.attempt || this.view.phase !== 'unknown') return null;
    if (!this.context.online()) { this.publish({ error: 'Reconnect to check this exact operation.' }); return null; }
    this.publish({ phase: 'checking', error: '' }); return this.resolve(true);
  }
  private forgetAttempt() { this.attempt = null; try { this.journal.removeItem(this.storageKey); } catch { /* A remaining journal recovers the same UUID after refresh, never resubmits. */ } }
  private failure(error: unknown, writing: boolean) {
    if (error instanceof ApiError && [401, 403, 404, 410].includes(error.status)) {
      this.sequence++; this.abort?.abort(); this.attempt = null;
      this.publish({ ...initialContentDuplicateView(), phase: 'failed', accessDenied: true, error: 'This duplication review is unavailable.' }); this.accessLost();
    } else if (writing && error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      this.forgetAttempt(); this.publish({ phase: error.status === 409 ? 'stale' : 'failed', verified: false, error: error.message });
    } else this.publish({ phase: this.attempt ? 'unknown' : 'failed', verified: false, error: this.attempt ? 'The result could not be confirmed. Check this exact operation before another copy.' : 'The saved source could not be confirmed. Retry its review.' });
  }
  private async resolve(checking: boolean): Promise<ContentDuplicateReceipt | null> {
    const attempt = this.attempt; if (!attempt || !this.readable()) return null;
    const sequence = ++this.sequence, abort = new AbortController(); this.abort = abort;
    try {
      const raw = await this.receive(`/api/projects/${this.scope.projectId}/content-duplicate-operations/${attempt.operationId}`, checking ? undefined : attempt.proposal, abort) as Record<string, unknown>;
      if (!this.current(sequence) || this.attempt !== attempt) return null;
      const keys = Object.keys(raw ?? {}).sort().join();
      if (checking && keys === 'operation' && raw.operation === null) {
        this.forgetAttempt(); this.publish({ phase: 'failed', verified: false, error: 'This operation was not applied. Review the current saved Draft before another confirmation.' }); return null;
      }
      if (checking ? keys !== 'operation' : keys !== 'operation,recovered' || typeof raw.recovered !== 'boolean') throw Error('Unconfirmed result envelope.');
      const operation = validateContentDuplicateReceiptForProposal(raw.operation, { projectId: this.scope.projectId, operationId: attempt.operationId, proposal: attempt.proposal });
      if (!operation) throw Error('Unconfirmed saved copy.');
      this.forgetAttempt(); this.publish({ phase: 'confirmed', operation, verified: true, error: '' }); return structuredClone(operation);
    } catch (error) { if (this.current(sequence) && this.attempt === attempt) this.failure(error, !checking); return null; }
    finally { if (this.abort === abort) this.abort = null; }
  }
  dispose() { this.disposed = true; this.sequence++; this.abort?.abort(); this.abort = null; }
}
