import * as Y from "yjs";
import { NativeAltBoundary } from "./draft-native-alt-boundary";
import {
  ActorDraftUndo,
  decodeDraft,
  documentTextRecords,
  documentStepRecords,
  documentHeaderRecords,
  documentDividerRecords,
  type DocumentDividerOperation,
  type DocumentHeaderOperation,
  documentCalloutRecords,
  type DocumentCalloutOperation,
  type DocumentStepOperation,
  documentSectionRecords,
  materializeDraftBody,
  createDraftUndoDeleteFilter,
  type DocumentBlockPlacement,
  type DocumentSectionPlacement,
  type DocumentAnnotationOperation,
  type DocumentAnnotationHistoryOperation,
  canonicalAnnotationBaseline,
  canonicalReplacementState,
  canonicalRemovalState,
  type DocumentRemovalOperation,
  type DocumentRedactionOperation,
  type DocumentRedactionHistoryOperation,
  type DocumentAttachmentOperation,
  type DocumentAttachmentHistoryOperation,
  type DocumentRemovalHistoryOperation,
  type DocumentReplacementOperation,
  type DocumentReplacementHistoryOperation,
} from "@ossie/shared";

type StackItem = Y.UndoManager["undoStack"][number];
export type MoveHistory = {
  operationId: string;
  blockId: string;
  before: DocumentBlockPlacement;
  after: DocumentBlockPlacement;
  revision: number;
  generation: number;
};
export type SectionMoveHistory = {
  operationId: string;
  sectionId: string;
  before: DocumentSectionPlacement;
  after: DocumentSectionPlacement;
  generation: number;
  revision: number;
};
export type SectionLifecycleHistory = {
  operationId: string;
  action: "create" | "remove" | "restore";
  sectionId: string;
  placement: DocumentSectionPlacement;
  titleDigest: string;
  generation: number;
  revision: number;
};
export type CalloutHistory = Omit<DocumentCalloutOperation, "sourceOperationId"> & { sourceOperationId: string };
export type DividerHistory = Omit<DocumentDividerOperation, "sourceOperationId"> & { sourceOperationId: string };
export type HeaderHistory = Omit<DocumentHeaderOperation, "sourceOperationId"> & { sourceOperationId: string };
export type StepHistory = Omit<DocumentStepOperation, "sourceOperationId"> & { sourceOperationId: string };
export type TextHistory = {
  operationId: string;
  action: "create" | "remove" | "restore";
  blockId: string;
  placement: DocumentBlockPlacement;
  bodyDigest: string;
  generation: number;
  revision: number;
};
export type RedactionHistory = DocumentRedactionOperation & { sourceOperationId: string };
export type AttachmentHistory = DocumentAttachmentOperation & { sourceOperationId: string };
export type RemovalHistory = DocumentRemovalOperation & { sourceOperationId: string };
export type ReplacementHistory = DocumentReplacementOperation & { sourceOperationId: string };
export type AnnotationHistory = DocumentAnnotationOperation & { sourceOperationId: string };
type Entry =
  | { type: "native"; item: StackItem }
  | { type: "move"; move: MoveHistory }
  | { type: "text"; text: TextHistory }
  | { type: "step"; step: StepHistory }
  | { type: "header"; header: HeaderHistory }
  | { type: "divider"; divider: DividerHistory }
  | { type: "callout"; callout: CalloutHistory }
  | { type: "section"; section: SectionMoveHistory }
  | { type: "sectionLifecycle"; section: SectionLifecycleHistory }
  | { type: "annotation"; annotation: AnnotationHistory }
  | { type: "replacement"; replacement: ReplacementHistory }
  | { type: "removal"; removal: RemovalHistory }
  | { type: "attachment"; attachment: AttachmentHistory }
  | { type: "redaction"; redaction: RedactionHistory };
export type HistoryDirection = "undo" | "redo";

