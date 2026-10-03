import { expect, test } from "bun:test";
import type { DraftGuideAppearanceReview } from "./draft-guide-appearance-actions";
import { editDemoGuideAppearanceProposal } from "./demo-guide-appearance-proposal";
function review(): DraftGuideAppearanceReview {
  return {
    guideId: "Guide", generation: 1, guideMapId: { client: 1, clock: 1 },
    appearance: { placement: "auto", pointerVisible: true },
    items: { placement: null, pointerVisible: null },
  };
}
test("Editing a previously untouched peer-updated field captures its current anchor without rebasing the touched field", () => {
  const original = review();
  const first = editDemoGuideAppearanceProposal(null, original, "placement", "left", true, false)!;
  const current = review();
  current.appearance.pointerVisible = false;
  current.items.pointerVisible = { client: 2, clock: 4 };
  // The original placement proposal is now stale and must retain its original fence.
  current.appearance.placement = "right";
  current.items.placement = { client: 2, clock: 5 };
  const next = editDemoGuideAppearanceProposal(first.proposal, current, "pointerVisible", true, true, false)!;
  expect(next.proposal.review.appearance.pointerVisible).toBe(false);
  expect(next.proposal.review.items.pointerVisible).toEqual({ client: 2, clock: 4 });
  expect(next.proposal.next).toEqual({ placement: "left", pointerVisible: true });
  expect(next.proposal.review.appearance.placement).toBe("auto");
  expect(next.proposal.review.items.placement).toBeNull();
  expect(original.appearance.pointerVisible).toBe(true);
  current.items.pointerVisible!.clock = 99;
  expect(next.proposal.review.items.pointerVisible!.clock).toBe(4);
});
test("A first offline proposal latches explicit review until reconnect; existing latches cannot clear through editing", () => {
  const original = review();
  const offline = editDemoGuideAppearanceProposal(null, original, "placement", "top", false, false)!;
  expect(offline.needsReview).toBe(true);
  const reconnected = editDemoGuideAppearanceProposal(offline.proposal, original, "pointerVisible", false, true, offline.needsReview)!;
  expect(reconnected.needsReview).toBe(true);
});
test("Editing an already touched field retains its original scalar anchor", () => {
  const original = review(), first = editDemoGuideAppearanceProposal(null, original, "placement", "left", true, false)!;
  const current = review(); current.appearance.placement = "right"; current.items.placement = { client: 2, clock: 7 };
  const changed = editDemoGuideAppearanceProposal(first.proposal, current, "placement", "bottom", true, false)!;
  expect(changed.proposal.review.appearance.placement).toBe("auto");
  expect(changed.proposal.review.items.placement).toBeNull();
  expect(changed.proposal.next.placement).toBe("bottom");
});
