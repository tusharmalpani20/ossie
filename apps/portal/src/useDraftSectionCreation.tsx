import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentSectionPlacement } from "@ossie/shared";
import { DocumentSectionCreateDialog } from "./DocumentSectionCreateDialog";
import type { StructureView } from "./draft-structure-controller";

/** Keeps Section insertion review and confirmed title focus outside the editor layout. */
export function useDraftSectionCreation({ draft, activeId, state, stale, create, check, review, onSelect, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  create: (title: string, placement: DocumentSectionPlacement) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onNotice: (message: string) => void;
}) {
  const [target, setTarget] = useState<{ afterSectionId: string | null } | null>(null);
  const created = useRef<string | null>(null);
  useEffect(() => {
    const id = created.current;
    if (!id || target || stale || activeId !== id) return;
    const title = document.getElementById(`draft-label-section-${id}-title`);
    if (!(title instanceof HTMLInputElement)) return;
    title.focus(); created.current = null;
  }, [target, activeId, stale, draft]);
  return {
    isOpen: target !== null,
    open(afterSectionId: string | null) {
      onNotice(""); created.current = null; setTarget({ afterSectionId });
    },
    dialog: target && draft && !stale ? <DocumentSectionCreateDialog draft={draft} afterSectionId={target.afterSectionId} state={state}
      onCreate={async (title, placement) => {
        const id = await create(title, placement); created.current = id; onSelect(id);
        onNotice(`Section “${title}” added. Select its title or add Text to begin.`);
      }} onCheck={() => void check()} onReview={review}
      onClose={() => { review(); setTarget(null); }} /> : null,
  };
}
