import { useEffect, useRef, useState } from "react";
import { validateDraftSourceUrl } from "@ossie/shared";
import { STEP_SOURCE_URL_ERROR, type DraftStepSourceReview } from "./draft-step-source-actions";

export type DraftStepSourceProposal = { review: DraftStepSourceReview; value: string; error: string; invalid: boolean };
type Actions = {
  getStepSource: (id: string) => DraftStepSourceReview | null;
  editStepSource: (review: DraftStepSourceReview, value: string | null) => boolean;
};
export function sameStepSource(a: DraftStepSourceReview, b: DraftStepSourceReview) {
  return a.contentId === b.contentId && a.generation === b.generation && a.stepId === b.stepId &&
    a.value === b.value && a.identity.map.client === b.identity.map.client && a.identity.map.clock === b.identity.map.clock &&
    a.identity.source.client === b.identity.source.client && a.identity.source.clock === b.identity.source.clock;
}

/** Keep unapplied source text across outline switches; nothing is sent while typing. */
export function useDraftStepSource(actions: Actions) {
  const [proposals, setProposals] = useState<Record<string, DraftStepSourceProposal>>({});
  const current = useRef(proposals), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  function write(next: typeof proposals) {
    if (!live.current) return;
    current.current = next;
    setProposals(next);
  }
  function reset(id: string) {
    const next = { ...current.current }; delete next[id]; write(next);
  }
  return {
    proposals,
    pending: Object.keys(proposals).length > 0,
    hasProposals: () => Object.keys(current.current).length > 0,
    reset,
    discard: () => write({}),
    validate(id: string) {
      const proposal = current.current[id];
      if (!live.current || !proposal) return;
      let error = "";
      try { validateDraftSourceUrl(proposal.value === "" ? null : proposal.value); }
      catch { error = STEP_SOURCE_URL_ERROR; }
      // A syntax-only blur must not erase a failed Apply notice or move its button
      // between pointer-down and pointer-up when the user retries.
      write({ ...current.current, [id]: { ...proposal, error: error || (!proposal.invalid ? proposal.error : ""), invalid: !!error } });
    },
    change(id: string, value: string) {
      if (!live.current) return;
      const saved = actions.getStepSource(id);
      if (!saved) return;
      const prior = current.current[id], review = prior?.review ?? saved;
      if (value === (saved.value ?? "") && sameStepSource(review, saved)) { reset(id); return; }
      write({ ...current.current, [id]: { review, value, error: "", invalid: false } });
    },
    apply(id: string, clear = false): boolean {
      if (!live.current) return false;
      const proposal = current.current[id], saved = actions.getStepSource(id);
      if (!saved) return false;
      const review = proposal?.review ?? saved, value = clear ? "" : proposal?.value ?? saved.value ?? "";
      try {
        if (!actions.editStepSource(review, value === "" ? null : value)) {
          write({ ...current.current, [id]: { review, value, error: "Wait until the Draft is connected and saved, then apply this link.", invalid: false } });
          return false;
        }
        reset(id);
        return true;
      } catch (reason) {
        const error = reason instanceof Error && reason.name !== "DraftValidationError" ? reason.message :
          "This change exceeds the Draft's supported limits. Try a shorter link or Undo recent edits.";
        write({ ...current.current, [id]: { review, value, error, invalid: error === STEP_SOURCE_URL_ERROR } });
        return false;
      }
    },
  };
}
