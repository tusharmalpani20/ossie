import type { DocumentDraft } from "./draft-types";
export type DocumentHistoryType = "demo-screen-replacement" | "demo-guide-destination" | "demo-chapter-deletion" | "demo-screen-deletion" | "demo-chapter-order" | "demo-screen-order" | "demo-chapter-insertion" | "demo-screen-insertion" | "creation" | "editing" | "block-order" | "text-insertion" | "text-deletion" | "step-insertion" | "step-deletion" | "callout-insertion" | "callout-deletion" | "header-insertion" | "header-deletion" | "divider-insertion" | "divider-deletion" | "gif-insertion" | "gif-deletion" | "section-order" | "section-insertion" | "section-deletion" | "restoration" | "annotations" | "redaction" | "screenshot-replacement" | "screenshot-removal" | "screenshot-attachment" | "block-duplication" | "other";
export type DocumentHistoryContext = {
  id: string;
  projectId: string;
  kind: "document";
  title: string;
  revision: number;
  generation: number;
};
export type DocumentHistoryEvent = {
  id: string;
  auditEventId: string;
  actor: {
    id: string;
    name: string;
  };
  createdAt: string;
  operation: string;
  type: DocumentHistoryType;
  label: string;
  summary: string;
  documentTitle: string;
  generation: number;
  revision: number;
};
export type DocumentHistoryActor = {
  id: string;
  name: string;
  count: number;
};
export type DocumentHistoryList = {
  content: DocumentHistoryContext;
  items: DocumentHistoryEvent[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type DocumentHistoryActors = {
  items: DocumentHistoryActor[];
  total: number;
  page: number;
  pageSize: number;
};
export type DocumentHistoryDetail = {
  content: DocumentHistoryContext;
  event: DocumentHistoryEvent;
  before: DocumentDraft | null;
  after: DocumentDraft;
};
export const DOCUMENT_HISTORY_FILTERS: ReadonlyArray<{
  value: DocumentHistoryType | "all";
  label: string;
}> = [
  { value: "all", label: "All changes" }, { value: "annotations", label: "Screenshot annotations" }, { value: "redaction", label: "True Redaction" }, { value: "screenshot-replacement", label: "Screenshot replacement" }, { value: "screenshot-removal", label: "Screenshot removal" }, { value: "screenshot-attachment", label: "Screenshot attachment" }, { value: "creation", label: "Creation" },
  { value: "editing", label: "Editing" }, { value: "block-duplication", label: "Block duplication" }, { value: "block-order", label: "Block order" },
  { value: "text-insertion", label: "Text insertion" }, { value: "text-deletion", label: "Text deletion" }, { value: "step-insertion", label: "Step insertion" }, { value: "step-deletion", label: "Step deletion" }, { value: "section-order", label: "Section order" },
  { value: "callout-insertion", label: "Tip and Alert insertion" }, { value: "callout-deletion", label: "Tip and Alert deletion" }, { value: "header-insertion", label: "Header insertion" }, { value: "header-deletion", label: "Header deletion" }, { value: "divider-insertion", label: "Divider insertion" }, { value: "divider-deletion", label: "Divider deletion" }, { value: "gif-insertion", label: "GIF insertion" }, { value: "gif-deletion", label: "GIF deletion" }, { value: "section-insertion", label: "Section insertion" }, {value:"section-deletion",label:"Section deletion"}, { value: "restoration", label: "Restoration" }, { value: "other", label: "Other changes" },
];
export const DOCUMENT_HISTORY_OPERATIONS: ReadonlyArray<{
  operation: string;
  type: DocumentHistoryType;
  label: string;
}> = [
  { operation: "content.draft.step_duplicated", type: "block-duplication", label: "Step duplicated" },
  { operation: "content.draft.step_duplication_undone", type: "block-duplication", label: "Step duplication undone" },
  { operation: "content.draft.step_duplication_redone", type: "block-duplication", label: "Step duplication redone" },
  { operation: "content.draft.text_duplicated", type: "block-duplication", label: "Text duplicated" },
  { operation: "content.draft.text_duplication_undone", type: "block-duplication", label: "Text duplication undone" },
  { operation: "content.draft.text_duplication_redone", type: "block-duplication", label: "Text duplication redone" },
  { operation: "content.draft.tip_duplicated", type: "block-duplication", label: "Tip duplicated" },
  { operation: "content.draft.tip_duplication_undone", type: "block-duplication", label: "Tip duplication undone" },
  { operation: "content.draft.tip_duplication_redone", type: "block-duplication", label: "Tip duplication redone" },
  { operation: "content.draft.alert_duplicated", type: "block-duplication", label: "Alert duplicated" },
  { operation: "content.draft.alert_duplication_undone", type: "block-duplication", label: "Alert duplication undone" },
  { operation: "content.draft.alert_duplication_redone", type: "block-duplication", label: "Alert duplication redone" },
  { operation: "content.draft.header_duplicated", type: "block-duplication", label: "Header duplicated" },
  { operation: "content.draft.header_duplication_undone", type: "block-duplication", label: "Header duplication undone" },
  { operation: "content.draft.header_duplication_redone", type: "block-duplication", label: "Header duplication redone" },
  { operation: "content.draft.divider_duplicated", type: "block-duplication", label: "Divider duplicated" },
  { operation: "content.draft.divider_duplication_undone", type: "block-duplication", label: "Divider duplication undone" },
  { operation: "content.draft.divider_duplication_redone", type: "block-duplication", label: "Divider duplication redone" },
  { operation: "content.draft.gif_duplicated", type: "block-duplication", label: "GIF duplicated" },
  { operation: "content.draft.gif_duplication_undone", type: "block-duplication", label: "GIF duplication undone" },
  { operation: "content.draft.gif_duplication_redone", type: "block-duplication", label: "GIF duplication redone" },
  {operation:'content.draft.demo_guide_destination_changed',type:'demo-guide-destination',label:'Guide destination changed'},
  {operation:'content.draft.demo_guide_destination_undone',type:'demo-guide-destination',label:'Guide destination change undone'},
  {operation:'content.draft.demo_guide_destination_redone',type:'demo-guide-destination',label:'Guide destination change redone'},
  { operation: "content.draft.demo_chapter_deleted", type: "demo-chapter-deletion", label: "Demo Chapter deleted" },
  { operation: "content.draft.demo_chapter_delete_undone", type: "demo-chapter-deletion", label: "Demo Chapter deletion undone" },
  { operation: "content.draft.demo_chapter_delete_redone", type: "demo-chapter-deletion", label: "Demo Chapter deletion redone" },
  {operation:"content.draft.demo_chapter_moved",type:"demo-chapter-order",label:"Demo Chapter moved"},
  {operation:"content.draft.demo_chapter_move_undone",type:"demo-chapter-order",label:"Demo Chapter move undone"},
  {operation:"content.draft.demo_chapter_move_redone",type:"demo-chapter-order",label:"Demo Chapter move redone"},
  {operation:"content.draft.demo_screen_moved",type:"demo-screen-order",label:"Demo Screen moved"},
  {operation:"content.draft.demo_screen_move_undone",type:"demo-screen-order",label:"Demo Screen move undone"},
  {operation:"content.draft.demo_screen_move_redone",type:"demo-screen-order",label:"Demo Screen move redone"},
  {operation:"content.draft.demo_chapter_created",type:"demo-chapter-insertion",label:"Demo Chapter added"},
  {operation:"content.draft.demo_chapter_removed",type:"demo-chapter-insertion",label:"Demo Chapter insertion undone"},
  {operation:"content.draft.demo_chapter_restored",type:"demo-chapter-insertion",label:"Demo Chapter insertion restored"},
  {operation:"content.draft.demo_screen_deleted",type:"demo-screen-deletion",label:"Demo Screen deleted"},
  {operation:"content.draft.demo_screen_delete_undone",type:"demo-screen-deletion",label:"Demo Screen deletion undone"},
  {operation:"content.draft.demo_screen_delete_redone",type:"demo-screen-deletion",label:"Demo Screen deletion redone"},
  {operation:"content.draft.demo_screen_created",type:"demo-screen-insertion",label:"Demo Screen added"},
  {operation:"content.draft.demo_screen_removed",type:"demo-screen-insertion",label:"Demo Screen insertion undone"},
  {operation:"content.draft.demo_screen_restored",type:"demo-screen-insertion",label:"Demo Screen insertion restored"},
  { operation: "content.draft.demo_screen_replaced", type: "demo-screen-replacement", label: "Demo Screen screenshot replaced" },
  { operation: "content.draft.demo_screen_replacement_undone", type: "demo-screen-replacement", label: "Demo Screen screenshot replacement undone" },
  { operation: "content.draft.demo_screen_replacement_redone", type: "demo-screen-replacement", label: "Demo Screen screenshot replacement redone" },
  {operation:"content.draft.section_deleted",type:"section-deletion",label:"Section deleted"},
  {operation:"content.draft.section_deletion_undone",type:"section-deletion",label:"Section deletion undone"},
  {operation:"content.draft.section_deletion_redone",type:"section-deletion",label:"Section deletion redone"},
  { operation: "content.draft.tip_deleted", type: "callout-deletion", label: "Tip deleted" },
  { operation: "content.draft.tip_deletion_undone", type: "callout-deletion", label: "Tip deletion undone" },
  { operation: "content.draft.tip_deletion_redone", type: "callout-deletion", label: "Tip deletion redone" },
  { operation: "content.draft.alert_deleted", type: "callout-deletion", label: "Alert deleted" },
  { operation: "content.draft.alert_deletion_undone", type: "callout-deletion", label: "Alert deletion undone" },
  { operation: "content.draft.alert_deletion_redone", type: "callout-deletion", label: "Alert deletion redone" },
  { operation: "content.draft.header_deleted", type: "header-deletion", label: "Header deleted" },
  { operation: "content.draft.header_deletion_undone", type: "header-deletion", label: "Header deletion undone" },
  { operation: "content.draft.header_deletion_redone", type: "header-deletion", label: "Header deletion redone" },
  { operation: "content.draft.gif_deleted", type: "gif-deletion", label: "GIF deleted" },
  { operation: "content.draft.gif_deletion_undone", type: "gif-deletion", label: "GIF deletion undone" },
  { operation: "content.draft.gif_deletion_redone", type: "gif-deletion", label: "GIF deletion redone" },
  { operation: "content.draft.divider_deleted", type: "divider-deletion", label: "Divider deleted" },
  { operation: "content.draft.divider_deletion_undone", type: "divider-deletion", label: "Divider deletion undone" },
  { operation: "content.draft.divider_deletion_redone", type: "divider-deletion", label: "Divider deletion redone" },
  { operation: "content.draft.annotations_saved", type: "annotations", label: "Screenshot annotations saved" },
  { operation: "content.draft.annotations-undone", type: "annotations", label: "Screenshot annotations undone" },
  { operation: "content.draft.annotations-redone", type: "annotations", label: "Screenshot annotations redone" },
  { operation: "content.draft.redacted", type: "redaction", label: "Screenshot redacted" },
  { operation: "content.draft.redaction-undone", type: "redaction", label: "True Redaction undone" },
  { operation: "content.draft.redaction-redone", type: "redaction", label: "True Redaction redone" },
  { operation: "content.draft.screenshot-replaced", type: "screenshot-replacement", label: "Screenshot replaced" },
  { operation: "content.draft.screenshot-replacement-undone", type: "screenshot-replacement", label: "Screenshot replacement undone" },
  { operation: "content.draft.screenshot-replacement-redone", type: "screenshot-replacement", label: "Screenshot replacement redone" },
  { operation: "content.draft.screenshot-removed", type: "screenshot-removal", label: "Screenshot removed" },
  { operation: "content.draft.screenshot-removal-undone", type: "screenshot-removal", label: "Screenshot removal undone" },
  { operation: "content.draft.screenshot-removal-redone", type: "screenshot-removal", label: "Screenshot removal redone" },
  { operation: "content.draft.screenshot-attached", type: "screenshot-attachment", label: "Screenshot attached" },
  { operation: "content.draft.screenshot-attachment-undone", type: "screenshot-attachment", label: "Screenshot attachment undone" },
  { operation: "content.draft.screenshot-attachment-redone", type: "screenshot-attachment", label: "Screenshot attachment redone" },
  { operation: "content.draft.restored", type: "restoration", label: "Document restored" },
  { operation: "content.draft.created", type: "creation", label: "Document created" },
  { operation: "content.draft.edited", type: "editing", label: "Document edited" },
  { operation: "content.draft.block_moved", type: "block-order", label: "Block moved" },
  { operation: "content.draft.text_deleted", type: "text-deletion", label: "Text deleted" },
  { operation: "content.draft.text_deletion_undone", type: "text-deletion", label: "Text deletion undone" },
  { operation: "content.draft.text_deletion_redone", type: "text-deletion", label: "Text deletion redone" },
  { operation: "content.draft.text_created", type: "text-insertion", label: "Text added" },
  { operation: "content.draft.text_removed", type: "text-insertion", label: "Text insertion undone" },
  { operation: "content.draft.text_restored", type: "text-insertion", label: "Text insertion restored" },
  { operation: "content.draft.step_deleted", type: "step-deletion", label: "Step deleted" },
  { operation: "content.draft.step_deletion_undone", type: "step-deletion", label: "Step deletion undone" },
  { operation: "content.draft.step_deletion_redone", type: "step-deletion", label: "Step deletion redone" },
  { operation: "content.draft.step_created", type: "step-insertion", label: "Step added" },
  { operation: "content.draft.step_removed", type: "step-insertion", label: "Step insertion undone" },
  { operation: "content.draft.step_restored", type: "step-insertion", label: "Step insertion restored" },
  { operation: "content.draft.tip_created", type: "callout-insertion", label: "Tip added" },
  { operation: "content.draft.tip_removed", type: "callout-insertion", label: "Tip insertion undone" },
  { operation: "content.draft.tip_restored", type: "callout-insertion", label: "Tip insertion restored" },
  { operation: "content.draft.alert_created", type: "callout-insertion", label: "Alert added" },
  { operation: "content.draft.alert_removed", type: "callout-insertion", label: "Alert insertion undone" },
  { operation: "content.draft.alert_restored", type: "callout-insertion", label: "Alert insertion restored" },
  { operation: "content.draft.header_created", type: "header-insertion", label: "Header added" },
  { operation: "content.draft.header_removed", type: "header-insertion", label: "Header insertion undone" },
  { operation: "content.draft.header_restored", type: "header-insertion", label: "Header insertion restored" },
  { operation: "content.draft.divider_created", type: "divider-insertion", label: "Divider added" },
  { operation: "content.draft.divider_removed", type: "divider-insertion", label: "Divider insertion undone" },
  { operation: "content.draft.divider_restored", type: "divider-insertion", label: "Divider insertion restored" },
  { operation: "content.draft.gif_created", type: "gif-insertion", label: "GIF added" },
  { operation: "content.draft.gif_removed", type: "gif-insertion", label: "GIF insertion undone" },
  { operation: "content.draft.gif_restored", type: "gif-insertion", label: "GIF insertion restored" },
  { operation: "content.draft.section_moved", type: "section-order", label: "Section moved" },
  { operation: "content.draft.section_created", type: "section-insertion", label: "Section added" },
  { operation: "content.draft.section_removed", type: "section-insertion", label: "Section insertion undone" },
  { operation: "content.draft.section_restored", type: "section-insertion", label: "Section insertion restored" },
];
export const DOCUMENT_HISTORY_EDIT_FIELDS = [
  { key: "guideAppearances", kind: "count", singular: "Guide appearance edited", plural: "Guide appearances edited" },
  { key: "guidePositions", kind: "count", singular: "Guide position edited", plural: "Guide positions edited" },
  { key: "title", kind: "boolean", singular: "Title edited", plural: "Title edited" },
  { key: "summary", kind: "boolean", singular: "Summary edited", plural: "Summary edited" },
  { key: "cover", kind: "boolean", singular: "Cover image edited", plural: "Cover image edited" },
  { key: "documentIcon", kind: "boolean", singular: "Document icon edited", plural: "Document icon edited" },
  { key: "documentLocale", kind: "boolean", singular: "Document language edited", plural: "Document language edited" },
  { key: "documentTags", kind: "boolean", singular: "Document tags edited", plural: "Document tags edited" },
  { key: "sectionLabels", kind: "count", singular: "Section title edited", plural: "Section titles edited" },
  { key: "stepLabels", kind: "count", singular: "Step label edited", plural: "Step labels edited" },
  { key: "sourceLinks", kind: "count", singular: "Step source link edited", plural: "Step source links edited" },
  { key: "headerLabels", kind: "count", singular: "Header text edited", plural: "Header texts edited" },
  { key: "bodies", kind: "count", singular: "explanatory body edited", plural: "explanatory bodies edited" },
  { key: "addedText", kind: "array", singular: "Text block added", plural: "Text blocks added" },
  { key: "removedText", kind: "array", singular: "Text block removed", plural: "Text blocks removed" },
] as const;
export const MCP_HISTORY_CREATION_SUMMARY = "Created through an agent connection.";
export const DOCUMENT_HISTORY_REDACTION_UNDO_SUMMARY = "Step source screenshot, marks, crop and description restored; its original pixels are available again. Stored files remain unchanged.";
export const DOCUMENT_HISTORY_REDACTION_REDO_SUMMARY = "Saved redacted derivative restored to the Step; no new image was created. Original files and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_REDACTION_SUMMARY = "Selected pixels removed in a derivative; original screenshot remains stored.";
export const DOCUMENT_HISTORY_REPLACEMENT_SUMMARY = "Step screenshot switched to a Project Media Asset; earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_REPLACEMENT_UNDO_SUMMARY = "Step screenshot, marks, crop and description returned to their state before replacement; original files remain unchanged.";
export const DOCUMENT_HISTORY_REPLACEMENT_REDO_SUMMARY = "Reviewed replacement reapplied to the Step; original files and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_ATTACHMENT_SUMMARY = "Project Library screenshot attached to a Step; its text and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_ATTACHMENT_UNDO_SUMMARY = "Step returned to its state before attachment, without a screenshot; original files and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_ATTACHMENT_REDO_SUMMARY = "Reviewed Library screenshot and description restored to the Step; original files and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_REMOVAL_SUMMARY = "Step screenshot removed; its text and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_REMOVAL_UNDO_SUMMARY = "Step screenshot, marks, crop and description restored to their state before removal; original files remain unchanged.";
export const DOCUMENT_HISTORY_REMOVAL_REDO_SUMMARY = "Step returned to its screenshot-less state; its text, original files and earlier saved states remain unchanged.";
export const DOCUMENT_HISTORY_ANNOTATION_FIELDS = [
  { key: "annotationsAdded", kind: "count", singular: "Annotation added", plural: "Annotations added" },
  { key: "annotationsRemoved", kind: "count", singular: "Annotation removed", plural: "Annotations removed" },
  { key: "annotationsChanged", kind: "count", singular: "Annotation edited", plural: "Annotations edited" },
  { key: "annotationsOrder", kind: "boolean", singular: "Annotations order changed", plural: "Annotations order changed" },
  // Retained Highlight-only events keep their truthful historical summaries.
  { key: "highlightsAdded", kind: "count", singular: "Highlight added", plural: "Highlights added" },
  { key: "highlightsRemoved", kind: "count", singular: "Highlight removed", plural: "Highlights removed" },
  { key: "highlightsChanged", kind: "count", singular: "Highlight edited", plural: "Highlights edited" },
  { key: "highlightsOrder", kind: "boolean", singular: "Highlights order changed", plural: "Highlights order changed" },
  { key: "crop", kind: "boolean", singular: "Screenshot crop changed", plural: "Screenshot crop changed" },
  { key: "altText", kind: "boolean", singular: "Screenshot alt text edited", plural: "Screenshot alt text edited" },
  { key: "decorative", kind: "boolean", singular: "Screenshot role changed", plural: "Screenshot role changed" },
] as const;
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
export function historyOperationInfo(operation: string, summary: unknown): {
  type: DocumentHistoryType;
  label: string;
  summary: string;
} {
  const info = DOCUMENT_HISTORY_OPERATIONS.find(item => item.operation === operation);
  if (!info)
    return { type: "other", label: "Saved Draft change", summary: "Saved a Document change." };
  const { type, label } = info;
  const readable = { type, label };
  if (operation === "content.draft.screenshot-replacement-undone")
    return { ...readable, summary: DOCUMENT_HISTORY_REPLACEMENT_UNDO_SUMMARY };
  if (operation === "content.draft.screenshot-replacement-redone")
    return { ...readable, summary: DOCUMENT_HISTORY_REPLACEMENT_REDO_SUMMARY };
  if (operation === "content.draft.screenshot-removal-undone")
    return { ...readable, summary: DOCUMENT_HISTORY_REMOVAL_UNDO_SUMMARY };
  if (operation === "content.draft.screenshot-removal-redone")
    return { ...readable, summary: DOCUMENT_HISTORY_REMOVAL_REDO_SUMMARY };
  if (operation === "content.draft.screenshot-attachment-undone")
    return { ...readable, summary: DOCUMENT_HISTORY_ATTACHMENT_UNDO_SUMMARY };
  if (operation === "content.draft.screenshot-attachment-redone")
    return { ...readable, summary: DOCUMENT_HISTORY_ATTACHMENT_REDO_SUMMARY };
  if (operation === "content.draft.redaction-undone")
    return { ...readable, summary: DOCUMENT_HISTORY_REDACTION_UNDO_SUMMARY };
  if (operation === "content.draft.redaction-redone")
    return { ...readable, summary: DOCUMENT_HISTORY_REDACTION_REDO_SUMMARY };
  if (type === "redaction")
    return { ...readable, summary: DOCUMENT_HISTORY_REDACTION_SUMMARY };
  if (type === "screenshot-replacement")
    return { ...readable, summary: DOCUMENT_HISTORY_REPLACEMENT_SUMMARY };
  if (type === "screenshot-removal")
    return { ...readable, summary: DOCUMENT_HISTORY_REMOVAL_SUMMARY };
  if (type === "screenshot-attachment")
    return { ...readable, summary: DOCUMENT_HISTORY_ATTACHMENT_SUMMARY };
  const data = record(summary), changes = record(data.changes);
  const parts: string[] = [];
  if (info.type === "editing" || info.type === "annotations") {
    for (const field of info.type === "annotations" ? DOCUMENT_HISTORY_ANNOTATION_FIELDS : DOCUMENT_HISTORY_EDIT_FIELDS) {
      const value = changes[field.key];
      if (field.kind === "boolean") {
        if (value === true)
          parts.push(field.singular);
        continue;
      }
      const count = field.kind === "array" ? (Array.isArray(value) ? value.length : 0) : value;
      if (typeof count === "number" && Number.isSafeInteger(count) && count > 0)
        parts.push(count === 1 ? field.singular : `${count} ${field.plural}`);
    }
  }
  if (info.type === "restoration" && typeof data.sourceCreatedAt === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(data.sourceCreatedAt))
    return { ...readable, summary: `Restored the Draft saved at ${data.sourceCreatedAt}.` };
  if (parts.length)
    return { ...readable, summary: `${parts.join("; ")}.` };
  if (info.type === "creation")
    return { ...readable, summary: data.source === "capture" ? "Created from captured Steps." : data.source === "duplicate" ? "Created by duplicating a saved Document." : data.source === "mcp" ? MCP_HISTORY_CREATION_SUMMARY : "Created a blank Document." };
  if (info.type === "block-order" || info.type === "section-order") {
    const from = changes.fromPosition, to = changes.toPosition;
    if (typeof from === "number" && Number.isSafeInteger(from) && from > 0 && typeof to === "number" && Number.isSafeInteger(to) && to > 0) {
      return { ...readable, summary: `${info.type === "block-order" ? "Block" : "Section"} moved from position ${from} to ${to}.` };
    }
  }
  return { ...readable, summary: `${info.label}.` };
}
