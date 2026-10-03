import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentBlockPlacement, DocumentText } from "@ossie/shared";
import { DocumentTextDeleteDialog, type TextDeletionReview } from "./DocumentTextDeleteDialog";
import type { StructureView } from "./draft-structure-controller";

/** Retains the reviewed target and hands focus to a surviving item after confirmation. */
export function useDraftTextDeletion({ draft, activeId, state, stale, prepare, remove, check, review, onSelect, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  prepare: (id: string) => Promise<{ draft: DocumentDraft; revision: number; placement: DocumentBlockPlacement }>;
  remove: (id: string, placement: DocumentBlockPlacement, revision: number, body: DocumentText["body"]) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onNotice: (message: string) => void;
}) {
  const [target, setTarget] = useState<TextDeletionReview | null>(null);
  const [preparing, setPreparing] = useState(false);
  const sequence = useRef(0), trigger = useRef<HTMLElement | null>(null);
  const removed = useRef<TextDeletionReview | null>(null), focus = useRef<string | null>(null);
  useEffect(() => () => { sequence.current++; }, []);
  useEffect(() => {
    const deleted = removed.current;
    if (!draft || stale || target) return;
    if (deleted) {
      if (draft.sections.some(section => section.blocks.some(block => block.id === deleted.blockId))) return;
      const section = draft.sections.find(section => section.id === deleted.placement.sectionId);
      const adjacent = [deleted.placement.nextBlockId, deleted.placement.previousBlockId]
        .find(id => id && section?.blocks.some(block => block.id === id));
      focus.current = adjacent || section?.id || "draft";
      removed.current = null;
      onSelect(focus.current);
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
      const current = await prepare(id);
      const block = current.draft.sections.flatMap(section => section.blocks).find(block => block.id === id);
      if (block?.type !== "text") throw new Error("This Text is no longer available.");
      if (attempt === sequence.current) setTarget({ blockId: id, block, ...current });
    } finally { if (attempt === sequence.current) setPreparing(false); }
  }
  return {
    isOpen: target !== null,
    preparing,
    async open(id: string) {
      if (target || preparing || stale || state.pending || state.unknown) return;
      trigger.current = document.activeElement as HTMLElement | null;
      onNotice("");
      review();
      try { await load(id); }
      catch (reason) { onNotice(reason instanceof Error ? reason.message : "The Text could not be reviewed."); }
    },
    dialog: target && draft && !stale ? <DocumentTextDeleteDialog draft={draft} reviewed={target} state={state} trigger={trigger.current}
      onDelete={async proposal => {
        await remove(proposal.blockId, proposal.placement, proposal.revision, proposal.block.body);
        removed.current = proposal;
        onNotice("Text deleted. Your Undo can restore it.");
      }}
      onRefresh={() => load(target.blockId)} onCheck={() => void check()}
      // The dialog guards user dismissal; confirmed async work may hold older view props.
      onClose={() => { review(); setTarget(null); }} /> : null,
  };
}
