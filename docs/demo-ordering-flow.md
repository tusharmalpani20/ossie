# Demo Chapter and Screen ordering

Status: Screen moves are implemented by [slice053](../plans/053-demo-screen-moves.md), and Chapter moves by [slice054](../plans/054-demo-chapter-moves.md). [Slice099](../plans/099-demo-direct-ordering.md) adds dedicated drag handles choosing reviewed gaps before explicit confirmation, keyboard alternatives and fixed narrow actions. Composed and actual two-account ordering/history checks pass; broader recovery, input and accessibility coverage remains incomplete. This expands [demo-authoring-spec.md](demo-authoring-spec.md). Screens in the [Doop reference](design-reference.md) illustrate the flow; they do not prove persistence, authorization, or keyboard behavior.

Current editor refinement: desktop screen thumbnails form a left rail beside the
stage. Dragging within the Chapter applies the dropped adjacent gap through the
existing reviewed move transaction, without opening a second dialog. The source,
revision and order must still match before applying; uncertain outcomes retain
the existing Check recovery. Undo restores the prior order. Insertion controls
between thumbnails open the existing Add Screen flow at that exact gap. The Move
chooser remains available for keyboard and cross-Chapter moves.

The Move dialogs use compact destination selectors with one current-position
line. Move Screen chooses a Chapter and insertion position; Move Chapter chooses
a position for the entire Chapter and keeps all its Screens together. Show
navigation consequences only when the choice changes navigation or exposes an
issue. Cancel, Move and exact outcome recovery use labeled icons in a fixed,
tinted footer below a divider. The chooser does not repeat the thumbnail list.

## User goal and starting point

An authorized editor can move a Screen within its Chapter, move it to another Chapter, or change Chapter order without recreating captured media or rebuilding Overlays. The desktop Chapter rail and narrow Screen picker must show the selected item, its current position, and an explicit **Move** action. A drag handle may provide a quick route, but keyboard and touch users get a chooser with the same destinations. A Screen can also move using Move up/down actions where that is clearer. The destination chooser names both Chapter and insertion position before confirmation.

The example reference moves **Open workspace** from Chapter 1, Screen 2 to Chapter 2 after **Review setup**. The source asset, hotspot, instruction, normalized target geometry, accessible text, and durable Screen ID remain attached to Open workspace. Chapter 1 becomes Welcome → Choose template. Chapter 2 becomes Review setup → Open workspace → Invite teammates → Finish. The editor updates visible numbering and the active selection together after a confirmed save.

A separate Chapter-order example moves **Explore** from third to second, after **Create** and before **Invite**. Its two Screens and every Screen's Overlay and Media Asset reference stay inside Explore. The editor keeps the currently selected Open workspace Screen in Create. Its “Next screen” now resolves to Review setup, the first Screen in Explore, while an explicit jump to Invite still targets the Invite Chapter. The already published sequence does not change. This example leaves the first Chapter in place; moving it would change the Demo start Screen to the first Screen of the new first Chapter and needs that consequence shown before confirmation.

## Navigation consequences

| Relationship | Move behavior | Review and validation |
| --- | --- | --- |
| Explicit destination to a durable Screen ID | Keeps pointing to that Screen after it moves, even across Chapters | Show its resolved Chapter/title in the inspector; never silently retarget it by ordinal |
| “Next screen” destination | Resolves to the next Screen in the new sequence | Show the before/after target in the move chooser; recheck terminal Screens and Chapter boundaries |
| Chapter jump | Keeps pointing to the durable Chapter; its first Screen may change when Screens move | Recompute the Chapter entry point and show the resolved title; flag an empty or missing destination |
| Previous/back playback | Follows the ordered viewer path, subject to actual visited path where branching exists | Preview the moved Draft and test both directions |
| Published Link | Continues to serve its existing immutable Publication | A Draft move never changes shared playback; new order requires a new Publication |

Chapter reordering changes the global sequence of its child Screens, not Chapter or Screen IDs. The chooser must name the current and proposed Chapter positions, the first Screen of the moved Chapter, and every boundary “next screen” target that changes. It must not detach Screens from their Chapter or rewrite explicit Chapter/Screen destinations. A saved result updates the Chapter rail or narrow picker, selected Screen context, resolved next target, and audit record together. The same pending, definite-failure, unknown-outcome, and access rules below apply to Chapter moves; do not reuse a Screen-move label when a whole Chapter moves.

Reject moves that would put a Screen outside its Project or leave an invalid Chapter relationship. Run destination and reachability validation after every confirmed reorder; name the exact Overlay or Chapter jump if the move exposes a broken route. A broken route blocks a new Publication, while the editor retains the moved Draft so it can be repaired. Do not auto-rewrite a deliberate explicit destination merely to make validation pass. The Project Media Asset remains protected while referenced by this Draft or an existing Publication.

## Interaction and save states

