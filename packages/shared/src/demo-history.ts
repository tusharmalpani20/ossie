import type { DemoDraft } from "./draft-types";
import { MCP_HISTORY_CREATION_SUMMARY } from "./document-history";
export type DemoHistoryType =
  | "creation" | "editing" | "restoration" | "other"
  | "demo-chapter-insertion" | "demo-chapter-deletion" | "demo-chapter-order"
  | "demo-screen-insertion" | "demo-screen-deletion" | "demo-screen-replacement" | "demo-screen-order" | "demo-screen-duplication"
  | "demo-guide-insertion" | "demo-guide-deletion" | "demo-guide-destination"
  | "demo-cta-insertion" | "demo-cta-deletion" | "demo-cta-editing"
  | "demo-highlight-insertion" | "demo-highlight-deletion" | "demo-highlight-editing"
  | "demo-text-note-insertion" | "demo-text-note-deletion" | "demo-text-note-editing";
export type DemoHistoryContext = {
  id: string;
  projectId: string;
  kind: "demo";
  title: string;
  revision: number;
  generation: number;
};
export type DemoHistoryEvent = {
  id: string;
  auditEventId: string;
  actor: { id: string; name: string };
  createdAt: string;
  operation: string;
  type: DemoHistoryType;
  label: string;
  summary: string;
  contentTitle: string;
  generation: number;
  revision: number;
};
export type DemoHistoryActor = { id: string; name: string; count: number };
export type DemoHistoryList = {
  content: DemoHistoryContext;
  items: DemoHistoryEvent[];
  total: number;
  totalAll: number;
  page: number;
  pageSize: number;
};
export type DemoHistoryActors = {
  items: DemoHistoryActor[];
  total: number;
  page: number;
  pageSize: number;
};
export type DemoHistoryDetail = {
  content: DemoHistoryContext;
  event: DemoHistoryEvent;
  before: DemoDraft | null;
  after: DemoDraft;
};
export type DemoHistoryPreview = {
  content: DemoHistoryContext;
  event: DemoHistoryEvent;
  draft: DemoDraft;
};
export const DEMO_HISTORY_FILTERS: ReadonlyArray<{ value: DemoHistoryType | "all"; label: string }> = [
  { value: "all", label: "All changes" },
  { value: "creation", label: "Creation" },
  { value: "editing", label: "Editing" },
  { value: "demo-chapter-insertion", label: "Chapter insertion" },
  { value: "demo-chapter-deletion", label: "Chapter deletion" },
  { value: "demo-chapter-order", label: "Chapter order" },
  { value: "demo-screen-insertion", label: "Screen insertion" },
  { value: "demo-screen-duplication", label: "Screen duplication" },
  { value: "demo-screen-deletion", label: "Screen deletion" },
  { value: "demo-screen-replacement", label: "Screen screenshot replacement" },
  { value: "demo-screen-order", label: "Screen order" },
  { value: "demo-guide-insertion", label: "Guide insertion" },
  { value: "demo-guide-deletion", label: "Guide deletion" },
  { value: "demo-guide-destination", label: "Guide destination" },
  { value: "demo-cta-insertion", label: "CTA insertion" },
  { value: "demo-cta-deletion", label: "CTA deletion" },
  { value: "demo-cta-editing", label: "CTA editing" },
  { value: "demo-highlight-insertion", label: "Highlight insertion" },
  { value: "demo-highlight-deletion", label: "Highlight deletion" },
  { value: "demo-highlight-editing", label: "Highlight editing" },
  { value: "demo-text-note-insertion", label: "Text note insertion" },
  { value: "demo-text-note-deletion", label: "Text note deletion" },
  { value: "demo-text-note-editing", label: "Text note editing" },
  { value: "restoration", label: "Restoration" },
  { value: "other", label: "Other changes" },
];
export const DEMO_HISTORY_OPERATIONS: ReadonlyArray<{ operation: string; type: DemoHistoryType; label: string }> = [
  { operation: "content.draft.created", type: "creation", label: "Demo created" },
  { operation: "content.draft.edited", type: "editing", label: "Demo edited" },
  { operation: "content.draft.restored", type: "restoration", label: "Draft restored" },
  { operation: "content.draft.demo_chapter_created", type: "demo-chapter-insertion", label: "Demo Chapter added" },
  { operation: "content.draft.demo_chapter_removed", type: "demo-chapter-insertion", label: "Demo Chapter insertion undone" },
  { operation: "content.draft.demo_chapter_restored", type: "demo-chapter-insertion", label: "Demo Chapter insertion restored" },
  { operation: "content.draft.demo_chapter_deleted", type: "demo-chapter-deletion", label: "Demo Chapter deleted" },
  { operation: "content.draft.demo_chapter_delete_undone", type: "demo-chapter-deletion", label: "Demo Chapter deletion undone" },
  { operation: "content.draft.demo_chapter_delete_redone", type: "demo-chapter-deletion", label: "Demo Chapter deletion redone" },
  { operation: "content.draft.demo_chapter_moved", type: "demo-chapter-order", label: "Demo Chapter moved" },
  { operation: "content.draft.demo_chapter_move_undone", type: "demo-chapter-order", label: "Demo Chapter move undone" },
  { operation: "content.draft.demo_chapter_move_redone", type: "demo-chapter-order", label: "Demo Chapter move redone" },
  { operation: "content.draft.demo_screen_created", type: "demo-screen-insertion", label: "Demo Screen added" },
  { operation: "content.draft.demo_screen_removed", type: "demo-screen-insertion", label: "Demo Screen insertion undone" },
  { operation: "content.draft.demo_screen_restored", type: "demo-screen-insertion", label: "Demo Screen insertion restored" },
  { operation: "content.draft.demo_screen_duplicated", type: "demo-screen-duplication", label: "Demo Screen duplicated" },
  { operation: "content.draft.demo_screen_duplicate_undone", type: "demo-screen-duplication", label: "Demo Screen duplication undone" },
  { operation: "content.draft.demo_screen_duplicate_redone", type: "demo-screen-duplication", label: "Demo Screen duplication redone" },
  { operation: "content.draft.demo_screen_deleted", type: "demo-screen-deletion", label: "Demo Screen deleted" },
  { operation: "content.draft.demo_screen_delete_undone", type: "demo-screen-deletion", label: "Demo Screen deletion undone" },
  { operation: "content.draft.demo_screen_delete_redone", type: "demo-screen-deletion", label: "Demo Screen deletion redone" },
  { operation: "content.draft.demo_screen_replaced", type: "demo-screen-replacement", label: "Demo Screen screenshot replaced" },
  { operation: "content.draft.demo_screen_replacement_undone", type: "demo-screen-replacement", label: "Demo Screen screenshot replacement undone" },
  { operation: "content.draft.demo_screen_replacement_redone", type: "demo-screen-replacement", label: "Demo Screen screenshot replacement redone" },
  { operation: "content.draft.demo_screen_moved", type: "demo-screen-order", label: "Demo Screen moved" },
  { operation: "content.draft.demo_screen_move_undone", type: "demo-screen-order", label: "Demo Screen move undone" },
  { operation: "content.draft.demo_screen_move_redone", type: "demo-screen-order", label: "Demo Screen move redone" },
  { operation: "content.draft.demo_cta_created", type: "demo-cta-insertion", label: "CTA added" },
  { operation: "content.draft.demo_cta_removed", type: "demo-cta-insertion", label: "CTA insertion undone" },
  { operation: "content.draft.demo_cta_restored", type: "demo-cta-insertion", label: "CTA insertion restored" },
  { operation: "content.draft.demo_cta_deleted", type: "demo-cta-deletion", label: "CTA deleted" },
  { operation: "content.draft.demo_cta_delete_undone", type: "demo-cta-deletion", label: "CTA deletion undone" },
  { operation: "content.draft.demo_cta_delete_redone", type: "demo-cta-deletion", label: "CTA deletion redone" },
  { operation: "content.draft.demo_cta_changed", type: "demo-cta-editing", label: "CTA changed" },
  { operation: "content.draft.demo_cta_change_undone", type: "demo-cta-editing", label: "CTA change undone" },
  { operation: "content.draft.demo_cta_change_redone", type: "demo-cta-editing", label: "CTA change redone" },
  { operation: "content.draft.demo_cta_saved", type: "demo-cta-editing", label: "CTA settings saved" },
  { operation: "content.draft.demo_cta_save_undone", type: "demo-cta-editing", label: "CTA settings change undone" },
  { operation: "content.draft.demo_cta_save_redone", type: "demo-cta-editing", label: "CTA settings change redone" },
  { operation: "content.draft.demo_highlight_created", type: "demo-highlight-insertion", label: "Highlight added" },
  { operation: "content.draft.demo_highlight_removed", type: "demo-highlight-insertion", label: "Highlight insertion undone" },
  { operation: "content.draft.demo_highlight_restored", type: "demo-highlight-insertion", label: "Highlight insertion restored" },
  { operation: "content.draft.demo_highlight_deleted", type: "demo-highlight-deletion", label: "Highlight deleted" },
  { operation: "content.draft.demo_highlight_delete_undone", type: "demo-highlight-deletion", label: "Highlight deletion undone" },
  { operation: "content.draft.demo_highlight_delete_redone", type: "demo-highlight-deletion", label: "Highlight deletion redone" },
  { operation: "content.draft.demo_highlight_saved", type: "demo-highlight-editing", label: "Highlight settings saved" },
  { operation: "content.draft.demo_highlight_save_undone", type: "demo-highlight-editing", label: "Highlight settings change undone" },
  { operation: "content.draft.demo_highlight_save_redone", type: "demo-highlight-editing", label: "Highlight settings change redone" },
  { operation: "content.draft.demo_text_note_created", type: "demo-text-note-insertion", label: "Text note added" },
  { operation: "content.draft.demo_text_note_removed", type: "demo-text-note-insertion", label: "Text note insertion undone" },
  { operation: "content.draft.demo_text_note_restored", type: "demo-text-note-insertion", label: "Text note insertion restored" },
  { operation: "content.draft.demo_text_note_deleted", type: "demo-text-note-deletion", label: "Text note deleted" },
  { operation: "content.draft.demo_text_note_delete_undone", type: "demo-text-note-deletion", label: "Text note deletion undone" },
  { operation: "content.draft.demo_text_note_delete_redone", type: "demo-text-note-deletion", label: "Text note deletion redone" },
  { operation: "content.draft.demo_text_note_saved", type: "demo-text-note-editing", label: "Text note position saved" },
  { operation: "content.draft.demo_text_note_save_undone", type: "demo-text-note-editing", label: "Text note position change undone" },
  { operation: "content.draft.demo_text_note_save_redone", type: "demo-text-note-editing", label: "Text note position change redone" },
  { operation: "content.draft.demo_guide_created", type: "demo-guide-insertion", label: "Guide added" },
  { operation: "content.draft.demo_guide_removed", type: "demo-guide-insertion", label: "Guide insertion undone" },
  { operation: "content.draft.demo_guide_restored", type: "demo-guide-insertion", label: "Guide insertion restored" },
  { operation: "content.draft.demo_guide_deleted", type: "demo-guide-deletion", label: "Guide deleted" },
  { operation: "content.draft.demo_guide_delete_undone", type: "demo-guide-deletion", label: "Guide deletion undone" },
  { operation: "content.draft.demo_guide_delete_redone", type: "demo-guide-deletion", label: "Guide deletion redone" },
  { operation: "content.draft.demo_guide_destination_changed", type: "demo-guide-destination", label: "Guide destination changed" },
  { operation: "content.draft.demo_guide_destination_undone", type: "demo-guide-destination", label: "Guide destination change undone" },
  { operation: "content.draft.demo_guide_destination_redone", type: "demo-guide-destination", label: "Guide destination change redone" },
];
// Shared positive fields and fixed phrases let the SQL search match visible summaries
// without indexing raw private labels, bodies, target URLs or receipt metadata.
export const DEMO_HISTORY_EDIT_FIELDS = [
  { key: "title", kind: "boolean", singular: "Title edited", plural: "Title edited" },
  { key: "summary", kind: "boolean", singular: "Summary edited", plural: "Summary edited" },
  { key: "chapterLabels", kind: "count", singular: "Chapter text edited", plural: "Chapter texts edited" },
  { key: "screenLabels", kind: "count", singular: "Screen text edited", plural: "Screen texts edited" },
  { key: "guideLabels", kind: "count", singular: "Guide text edited", plural: "Guide texts edited" },
  { key: "guidePositions", kind: "count", singular: "Guide position edited", plural: "Guide positions edited" },
  { key: "guideAppearances", kind: "count", singular: "Guide appearance edited", plural: "Guide appearances edited" },
  { key: "bodies", kind: "count", singular: "Guide body edited", plural: "Guide bodies edited" },
  { key: "ctaLabels", kind: "count", singular: "CTA text edited", plural: "CTA texts edited" },
  { key: "textNoteLabels", kind: "count", singular: "Text note Name edited", plural: "Text note Names edited" },
  { key: "textNoteBodies", kind: "count", singular: "Text note body edited", plural: "Text note bodies edited" },
] as const;
export const DEMO_HISTORY_CAPTURE_SUMMARY = "Created from captured Screens.";
export const DEMO_HISTORY_BLANK_SUMMARY = "Created a blank Demo.";
export const DEMO_HISTORY_DUPLICATE_SUMMARY = "Created by duplicating a saved Demo.";
export const DEMO_HISTORY_RESTORE_SUMMARY = "Working Draft restored from saved history.";
export const DEMO_HISTORY_OTHER_LABEL = "Saved Demo change";
export const DEMO_HISTORY_OTHER_SUMMARY = "Saved a Demo change.";
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
export function demoHistoryOperationInfo(operation: string, summary: unknown): {
  type: DemoHistoryType;
  label: string;
  summary: string;
} {
  const info = DEMO_HISTORY_OPERATIONS.find(item => item.operation === operation);
  if (!info) return { type: "other", label: DEMO_HISTORY_OTHER_LABEL, summary: DEMO_HISTORY_OTHER_SUMMARY };
  const data = record(summary);
  if (info.type === "restoration") {
    const revision = data.sourceRevision;
    return { type: info.type, label: info.label, summary:
      typeof revision === "number" && Number.isSafeInteger(revision) && revision > 0
        ? `Working Draft restored from saved revision ${revision}.`
        : DEMO_HISTORY_RESTORE_SUMMARY };
  }
  if (info.type === "creation")
    return { type: info.type, label: info.label, summary: data.source === "capture" ? DEMO_HISTORY_CAPTURE_SUMMARY : data.source === "duplicate" ? DEMO_HISTORY_DUPLICATE_SUMMARY : data.source === "mcp" ? MCP_HISTORY_CREATION_SUMMARY : DEMO_HISTORY_BLANK_SUMMARY };
  const parts: string[] = [];
  if (info.type === "editing") {
    const changes = record(data.changes);
    for (const field of DEMO_HISTORY_EDIT_FIELDS) {
      const value = changes[field.key];
      if (field.kind === "boolean") {
        if (value === true) parts.push(field.singular);
      } else if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
        parts.push(value === 1 ? field.singular : `${value} ${field.plural}`);
      }
    }
  }
  return { type: info.type, label: info.label, summary: parts.length ? `${parts.join("; ")}.` : `${info.label}.` };
}
