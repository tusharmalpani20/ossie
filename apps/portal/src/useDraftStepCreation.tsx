import { useEffect, useRef, useState } from "react";
import type { DocumentBlockPlacement, DocumentDraft } from "@ossie/shared";
import { DocumentStepCreateDialog, type DocumentStepCreationDraft } from "./DocumentStepCreateDialog";
import { createRetainedCreationState } from "./useRetainedCreationState";
import type { StructureView } from "./draft-structure-controller";

/** Owns the creation dialog and its confirmed, mounted-title focus handoff. */
export function useDraftStepCreation({ inline = false, draft, activeId, state, stale, create, check, review, onSelect, onNotice }: {
  inline?: boolean;
  draft: DocumentDraft | null;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  create: (title: string, placement: DocumentBlockPlacement) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onNotice: (notice: string) => void;
}) {
  const [placement, setPlacement] = useState<DocumentBlockPlacement | null>(null);
  const created = useRef<string | null>(null);
  const retained = useRef(createRetainedCreationState<DocumentStepCreationDraft>());
  useEffect(() => {
    const id = created.current;
    if (!id || placement || stale || activeId !== id) return;
    const title = document.getElementById(`draft-label-step-${id}-title`);
    if (!title) return;
    title.focus();
    created.current = null;
  }, [draft, activeId, placement, stale]);
  return {
    isOpen: placement !== null,
    placement,
    open(anchor: DocumentBlockPlacement) {
      if (placement || stale || state.pending || state.unknown) return;
      review();
      retained.current = createRetainedCreationState<DocumentStepCreationDraft>();
      setPlacement({ ...anchor });
    },
    dialog: placement && draft && !stale ? <DocumentStepCreateDialog
      inline={inline} retained={inline ? retained.current : undefined} draft={draft} placement={placement} state={state}
      onCreate={async (title, anchor) => {
        const id = await create(title, anchor);
        created.current = id;
        onSelect(id);
        onNotice(`Step “${title}” added. Its number follows the current Document order.`);
      }}
      onCheck={() => void check()}
      onReview={review}
      onClose={() => { review(); retained.current.value = null; setPlacement(null); }}
    /> : null,
  };
}