1. **Entry:** More/Move on the selected Screen opens a modal on desktop or sheet on narrow. Focus moves to the title. The current Chapter/position is read-only, and the proposed destination is separately labelled.
2. **Choosing:** Chapter and insert-before/after selection update a consequence preview. The selected Screen is excluded as its own destination. The Move button is unavailable until the destination differs and is valid. Cancel/Escape returns focus to the originating Screen without a mutation.
3. **Pending:** Preserve the last confirmed visible editor selection and order while the requested destination is shown separately as pending. Announce Saving, disable duplicate Move submissions and conflicting Publish actions, and keep the screenshot and Overlays available behind the modal or sheet. A move must be one logical change with one audit event, not a partial Chapter update followed by a separate Screen update.
4. **Confirmed:** Update Chapter rail or narrow picker, displayed numbers, selected Screen, resolved “next screen” labels, and saved status. Include this move in the actor's 100 grouped browser-memory Undo actions, without undoing another collaborator's changes. Audit history separately records actor, Screen ID/title, old/new Chapter and positions, and time.
5. **Definite failure:** Keep the last confirmed order visible while preserving the user's proposed destination for retry. Name the actionable cause, mark Save failed, and offer Retry only when the server has confirmed no move was recorded. A server-rejected move cannot alter an existing Publication.
6. **Unknown outcome:** If the connection ends after submission, label the underlying editor order as unverified. Show last confirmed and requested positions without claiming either is now current. Disable further Move, Preview, and Publish actions until a read-only status check reconciles server order; do not duplicate or invert the move on blind retry. Show the confirmed order or a retryable read error once known. Leaving for the Demo library is safe, but reopening this Draft must reconcile first.
7. **Permission removed:** A Project Member with edit permission may move; one who loses Project access cannot see private titles or captures in a recovery screen. Keep local unsaved changes safely only in the editor while access persists; never expose them through a public route.

Dragging must announce the picked item, destination, and result. Keyboard Move, Chapter select, and position select need visible focus, 44px narrow targets, and a predictable return point. Narrow layouts show the destination and consequence without hiding the confirmation action below the viewport. At 200% zoom, the chooser reflows to one column and stays scrollable. Reduced motion removes sheet travel and drag animation without removing status changes.

## Settled boundaries and proof

The accepted Undo depth is 100 grouped actor-scoped editing actions in browser memory. Live authenticated co-editing and presence are initial targets; edit locking remains deferred. Keep empty Chapters in a Draft, but block a Publication whose navigation is invalid. The first Screen of the first Chapter is the Demo start Screen, including a welcome card when one occupies that position. A move that changes the first Chapter must preview the resulting start Screen. Server synchronization, durable Audit Events, and unknown-outcome reconciliation remain implementation work, not reopened product decisions.

Before implementation acceptance, verify with synthetic captures at two aspect ratios: within-Chapter and cross-Chapter moves, keyboard/touch chooser, Screen-ID and next-screen destinations, Chapter entry points, saved/error/unknown states, Audit Event, media reference protection, preview navigation, immutable existing Links, and desktop/narrow plus zoom/reduced-motion behavior.


## Implemented Screen-move boundary

Slice053 moves visible captured or Library Screens within or between visible Chapters through named exact adjacent gaps, excluding the selected Screen at the destination. It retains emptied Chapters, full Screen/Guide payloads, native containers and media claims. Current captured destinations are Next/Finish only; the explicit-ID/Chapter-jump and playback/Publication rows above describe future behavior. The chooser reports changed resolved Next targets and start, and retains a saved broken Draft for repair rather than silently replacing Next with Finish. Future Publish must consume navigation validation; no Publish control ships here.

Actual desktop 1280/narrow 390 checks cover keyboard chooser/focus, within/cross moves, stale peer insertion with explicit fresh review, one committed-response loss resolved by one exact GET, native/move Undo/Redo, peer target round-trip conflict/Skip, real server interruption and 401 clearing. Empty first Workflow plus Explore retains Welcome/Peer checklist/Finish/Review setup with named missing-start and terminal-Next issues. A strict generation 1/revision 24 proof binds twelve move receipts, one Library Screen and one Chapter creation, 24 atomic History/Audit points, 50 exact retained media claims and unchanged native containers/original bytes. The rebuilt maximum-label layout probe and final required check pass; evidence and coverage limits are recorded in the plan.


## Implemented retained Chapter ordering — slice054

Move Chapter opens from a selected Chapter or Screen/Guide parent and reviews one target-excluded Chapter position. Current/requested ordinals, named neighbors, first child/count, every changed Next target and start are visible before confirmation. Empty Chapters remain representable with missing-start repair guidance. Confirmation preserves the CURRENT selected Chapter/Screen/Guide, including a Screen moved into another Chapter by a peer during review. Unknown locks dismissal/repeat Move and uses exact Check; stale shows frozen review/request, current actual position and requested gap in current order, requiring explicit fresh review.

Chapter move Undo/Redo reorders the current complete Chapter, preserving peer title edits and child additions/moves. Original review/source/orientation stays immutable; foreign target movement/lifecycle after the original revision blocks older inverses and offers explicit Skip. Chapter position alone leaves existing Screen insertion/move sources usable. [Plan054](../plans/054-demo-chapter-moves.md) records passing gates, actual two-account browser/Doop comparison, read-only generation1/revision48 proof and coverage limits. No viewer, destination authoring or publication controls are added.


## Retained ordinary Chapter deletion — slice056

[Plan056](../plans/056-demo-chapter-deletion.md) hides a reviewed complete Chapter without changing its retained child order, Screen/Guide identities, originals or destinations. Restore re-exposes the same unit at its exact adjacent Chapter gap; independently hidden Screens stay excluded, and the last active Chapter cannot be deleted. The named review shows affected Next/start navigation, retains repairable issues and requires explicit fresh review after peer changes. Exact unknown Check and mixed actor100 native/create/move/delete Undo/Redo share existing boundaries. Actual two-account desktop/narrow QA and revision70 read-only proof are recorded in the plan; broader playback/Publication relationships above remain targets.
