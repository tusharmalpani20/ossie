import { DRAFT_BODY_MAX_CHARACTERS } from "./draft-body-validation";
import * as Y from "yjs";
import { draftId, draftString, invalidDraft, validateDemoHighlightText } from "./draft-validation";
import { editDocumentStepSource } from "./document-step-source";
import { getVisibleDemoTextNote } from "./demo-text-note-editing";
import { editDraftCover } from "./draft-cover-editing";
import { editDocumentIcon } from "./document-icon-editing";
import { editDocumentMetadata } from "./document-metadata-editing";
import type { DocumentMetadata, DraftCover } from "./draft-types";

export type DraftLabelPath =
  | { type: "draft"; field: "title" | "summary" }
  | { type: "section" | "chapter"; id: string; field: "title" }
  | { type: "step" | "screen"; id: string; field: "title" | "altText" }
  | { type: "header"; id: string; field: "title" }
  | { type: "cta"; id: string; field: "title" | "accessibleText" }
  | { type: "text-note"; id: string; field: "title" }
  | { type: "guide"; id: string; field: "title" | "accessibleText" | "body" };

/** Native visibility avoids materializing invalid active labels before corrective Undo. */
function visibleDemoCta(root: Y.Map<unknown>, id: string, cta: Y.Map<unknown>): boolean {
  const screenId = cta.get("screenId"), chapters = root.get("chapters"), screens = root.get("screens"), order = root.get("chapterOrder");
  if (cta.get("deleted") !== false || typeof screenId !== "string" || !(chapters instanceof Y.Map) || !(screens instanceof Y.Map) || !(order instanceof Y.Array)) return false;
  const screen = screens.get(screenId);
  if (!(screen instanceof Y.Map) || screen.get("id") !== screenId || screen.get("deleted") === true || !(screen.get("overlayOrder") instanceof Y.Array)) return false;
  if ((screen.get("overlayOrder") as Y.Array<string>).toArray().filter(value => value === id).length !== 1) return false;
  return order.toArray().filter(chapterId => {
    const chapter = chapters.get(chapterId);
    return chapter instanceof Y.Map && chapter.get("deleted") !== true && chapter.get("screenOrder") instanceof Y.Array && (chapter.get("screenOrder") as Y.Array<string>).toArray().includes(screenId);
  }).length === 1;
}

export function getDraftLabel(doc: Y.Doc, path: DraftLabelPath): Y.Text {
  const root = doc.getMap<unknown>("draft");
  const kind = root.get("kind");
  if (kind !== "document" && kind !== "demo") return invalidDraft();
  if (!path || typeof path !== "object" || Object.keys(path).some(key => !["type", "field", "id"].includes(key))) return invalidDraft();
  let node = root;
  let fields: readonly string[];
  if (path.type === "draft") {
    if (Object.keys(path).length !== 2) return invalidDraft();
    fields = ["title", "summary"];
  } else {
    if (Object.keys(path).length !== 3) return invalidDraft();
    const collection = kind === "document"
      ? { section: "sections", step: "blocks", header: "blocks" }[path.type as "section" | "step" | "header"]
      : { chapter: "chapters", screen: "screens", guide: "overlays", cta: "overlays", "text-note": "overlays" }[path.type as "chapter" | "screen" | "guide" | "cta" | "text-note"];
    if (!collection) return invalidDraft();
    const records = root.get(collection);
    if (!(records instanceof Y.Map)) return invalidDraft();
    const found = records.get(draftId(path.id));
    if (!(found instanceof Y.Map) || found.get("id") !== path.id || (path.type === "step" || path.type === "header") && found.get("type") !== path.type || (path.type === "guide" || path.type === "cta") && found.get("type") !== path.type) return invalidDraft();
    if((path.type === "chapter" || path.type === "section" || path.type === "step" || path.type === "header" || path.type === "screen") && found.get("deleted") === true)return invalidDraft();
    if (path.type === "guide") {
      if (found.get("deleted") === true) return invalidDraft();
      const screens = root.get("screens") as Y.Map<Y.Map<unknown>>;
      if ([...screens.values()].some(screen => screen.get("deleted") === true && (screen.get("overlayOrder") as Y.Array<string>).toArray().includes(path.id))) return invalidDraft();
    }
    if (path.type === "cta" && !visibleDemoCta(root, path.id, found)) return invalidDraft();
    if (path.type === "text-note" && getVisibleDemoTextNote(doc, path.id) !== found) return invalidDraft();
    node = found;
    fields = path.type === "step" || path.type === "screen" ? ["title", "altText"] : path.type === "guide" ? ["title", "accessibleText", "body"] : path.type === "cta" ? ["title", "accessibleText"] : ["title"];
  }
  const label = node.get(path.field);
  if (!fields.includes(path.field) || !(label instanceof Y.Text) || (path.type === "cta" || path.type === "text-note" || path.type === "guide" && path.field === "body") && label instanceof Y.XmlText) return invalidDraft();
  return label;
}

