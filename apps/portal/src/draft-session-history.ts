import { DraftCaptureBatchHistory, type CaptureBatchNotice, type CaptureBatchInverse } from './draft-capture-batch-history';
import type { DemoTextNoteHistory } from "./draft-demo-text-note-controller";
import type { DemoHighlightHistory } from "./draft-demo-highlight-controller";
import type { DemoHighlightSaveHistory } from "./draft-demo-highlight-save-controller";
import type { DemoCtaSaveHistory } from "./draft-demo-cta-save-controller";
import type { DemoCtaHistory } from "./draft-demo-cta-controller";
import type { DemoGuideHistory } from "./draft-demo-guide-controller";
import type { DemoGuideDestinationHistory } from "./draft-demo-guide-destination-controller";
import {DraftDemoHistoryReceipts} from "./draft-demo-history-receipts";
import type {DemoTextNoteSaveHistory} from "./draft-demo-text-note-save-controller";
import type { DemoChapterMoveHistory } from "./draft-demo-chapter-move-controller";
import type {DemoScreenMoveHistory} from "./draft-demo-screen-move-controller";
import type { DemoChapterHistory } from "./draft-demo-chapter-controller";
import type { DemoScreenHistory } from "./draft-demo-screen-controller";
import { preflightDraftNativeHistory } from "./draft-native-history-preflight";
import * as Y from "yjs";
import { NativeAltBoundary } from "./draft-native-alt-boundary";
import {
  ActorDraftUndo,
  type DocumentGifOperation,
  type DocumentDividerOperation,
  type DocumentHeaderOperation,
  type DocumentCalloutOperation,
  type DocumentStepOperation,
  type DocumentAnnotationHistoryOperation,
  type DocumentAnnotationOperation,
  type DocumentReplacementOperation,
  type DocumentRemovalOperation,
  type DocumentAttachmentOperation,
  type DocumentRedactionOperation,
  canonicalAnnotationBaseline,
  canonicalReplacementState,
  canonicalRemovalState,
  type DocumentRedactionHistoryOperation,
  type DocumentAttachmentHistoryOperation,
  type DocumentRemovalHistoryOperation,
  type DocumentReplacementHistoryOperation,
} from "@ossie/shared";

type StackItem = Y.UndoManager["undoStack"][number];
import type {
  SessionHistoryEntry as Entry, MoveHistory, SectionMoveHistory, LegacySectionLifecycleHistory, SectionLifecycleHistory,
  CalloutHistory, GifHistory, DividerHistory, HeaderHistory,
  StepHistory, TextHistory, RedactionHistory, AttachmentHistory,
  RemovalHistory, ReplacementHistory, AnnotationHistory, ScreenReplacementHistory, ScreenCropHistory,
} from "./draft-session-history-types";
export type {
  MoveHistory, SectionMoveHistory, LegacySectionLifecycleHistory, ModernSectionHistory,
  SectionLifecycleHistory, CalloutHistory, GifHistory, DividerHistory,
  HeaderHistory, StepHistory, TextHistory, RedactionHistory,
  AttachmentHistory, RemovalHistory, ReplacementHistory, AnnotationHistory,
  ScreenReplacementHistory, ScreenCropHistory,
} from "./draft-session-history-types";
export type HistoryDirection = "undo" | "redo";

