import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentBlockPlacement } from "@ossie/shared";
import { DocumentCalloutCreateDialog } from "./DocumentCalloutCreateDialog";
import type { StructureView } from "./draft-structure-controller";

/** Confirmed creation selects the retained body; its editor owns mounted focus. */
export function useDraftCalloutCreation({ draft, activeId, state, stale, create, check, review, onSelect, onFocus, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  state: StructureView;
  stale: boolean;
  create: (type: "tip" | "alert", placement: DocumentBlockPlacement) => Promise<string>;
  check: () => Promise<void> | undefined;
  review: () => void;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
  onNotice: (notice: string) => void;
}) {
  const [candidate, setCandidate] = useState<{ type: "tip" | "alert"; placement: DocumentBlockPlacement } | null>(null);
  const created = useRef<string | null>(null);
  useEffect(() => {
    const id = created.current;
    if (!id || candidate || stale || activeId !== id) return;
    onFocus(id);
    created.current = null;
  }, [candidate, activeId, stale, draft]);
  return {
    isOpen: candidate !== null,
    open(type: "tip" | "alert", placement: DocumentBlockPlacement) {
      if (candidate || stale || state.pending || state.unknown) return;
      review(); setCandidate({ type, placement: { ...placement } });
    },
    dialog: candidate && draft && !stale ? <DocumentCalloutCreateDialog
      draft={draft} type={candidate.type} placement={candidate.placement} state={state}
      onCreate={async anchor => {
        const id = await create(candidate.type, anchor);
        created.current = id;
        onSelect(id); onNotice(`${candidate.type === "tip" ? "Tip" : "Alert"} added.`);
      }} onCheck={() => void check()} onReview={review}
      onClose={() => { review(); setCandidate(null); }} /> : null,
  };
}