/** Summary and Guide prose are optional; screenshot alt may also be blank by role. */
export function draftLabelAllowsEmpty(doc: Y.Doc, path: DraftLabelPath): boolean {
  getDraftLabel(doc, path);
  if (path.type === "draft" && path.field === "summary" || path.type === "guide" && path.field === "body") return true;
  if (path.type !== "step" || path.field !== "altText") return false;
  const blocks = doc.getMap("draft").get("blocks") as Y.Map<Y.Map<unknown>>;
  return blocks.get(path.id)?.get("assetId") === null || blocks.get(path.id)?.get("decorative") === true;
}

function splitSurrogate(text: string, index: number) {
  return index > 0 && index < text.length && /[\uD800-\uDBFF]/.test(text[index - 1]!) && /[\uDC00-\uDFFF]/.test(text[index]!);
}

export function draftLabelMaximum(path: DraftLabelPath): number {
  if (path.type === "guide" && path.field === "body") return DRAFT_BODY_MAX_CHARACTERS;
  return path.type === "draft" ? path.field === "summary" ? 2000 : 255 : path.type === "section" || path.type === "chapter" ? 255 : 1000;
}

/** Preserve unchanged CRDT characters instead of replacing the entire label. */
export function editDraftLabel(doc: Y.Doc, path: DraftLabelPath, value: string, origin: object): boolean {
  const label = getDraftLabel(doc, path);
  const maximum = draftLabelMaximum(path);
  const minimum = draftLabelAllowsEmpty(doc, path) ? 0 : 1;
  if (path.type === "text-note") validateDemoHighlightText(value, false);
  else draftString(value, minimum, maximum);
  if (minimum && !value.trim() || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value) || !origin || typeof origin !== "object") return invalidDraft();
  const before = label.toString();
  if (before === value) return false;
  let start = 0;
  while (start < before.length && start < value.length && before[start] === value[start]) start++;
  if (splitSurrogate(before, start) || splitSurrogate(value, start)) start--;
  let endBefore = before.length, endAfter = value.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === value[endAfter - 1]) { endBefore--; endAfter--; }
  if (splitSurrogate(before, endBefore) || splitSurrogate(value, endAfter)) { endBefore++; endAfter++; }
  doc.transact(() => {
    if (endBefore > start) label.delete(start, endBefore - start);
    if (endAfter > start) label.insert(start, value.slice(start, endAfter));
  }, origin);
  return true;
}