/** One chronology; a native action never crosses an intervening server move. */
export class DraftSessionHistory {
  readonly undo: Entry[] = [];
  readonly redo: Entry[] = [];
  unavailable = "";
  busy = false;
  private replaying = false;
  private readonly captureBatches = new DraftCaptureBatchHistory();
  private readonly altBoundary: NativeAltBoundary;
  private readonly updated = ({ stackItem, changedParentTypes }: { stackItem: StackItem; changedParentTypes: Map<Y.AbstractType<any>, unknown> }) => {
    this.altBoundary.capture(stackItem, changedParentTypes);
  };
  private calloutRevision = 0;
  private readonly calloutReceipts = new Set<string>();
  private gifRevision = 0;
  private readonly gifReceipts = new Set<string>();
  private dividerRevision = 0;
  private readonly dividerReceipts = new Set<string>();
  private headerRevision = 0;
  private readonly headerReceipts = new Set<string>();
  private readonly demoReceipts = new DraftDemoHistoryReceipts();
  private demoChapterRevision = 0;
  private readonly demoChapterReceipts = new Set<string>();
  private readonly latestOwnChapter = new Map<string, string>();
  private demoScreenRevision = 0;
  private readonly demoScreenReceipts = new Set<string>();
  private readonly latestOwnScreen = new Map<string, string>();
  private stepRevision = 0;
  private readonly stepReceipts = new Set<string>();
  private readonly latestOwnScreenshot = new Map<string, string>();
  private readonly screenshotReceipts = new Set<string>();
  private screenshotRevision = 0;
  private readonly latestOwn = new Map<string, string>();
  private readonly latestOwnMove = new Map<string, string>();
  private readonly latestOwnSectionStructural = new Map<string, string>();
  private readonly latestOwnSection = new Map<string, string>();
  private readonly added = ({ stackItem, changedParentTypes }: { stackItem: StackItem; changedParentTypes: Map<Y.AbstractType<any>, unknown> }) => {
    this.altBoundary.capture(stackItem, changedParentTypes);
    if (this.replaying) return;
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "native", item: stackItem });
    this.trim();
    this.unavailable = "";
    this.changed();
  };
  constructor(
    readonly actor: ActorDraftUndo,
    private readonly changed: () => void,
  ) {
    this.altBoundary = new NativeAltBoundary(actor.doc);
    actor.manager.on("stack-item-added", this.added);
    actor.manager.on("stack-item-updated", this.updated);
  }
  private drop(entries: Entry[]) {
    const items = entries.flatMap((entry) =>
      entry.type === "native" ? [entry.item] : [],
    );
    const manager = this.actor.manager;
    manager.undoStack = manager.undoStack.filter(
      (item) => !items.includes(item),
    );
    manager.redoStack = manager.redoStack.filter(
      (item) => !items.includes(item),
    );
    this.actor.releaseDiscardedEntries(items);
    const retainedReceipts = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "annotation" ? [entry.annotation.sourceOperationId] :
        entry.type === "replacement" ? [entry.replacement.sourceOperationId] :
          entry.type === "removal" ? [entry.removal.sourceOperationId] :
            entry.type === "attachment" ? [entry.attachment.sourceOperationId] :
              entry.type === "redaction" ? [entry.redaction.sourceOperationId] : []));
    for (const id of this.screenshotReceipts)
      if (!retainedReceipts.has(id)) this.screenshotReceipts.delete(id);
    const retainedScreenshots = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "annotation" ? [entry.annotation.stepId] :
        entry.type === "replacement" ? [entry.replacement.stepId] :
          entry.type === "removal" ? [entry.removal.stepId] :
            entry.type === "attachment" ? [entry.attachment.stepId] :
              entry.type === "redaction" ? [entry.redaction.stepId] : []));
    for (const id of this.latestOwnScreenshot.keys())
      if (!retainedScreenshots.has(id)) this.latestOwnScreenshot.delete(id);
    const retainedCallouts = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "callout" ? [entry.callout.sourceOperationId] : []));
    for (const id of this.calloutReceipts)
      if (!retainedCallouts.has(id)) this.calloutReceipts.delete(id);
    const retainedGifs = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "gif" ? [entry.gif.sourceOperationId] : []));
    for (const id of this.gifReceipts)
      if (!retainedGifs.has(id)) this.gifReceipts.delete(id);
    const retainedDividers = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "divider" ? [entry.divider.sourceOperationId] : []));
    for (const id of this.dividerReceipts)
      if (!retainedDividers.has(id)) this.dividerReceipts.delete(id);
    const retainedHeaders = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "header" ? [entry.header.sourceOperationId] : []));
    for (const id of this.headerReceipts)
      if (!retainedHeaders.has(id)) this.headerReceipts.delete(id);
    this.demoReceipts.prune([...this.undo, ...this.redo]);
    this.captureBatches.prune([...this.undo, ...this.redo]);
    const retainedChapterSources = new Set([...this.undo, ...this.redo].flatMap(entry => entry.type === "demoChapter" ? [entry.chapter.sourceOperationId] : []));
    const retainedChapters = new Set([...this.undo, ...this.redo].flatMap(entry => entry.type === "demoChapter" ? [entry.chapter.chapterId] : []));
    for (const id of this.demoChapterReceipts) if (!retainedChapterSources.has(id)) this.demoChapterReceipts.delete(id);
    for (const id of this.latestOwnChapter.keys()) if (!retainedChapters.has(id)) this.latestOwnChapter.delete(id);
    const retainedScreenSources = new Set([...this.undo,...this.redo].flatMap(entry=>entry.type === "demoScreen"?[entry.screen.sourceOperationId]:[]));
    const retainedScreens = new Set([...this.undo,...this.redo].flatMap(entry=>entry.type === "demoScreen"?[entry.screen.screenId]:[]));
    for(const id of this.demoScreenReceipts)if(!retainedScreenSources.has(id))this.demoScreenReceipts.delete(id);
    for(const id of this.latestOwnScreen.keys())if(!retainedScreens.has(id))this.latestOwnScreen.delete(id);
    const retainedSteps = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "step" ? [entry.step.sourceOperationId] : []));
    for (const id of this.stepReceipts)
      if (!retainedSteps.has(id)) this.stepReceipts.delete(id);
    const retained = new Set(
      [...this.undo, ...this.redo].flatMap((entry) =>
        entry.type === "move"
          ? [entry.move.blockId]
          : entry.type === "text"
            ? [entry.text.blockId]
            : entry.type === "callout"
              ? [entry.callout.blockId]
              : entry.type === "gif"
                ? [entry.gif.gifId]
              : entry.type === "divider"
                ? [entry.divider.dividerId]
                : entry.type === "header"
                  ? [entry.header.headerId]
                  : entry.type === "step"
                    ? [entry.step.stepId]
                    : [],
      ),
    );
    for (const id of this.latestOwn.keys())
      if (!retained.has(id)) this.latestOwn.delete(id);
    const retainedMoves = new Set(
      [...this.undo, ...this.redo].flatMap((entry) =>
        entry.type === "move" ? [entry.move.blockId] : [],
      ),
    );
    for (const id of this.latestOwnMove.keys())
      if (!retainedMoves.has(id)) this.latestOwnMove.delete(id);
    const retainedSections = new Set(
      [...this.undo, ...this.redo].flatMap((entry) =>
        entry.type === "section" ? [entry.section.sectionId] : [],
      ),
    );
    for (const id of this.latestOwnSection.keys())
      if (!retainedSections.has(id)) this.latestOwnSection.delete(id);
    const retainedSectionStructures = new Set(
      [...this.undo, ...this.redo].flatMap((entry) =>
        entry.type === "section" || entry.type === "sectionLifecycle"
          ? [entry.section.sectionId]
          : [],
      ),
    );
    for (const id of this.latestOwnSectionStructural.keys())
      if (!retainedSectionStructures.has(id))
        this.latestOwnSectionStructural.delete(id);
  }
  private trim() {
    this.drop(
      this.undo.splice(
        0,
        Math.max(0, this.undo.length + this.redo.length - 100),
      ),
    );
  }
  reserveCaptureBatch(notice: CaptureBatchNotice) {
    const batch = this.captureBatches.reserve(notice); if (!batch) return false;
    this.actor.stopCapturing(); this.undo.push({ type: 'captureBatch', batch });
    this.drop(this.redo.splice(0)); this.trim(); this.unavailable = ''; this.changed(); return true;
  }
  confirmCaptureBatch(source: import('@ossie/shared').CaptureBatchSource) {
    this.captureBatches.confirm(source); this.changed();
  }
  confirmMove(move: MoveHistory) {
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "move", move });
    this.latestOwn.set(move.blockId, move.operationId);
    this.latestOwnMove.set(move.blockId, move.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmCallout(operation: DocumentCalloutOperation) {
    if (this.calloutReceipts.has(operation.operationId) || operation.revision <= this.calloutRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only an original callout creation, deletion or duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "callout", callout: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.calloutReceipts.add(operation.operationId);
    this.calloutRevision = operation.revision;
    this.latestOwn.set(operation.blockId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoScreenMove(operation:import('@ossie/shared').DemoScreenMoveOperation){
    if(this.demoReceipts.screenMoveReceipts.seen(operation.operationId,operation.revision))return;
    if(operation.action!=='move'||operation.sourceOperationId!==null)throw new Error('Only original Screen moves can enter history.');
    this.actor.stopCapturing();this.drop(this.redo.splice(0));
    this.undo.push({type:'demoScreenMove',move:{...structuredClone(operation),sourceOperationId:operation.operationId}});
    this.demoReceipts.screenMoveReceipts.record(operation.operationId, operation.revision, operation.screenId);this.trim();this.unavailable='';this.changed();
  }
  confirmDemoChapterMove(operation: import("@ossie/shared").DemoChapterMoveOperation) {
    if (this.demoReceipts.chapterMoveReceipts.seen(operation.operationId, operation.revision)) return;
    if (operation.action !== "move" || operation.sourceOperationId !== null)
      throw new Error("Only original Chapter moves can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({type: "demoChapterMove", move: {...structuredClone(operation), sourceOperationId: operation.operationId}});
    this.demoReceipts.chapterMoveReceipts.record(operation.operationId, operation.revision, operation.chapterId);
    this.trim(); this.unavailable = ""; this.changed();
  }
  private confirmDemoScreenshot(entry: Entry, operation: {operationId: string; revision: number; screenId: string},
    receipts: DraftDemoHistoryReceipts['screenCropReceipts']) {
    this.actor.stopCapturing(); this.drop(this.redo.splice(0));
    this.undo.push(entry);
    receipts.record(operation.operationId, operation.revision, operation.screenId);
    this.trim(); this.unavailable = ""; this.changed();
  }
  confirmDemoScreenCrop(operation: import("@ossie/shared").DemoScreenCropOperation) {
    const entry = this.demoReceipts.originalScreenCrop(operation);
    if (entry) this.confirmDemoScreenshot(entry, operation, this.demoReceipts.screenCropReceipts);
  }
  confirmDemoScreenReplacement(operation: import("@ossie/shared").DemoScreenReplacementOperation) {
    const entry = this.demoReceipts.originalScreenReplacement(operation);
    if (entry) this.confirmDemoScreenshot(entry, operation, this.demoReceipts.screenReplacementReceipts);
  }
  confirmDemoGuide(operation: import("@ossie/shared").DemoGuideOperation) {
    if (this.demoReceipts.guideReceipts.seen(operation.operationId, operation.revision)) return;
    if (!["create", "delete"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original Guide creation or deletion can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "demoGuide",
      guide: {
        ...structuredClone(operation),
        sourceOperationId: operation.operationId,
      },
    });
    this.demoReceipts.guideReceipts.record(
      operation.operationId, operation.revision, operation.guideId,
    );
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoCta(operation: import("@ossie/shared").DemoCtaOperation) {
    if (this.demoReceipts.ctaReceipts.seen(operation.operationId, operation.revision)) return;
    if (!["create", "delete"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original CTA creation or deletion can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "demoCta",
      cta: {
        ...structuredClone(operation),
        sourceOperationId: operation.operationId,
      },
    });
    this.demoReceipts.ctaReceipts.record(
      operation.operationId, operation.revision, operation.ctaId,
    );
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoCtaSave(operation: import("@ossie/shared").DemoCtaSaveOperation) {
    if (this.demoReceipts.ctaSaveReceipts.seen(operation.operationId, operation.revision)) return;
    if (operation.action !== "change" || operation.sourceOperationId !== null)
      throw new Error("Only original CTA Saves can enter history.");
    this.actor.stopCapturing(); this.drop(this.redo.splice(0));
    this.undo.push({type:"demoCtaSave",save:{...structuredClone(operation),sourceOperationId:operation.operationId}});
    this.demoReceipts.ctaSaveReceipts.record(operation.operationId,operation.revision,operation.ctaId);
    this.trim(); this.unavailable=""; this.changed();
  }
  confirmDemoHighlight(operation: import("@ossie/shared").DemoHighlightOperation) {
    if (this.demoReceipts.highlightReceipts.seen(operation.operationId, operation.revision)) return;
    if (!["create", "delete"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original Highlight creation or deletion can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "demoHighlight",
      highlight: {
        ...structuredClone(operation),
        sourceOperationId: operation.operationId,
      },
    });
    this.demoReceipts.highlightReceipts.record(
      operation.operationId, operation.revision, operation.highlightId,
    );
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoTextNote(operation: import("@ossie/shared").DemoTextNoteOperation) {
    if (this.demoReceipts.textNoteReceipts.seen(operation.operationId, operation.revision)) return;
    if (!["create", "delete"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original Text note creation or deletion can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "demoTextNote",
      note: {
        ...structuredClone(operation),
        sourceOperationId: operation.operationId,
      },
    });
    this.demoReceipts.textNoteReceipts.record(
      operation.operationId, operation.revision, operation.noteId,
    );
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoTextNoteSave(operation: import("@ossie/shared").DemoTextNoteSaveOperation) {
    if (this.demoReceipts.textNoteSaveReceipts.seen(operation.operationId, operation.revision)) return;
    if (operation.action !== "change" || operation.sourceOperationId !== null)
      throw new Error("Only original Text note position Saves can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({type: "demoTextNoteSave", save: {...structuredClone(operation), sourceOperationId: operation.operationId}});
    this.demoReceipts.textNoteSaveReceipts.record(operation.operationId, operation.revision, operation.noteId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoHighlightSave(operation: import("@ossie/shared").DemoHighlightSaveOperation) {
    if (this.demoReceipts.highlightSaveReceipts.seen(operation.operationId, operation.revision)) return;
    if (operation.action !== "change" || operation.sourceOperationId !== null)
      throw new Error("Only original Highlight Saves can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "demoHighlightSave",
      save: {...structuredClone(operation), sourceOperationId: operation.operationId},
    });
    this.demoReceipts.highlightSaveReceipts.record(operation.operationId, operation.revision, operation.highlightId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoGuideDestination(operation: import("@ossie/shared").DemoGuideDestinationOperation) {
    if (this.demoReceipts.guideDestinationReceipts.seen(operation.operationId, operation.revision)) return;
    if (operation.action !== "change" || operation.sourceOperationId !== null)
      throw new Error("Only original Guide destination changes can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({type: "demoGuideDestination", destination: {...structuredClone(operation), sourceOperationId: operation.operationId}});
    this.demoReceipts.guideDestinationReceipts.record(operation.operationId, operation.revision, operation.guideId);
    this.trim(); this.unavailable = ""; this.changed();
  }
  confirmDemoChapter(operation: import("@ossie/shared").DemoChapterOperation) {
    if (this.demoChapterReceipts.has(operation.operationId) || operation.revision <= this.demoChapterRevision) return;
    if (!["create", "delete"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original Chapter creation/deletion can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "demoChapter", chapter: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.demoChapterReceipts.add(operation.operationId);
    this.demoChapterRevision = operation.revision;
    this.latestOwnChapter.set(operation.chapterId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDemoScreen(operation: import("@ossie/shared").DemoScreenOperation) {
    if (this.demoScreenReceipts.has(operation.operationId) || operation.revision <= this.demoScreenRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only original Screen creation/deletion/duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "demoScreen", screen: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.demoScreenReceipts.add(operation.operationId);
    this.demoScreenRevision = operation.revision;
    this.latestOwnScreen.set(operation.screenId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmStep(operation: DocumentStepOperation) {
    if (this.stepReceipts.has(operation.operationId) || operation.revision <= this.stepRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only an original Step creation, deletion or duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "step", step: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.stepReceipts.add(operation.operationId);
    this.stepRevision = operation.revision;
    this.latestOwn.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmHeader(operation: DocumentHeaderOperation) {
    if (this.headerReceipts.has(operation.operationId) || operation.revision <= this.headerRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only an original Header creation, deletion or duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "header", header: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.headerReceipts.add(operation.operationId);
    this.headerRevision = operation.revision;
    this.latestOwn.set(operation.headerId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmGif(operation: DocumentGifOperation) {
    if (this.gifReceipts.has(operation.operationId) || operation.revision <= this.gifRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only an original GIF creation, deletion or duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "gif", gif: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.gifReceipts.add(operation.operationId);
    this.gifRevision = operation.revision;
    this.latestOwn.set(operation.gifId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmDivider(operation: DocumentDividerOperation) {
    if (this.dividerReceipts.has(operation.operationId) || operation.revision <= this.dividerRevision) return;
    if (!["create", "delete", "duplicate"].includes(operation.action) || operation.sourceOperationId !== null)
      throw new Error("Only an original Divider insertion, deletion or duplication can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "divider", divider: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.dividerReceipts.add(operation.operationId);
    this.dividerRevision = operation.revision;
    this.latestOwn.set(operation.dividerId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmText(text: TextHistory) {
    if (!["create", "delete", "duplicate"].includes(text.action) || text.action === "duplicate" && text.sourceOperationId !== null) throw new Error("Only an original Text action can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "text", text: { ...structuredClone(text), sourceOperationId: text.sourceOperationId ?? text.operationId } });
    this.latestOwn.set(text.blockId, text.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmSectionMove(section: SectionMoveHistory) {
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "section", section });
    this.latestOwnSection.set(section.sectionId, section.operationId);
    this.latestOwnSectionStructural.set(section.sectionId, section.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmSectionLifecycle(section: LegacySectionLifecycleHistory | import("@ossie/shared").DocumentSectionOperation) {
    if (!["create", "delete"].includes(section.action)) throw new Error("Only an original Section action can enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "sectionLifecycle", section: "sectionDigest" in section ? { ...structuredClone(section), sourceOperationId: section.sourceOperationId ?? section.operationId } : { ...section } });
    this.latestOwnSectionStructural.set(section.sectionId, section.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmAnnotation(operation: DocumentAnnotationOperation) {
    // A pending Save freezes other main actions. Original screenshot Save revisions therefore
    // arrive monotonically; a watermark fences late evicted receipts without a growing UUID set.
    if (!operation.changed || !operation.history || this.screenshotReceipts.has(operation.operationId) ||
      operation.revision <= this.screenshotRevision) return;
    if (canonicalAnnotationBaseline(operation.history.before) === canonicalAnnotationBaseline(operation.history.after))
      throw new Error("An unchanged annotation Save cannot enter history.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "annotation", annotation: {
        ...structuredClone(operation), sourceOperationId: operation.operationId,
      }
    });
    this.screenshotReceipts.add(operation.operationId);
    this.screenshotRevision = operation.revision;
    this.latestOwnScreenshot.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmReplacement(operation: DocumentReplacementOperation) {
    if (!operation.history || this.screenshotReceipts.has(operation.operationId) ||
      operation.revision <= this.screenshotRevision) return;
    const before = operation.history.before, after = operation.history.after;
    canonicalReplacementState(before);
    canonicalReplacementState(after);
    if (before.assetId !== operation.sourceAssetId || after.assetId !== operation.assetId || before.assetId === after.assetId)
      throw new Error("The replacement history identity could not be confirmed.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "replacement", replacement: {
        ...structuredClone(operation), sourceOperationId: operation.operationId,
      }
    });
    this.screenshotReceipts.add(operation.operationId);
    this.screenshotRevision = operation.revision;
    this.latestOwnScreenshot.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmRemoval(operation: DocumentRemovalOperation) {
    if (!operation.history || this.screenshotReceipts.has(operation.operationId) ||
      operation.revision <= this.screenshotRevision) return;
    const { before, after } = operation.history;
    canonicalReplacementState(before);
    canonicalRemovalState(after);
    if (before.assetId !== operation.sourceAssetId || after.assetId !== null || before.altText !== after.altText)
      throw new Error("The removal history identity could not be confirmed.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "removal", removal: { ...structuredClone(operation), sourceOperationId: operation.operationId } });
    this.screenshotReceipts.add(operation.operationId);
    this.screenshotRevision = operation.revision;
    this.latestOwnScreenshot.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmAttachment(operation: DocumentAttachmentOperation) {
    if (!operation.history || this.screenshotReceipts.has(operation.operationId) ||
      operation.revision <= this.screenshotRevision) return;
    const { before, after } = operation.history;
    canonicalRemovalState(before);
    canonicalReplacementState(after);
    if (before.assetId !== null || after.assetId !== operation.assetId || after.annotations.length || Object.hasOwn(after, "crop"))
      throw new Error("The attachment history identity could not be confirmed.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "attachment", attachment: {
        ...structuredClone(operation), sourceOperationId: operation.operationId,
      },
    });
    this.screenshotReceipts.add(operation.operationId);
    this.screenshotRevision = operation.revision;
    this.latestOwnScreenshot.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  confirmRedaction(operation: DocumentRedactionOperation) {
    if (
      !operation.history ||
      this.screenshotReceipts.has(operation.operationId) ||
      operation.revision <= this.screenshotRevision
    ) return;
    const { before, after } = operation.history;
    canonicalReplacementState(before);
    canonicalReplacementState(after);
    const expectedAfter = canonicalReplacementState({
      ...before, assetId: after.assetId, annotations: [],
      altText: after.altText, decorative: after.decorative,
    });
    if (
      before.assetId !== operation.sourceAssetId ||
      after.assetId !== operation.assetId ||
      before.assetId === after.assetId ||
      expectedAfter !== canonicalReplacementState(after)
    ) throw new Error("The redaction history identity could not be confirmed.");
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({
      type: "redaction",
      redaction: { ...structuredClone(operation), sourceOperationId: operation.operationId },
    });
    this.screenshotReceipts.add(operation.operationId);
    this.screenshotRevision = operation.revision;
    this.latestOwnScreenshot.set(operation.stepId, operation.operationId);
    this.trim();
    this.unavailable = "";
    this.changed();
  }
  async run(
    direction: HistoryDirection,
    move: (
      entry: MoveHistory,
      direction: HistoryDirection,
      latestOwnMoveOperation: string,
    ) => Promise<MoveHistory>,
    text?: (
      entry: TextHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<TextHistory>,
    section?: (
      entry: SectionMoveHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<SectionMoveHistory>,
    sectionLifecycle?: (
      entry: SectionLifecycleHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<LegacySectionLifecycleHistory | import("@ossie/shared").DocumentSectionOperation>,
    annotation?: (
      entry: AnnotationHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentAnnotationHistoryOperation>,
    replacement?: (
      entry: ReplacementHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentReplacementHistoryOperation>,
    removal?: (
      entry: RemovalHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentRemovalHistoryOperation>,
    attachment?: (
      entry: AttachmentHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentAttachmentHistoryOperation>,
    redaction?: (
      entry: RedactionHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentRedactionHistoryOperation>,
    step?: (
      entry: StepHistory,
      direction: HistoryDirection,
      latestOwnOperation: string,
    ) => Promise<DocumentStepOperation>,
    callout?: (entry: CalloutHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<DocumentCalloutOperation>,
    header?: (entry: HeaderHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<DocumentHeaderOperation>,
    divider?: (entry: DividerHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<DocumentDividerOperation>,
    gif?: (entry: GifHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<DocumentGifOperation>,
    demoScreen?: (entry: DemoScreenHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoScreenOperation>,
    demoChapter?: (entry: DemoChapterHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoChapterOperation>,
    demoScreenMove?: (entry:DemoScreenMoveHistory,direction:HistoryDirection,latestOwnOperation:string)=>Promise<import("@ossie/shared").DemoScreenMoveOperation>,
    demoChapterMove?: (entry:DemoChapterMoveHistory,direction:HistoryDirection,latestOwnOperation:string)=>Promise<import("@ossie/shared").DemoChapterMoveOperation>,
    demoGuideDestination?: (entry:DemoGuideDestinationHistory,direction:HistoryDirection,latestOwnOperation:string)=>Promise<import("@ossie/shared").DemoGuideDestinationOperation>,
    demoGuide?: (entry: DemoGuideHistory, direction: HistoryDirection,
      latestOwnOperation: string) => Promise<import("@ossie/shared").DemoGuideOperation>,
    demoScreenReplacement?: (entry: ScreenReplacementHistory, direction: HistoryDirection,
      latestOwnOperation: string) => Promise<import("@ossie/shared").DemoScreenReplacementOperation>,
    demoCta?: (entry: DemoCtaHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoCtaOperation>,
    demoCtaSave?: (entry: DemoCtaSaveHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoCtaSaveOperation>,
    demoHighlight?: (entry: DemoHighlightHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoHighlightOperation>,
    demoHighlightSave?: (entry: DemoHighlightSaveHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoHighlightSaveOperation>,
    demoTextNote?: (entry: DemoTextNoteHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoTextNoteOperation>,
    demoTextNoteSave?: (entry: DemoTextNoteSaveHistory, direction: HistoryDirection, latestOwnOperation: string) => Promise<import("@ossie/shared").DemoTextNoteSaveOperation>,
    captureBatch?: CaptureBatchInverse,
    demoScreenCrop?: (entry: ScreenCropHistory, direction: HistoryDirection,
      latestOwnOperation: string) => Promise<import("@ossie/shared").DemoScreenCropOperation>,
  ) {
    if (this.busy) return;
    const from = this[direction],
      to = direction === "undo" ? this.redo : this.undo;
    const entry = from.at(-1);
    if (!entry) return;
    const captureRevision = this.captureBatches.revision, undoPosition = this.undo.length;
    this.busy = true;
    this.unavailable = "";
    this.changed();
    try {
      if (entry.type === "captureBatch") {
        await this.captureBatches.replay(entry.batch, direction, captureBatch);
      } else if (entry.type === "demoTextNoteSave") {
        if (!demoTextNoteSave) throw new Error("Text note position history is unavailable.");
        const receipt = await demoTextNoteSave(entry.save, direction, this.demoReceipts.textNoteSaveReceipts.current(entry.save.noteId, entry.save.operationId));
        this.demoReceipts.textNoteSaveReceipts.advance(receipt.noteId, receipt.operationId);
        // Inverse receipts reverse rectangles; retain the original source and orientation.
        entry.save = {...entry.save, operationId: receipt.operationId, revision: receipt.revision};
      } else if (entry.type === "demoTextNote") {
        if (!demoTextNote) throw new Error("Text note lifecycle history is unavailable.");
        const receipt = await demoTextNote(entry.note, direction, this.demoReceipts.textNoteReceipts.current(entry.note.noteId, entry.note.operationId));
        this.demoReceipts.textNoteReceipts.advance(receipt.noteId, receipt.operationId);
        // Retain the original source, action and rich-body digest through inverse receipts.
        entry.note = { ...entry.note, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "demoHighlightSave") {
        if (!demoHighlightSave) throw new Error("Highlight Save history is unavailable.");
        const receipt = await demoHighlightSave(entry.save, direction,
          this.demoReceipts.highlightSaveReceipts.current(entry.save.highlightId, entry.save.operationId));
        this.demoReceipts.highlightSaveReceipts.advance(receipt.highlightId, receipt.operationId);
        // Keep the original source and bundle orientation; inverse receipts reverse them.
        entry.save = {...entry.save, operationId: receipt.operationId, revision: receipt.revision};
      } else if (entry.type === "demoHighlight") {
        if (!demoHighlight) throw new Error("Highlight lifecycle history is unavailable.");
        const receipt = await demoHighlight(entry.highlight, direction, this.demoReceipts.highlightReceipts.current(entry.highlight.highlightId, entry.highlight.operationId));
        this.demoReceipts.highlightReceipts.advance(receipt.highlightId, receipt.operationId);
        entry.highlight = { ...entry.highlight, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "demoCtaSave") {
        if (!demoCtaSave) throw new Error("CTA Save history is unavailable.");
        const receipt=await demoCtaSave(entry.save,direction,this.demoReceipts.ctaSaveReceipts.current(entry.save.ctaId,entry.save.operationId));
        this.demoReceipts.ctaSaveReceipts.advance(receipt.ctaId,receipt.operationId);
        // Keep the original source and bundle orientation; inverse receipts reverse them.
        entry.save={...entry.save,operationId:receipt.operationId,revision:receipt.revision};
      } else if (entry.type === "demoCta") {
        if (!demoCta) throw new Error("CTA lifecycle history is unavailable.");
        const receipt = await demoCta(entry.cta, direction, this.demoReceipts.ctaReceipts.current(entry.cta.ctaId, entry.cta.operationId));
        this.demoReceipts.ctaReceipts.advance(receipt.ctaId, receipt.operationId);
        entry.cta = { ...entry.cta, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "demoScreenCrop") {
        await this.demoReceipts.replayScreenCrop(entry, direction, demoScreenCrop);
      } else if (entry.type === "demoScreenReplacement") {
        if (!demoScreenReplacement) throw new Error("Screen replacement history is unavailable.");
        const receipt = await demoScreenReplacement(entry.replacement, direction,
          this.demoReceipts.screenReplacementReceipts.current(entry.replacement.screenId, entry.replacement.operationId));
        this.demoReceipts.screenReplacementReceipts.advance(receipt.screenId, receipt.operationId);
        // Inverse receipts describe a transition; the original comparison remains immutable.
        entry.replacement = { ...entry.replacement, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "demoGuide") {
        if (!demoGuide) throw new Error("Guide lifecycle history is unavailable.");
        const receipt = await demoGuide(entry.guide, direction,
          this.demoReceipts.guideReceipts.current(entry.guide.guideId, entry.guide.operationId));
        this.demoReceipts.guideReceipts.advance(receipt.guideId, receipt.operationId);
        entry.guide = {
          ...entry.guide,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else if (entry.type === "demoGuideDestination") {
        if (!demoGuideDestination) throw new Error("Guide destination history is unavailable.");
        const receipt = await demoGuideDestination(entry.destination, direction, this.demoReceipts.guideDestinationReceipts.current(entry.destination.guideId, entry.destination.operationId));
        this.demoReceipts.guideDestinationReceipts.advance(receipt.guideId, receipt.operationId);
        // Preserve original orientation even though inverse receipts reverse before/after.
        entry.destination = {...entry.destination, operationId: receipt.operationId, revision: receipt.revision};
      } else if (entry.type === "demoChapterMove") {
        if (!demoChapterMove) throw new Error("Chapter move history is unavailable.");
        const receipt = await demoChapterMove(entry.move, direction, this.demoReceipts.chapterMoveReceipts.current(entry.move.chapterId, entry.move.operationId));
        this.demoReceipts.chapterMoveReceipts.advance(receipt.chapterId, receipt.operationId);
        entry.move = {...entry.move, operationId: receipt.operationId, revision: receipt.revision};
      } else if(entry.type==='demoScreenMove'){
        if(!demoScreenMove)throw new Error('Screen move history is unavailable.');
        const receipt=await demoScreenMove(entry.move,direction,this.demoReceipts.screenMoveReceipts.current(entry.move.screenId,entry.move.operationId));
        this.demoReceipts.screenMoveReceipts.advance(receipt.screenId,receipt.operationId);
        entry.move={...entry.move,operationId:receipt.operationId,revision:receipt.revision};
      } else if (entry.type === "demoChapter") {
        if (!demoChapter) throw new Error("Chapter change history is unavailable.");
        const receipt = await demoChapter(entry.chapter, direction, this.latestOwnChapter.get(entry.chapter.chapterId) ?? entry.chapter.operationId);
        this.latestOwnChapter.set(receipt.chapterId, receipt.operationId);
        entry.chapter = { ...entry.chapter, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "demoScreen") {
        if (!demoScreen) throw new Error("Screen change history is unavailable.");
        const receipt = await demoScreen(entry.screen, direction, this.latestOwnScreen.get(entry.screen.screenId) ?? entry.screen.operationId);
        this.latestOwnScreen.set(receipt.screenId, receipt.operationId);
        entry.screen = { ...entry.screen, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "gif") {
        if (!gif) throw new Error("GIF insertion history is unavailable.");
        const receipt = await gif(entry.gif, direction, this.latestOwn.get(entry.gif.gifId) ?? entry.gif.operationId);
        this.latestOwn.set(receipt.gifId, receipt.operationId);
        entry.gif = { ...entry.gif, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "divider") {
        if (!divider) throw new Error("Divider insertion history is unavailable.");
        const receipt = await divider(entry.divider, direction, this.latestOwn.get(entry.divider.dividerId) ?? entry.divider.operationId);
        this.latestOwn.set(receipt.dividerId, receipt.operationId);
        entry.divider = { ...entry.divider, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "header") {
        if (!header) throw new Error("Header insertion history is unavailable.");
        const receipt = await header(entry.header, direction, this.latestOwn.get(entry.header.headerId) ?? entry.header.operationId);
        this.latestOwn.set(receipt.headerId, receipt.operationId);
        entry.header = { ...entry.header, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "callout") {
        if (!callout) throw new Error("Callout insertion history is unavailable.");
        const receipt = await callout(entry.callout, direction, this.latestOwn.get(entry.callout.blockId) ?? entry.callout.operationId);
        this.latestOwn.set(receipt.blockId, receipt.operationId);
        entry.callout = { ...entry.callout, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "step") {
        if (!step) throw new Error("Step insertion history is unavailable.");
        const receipt = await step(entry.step, direction, this.latestOwn.get(entry.step.stepId) ?? entry.step.operationId);
        this.latestOwn.set(receipt.stepId, receipt.operationId);
        entry.step = { ...entry.step, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "redaction") {
        if (!redaction) throw new Error("True Redaction history is unavailable.");
        const receipt = await redaction(entry.redaction, direction, this.latestOwnScreenshot.get(entry.redaction.stepId) ?? entry.redaction.operationId);
        this.latestOwnScreenshot.set(receipt.stepId, receipt.operationId);
        entry.redaction = { ...entry.redaction, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "attachment") {
        if (!attachment) throw new Error("Screenshot attachment history is unavailable.");
        const receipt = await attachment(entry.attachment, direction,
          this.latestOwnScreenshot.get(entry.attachment.stepId) ?? entry.attachment.operationId);
        this.latestOwnScreenshot.set(receipt.stepId, receipt.operationId);
        entry.attachment = { ...entry.attachment, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "removal") {
        if (!removal) throw new Error("Screenshot removal history is unavailable.");
        const receipt = await removal(entry.removal, direction,
          this.latestOwnScreenshot.get(entry.removal.stepId) ?? entry.removal.operationId);
        this.latestOwnScreenshot.set(receipt.stepId, receipt.operationId);
        entry.removal = { ...entry.removal, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "replacement") {
        if (!replacement) throw new Error("Screenshot replacement history is unavailable.");
        const receipt = await replacement(entry.replacement, direction,
          this.latestOwnScreenshot.get(entry.replacement.stepId) ?? entry.replacement.operationId);
        this.latestOwnScreenshot.set(receipt.stepId, receipt.operationId);
        entry.replacement = { ...entry.replacement, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "annotation") {
        if (!annotation) throw new Error("Annotation history is unavailable.");
        const receipt = await annotation(entry.annotation, direction,
          this.latestOwnScreenshot.get(entry.annotation.stepId) ?? entry.annotation.operationId);
        this.latestOwnScreenshot.set(receipt.stepId, receipt.operationId);
        entry.annotation = { ...entry.annotation, operationId: receipt.operationId, revision: receipt.revision };
      } else if (entry.type === "move") {
        const receipt = await move(
          entry.move,
          direction,
          this.latestOwnMove.get(entry.move.blockId) ?? entry.move.operationId,
        );
        // Keep the original semantic orientation while advancing its inverse guard.
        this.latestOwn.set(receipt.blockId, receipt.operationId);
        this.latestOwnMove.set(receipt.blockId, receipt.operationId);
        entry.move = {
          ...entry.move,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else if (entry.type === "text") {
        if (!text) throw new Error("Text history is unavailable.");
        const receipt = await text(
          entry.text,
          direction,
          this.latestOwn.get(entry.text.blockId) ?? entry.text.operationId,
        );
        this.latestOwn.set(receipt.blockId, receipt.operationId);
        entry.text = {
          ...entry.text,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else if (entry.type === "section") {
        if (!section) throw new Error("Section history is unavailable.");
        const receipt = await section(
          entry.section,
          direction,
          this.latestOwnSection.get(entry.section.sectionId) ??
          entry.section.operationId,
        );
        this.latestOwnSection.set(receipt.sectionId, receipt.operationId);
        this.latestOwnSectionStructural.set(
          receipt.sectionId,
          receipt.operationId,
        );
        entry.section = {
          ...entry.section,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else if (entry.type === "sectionLifecycle") {
        if (!sectionLifecycle)
          throw new Error("Section change history is unavailable.");
        const receipt = await sectionLifecycle(
          entry.section,
          direction,
          this.latestOwnSectionStructural.get(entry.section.sectionId) ??
          entry.section.operationId,
        );
        this.latestOwnSectionStructural.set(
          receipt.sectionId,
          receipt.operationId,
        );
        entry.section = {
          ...entry.section,
          operationId: receipt.operationId,
          revision: receipt.revision,
        };
      } else {
        if (!this.altBoundary.available(entry.item) || !preflightDraftNativeHistory(this.actor, entry.item, direction)) {
          this.unavailable =
            "This action cannot be applied to the current Draft. It remains in your history. You can explicitly skip it.";
          return;
        }
        const manager = this.actor.manager;
        const oldUndo = manager.undoStack.filter((item) => item !== entry.item);
        const oldRedo = manager.redoStack.filter((item) => item !== entry.item);
        this.replaying = true;
        try {
          manager.undoStack = direction === "undo" ? [entry.item] : [];
          manager.redoStack = direction === "redo" ? [entry.item] : [];
          this.actor.stopCapturing();
          const popped = direction === "undo" ? manager.undo() : manager.redo();
          const inverse = (
            direction === "undo" ? manager.redoStack : manager.undoStack
          ).at(-1);
          if (!popped || !inverse)
            throw new Error("This action is no longer available.");
          entry.item = inverse;
        } finally {
          const generatedUndo = manager.undoStack,
            generatedRedo = manager.redoStack;
          manager.undoStack = [...oldUndo, ...generatedUndo];
          manager.redoStack = [...oldRedo, ...generatedRedo];
          this.replaying = false;
        }
      }
      const position = from.indexOf(entry); if (position !== -1) from.splice(position, 1);
      // A capture arriving during an inverse is a later action. Keep its position
      // and invalidate older Redo rather than popping the newly reserved entry.
      if (direction === 'undo' && captureRevision !== this.captureBatches.revision) this.drop([entry]);
      else if (direction === 'redo') to.splice(Math.min(undoPosition, to.length), 0, entry);
      else to.push(entry);
      this.trim();
      return entry;
    } catch (reason) {
      if (entry.type !== "native" && from.at(-1) === entry)
        this.unavailable = `${reason instanceof Error ? reason.message : "The Draft action cannot be reversed."} The action remains in history; you can explicitly skip it.`;
      throw reason;
    } finally {
      this.busy = false;
      this.changed();
    }
  }
  skip(direction: HistoryDirection) {
    if (this.busy || !this.unavailable) return;
    const entry = this[direction].pop();
    if (entry) this.drop([entry]);
    this.unavailable = "";
    this.changed();
  }
  destroy() {
    this.actor.manager.off("stack-item-added", this.added);
    this.actor.manager.off("stack-item-updated", this.updated);
    this.demoReceipts.clear();
    this.captureBatches.clear();
    this.demoChapterReceipts.clear();
    this.latestOwnChapter.clear();
    this.demoScreenReceipts.clear();
    this.latestOwnScreen.clear();
    this.calloutReceipts.clear();
    this.stepReceipts.clear();
    this.headerReceipts.clear();
    this.dividerReceipts.clear();
    this.gifReceipts.clear();
    this.latestOwnScreenshot.clear();
    this.screenshotReceipts.clear();
    this.latestOwn.clear();
    this.latestOwnMove.clear();
    this.latestOwnSection.clear();
    this.latestOwnSectionStructural.clear();
  }
}
