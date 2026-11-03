import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentBlockPlacement } from "@ossie/shared";
import { DocumentCalloutCreateDialog, initialCalloutCreationDraft, type DocumentCalloutCreationDraft } from "./DocumentCalloutCreateDialog";
import { createRetainedCreationState } from "./useRetainedCreationState";
import type { StructureView } from "./draft-structure-controller";

/** Confirmed creation selects the retained body; its editor owns mounted focus. */
export function useDraftCalloutCreation({ inline = false, draft, activeId, state, stale, create, check, review, onSelect, onFocus, onNotice }: {
  inline?: boolean;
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
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState("");
  const inFlight = useRef(false);
  const created = useRef<string | null>(null);
  const retained = useRef(createRetainedCreationState<DocumentCalloutCreationDraft>());
  useEffect(() => {
    const id = created.current;
    if (!id || candidate || stale || activeId !== id) return;
    onFocus(id);
    created.current = null;
  }, [candidate, activeId, stale, draft]);
  async function submit(type: "tip" | "alert", anchor: DocumentBlockPlacement) {
    if (inFlight.current) throw new Error("The insertion is already in progress.");
    inFlight.current = true;
    setSubmitting(true);
    setInlineError("");
    try {
      const id = await create(type, anchor);
      created.current = id;
      onSelect(id);
      onNotice(`${type === "tip" ? "Tip" : "Alert"} added.`);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }
  return {
    isOpen: candidate !== null,
    placement: candidate?.placement ?? null,
    open(type: "tip" | "alert", placement: DocumentBlockPlacement) {
      if (candidate || inFlight.current || stale || state.pending || state.unknown) return;
      review();
      retained.current = createRetainedCreationState<DocumentCalloutCreationDraft>();
      const next = { type, placement: { ...placement } };
      if (inline && draft) retained.current.value = initialCalloutCreationDraft(draft, next.placement);
      setCandidate(next);
      if (inline) void submit(next.type, next.placement).then(() => {
        review();
        retained.current.value = null;
        setCandidate(null);
      }).catch(reason => setInlineError(reason instanceof Error ? reason.message : `The ${type === "tip" ? "Tip" : "Alert"} could not be added.`));
    },
    dialog: candidate && draft && !stale ? inline && submitting && !state.unknown
      ? <p className="document-inline-creation" role="status">Adding {candidate.type === "tip" ? "Tip" : "Alert"}…</p>
      : <DocumentCalloutCreateDialog
      inline={inline} retained={inline ? retained.current : undefined} externalError={inlineError} draft={draft} type={candidate.type} placement={candidate.placement}
      state={{ ...state, pending: state.pending || (submitting && !state.unknown) }}
      onCreate={anchor => submit(candidate.type, anchor)}
      onCheck={() => void check()} onReview={() => { setInlineError(""); review(); }}
      onClose={() => { review(); setInlineError(""); retained.current.value = null; setCandidate(null); }} /> : null,
  };
}
