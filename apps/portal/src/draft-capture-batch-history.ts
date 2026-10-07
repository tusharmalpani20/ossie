import { validateCaptureBatchSource, canonicalCaptureBatchProposal, type CaptureBatchSource, type CaptureBatchOperation } from '@ossie/shared';
import type { SessionHistoryEntry } from './draft-session-history-types';

export type CaptureBatchNotice = { type: 'capture-batch-committed'; contentId: string; generation: number; operationId: string; revision: number };
export type CaptureBatchHistory = { notice: CaptureBatchNotice; source: CaptureBatchSource | null; latestOperationId: string; revision: number };
export type CaptureBatchInverse = (source: CaptureBatchSource, direction: 'undo' | 'redo', latest: string) => Promise<CaptureBatchOperation>;
export function captureBatchNotice(value: unknown): CaptureBatchNotice {
  const keys = ['type', 'contentId', 'generation', 'operationId', 'revision'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length
    || Object.keys(value).some(key => !keys.includes(key))) throw Error('The capture batch notification is invalid.');
  const input = value as CaptureBatchNotice;
  canonicalCaptureBatchProposal({ contentId: input.contentId, generation: input.generation, action: 'remove',
    sourceOperationId: input.operationId, expectedOperationId: input.operationId });
  if (input.type !== 'capture-batch-committed' || !Number.isSafeInteger(input.revision) || input.revision < 1 || input.revision > 1e9)
    throw Error('The capture batch notification is invalid.');
  return { ...input };
}
/** Bookkeeping remains bounded by the actor chronology; its high-water mark prevents re-entry after eviction. */
export class DraftCaptureBatchHistory {
  revision = 0;
  private readonly entries = new Map<string, CaptureBatchHistory>();
  reserve(raw: CaptureBatchNotice): CaptureBatchHistory | null {
    const notice = captureBatchNotice(raw);
    if (notice.revision <= this.revision || this.entries.has(notice.operationId)) return null;
    this.revision = notice.revision;
    const entry = { notice, source: null, latestOperationId: notice.operationId, revision: notice.revision };
    this.entries.set(notice.operationId, entry); return entry;
  }
  confirm(raw: CaptureBatchSource) {
    const source = validateCaptureBatchSource(raw), entry = this.entries.get(source.operationId);
    if (!entry) return;
    const notice = entry.notice;
    if (source.contentId !== notice.contentId || source.generation !== notice.generation || source.revision !== notice.revision)
      throw Error('The capture batch receipt does not match its notification.');
    if (entry.source && JSON.stringify(entry.source) !== JSON.stringify(source)) throw Error('The capture batch receipt changed.');
    entry.source = source;
  }
  async replay(entry: CaptureBatchHistory, direction: 'undo' | 'redo', inverse?: CaptureBatchInverse) {
    if (!entry.source) throw Error('The capture batch receipt is unconfirmed. Check it before Undo or Redo.');
    if (!inverse) throw Error('Capture batch history is unavailable.');
    const latest = entry.latestOperationId, receipt = await inverse(structuredClone(entry.source), direction, latest);
    const keys = ['operationId', 'generation', 'action', 'sourceOperationId', 'expectedOperationId', 'revision'];
    if (!receipt || Object.keys(receipt).length !== keys.length || Object.keys(receipt).some(key => !keys.includes(key))
      || receipt.generation !== entry.notice.generation || receipt.action !== (direction === 'undo' ? 'remove' : 'restore')
      || receipt.sourceOperationId !== entry.notice.operationId || receipt.expectedOperationId !== latest
      || !Number.isSafeInteger(receipt.revision) || receipt.revision <= entry.revision || receipt.revision > 1e9)
      throw Error('The capture batch inverse receipt could not be confirmed.');
    canonicalCaptureBatchProposal({ contentId: entry.notice.contentId, generation: receipt.generation, action: receipt.action,
      sourceOperationId: receipt.operationId, expectedOperationId: receipt.expectedOperationId });
    entry.latestOperationId = receipt.operationId; entry.revision = receipt.revision;
  }
  prune(entries: SessionHistoryEntry[]) {
    const retained = new Set(entries.flatMap(entry => entry.type === 'captureBatch' ? [entry.batch.notice.operationId] : []));
    for (const id of this.entries.keys()) if (!retained.has(id)) this.entries.delete(id);
    for (const entry of entries) if (entry.type === 'captureBatch') this.entries.set(entry.batch.notice.operationId, entry.batch);
  }
  clear() { this.entries.clear(); this.revision = 0; }
}