/** Visible local prose may be invalid until Undo corrects it; hidden prose never may. */
function nativeTextBoundary(doc: Y.Doc) {
  const blocks = doc.getMap("draft").get("blocks");
  if (!(blocks instanceof Y.Map)) return [];
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "text") return [];
    const deleted = block.get("deleted") === true;
    return [
      {
        id,
        managed: block.has("deleted"),
        deleted,
        body: deleted ? materializeDraftBody(block.get("body")) : undefined,
      },
    ];
  });
}

/** Hidden Steps are immutable; active invalid prose must remain Undo-correctable. */
function nativeStepBoundary(doc: Y.Doc) {
  const blocks = doc.getMap("draft").get("blocks");
  if (!(blocks instanceof Y.Map)) return [];
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "step") return [];
    const deleted = block.get("deleted") === true;
    return [{
      id, managed: block.has("deleted"), deleted,
      // Y containers keep their identities on both sides. Their JSON captures every
      // retained field without requiring active labels/body to validate first.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined,
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed callout identity or membership. */
function nativeCalloutBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || !["tip", "alert"].includes(String(block.get("type")))) return [];
    const deleted = block.get("deleted") === true;
    const body = block.get("body");
    if (!(body instanceof Y.XmlFragment)) throw new Error("Invalid callout body");
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray(), index = ids.indexOf(id);
      return index < 0 ? [] : [{ sectionId, previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null }];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), bodyIdentity: identity(body), membership,
      // Active invalid prose can be corrected. Hidden payload is never editable.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed Header identity or membership. */
function nativeHeaderBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "header") return [];
    const deleted = block.get("deleted") === true;
    const title = block.get("title");
    if (!(title instanceof Y.Text)) throw new Error("Invalid Header title");
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray(), index = ids.indexOf(id);
      return index < 0 ? [] : [{ sectionId, previous: ids[index - 1] ?? null, next: ids[index + 1] ?? null }];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), titleIdentity: identity(title), membership,
      // Active invalid titles can be corrected. Hidden payload is never editable.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Native prose history must not alter managed Divider identity or membership. */
