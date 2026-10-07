import * as Y from 'yjs';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import {
  DRAFT_MAX_STATE_BYTES, canonicalCaptureBatchProposal, validateCaptureBatchSource, prepareCaptureBatchInverse, decodeDraft,
  type CaptureBatchSource, type CaptureBatchProposal, type CaptureBatchOperation, type Draft,
} from '@ossie/shared';
import { api, ApiError } from './api';
import type { ContentReceipt } from './content-types';
import type { StructureView } from './draft-structure-controller';

export type CaptureBatchStatus = {
  operation: CaptureBatchOperation | null;
  content: { id: string; projectId: string; kind: CaptureBatchSource['kind']; generation: number; revision: number };
  draft: Draft;
  stateBase64: string;
};
const initial: StructureView = { pending: false, unknown: false, conflict: false, error: '' };
const safeRevision = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1e9;

/** One immutable whole-batch inverse. An uncertain POST is recovered only by its exact GET. */
export class DraftCaptureBatchController {
  view = { ...initial };
  private active = true;
  private sequence = 0;
  private attempt: {
    id: string; projectId: string; source: CaptureBatchSource; proposal: CaptureBatchProposal;
    resolve: (operation: CaptureBatchOperation) => void; reject: (reason: Error) => void;
  } | null = null;
  constructor(
    private readonly contentId: string,
    private readonly generation: number,
    private readonly doc: Y.Doc,
    private readonly provider: HocuspocusProvider,
    private readonly changed: () => void,
    private readonly authority: () => Promise<void>,
    private readonly allowed: () => boolean,
    private readonly flush: () => Promise<void>,
    private readonly request: typeof api = api,
    private readonly denied: () => void = () => { },
    private readonly roomCurrent: () => boolean = allowed,
    private readonly olderGeneration: () => void = () => { },
  ) { }
  private publish() { if (this.active) this.changed(); }
  private path(id: string) { return `/api/contents/${this.contentId}/capture-batch-operations/${id}`; }
  private async accept(value: CaptureBatchStatus, attempt: NonNullable<DraftCaptureBatchController['attempt']>) {
    if (!this.active || this.attempt !== attempt) return;
    const content = value?.content;
    if (!content || content.id !== this.contentId || content.projectId !== attempt.projectId || content.kind !== attempt.source.kind ||
      !safeRevision(content.generation) || !safeRevision(content.revision))
      throw new Error('The capture batch result is unavailable.');
    const older = content.generation !== this.generation;
    if (older) this.olderGeneration();
    const operation = value.operation;
    if (operation === null) {
      if (older) { try { await this.authority(); } catch { /* Preserve the original missing receipt outcome. */ } }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = { ...initial, conflict: true, error: 'This capture batch change has no saved receipt. Review the current Draft before another explicit change.' };
      attempt.reject(new Error(this.view.error)); this.publish(); return;
    }
    const keys = ['operationId', 'generation', 'action', 'sourceOperationId', 'expectedOperationId', 'revision'];
    if (!operation || Object.getPrototypeOf(operation) !== Object.prototype || Object.keys(operation).length !== keys.length ||
      keys.some(key => !Object.hasOwn(operation, key)) || operation.operationId !== attempt.id || !safeRevision(operation.revision) ||
      operation.revision <= attempt.source.revision ||
      canonicalCaptureBatchProposal({ contentId: this.contentId, generation: operation.generation, action: operation.action,
        sourceOperationId: operation.sourceOperationId, expectedOperationId: operation.expectedOperationId }) !==
      canonicalCaptureBatchProposal({ contentId: this.contentId, ...attempt.proposal }) ||
      (!older && content.revision < operation.revision))
      throw new Error('The capture batch receipt could not be confirmed.');
    if (older) {
      // Never merge an old generation or resolve it into the active chronology.
      try { await this.authority(); } catch { /* The exact historical receipt still confirms the earlier outcome. */ }
      if (!this.active || this.attempt !== attempt) return;
      this.attempt = null;
      this.view = { ...initial, error: 'This capture batch change was confirmed in an earlier Draft. Reopen the current Draft.' };
      attempt.reject(new Error(this.view.error)); this.publish(); return;
    }
    if (typeof value.stateBase64 !== 'string' || !value.stateBase64.length || value.stateBase64.length > 4 * Math.ceil(DRAFT_MAX_STATE_BYTES / 3)) throw new Error('The saved capture batch state is unavailable.');
    const bytes = Uint8Array.from(atob(value.stateBase64), char => char.charCodeAt(0));
    const draft = decodeDraft(bytes);
    if (draft.kind !== attempt.source.kind || JSON.stringify(draft) !== JSON.stringify(value.draft))
      throw new Error('The saved capture batch projection could not be confirmed.');
    if (content.revision === operation.revision) {
      // Preparing the opposite action proves the whole saved batch has the expected
      // lifecycle, payload, owner, order and gap without changing the live document.
      prepareCaptureBatchInverse(bytes, attempt.source, operation.action === 'remove' ? 'restore' : 'remove');
    }
    if (!this.active || this.attempt !== attempt) return;
    if (this.roomCurrent()) Y.applyUpdate(this.doc, bytes, this.provider);
    this.attempt = null;
    this.view = { ...initial }; attempt.resolve(operation); this.publish();
  }
  private async failure(reason: unknown, attempt: NonNullable<DraftCaptureBatchController['attempt']>, checking: boolean) {
    if (!this.active || this.attempt !== attempt) return;
    if (reason instanceof ApiError && reason.status === 401) {
      this.attempt = null; this.view = { ...initial }; attempt.reject(reason); this.denied(); return;
    }
    const uncertain = checking || !(reason instanceof ApiError) || !reason.status || reason.status >= 500;
    if (!uncertain) { this.attempt = null; attempt.reject(reason); }
    this.view = { pending: false, unknown: uncertain, conflict: !uncertain && reason instanceof ApiError && reason.status === 409,
      error: reason instanceof Error ? reason.message : 'The capture batch change is unconfirmed. Check its status.' };
    this.publish();
    if (reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
      try { await this.authority(); } catch { /* Keep the original outcome and any unresolved proposal. */ }
    }
  }
  private async send(attempt: NonNullable<DraftCaptureBatchController['attempt']>) {
    try { await this.accept(await this.request<CaptureBatchStatus>(this.path(attempt.id), attempt.proposal), attempt); }
    catch (reason) { await this.failure(reason, attempt, false); }
  }
  async inverse(raw: CaptureBatchSource, direction: 'undo' | 'redo', latest: string): Promise<CaptureBatchOperation> {
    // Copy and validate before flush/read can yield to caller mutation.
    const source = validateCaptureBatchSource(raw);
    const proposal: CaptureBatchProposal = { generation: this.generation, action: direction === 'undo' ? 'remove' : 'restore',
      sourceOperationId: source.operationId, expectedOperationId: latest };
    canonicalCaptureBatchProposal({ contentId: this.contentId, ...proposal });
    if (direction !== 'undo' && direction !== 'redo' || source.contentId !== this.contentId || source.generation !== this.generation)
      throw new Error('Reopen the original Draft before changing this capture batch.');
    if (!this.active || this.attempt || this.view.pending) throw new Error('Resolve the current capture batch change first.');
    const sequence = ++this.sequence;
    let submitted = false;
    this.view = { ...initial, pending: true }; this.publish();
    try {
      await this.flush();
      if (!this.active || sequence !== this.sequence) throw new Error('The Draft room closed.');
      const current = await this.request<ContentReceipt>(`/api/contents/${this.contentId}`);
      if (!this.active || sequence !== this.sequence) throw new Error('The Draft room closed.');
      if (current.content.id !== this.contentId || current.content.kind !== source.kind || current.draft.kind !== source.kind ||
        current.content.generation !== this.generation || !safeRevision(current.content.revision) || current.content.revision < source.revision ||
        !/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(current.content.projectId)) {
        if (current.content.generation !== this.generation) this.olderGeneration();
        try { await this.authority(); } catch { /* Keep the current scope failure. */ }
        throw new Error('The Draft changed. Reopen its current generation before changing the capture batch.');
      }
      if (!this.active || sequence !== this.sequence) throw new Error('The Draft room closed.');
      if (!this.allowed()) throw new Error('The current Draft needs fresh confirmation.');
      submitted = true;
      return await new Promise<CaptureBatchOperation>((resolve, reject) => {
        this.attempt = { id: crypto.randomUUID(), projectId: current.content.projectId, source, proposal, resolve, reject };
        void this.send(this.attempt);
      });
    } catch (reason) {
      if (this.active && !submitted && sequence === this.sequence && !this.attempt) {
        this.view.pending = false; this.view.error = reason instanceof Error ? reason.message : 'The capture batch change failed.'; this.publish();
      }
      if (this.active && !submitted && reason instanceof ApiError && reason.status === 401) this.denied();
      else if (this.active && !submitted && reason instanceof ApiError && [403, 404, 409, 410].includes(reason.status)) {
        try { await this.authority(); } catch { /* Keep the original failure. */ }
      }
      throw reason;
    }
  }
  async check() {
    const attempt = this.attempt;
    if (!this.active || !attempt || this.view.pending) return;
    this.view.pending = true; this.publish();
    try { await this.accept(await this.request<CaptureBatchStatus>(`${this.path(attempt.id)}?generation=${this.generation}`), attempt); }
    catch (reason) { await this.failure(reason, attempt, true); }
    finally { if (this.active && this.attempt === attempt) { this.view.pending = false; this.publish(); } }
  }
  dismissError() { if (!this.attempt && !this.view.pending) { this.view = { ...initial }; this.publish(); } }
  destroy() {
    this.active = false; this.sequence++; this.attempt?.reject(new Error('The Draft room closed.'));
    this.attempt = null; this.view = { ...initial };
  }
}
