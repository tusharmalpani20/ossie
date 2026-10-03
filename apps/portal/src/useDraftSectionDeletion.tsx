import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentSectionPlacement, DocumentSection } from "@ossie/shared";
import { DocumentSectionDeleteDialog, type SectionDeletionReview } from "./DocumentSectionDeleteDialog";
import type { StructureView } from "./draft-structure-controller";

/** Retains the whole reviewed unit and focuses a surviving Section after confirmation. */
export function useDraftSectionDeletion({ draft, activeId, projectId, state, stale, prepare, remove, check, review, onSelect, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  projectId: string;
  state: StructureView;
  stale: boolean;
  prepare: (id: string) => Promise<{ draft: DocumentDraft; revision: number; placement: DocumentSectionPlacement }>;
  remove: (id: string, placement: DocumentSectionPlacement, revision: number, section: DocumentSection) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onNotice: (message: string) => void;
}) {
  const [target, setTarget] = useState<SectionDeletionReview | null>(null);
  const [preparing, setPreparing] = useState(false);
  const sequence = useRef(0), trigger = useRef<HTMLElement | null>(null);
  const removed = useRef<SectionDeletionReview | null>(null), focus = useRef<string | null>(null);
  useEffect(() => () => { sequence.current++; }, []);
  useEffect(() => {
    const deleted = removed.current;
    if (!draft || stale || target) return;
    if (deleted) {
      if (draft.sections.some(section => section.id === deleted.sectionId)) return;
      focus.current = [deleted.placement.nextSectionId, deleted.placement.previousSectionId]
        .find(id => id && draft.sections.some(section => section.id === id)) || "draft";
      removed.current = null; onSelect(focus.current);
    }
    if (focus.current && activeId === focus.current) {
      const heading = document.getElementById("draft-selected-heading");
      if (heading) { heading.focus(); focus.current = null; }
    }
  }, [draft, target, stale, activeId]);
  async function load(id: string) {
    const attempt = ++sequence.current;
    setPreparing(true);
    try {
      const current = await prepare(id), section = current.draft.sections.find(section => section.id === id);
      if (!section) throw new Error("This Section is no longer available.");
      if (current.draft.sections.length < 2) throw new Error("At least one Section must remain. Add another Section before deleting this one.");
      if (attempt === sequence.current) setTarget({ sectionId: id, section, ...current });
    } finally { if (attempt === sequence.current) setPreparing(false); }
  }
  return {
    isOpen: target !== null,
    preparing,
    async open(id: string) {
      if (target || preparing || stale || state.pending || state.unknown) return;
      trigger.current = document.activeElement as HTMLElement | null;
      onNotice(""); review();
      try { await load(id); }
      catch (reason) { onNotice(reason instanceof Error ? reason.message : "The Section could not be reviewed."); }
    },
    dialog: target && draft && !stale ? <DocumentSectionDeleteDialog projectId={projectId} draft={draft} reviewed={target} state={state} trigger={trigger.current}
      onDelete={async proposal => {
        await remove(proposal.sectionId, proposal.placement, proposal.revision, proposal.section);
        removed.current = proposal; onNotice("Section and its contained blocks deleted. Your Undo can restore them.");
      }} onRefresh={() => load(target.sectionId)} onCheck={() => void check()}
      // The dialog guards dismissal; confirmed async work may hold older view props.
      onClose={() => { review(); setTarget(null); }} /> : null,
  };
}
