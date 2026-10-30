import type { DemoDraft } from './draft-types';
import { demoNavigation, type DemoNavigationIssue } from './demo-navigation';
import { documentCropProjection } from './document-display-geometry';

export type DemoPublicationReadinessIssue =
  | { code: 'title-required'; location: { field: 'title' } }
  | { code: 'guide-outside-crop'; location: { field: 'point'; chapterId: string; screenId: string; overlayId: string } }
  | { code: 'presentation-unavailable'; location: { field: 'crop'; chapterId: string; screenId: string } }
  | { code: 'screen-alt-required'; location: { field: 'altText'; chapterId: string; screenId: string } }
  | { code: 'guide-title-required' | 'guide-accessible-text-required' | 'cta-title-required' | 'cta-accessible-text-required' | 'highlight-title-required' | 'text-title-required'; location: { field: 'title' | 'accessibleText'; chapterId: string; screenId: string; overlayId: string } }
  | { code: DemoNavigationIssue['type']; location: { field: 'chapters' | 'destination'; chapterId: string; screenId: string | null; overlayId: string | null } };

export type DemoPublicationReadiness = {
  /** Content/navigation and bounded display readiness; originals need separate review. */
  ready: boolean;
  issues: DemoPublicationReadinessIssue[];
  counts: { chapterCount: number; screenCount: number; overlayCount: number; mediaCount: number };
  assetIds: string[];
};

/** Accepts the strict decoded visible Demo projection (at least one Chapter).
 * Retained hidden native units are absent. Excluded Guide points require repair;
 * rectangle clipping alone is permitted, but unsafe crop projection needs repair. */
export function demoPublicationReadiness(draft: DemoDraft): DemoPublicationReadiness {
  const issues: DemoPublicationReadinessIssue[] = [];
  const counts = { chapterCount: draft.chapters.length, screenCount: 0, overlayCount: 0, mediaCount: 0 };
  const assets = new Set<string>();
  if (draft.cover) assets.add(draft.cover.assetId);
  if (!draft.title.trim()) issues.push({ code: 'title-required', location: { field: 'title' } });
  for (const chapter of draft.chapters) {
    for (const screen of chapter.screens) {
      counts.screenCount++;
      if (!('cardKind' in screen)) {
        assets.add(screen.assetId);
        // Use the player's same arithmetic limit without rounding persisted geometry.
        if (screen.crop && !documentCropProjection(screen, screen.crop))
          issues.push({ code:'presentation-unavailable', location:{field:'crop',chapterId:chapter.id,screenId:screen.id} });
        if (!screen.altText.trim()) issues.push({ code: 'screen-alt-required', location: { field: 'altText', chapterId: chapter.id, screenId: screen.id } });
      }
      for (const overlay of screen.overlays) {
        counts.overlayCount++;
        const target = { chapterId: chapter.id, screenId: screen.id, overlayId: overlay.id };
        // Crop is presentation geometry. Preserve the source point and name its
        // exact repair location instead of moving it or concealing the Guide.
        if (overlay.type === 'guide' && !('cardKind' in screen) && screen.crop) {
          const { x, y, width, height } = screen.crop;
          if (overlay.point.x < x || overlay.point.x > x + width || overlay.point.y < y || overlay.point.y > y + height)
            issues.push({ code: 'guide-outside-crop', location: { field: 'point', ...target } });
        }
        if (overlay.type === 'text') {
          if (!overlay.title.trim()) issues.push({code:'text-title-required',location:{field:'title', ...target}});
          continue;
        }
        if (overlay.type === 'highlight') {
          if (!overlay.title.trim()) issues.push({ code:'highlight-title-required', location:{field:'title', ...target} });
          continue;
        }
        if (!overlay.title.trim()) issues.push({ code: overlay.type === 'cta' ? 'cta-title-required' : 'guide-title-required', location: { field: 'title', ...target } });
        if (!overlay.accessibleText.trim()) issues.push({ code: overlay.type === 'cta' ? 'cta-accessible-text-required' : 'guide-accessible-text-required', location: { field: 'accessibleText', ...target } });
      }
    }
  }
  const navigation = demoNavigation(draft);
  for (const { type, chapterId, screenId, overlayId } of navigation.issues) {
    // A Finish path can be reviewed once a start exists. The missing-start
    // blocker and every independent destination issue still prevent Publish.
    if (type === 'no-reachable-finish' && navigation.startScreenId === null) continue;
    issues.push({ code: type, location: { field: type === 'missing-start' ? 'chapters' : 'destination', chapterId, screenId, overlayId } });
  }
  const assetIds = [...assets].sort(); counts.mediaCount = assetIds.length;
  return { ready: issues.length === 0, issues, counts, assetIds };
}
