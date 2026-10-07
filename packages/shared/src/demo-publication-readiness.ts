import type { DemoDraft } from './draft-types';
import { demoNavigation, type DemoNavigationIssue } from './demo-navigation';

export type DemoPublicationReadinessIssue =
  | { code: 'title-required'; location: { field: 'title' } }
  | { code: 'screen-alt-required'; location: { field: 'altText'; chapterId: string; screenId: string } }
  | { code: 'guide-title-required' | 'guide-accessible-text-required' | 'cta-title-required' | 'cta-accessible-text-required' | 'highlight-title-required' | 'text-title-required'; location: { field: 'title' | 'accessibleText'; chapterId: string; screenId: string; overlayId: string } }
  | { code: DemoNavigationIssue['type']; location: { field: 'chapters' | 'destination'; chapterId: string; screenId: string | null; overlayId: string | null } };

export type DemoPublicationReadiness = {
  /** Content/navigation readiness only; originals and player capability need separate review. */
  ready: boolean;
  issues: DemoPublicationReadinessIssue[];
  counts: { chapterCount: number; screenCount: number; overlayCount: number; mediaCount: number };
  assetIds: string[];
};

/** Accepts the strict decoded visible Demo projection (at least one Chapter).
 * Retained hidden native units are absent. Crop is preserved by the caller and
 * deliberately neither interpreted nor certified as playable by this helper. */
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
        if (!screen.altText.trim()) issues.push({ code: 'screen-alt-required', location: { field: 'altText', chapterId: chapter.id, screenId: screen.id } });
      }
      for (const overlay of screen.overlays) {
        counts.overlayCount++;
        const target = { chapterId: chapter.id, screenId: screen.id, overlayId: overlay.id };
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
  for (const { type, chapterId, screenId, overlayId } of demoNavigation(draft).issues) {
    issues.push({ code: type, location: { field: type === 'missing-start' ? 'chapters' : 'destination', chapterId, screenId, overlayId } });
  }
  const assetIds = [...assets].sort(); counts.mediaCount = assetIds.length;
  return { ready: issues.length === 0, issues, counts, assetIds };
}
