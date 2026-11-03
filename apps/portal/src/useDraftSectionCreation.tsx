import { useEffect, useRef, useState } from "react";
import type { DocumentDraft, DocumentSectionPlacement } from "@ossie/shared";
import { DocumentSectionCreateDialog, type DocumentSectionCreationDraft } from "./DocumentSectionCreateDialog";
import { createRetainedCreationState } from "./useRetainedCreationState";
import type { StructureView } from "./draft-structure-controller";

/** Keeps Section insertion review and confirmed title focus outside the editor layout. */
export function useDraftSectionCreation({ inline = false, draft, activeId, state, stale, create, check, review, onSelect, onNotice }: {
  inline?: boolean;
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
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState("");
  const inFlight = useRef(false);
  const created = useRef<string | null>(null);
  const retained = useRef(createRetainedCreationState<DocumentSectionCreationDraft>());
  useEffect(() => {
    const id = created.current;
    if (!id || target || stale || activeId !== id) return;
    const title = document.getElementById(`draft-label-section-${id}-title`);
    if (!(title instanceof HTMLInputElement)) return;
    title.focus(); created.current = null;
  }, [target, activeId, stale, draft]);
  async function submit(title: string, placement: DocumentSectionPlacement) {
    if (inFlight.current) throw new Error("The insertion is already in progress.");
    inFlight.current = true;
    setSubmitting(true);
    setInlineError("");
    try {
      const id = await create(title, placement);
      created.current = id;
      onSelect(id);
      onNotice(`Section “${title}” added. Select its title or add Text to begin.`);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }
  return {
    isOpen: target !== null,
    afterSectionId: target?.afterSectionId ?? null,
    open(afterSectionId: string | null) {
      if (target || inFlight.current || stale || state.pending || state.unknown || !draft) return;
      onNotice(""); created.current = null;
      retained.current = createRetainedCreationState<DocumentSectionCreationDraft>();
      const snapshot = draft.sections.map(section => ({ id: section.id, title: section.title }));
      const position = afterSectionId === null ? snapshot.length : snapshot.findIndex(section => section.id === afterSectionId) + 1;
      if (inline) retained.current.value = { snapshot, title: "Untitled Section", error: "", fieldError: "" };
      setTarget({ afterSectionId });
      if (inline && (afterSectionId === null || position > 0)) {
        const placement = { previousSectionId: snapshot[position - 1]?.id ?? null, nextSectionId: snapshot[position]?.id ?? null };
        void submit("Untitled Section", placement).then(() => {
          review(); retained.current.value = null; setTarget(null);
        }).catch(reason => setInlineError(reason instanceof Error ? reason.message : "The Section could not be added."));
      }
    },
    dialog: target && draft && !stale ? inline && submitting && !state.unknown
      ? <p className="document-inline-creation" role="status">Adding Section…</p>
      : <DocumentSectionCreateDialog inline={inline} retained={inline ? retained.current : undefined} externalError={inlineError} draft={draft} afterSectionId={target.afterSectionId}
      state={{ ...state, pending: state.pending || (submitting && !state.unknown) }}
      onCreate={submit} onCheck={() => void check()} onReview={() => { setInlineError(""); review(); }}
      onClose={() => { review(); setInlineError(""); retained.current.value = null; setTarget(null); }} /> : null,
  };
}
