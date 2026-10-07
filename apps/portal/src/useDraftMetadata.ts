import { useEffect, useRef, useState } from "react";
import { validateDocumentMetadata, type DocumentMetadata } from "@ossie/shared";
import type { DraftMetadataReview } from "./draft-metadata-actions";

type Actions = {
  getMetadata: () => DraftMetadataReview | null;
  editMetadata: (review: DraftMetadataReview, value: DocumentMetadata) => boolean;
};
export type DraftMetadataProposal = {
  review: DraftMetadataReview; locale: string; tagsText: string;
  errors: { locale?: string; tagsText?: string }; notice: string;
};
export function sameMetadataReview(a: DraftMetadataReview, b: DraftMetadataReview) {
  return a.contentId === b.contentId && a.generation === b.generation &&
    JSON.stringify(a.value) === JSON.stringify(b.value) && JSON.stringify(a.identity) === JSON.stringify(b.identity);
}
function values(locale: string, tagsText: string): DocumentMetadata {
  // Only line endings are normalized. Blank lines and surrounding spaces remain
  // literal invalid proposals instead of silently changing the user's tags.
  return { locale, tags: tagsText === "" ? [] : tagsText.replace(/\r\n/g, "\n").split("\n") };
}
function errorsFor(locale: string, tagsText: string): DraftMetadataProposal["errors"] {
  const errors: DraftMetadataProposal["errors"] = {};
  try { validateDocumentMetadata({ locale, tags: [] }); }
  catch { errors.locale = "Enter a canonical language tag, such as en or hi-IN (maximum 80 characters)."; }
  try { validateDocumentMetadata({ locale: "en", tags: values(locale, tagsText).tags }); }
  catch { errors.tagsText = "Use at most 20 distinct tags, one per line, with 1–80 characters each. Remove blank lines, surrounding spaces and control characters."; }
  return errors;
}

/** Local metadata proposals survive outline and generation changes; typing sends nothing. */
export function useDraftMetadata(actions: Actions) {
  const [stored, setStored] = useState<DraftMetadataProposal | null>(null);
  const current = useRef(stored), live = useRef(true);
  const saved = actions.getMetadata();
  // A different Content must never inherit another Content's local proposal.
  const retired = !!stored && !!saved && stored.review.contentId !== saved.contentId;
  if (retired) current.current = null;
  useEffect(() => { if (retired) setStored(null); }, [retired]);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  function write(next: DraftMetadataProposal | null) {
    if (!live.current) return;
    current.current = next; setStored(next);
  }
  return {
    proposal: retired ? null : stored,
    pending: !retired && !!stored,
    hasProposals: () => !!current.current,
    discard: () => write(null),
    change(field: "locale" | "tagsText", raw: string) {
      const fresh = actions.getMetadata();
      if (!live.current || !fresh) return;
      const prior = current.current?.review.contentId === fresh.contentId ? current.current : null;
      const review = prior?.review ?? fresh;
      const locale = field === "locale" ? raw : prior?.locale ?? fresh.value.locale;
      const tagsText = field === "tagsText" ? raw : prior?.tagsText ?? fresh.value.tags.join("\n");
      if (locale === fresh.value.locale && tagsText === fresh.value.tags.join("\n") && sameMetadataReview(review, fresh)) { write(null); return; }
      write({ review, locale, tagsText, errors: {}, notice: "" });
    },
    reviewCurrent() {
      const fresh = actions.getMetadata(), proposal = current.current;
      if (!live.current || !fresh || !proposal || proposal.review.contentId !== fresh.contentId || proposal.review.generation !== fresh.generation) return;
      write({ ...proposal, review: fresh, notice: "Current metadata reviewed. Apply your proposal to replace these current values." });
    },
    apply(): boolean {
      const proposal = current.current, fresh = actions.getMetadata();
      if (!live.current || !proposal || !fresh) return false;
      const errors = errorsFor(proposal.locale, proposal.tagsText);
      if (Object.keys(errors).length) { write({ ...proposal, errors, notice: "" }); return false; }
      if (!sameMetadataReview(proposal.review, fresh)) {
        write({ ...proposal, errors: {}, notice: "Metadata changed. Review the current values before applying your proposal." }); return false;
      }
      try {
        const next = validateDocumentMetadata(values(proposal.locale, proposal.tagsText));
        if (!actions.editMetadata(proposal.review, next)) {
          write({ ...proposal, errors: {}, notice: "Wait until the Draft is connected and saved, then apply metadata." }); return false;
        }
        write(null); return true;
      } catch (reason) {
        write({ ...proposal, errors: {}, notice: reason instanceof Error && reason.name !== "DraftValidationError" ? reason.message :
          "This change exceeds the Draft's supported limits. Shorten the tags or Undo recent edits." });
        return false;
      }
    },
  };
}
