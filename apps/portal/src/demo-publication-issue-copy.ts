import type { DemoDraft, DemoPublicationReviewIssue } from '@ossie/shared';

export const demoFinishNavigationGuidance = "Viewers can’t reach the end of this Demo. Check the route from the first screen, and make sure a Guide or button leads to Finish.";
export const demoNavigationRepairGuidance = "You can keep editing. Fix these issues before publishing.";

function navigationOwner(draft: DemoDraft, issue: DemoPublicationReviewIssue): 'Guide' | 'CTA' {
  const location = issue.location;
  if (!('chapterId' in location) || !('screenId' in location) || !('overlayId' in location)) return 'Guide';
  const overlay = draft.chapters.find(chapter => chapter.id === location.chapterId)?.screens
    .find(screen => screen.id === location.screenId)?.overlays.find(overlay => overlay.id === location.overlayId);
  return overlay?.type === 'cta' ? 'CTA' : 'Guide';
}

export function demoPublicationIssueCopy(draft: DemoDraft, issue: DemoPublicationReviewIssue) {
  const owner = navigationOwner(draft, issue);
  const label = owner === "CTA" ? "button" : "Guide";
  switch (issue.code) {
    case "title-required": return { text: "Add a Demo title.", action: "Edit Demo title" };
    case "screen-alt-required": return { text: "Add alternative text for this Screen’s image.", action: "Edit image alternative" };
    case "cta-title-required": return { text: "Add a label to this button.", action: "Review button text" };
    case "cta-accessible-text-required": return { text: "Add a screen-reader label to this button.", action: "Review screen-reader label" };
    case "highlight-title-required": return { text: "Add this Highlight’s accessible name.", action: "Review Highlight name" };
    case "text-title-required": return { text: "Add this Text note’s name.", action: "Review Text note name" };
    case "guide-outside-crop": return { text: "This Guide’s target is outside the Screen crop. Move the target inside the crop before publishing.", action: "Fix Guide position" };
    case "guide-title-required": return { text: "Add this Guide’s title.", action: "Edit Guide title" };
    case "guide-accessible-text-required": return { text: "Add this Guide’s accessible label.", action: "Edit Guide label" };
    case "missing-start": return { text: "The Demo has no starting screen. Add a screen to the first chapter.", action: "Review first Chapter" };
    case "terminal-next": return { text: `This ${label}’s next screen is missing. Choose another screen or Finish.`, action: `Fix ${owner} destination` };
    case "missing-screen": return { text: `This ${label}’s linked screen was deleted. Choose another screen.`, action: `Fix ${owner} destination` };
    case "missing-chapter": return { text: `This ${label}’s linked chapter was deleted. Choose another chapter.`, action: `Fix ${owner} destination` };
    case "empty-chapter": return { text: `This ${label}’s linked chapter is empty. Add a screen there or choose another chapter.`, action: `Fix ${owner} destination` };
    case "no-reachable-finish": return { text: demoFinishNavigationGuidance, action: "Review Finish navigation" };
    case "media-unavailable": return issue.location.field === "cover" ? { text: "The Demo cover image is unavailable. Repair the image, then review again.", action: "Fix Demo cover" } : { text: "This Screen’s original image is unavailable. Repair the image, then review again.", action: "Fix Screen image" };
    case "image-dimensions-mismatch": return { text: "This Screen’s dimensions do not match its original image.", action: "Review Screen image" };
    case "presentation-unavailable": return { text: "This Screen’s crop cannot be displayed safely. Review its crop bounds before Publish.", action: "Review Screen crop" };
  }
}