function nativeDividerBoundary(doc: Y.Doc) {
  const root = doc.getMap("draft"), blocks = root.get("blocks"), sections = root.get("sections");
  if (!(blocks instanceof Y.Map) || !(sections instanceof Y.Map)) return [];
  const identity = (type: Y.AbstractType<any>) => type._item ?
    [type._item.id.client, type._item.id.clock] : null;
  return [...blocks].flatMap(([id, block]) => {
    if (!(block instanceof Y.Map) || block.get("type") !== "divider") return [];
    const deleted = block.get("deleted") === true;
    const membership = [...sections].flatMap(([sectionId, section]) => {
      if (!(section instanceof Y.Map)) return [];
      const order = section.get("blockOrder");
      if (!(order instanceof Y.Array)) return [];
      const ids = order.toArray();
      return ids.includes(id) ? [{ sectionId, order: ids }] : [];
    });
    return [{
      id, type: block.get("type"), managed: block.has("deleted"), deleted,
      mapIdentity: identity(block), membership,
      // Divider payload is fixed and must never enter native label/body history.
      payload: deleted ? JSON.stringify(block.toJSON()) : undefined
    }];
  }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Active titles may need local Undo correction; hidden titles are immutable. */
function nativeSectionBoundary(doc: Y.Doc) {
  const sections = doc.getMap("draft").get("sections");
  if (!(sections instanceof Y.Map)) return [];
  return [...sections]
    .map(([id, section]) => {
      if (!(section instanceof Y.Map)) throw new Error("Invalid Section");
      const deleted = section.get("deleted") === true;
      const title = section.get("title");
      if (deleted && !(title instanceof Y.Text))
        throw new Error("Invalid hidden Section title");
      return {
        id,
        managed: section.has("deleted"),
        deleted,
        title: deleted ? (title as Y.Text).toString() : undefined,
      };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** One chronology; a native action never crosses an intervening server move. */
export class DraftSessionHistory {
  readonly undo: Entry[] = [];
  readonly redo: Entry[] = [];
  unavailable = "";
  busy = false;
  private replaying = false;
  private readonly altBoundary: NativeAltBoundary;
  private readonly updated = ({ stackItem, changedParentTypes }: { stackItem: StackItem; changedParentTypes: Map<Y.AbstractType<any>, unknown> }) => {
    this.altBoundary.capture(stackItem, changedParentTypes);
  };
  private calloutRevision = 0;
  private readonly calloutReceipts = new Set<string>();
  private dividerRevision = 0;
  private readonly dividerReceipts = new Set<string>();
  private headerRevision = 0;
  private readonly headerReceipts = new Set<string>();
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
    const retainedDividers = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "divider" ? [entry.divider.sourceOperationId] : []));
    for (const id of this.dividerReceipts)
      if (!retainedDividers.has(id)) this.dividerReceipts.delete(id);
    const retainedHeaders = new Set([...this.undo, ...this.redo].flatMap(entry =>
      entry.type === "header" ? [entry.header.sourceOperationId] : []));
    for (const id of this.headerReceipts)
      if (!retainedHeaders.has(id)) this.headerReceipts.delete(id);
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
    if (operation.action !== "create" || operation.sourceOperationId !== null)
      throw new Error("Only the original callout insertion can enter history.");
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
  confirmStep(operation: DocumentStepOperation) {
    if (this.stepReceipts.has(operation.operationId) || operation.revision <= this.stepRevision) return;
    if (operation.action !== "create" || operation.sourceOperationId !== null)
      throw new Error("Only the original Step insertion can enter history.");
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
    if (operation.action !== "create" || operation.sourceOperationId !== null)
      throw new Error("Only the original Header insertion can enter history.");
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
  confirmDivider(operation: DocumentDividerOperation) {
    if (this.dividerReceipts.has(operation.operationId) || operation.revision <= this.dividerRevision) return;
    if (operation.action !== "create" || operation.sourceOperationId !== null)
      throw new Error("Only the original Divider insertion can enter history.");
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
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "text", text });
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
  confirmSectionLifecycle(section: SectionLifecycleHistory) {
    this.actor.stopCapturing();
    this.drop(this.redo.splice(0));
    this.undo.push({ type: "sectionLifecycle", section });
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
  /** Scratch state retains original IDs/deleted payloads; preflight never edits the live room. */
  private preflight(item: StackItem, direction: HistoryDirection) {
    const scratch = new Y.Doc({ gc: false });
    let manager: Y.UndoManager | null = null;
    try {
      Y.applyUpdate(scratch, Y.encodeStateAsUpdate(this.actor.doc));
      // Yjs 13.6.33 doesn't encode transient resurrection pointers. Preserve them
      // by public struct IDs so nested body histories preflight like the live doc.
      scratch.transact((transaction) => {
        for (const structs of this.actor.doc.store.clients.values())
          for (const struct of structs) {
            if (!(struct instanceof Y.Item) || !struct.redone) continue;
            const copy = Y.getItemCleanStart(transaction, struct.id);
            Y.getItemCleanEnd(
              transaction,
              scratch.store,
              Y.createID(struct.id.client, struct.id.clock + struct.length - 1),
            );
            if (copy instanceof Y.Item)
              copy.redone = Y.createID(
                struct.redone.client,
                struct.redone.clock,
              );
          }
      });
      manager = new Y.UndoManager(scratch.getMap("draft"), {
        // Cloned Items keep the actor's original IDs; scratch Redo allocates its own.
        deleteFilter: createDraftUndoDeleteFilter(
          new Set([this.actor.doc.clientID, scratch.clientID]),
        ),
      });
      const before = nativeTextBoundary(scratch);
      const beforeSections = nativeSectionBoundary(scratch);
      const beforeSteps = nativeStepBoundary(scratch);
      const beforeCallouts = nativeCalloutBoundary(scratch);
      const beforeHeaders = nativeHeaderBoundary(scratch);
      const beforeDividers = nativeDividerBoundary(scratch);
      const copy = { ...item, meta: new Map() };
      if (direction === "undo") manager.undoStack = [copy];
      else manager.redoStack = [copy];
      const result = direction === "undo" ? manager.undo() : manager.redo();
      if (!result) return false;
      decodeDraft(Y.encodeStateAsUpdate(scratch));
      const after = documentTextRecords(scratch).map((record) => ({
        ...record,
        body: record.deleted ? record.body : undefined,
      }));
      // Native history cannot alter server-managed lifecycle flags or hidden bodies.
      for (const record of before) {
        const next = after.find((candidate) => candidate.id === record.id);
        if (
          (!next && (record.managed || record.deleted)) ||
          (next &&
            (next.managed !== record.managed ||
              next.deleted !== record.deleted))
        )
          return false;
        if (record.deleted && JSON.stringify(next) !== JSON.stringify(record))
          return false;
      }
      if (
        after.some(
          (record) =>
            record.managed &&
            !before.some((previous) => previous.id === record.id),
        )
      )
        return false;
      documentDividerRecords(scratch);
      // Legacy native Text insertions may change adjacent neighbors without moving
      // a Divider. Only disappearing/appearing unmanaged Text IDs may be ignored;
      // every surviving block and the Divider's Section/identity stay fixed.
      const ignoredText = new Set<string>();
      for (const records of [before, after]) for (const record of records) {
        const other = records === before ? after : before;
        if (!record.managed && !record.deleted && !other.some(next => next.id === record.id))
          ignoredText.add(record.id);
      }
      const projectDividers = (records: ReturnType<typeof nativeDividerBoundary>) => records.map(record => ({
        ...record, membership: record.membership.map(member => ({
          ...member, order: member.order.filter(id => !ignoredText.has(id)),
        })),
      }));
      if (JSON.stringify(projectDividers(beforeDividers)) !==
        JSON.stringify(projectDividers(nativeDividerBoundary(scratch)))) return false;
      documentHeaderRecords(scratch);
      if (JSON.stringify(beforeHeaders) !== JSON.stringify(nativeHeaderBoundary(scratch))) return false;
      documentCalloutRecords(scratch);
      if (JSON.stringify(beforeCallouts) !== JSON.stringify(nativeCalloutBoundary(scratch))) return false;
      documentStepRecords(scratch);
      if (JSON.stringify(beforeSteps) !== JSON.stringify(nativeStepBoundary(scratch))) return false;
      const afterSections = documentSectionRecords(scratch).map((record) => ({
        ...record,
        title: record.deleted ? record.title : undefined,
      }));
      if (JSON.stringify(beforeSections) !== JSON.stringify(afterSections))
        return false;
      return true;
    } catch {
      return false;
    } finally {
      manager?.destroy();
      scratch.destroy();
    }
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
    ) => Promise<SectionLifecycleHistory>,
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
  ) {
    if (this.busy) return;
    const from = this[direction],
      to = direction === "undo" ? this.redo : this.undo;
    const entry = from.at(-1);
    if (!entry) return;
    this.busy = true;
    this.unavailable = "";
    this.changed();
    try {
      if (entry.type === "divider") {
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
          throw new Error("Section insertion history is unavailable.");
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
        if (!this.altBoundary.available(entry.item) || !this.preflight(entry.item, direction)) {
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
      from.pop();
      to.push(entry);
    } catch (reason) {
      if (entry.type !== "native")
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
    this.calloutReceipts.clear();
    this.stepReceipts.clear();
    this.headerReceipts.clear();
    this.dividerReceipts.clear();
    this.latestOwnScreenshot.clear();
    this.screenshotReceipts.clear();
    this.latestOwn.clear();
    this.latestOwnMove.clear();
    this.latestOwnSection.clear();
    this.latestOwnSectionStructural.clear();
  }
}
