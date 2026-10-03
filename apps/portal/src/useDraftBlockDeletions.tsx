import { useDraftStepDeletion } from "./useDraftStepDeletion";
import type { DocumentDraft } from "@ossie/shared";
import type { useDraftCollaboration } from "./useDraftCollaboration";
import { useDraftTextDeletion } from "./useDraftTextDeletion";
import { useDraftCalloutDeletion } from "./useDraftCalloutDeletion";
import { useDraftHeaderDeletion } from "./useDraftHeaderDeletion";
import { useDraftGifDeletion } from "./useDraftGifDeletion";
import { useDraftDividerDeletion } from "./useDraftDividerDeletion";

/** Connect selected-block deletion workflows to one editor selection and notice channel. */
export function useDraftBlockDeletions({ draft, activeId, projectId, collaboration, onSelect, onNotice }: {
  draft: DocumentDraft | null;
  activeId: string | undefined;
  projectId: string;
  collaboration: ReturnType<typeof useDraftCollaboration>;
  onSelect: (id: string) => void;
  onNotice: (message: string) => void;
}) {
  const textDeletion = useDraftTextDeletion({
    draft, activeId, state: collaboration.text, stale: collaboration.stale,
    prepare: collaboration.reviewTextDeletion, remove: collaboration.deleteText,
    check: collaboration.checkText, review: collaboration.dismissTextError, onSelect, onNotice,
  });
  const calloutDeletion = useDraftCalloutDeletion({
    draft, activeId, state: collaboration.callout, stale: collaboration.stale,
    prepare: collaboration.reviewCalloutDeletion, remove: collaboration.deleteCallout,
    check: collaboration.checkCallout, review: collaboration.reviewCallout, onSelect, onNotice,
  });
  const headerDeletion = useDraftHeaderDeletion({
    draft, activeId, state: collaboration.header, stale: collaboration.stale,
    prepare: collaboration.reviewHeaderDeletion, remove: collaboration.deleteHeader,
    check: collaboration.checkHeader, review: collaboration.reviewHeader, onSelect, onNotice,
  });
  const gifDeletion = useDraftGifDeletion({
    draft, activeId, state: collaboration.gif, stale: collaboration.stale, projectId,
    prepare: collaboration.reviewGifDeletion, remove: collaboration.deleteGif,
    check: collaboration.checkGif, review: collaboration.reviewGif, onSelect, onNotice,
  });
  const dividerDeletion = useDraftDividerDeletion({
    draft, activeId, state: collaboration.divider, stale: collaboration.stale,
    prepare: collaboration.reviewDividerDeletion, remove: collaboration.deleteDivider,
    check: collaboration.checkDivider, review: collaboration.reviewDivider, onSelect, onNotice,
  });
  const stepDeletion = useDraftStepDeletion({
    draft, activeId, projectId, state: collaboration.step, stale: collaboration.stale,
    prepare: collaboration.reviewStepDeletion, remove: collaboration.deleteStep,
    check: collaboration.checkStep, review: collaboration.reviewStep, onSelect, onNotice,
  });
  return { stepDeletion, textDeletion, calloutDeletion, headerDeletion, gifDeletion, dividerDeletion };
}
