import type { Draft } from "@ossie/shared";
import type { HistoryDirection } from "./draft-session-history";
import type { SessionHistoryEntry } from "./draft-session-history-types";

/** Call only with the entry returned by a completed semantic history operation.
 * Native edits are not acknowledged saves, and a peer may already have changed
 * a restored target again, so neither alone establishes restoration success. */
export function confirmedDeletionFeedback(entry: SessionHistoryEntry | undefined, direction: HistoryDirection, draft: Draft): string | undefined {
  if (!entry) return;
  let target: { id: string; name: string; action: string; kind: Draft["kind"] } | undefined;
  switch (entry.type) {
    case "step": target = { id: entry.step.stepId, name: "Step", action: entry.step.action, kind: "document" }; break;
    case "text": target = { id: entry.text.blockId, name: "Text", action: entry.text.action, kind: "document" }; break;
    case "header": target = { id: entry.header.headerId, name: "Header", action: entry.header.action, kind: "document" }; break;
    case "divider": target = { id: entry.divider.dividerId, name: "Divider", action: entry.divider.action, kind: "document" }; break;
    case "gif": target = { id: entry.gif.gifId, name: "GIF", action: entry.gif.action, kind: "document" }; break;
    case "callout": target = { id: entry.callout.blockId, name: entry.callout.calloutType === "tip" ? "Tip" : "Alert", action: entry.callout.action, kind: "document" }; break;
    case "sectionLifecycle": target = { id: entry.section.sectionId, name: "Section", action: entry.section.action, kind: "document" }; break;
    case "demoChapter": target = { id: entry.chapter.chapterId, name: "Chapter", action: entry.chapter.action, kind: "demo" }; break;
    case "demoScreen": target = { id: entry.screen.screenId, name: "Screen", action: entry.screen.action, kind: "demo" }; break;
    case "demoGuide": target = { id: entry.guide.guideId, name: "Guide", action: entry.guide.action, kind: "demo" }; break;
    case "demoCta": target = { id: entry.cta.ctaId, name: "CTA", action: entry.cta.action, kind: "demo" }; break;
    case "demoHighlight": target = { id: entry.highlight.highlightId, name: "Highlight", action: entry.highlight.action, kind: "demo" }; break;
    case "demoTextNote": target = { id: entry.note.noteId, name: "Text note", action: entry.note.action, kind: "demo" }; break;
  }
  if (!target || target.action !== "delete" || draft.kind !== target.kind) return;
  const visible = draft.kind === "document"
    ? draft.sections.some(section => section.id === target.id || section.blocks.some(block => block.id === target.id))
    : draft.chapters.some(chapter => chapter.id === target.id || chapter.screens.some(screen => screen.id === target.id || screen.overlays.some(overlay => overlay.id === target.id)));
  if (visible !== (direction === "undo")) return;
  return direction === "undo" ? `${target.name} restored.` : `${target.name} deleted. Your Undo can restore it.`;
}
