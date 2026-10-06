import {DraftDemoMoveReceipts} from './draft-demo-move-receipts';
import type {SessionHistoryEntry} from './draft-session-history-types';

/** Modern Demo receipt families share retention, while each keeps its own revision/UUID fences. */
export class DraftDemoHistoryReceipts {
  readonly screenMoveReceipts = new DraftDemoMoveReceipts();
  readonly chapterMoveReceipts = new DraftDemoMoveReceipts();
  readonly guideDestinationReceipts = new DraftDemoMoveReceipts();
  readonly screenReplacementReceipts = new DraftDemoMoveReceipts();
  readonly guideReceipts = new DraftDemoMoveReceipts();
  readonly ctaReceipts = new DraftDemoMoveReceipts();
  readonly ctaSaveReceipts = new DraftDemoMoveReceipts();
  readonly highlightReceipts = new DraftDemoMoveReceipts();
  readonly highlightSaveReceipts = new DraftDemoMoveReceipts();
  readonly textNoteReceipts = new DraftDemoMoveReceipts();
  readonly textNoteSaveReceipts = new DraftDemoMoveReceipts();
  prune(entries: readonly SessionHistoryEntry[]) {
    this.screenReplacementReceipts.prune(entries.flatMap(entry =>
      entry.type === "demoScreenReplacement" ? [{ sourceOperationId: entry.replacement.sourceOperationId, targetId: entry.replacement.screenId }] : []));
    this.guideReceipts.prune(entries.flatMap(entry =>
      entry.type === "demoGuide" ? [{
        sourceOperationId: entry.guide.sourceOperationId,
        targetId: entry.guide.guideId,
      }] : []));
    this.textNoteReceipts.prune(entries.flatMap(entry => entry.type === "demoTextNote" ? [{sourceOperationId: entry.note.sourceOperationId, targetId: entry.note.noteId}] : []));
    this.highlightReceipts.prune(entries.flatMap(entry => entry.type === "demoHighlight" ? [{sourceOperationId: entry.highlight.sourceOperationId, targetId: entry.highlight.highlightId}] : []));
    this.highlightSaveReceipts.prune(entries.flatMap(entry => entry.type === "demoHighlightSave" ? [{sourceOperationId: entry.save.sourceOperationId, targetId: entry.save.highlightId}] : []));
    this.ctaSaveReceipts.prune(entries.flatMap(entry => entry.type === "demoCtaSave" ? [{sourceOperationId:entry.save.sourceOperationId,targetId:entry.save.ctaId}] : []));
    this.ctaReceipts.prune(entries.flatMap(entry => entry.type === "demoCta" ? [{ sourceOperationId: entry.cta.sourceOperationId, targetId: entry.cta.ctaId }] : []));
    this.guideDestinationReceipts.prune(entries.flatMap(e => e.type === "demoGuideDestination" ? [{sourceOperationId: e.destination.sourceOperationId, targetId: e.destination.guideId}] : []));
    this.screenMoveReceipts.prune(entries.flatMap(e => e.type === "demoScreenMove" ? [{sourceOperationId: e.move.sourceOperationId, targetId: e.move.screenId}] : []));
    this.chapterMoveReceipts.prune(entries.flatMap(e => e.type === "demoChapterMove" ? [{sourceOperationId: e.move.sourceOperationId, targetId: e.move.chapterId}] : []));
    this.textNoteSaveReceipts.prune(entries.flatMap(entry => entry.type === 'demoTextNoteSave' ? [{sourceOperationId: entry.save.sourceOperationId, targetId: entry.save.noteId}] : []));
  }
  clear() {
    for (const receipts of [
      this.screenMoveReceipts, this.chapterMoveReceipts, this.guideDestinationReceipts,
      this.screenReplacementReceipts, this.guideReceipts, this.ctaReceipts,
      this.ctaSaveReceipts, this.highlightReceipts, this.highlightSaveReceipts,
      this.textNoteReceipts, this.textNoteSaveReceipts,
    ]) receipts.clear();
  }
}
