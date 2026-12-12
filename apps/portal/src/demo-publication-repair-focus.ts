import type { DemoPublicationReviewIssue } from '@ossie/shared';

/** Resolve after the selected details view mounts, never while it is hidden. */
export function demoPublicationRepairTarget(issue: DemoPublicationReviewIssue): HTMLElement | null {
  const location = issue.location;
  const overlayId = 'overlayId' in location ? location.overlayId : null;
  const screenId = 'screenId' in location ? location.screenId : null;
  if (location.field === 'cover') return document.querySelector<HTMLElement>('[data-cover-control]');
  if (location.field === 'title' || location.field === 'altText' || location.field === 'accessibleText') {
    const kind = overlayId ? 'guide' : screenId ? 'screen' : 'draft';
    return document.getElementById(`demo-label-${kind}-${overlayId ?? screenId ?? ''}-${location.field}`);
  }
  if (location.field === 'point' && overlayId) return document.getElementById('demo-guide-point-repair');
  if (location.field === 'image') {
    const direct = Array.from(document.querySelectorAll<HTMLButtonElement>('.demo-draft-editor button'))
      .find(button => (button.getAttribute('aria-label') || button.textContent?.trim()) === 'Replace screenshot' && !button.disabled && button.getClientRects().length);
    // Fresh Publish checks can reject an original while the stage still shows
    // its loaded image. Replacement then lives in the selected Screen menu.
    const menu = document.querySelector<HTMLButtonElement>('.demo-stage-actions [data-demo-screen-actions]');
    return direct ?? (menu && !menu.disabled ? menu : null);
  }
  // Journey-wide route issues select the start Screen rather than one overlay.
  if (location.field === 'destination' && !overlayId && screenId) return document.getElementById(`demo-label-screen-${screenId}-title`);
  if (location.field === 'destination' && overlayId) return document.querySelector<HTMLElement>('.demo-guide-destination-fields [role="combobox"], #demo-destination-url');
  return null;
}
