# Ordinary Demo Guide deletion — slice061

Status: implementation in progress. Slice060 is verified and pushed; the complete application goal remains active.

## Intended behavior

A Project Member can review and delete a visible Guide from its owning Screen. The review names the Chapter, Screen, Guide and adjacent position and retains the full title, body, accessibility text, point and saved destination. Deletion removes only the Guide's visible order membership. The parent Screen, original screenshot, other Guides and Publications remain unchanged. The retained Guide participates in actor-scoped session Undo/Redo and persisted Draft history.

Captured Guides acquire immutable owning-Screen metadata on their first semantic deletion, preserving their existing map, text and geometry containers. Undo restores the same Guide. Previously created Guides use the same lifecycle. A hidden parent prevents independent restoration. Deletion does not require a readable screenshot or create an asset.

## Implementation sequence

1. Inspect current-scope Doop populated, optional-empty, stale and unknown confirmations at desktop/narrow widths before UI implementation.
2. Extend the existing eight-field Guide operation family with original `delete`; preserve all slice060 creation proposal and receipt bytes. Freeze the full current materialized Guide and reviewed revision/gap. Store its immutable snapshot, digest and original causal anchor.
3. Extend shared/server lifecycle validation and migration045. Preserve strict raw-update guards, actor authority, atomic Draft/history/audit/claims/receipt persistence, generation and exact recovery boundaries. Record effective Guide hide/restore transitions in destination causality so foreign lifecycle round trips fence older destination inverses without fencing harmless label, body or point edits.
4. Extend the controller, strict result validator, facade and actor history. Original creation Undo hides; original deletion Undo restores. Keep source orientation and latest-own lifecycle UUID separate from destination receipts. Extract native history preflight along its existing responsibility to keep source files below 1,000 lines.
5. Add a shared full-Guide review and selected-Guide deletion action using existing dialog/sheet primitives. Freeze pending/unknown review, permit exact Check only, require explicit fresh review after peer changes or reconnect, and retain selection/focus through confirmation and Undo/Redo.
6. Run relevant shared, server and client regressions and required `bun run check`. Build and compare actual two-account desktop/narrow behavior to the personally inspected Doop renders.
7. Capture a read-only actual revision150 baseline before new browser mutations; verify retained native identity, exact history/audit/receipts/claims, media stability and original snapshots after acceptance. Document actual evidence and limitations, commit focused changes and push a coherent verified main checkpoint.

## Verification focus

- Captured adoption and edited managed Guides retain exact padded labels, nonempty Unicode bodies, point and destination, with native container identity.
- Captured native edits compose with deletion Undo/Redo; created Guide + native edits + deletion share one actor chronology.
- Foreign native/equal-value/lifecycle round trips, changed gaps, hidden parents and generation retirement refuse unsafe inverses.
- Same-revision owner/gap/body mismatch and static digest mismatch at every result revision are rejected before merge.
- Ordinary Member authority, stale review, cold exact receipt recovery, rollback and purge remain correct.
- Real browser pending/unknown uses one POST and exact GET with no resend; stale and disconnected reviews preserve readable details and require explicit refresh. Access loss clears private context.
- Desktop/narrow labels, scroll, keyboard and focus behavior align with Doop. Missing image does not prevent Guide deletion.

## Acceptance evidence

Pending. No implementation or runtime acceptance is claimed by this plan.
