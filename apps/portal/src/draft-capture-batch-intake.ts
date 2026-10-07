import { DRAFT_MAX_STATE_BYTES, decodeDraft, prepareCaptureBatchInverse, validateCaptureBatchSource,
  type CaptureBatchSource, type Draft, type DraftKind } from '@ossie/shared';
import { api, ApiError } from './api';
import { captureBatchNotice, type CaptureBatchNotice } from './draft-capture-batch-history';
import type { DraftSessionHistory } from './draft-session-history';
import type { StructureView } from './draft-structure-controller';

export type CaptureBatchIntakeScope = { actorId: string; contentId: string; projectId: string; kind: DraftKind; generation: number; baselineRevision: number };
export type CaptureBatchSourceStatus = { batchSource: CaptureBatchSource | null;
  content: { id: string; projectId: string; kind: DraftKind; generation: number; revision: number }; draft: Draft; stateBase64: string };
type Pending = { notice: CaptureBatchNotice; status: 'queued' | 'reading' | 'failed'; conflict: boolean; error: string };
const revision = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1e9;

/** Notifications reserve chronology, but only an actor-bound private GET can fill it. */
export class DraftCaptureBatchIntake {
  private active = true;
  private draining = false;
  private readonly pending = new Map<string, Pending>();
  private readonly scope: CaptureBatchIntakeScope;
  constructor(scope: CaptureBatchIntakeScope,
    private readonly history: Pick<DraftSessionHistory, 'reserveCaptureBatch' | 'confirmCaptureBatch'>,
    private readonly changed: () => void,
    private readonly current: () => boolean,
    private readonly request: typeof api = api,
    private readonly denied: () => void = () => {},
    private readonly authority: () => Promise<void> = async () => {},
    private readonly hasPending?: (operationId: string) => boolean,
  ) { this.scope = { ...scope }; }
  private live() { if (!this.active) return false; if (!this.current()) { this.destroy(); return false; } return true; }
  private retained(entry: Pending) { return this.live() && this.pending.get(entry.notice.operationId) === entry
    && (!this.hasPending || this.hasPending(entry.notice.operationId)); }
  get view(): StructureView {
    // Native history can evict a failed placeholder without another intake event.
    // Derive against the current chronology without callbacks or room retirement.
    for (const [id] of this.pending) if (this.hasPending && !this.hasPending(id)) this.pending.delete(id);
    const entries = [...this.pending.values()], failures = entries.filter(entry => entry.status === 'failed');
    return { pending: entries.some(entry => entry.status !== 'failed'), unknown: failures.some(entry => !entry.conflict),
      conflict: failures.some(entry => entry.conflict), error: failures[0]?.error ?? '' };
  }
  private publish() { if (this.live()) this.changed(); }
  private async refreshAuthority() {
    try { await this.authority(); } catch { /* Retirement/read outcome remains final even when refresh is offline. */ }
  }
  notify(raw: unknown) {
    if (!this.live()) return;
    let notice: CaptureBatchNotice;
    try { notice = captureBatchNotice(raw); } catch { return; }
    if (notice.contentId !== this.scope.contentId || notice.generation !== this.scope.generation
      || notice.revision <= this.scope.baselineRevision || this.pending.has(notice.operationId)) return;
    // reserveCaptureBatch can notify React synchronously; check disposal again afterward.
    if (!this.history.reserveCaptureBatch(notice) || !this.live()) return;
    while (this.pending.size >= 100) this.pending.delete(this.pending.keys().next().value!);
    this.pending.set(notice.operationId, { notice, status: 'queued', conflict: false, error: '' });
    this.publish(); void this.drain();
  }
  private async accept(value: CaptureBatchSourceStatus, entry: Pending) {
    if (!this.retained(entry)) return;
    const content = value?.content, scope = this.scope;
    if (!content || content.id !== scope.contentId || content.projectId !== scope.projectId || content.kind !== scope.kind
      || !revision(content.generation) || !revision(content.revision)) throw Error('The saved capture batch scope could not be confirmed.');
    if (content.generation !== scope.generation) {
      this.destroy(); await this.refreshAuthority(); return;
    }
    if (value.batchSource === null) throw new ApiError('This capture batch has no saved receipt. Review the current Draft.', 409);
    const source = validateCaptureBatchSource(value.batchSource);
    if (source.actorId !== scope.actorId || source.contentId !== scope.contentId || source.kind !== scope.kind
      || source.generation !== scope.generation || source.operationId !== entry.notice.operationId
      || source.revision !== entry.notice.revision || content.revision < source.revision)
      throw Error('The capture batch receipt does not match the inserting author and notification.');
    if (typeof value.stateBase64 !== 'string' || !value.stateBase64.length
      || value.stateBase64.length > 4 * Math.ceil(DRAFT_MAX_STATE_BYTES / 3)) throw Error('The saved capture batch state is unavailable.');
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    if (bytes.byteLength > DRAFT_MAX_STATE_BYTES) throw Error('The saved capture batch state is too large.');
    const draft = decodeDraft(bytes);
    if (draft.kind !== scope.kind || JSON.stringify(draft) !== JSON.stringify(value.draft)) throw Error('The saved capture batch projection could not be confirmed.');
    if (content.revision === source.revision) prepareCaptureBatchInverse(bytes, source, 'remove');
    if (!this.retained(entry)) return;
    this.history.confirmCaptureBatch(source);
    if (this.retained(entry)) this.pending.delete(entry.notice.operationId);
  }
  private async failure(reason: unknown, entry: Pending) {
    if (!this.retained(entry)) return;
    if (reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status)) {
      this.destroy(); if (reason.status === 401) this.denied(); else await this.refreshAuthority(); return;
    }
    entry.status = 'failed'; entry.conflict = reason instanceof ApiError && reason.status === 409;
    entry.error = reason instanceof Error ? reason.message : 'The capture batch receipt is unconfirmed. Check its status.';
    if (entry.conflict) { try { await this.authority(); } catch { /* Retain the original read outcome. */ } }
  }
  private async drain() {
    if (this.draining || !this.live()) return;
    this.draining = true;
    try {
      for (;;) {
        if (!this.live()) break;
        const entry = [...this.pending.values()].find(item => item.status === 'queued');
        if (!entry) break;
        if (!this.retained(entry)) { this.pending.delete(entry.notice.operationId); continue; }
        entry.status = 'reading'; this.publish();
        if (!this.retained(entry)) continue;
        try {
          const value = await this.request<CaptureBatchSourceStatus>(`/api/contents/${this.scope.contentId}/capture-batches/${entry.notice.operationId}?generation=${this.scope.generation}`);
          await this.accept(value, entry);
        } catch (reason) { await this.failure(reason, entry); }
        if (this.retained(entry) && entry.status === 'reading') this.pending.delete(entry.notice.operationId);
        this.publish();
      }
    } finally { this.draining = false; this.publish(); }
  }
  async check() {
    if (!this.live() || this.draining) return;
    for (const entry of this.pending.values()) if (entry.status === 'failed') entry.status = 'queued';
    this.publish(); await this.drain();
  }
  destroy() {
    if (!this.active) return;
    this.active = false; this.pending.clear();
    // Retire before notifying so disposal caused by the subscriber is idempotent.
    this.changed();
  }
}