/** A new container can acquire peer children after the actor's captured group. */
export function createDraftUndoDeleteFilter(ownClients: ReadonlySet<number>) {
  const hasPeerContent = (type: Y.AbstractType<unknown>): boolean => {
    const peer = (item: Y.Item) => !item.deleted && (
      !ownClients.has(item.id.client) ||
      item.content instanceof Y.ContentType && hasPeerContent(item.content.type)
    );
    // Pinned Yjs 13.6.33 traverses children before deleting their parent. Keep
    // the parent if another client still owns live list or map content in it.
    for (let item = type._start; item; item = item.right) if (peer(item)) return true;
    for (const item of type._map.values()) if (peer(item)) return true;
    return false;
  };
  return (item: Y.Item) => !(item.content instanceof Y.ContentType) || !hasPeerContent(item.content.type);
}

export class ActorDraftUndo {
  readonly origin = {};
  readonly manager: Y.UndoManager;
  private field: string | null = null;
  constructor(readonly doc: Y.Doc) {
    this.manager = new Y.UndoManager(doc.getMap("draft"), { trackedOrigins: new Set([this.origin]), captureTimeout: 500, captureTransaction: transaction => transaction.meta.get("addToHistory") !== false, deleteFilter: createDraftUndoDeleteFilter(new Set([doc.clientID])) });
    this.manager.on("stack-item-added", () => this.trim());
  }
  edit(path: DraftLabelPath, value: string) {
    const field = `${path.type}:${"id" in path ? path.id : ""}:${path.field}`;
    if (this.field !== field) this.stopCapturing();
    const changed = editDraftLabel(this.doc, path, value, this.origin);
    this.field = field;
    return changed;
  }
  stopCapturing() { this.manager.stopCapturing(); this.field = null; }
  editStepSource(id: string, value: string | null) {
    this.stopCapturing();
    try { return editDocumentStepSource(this.doc, id, value, this.origin); }
    finally { this.stopCapturing(); }
  }
  editDocumentMetadata(expected: DocumentMetadata, value: DocumentMetadata) {
    this.stopCapturing();
    try { return editDocumentMetadata(this.doc, expected, value, this.origin); }
    finally { this.stopCapturing(); }
  }
  editCover(expected: DraftCover | null, value: DraftCover | null) {
    this.stopCapturing();
    try { return editDraftCover(this.doc, expected, value, this.origin); }
    finally { this.stopCapturing(); }
  }
  editIcon(expected: string | null, value: string | null) {
    this.stopCapturing();
    try { return editDocumentIcon(this.doc, expected, value, this.origin); }
    finally { this.stopCapturing(); }
  }
  undo() { this.stopCapturing(); return this.manager.undo(); }
  redo() { this.stopCapturing(); return this.manager.redo(); }
  destroy() { this.manager.clear(); this.manager.destroy(); }
  private trim() {
    const dropped = [...this.manager.undoStack.splice(0, Math.max(0, this.manager.undoStack.length - 100)), ...this.manager.redoStack.splice(0, Math.max(0, this.manager.redoStack.length - 100))];
    this.releaseDiscardedEntries(dropped);
  }
  /** Call after removing groups from both stacks in a combined session history. */
  releaseDiscardedEntries(dropped: typeof this.manager.undoStack) {
    if (!dropped.length) return;
    // Yjs 13.6.33 UndoManager.clear/keepItem: released deleted structs must
    // stop retaining payloads. Re-mark retained stacks, including overlap.
    // https://github.com/yjs/yjs/blob/v13.6.33/src/utils/UndoManager.js
    this.doc.transact(transaction => {
      const mark = (stack: typeof dropped, keep: boolean) => {
        for (const entry of stack) Y.iterateDeletedStructs(transaction, entry.deletions, item => {
          if (!(item instanceof Y.Item)) return;
          let current: Y.Item | null = item;
          while (current && current.keep !== keep) {
            current.keep = keep;
            current = (current.parent as Y.AbstractType<unknown>)._item;
          }
        });
      };
      mark(dropped, false);
      mark([...this.manager.undoStack, ...this.manager.redoStack], true);
      if (this.doc.gc) for (const entry of dropped) Y.tryGc(entry.deletions, this.doc.store, this.doc.gcFilter);
    }, this);
  }
}
