import type { DemoGuideAppearance } from "@ossie/shared";
import type { DraftGuideAppearanceReview } from "./draft-guide-appearance-actions";
export type DemoGuideAppearanceProposal = {
  review: DraftGuideAppearanceReview;
  next: DemoGuideAppearance;
};
/** Pure transition shared by the inspector's local proposal state. */
export function editDemoGuideAppearanceProposal<K extends keyof DemoGuideAppearance>(
  proposal: DemoGuideAppearanceProposal | null,
  current: DraftGuideAppearanceReview | null,
  key: K,
  value: DemoGuideAppearance[K],
  connected: boolean,
  needsReview: boolean,
): { proposal: DemoGuideAppearanceProposal; needsReview: boolean } | null {
  const previousReview = proposal?.review ?? current;
  if (!previousReview) return null;
  const review = structuredClone(previousReview);
  // Only newly edited fields acquire the latest peer value and ownership.
  // Existing touched fields retain their original fence until explicit review.
  if (current && (!proposal || proposal.next[key] === previousReview.appearance[key])) {
    review.appearance[key] = current.appearance[key];
    review.items[key] = current.items[key] ? { ...current.items[key] } : null;
  }
  return {
    proposal: { review, next: { ...(proposal?.next ?? review.appearance), [key]: value } },
    needsReview: needsReview || !connected,
  };
}
