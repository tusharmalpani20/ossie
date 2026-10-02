import { useEffect, useRef, useState } from "react";
import type { DocumentBlockPlacement, DocumentDraft } from "@ossie/shared";
import { DocumentDividerCreateDialog } from "./DocumentDividerCreateDialog";
import type { StructureView } from "./draft-structure-controller";

/** Owns the creation dialog and its confirmed, mounted-inspector focus handoff. */
export function useDraftDividerCreation({ draft, activeId, state, stale, create, check, review, onSelect, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  create: (placement: DocumentBlockPlacement) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onNotice: (notice: string) => void;
}) {
  const [placement, setPlacement] = useState<DocumentBlockPlacement | null>(null);
  const created = useRef<string | null>(null);
  useEffect(() => {
    const id = created.current;
    if (!id || placement || stale || activeId !== id) return;
    const heading = document.getElementById(`draft-divider-${id}-heading`);
    if (!heading) return;
    heading.focus();
    created.current = null;
  }, [draft, activeId, placement, stale]);
  return {
    isOpen: placement !== null,
    open(anchor: DocumentBlockPlacement) {
      if (placement || stale || state.pending || state.unknown) return;
      review();
      setPlacement({ ...anchor });
    },
    dialog: placement && draft && !stale ? <DocumentDividerCreateDialog
      draft={draft} placement={placement} state={state}
      onCreate={async (anchor) => {
        const id = await create(anchor);
        created.current = id;
        onSelect(id);
        onNotice("Divider added at the reviewed position.");
      }}
      onCheck={() => void check()}
      onReview={review}
      onClose={() => { review(); setPlacement(null); }}
    /> : null,
  };
}
