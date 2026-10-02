import { useEffect, useRef, useState } from "react";
import type { DocumentBlockPlacement, DocumentDraft, DocumentGifInput } from "@ossie/shared";
import { DocumentGifCreateDialog } from "./DocumentGifCreateDialog";
import type { StructureView } from "./draft-structure-controller";

/** Owns the creation dialog and its confirmed, mounted-inspector focus handoff. */
export function useDraftGifCreation({ draft, activeId, state, stale, create, check, review, onSelect, onNotice, projectId, onFailure, onLibrary }: {
  draft: DocumentDraft | null;
  projectId: string;
  onFailure: (reason: unknown) => Promise<boolean>;
  onLibrary: () => void;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  create: (gif: DocumentGifInput, placement: DocumentBlockPlacement) => Promise<string>;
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
    const heading = document.getElementById(`draft-gif-${id}-heading`);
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
    dialog: placement && draft && !stale ? <DocumentGifCreateDialog
      projectId={projectId} onFailure={onFailure} onLibrary={onLibrary}
      draft={draft} placement={placement} state={state}
      onCreate={async (gif, anchor) => {
        const id = await create(gif, anchor);
        created.current = id;
        onSelect(id);
        onNotice("GIF added at the reviewed position.");
      }}
      onCheck={() => void check()}
      onReview={review}
      onClose={() => { review(); setPlacement(null); }}
    /> : null,
  };
}
