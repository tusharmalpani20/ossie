# Captured Demo Guide position editing

Status: implementation plan after verified056 checkpoint `870696b`; not shipped. Complete application goal continues.

## Scope and contract

Authorized Project editors can reposition an existing visible captured Guide on its original screenshot. Preserve schema1, Guide/point/native label identities, source image, normalized coordinates, destination and all other fields. New Overlay creation, rectangle resizing, bodies/styles, new destinations, Preview/playback and publishing remain later slices. This is a vertical path toward full Overlay authoring, not a replacement for it.

Use existing native Yjs collaborative edits, grouped actor100 Undo and atomic persistence/Audit/History/media references. No new route, receipt family, migration or dependency. Shared point edit validates exact `{x,y}`, finite values within0–1, visible owning Screen/Chapter and retained point identity; only changed coordinates are written in one transaction. Server permits only active point values in addition to existing labels; container/order/hidden-unit guards remain. Audit changes count Guide positions. Include surviving x/y map-key Item identities in Screen causality so canonical-equal peer rewrites fence older Screen/Chapter deletion/insertion sources. Hidden client preflight retains coordinate ownership. Chapter ordering inverses continue preserving current peer points.

## Interaction and recovery

Select a Guide from Contents or its stage marker. The selected point has a compact visible marker with44px button target and accessible selected state. Drag against displayed source-image bounds, clamp at edges; never use the containing stage/letterbox coordinates. A gesture previews locally and commits once at pointer release, producing one Undo group. Arrow keys move1% of source bounds; Shift+Arrow moves0.1%. Escape cancels only active manipulation. X/Y percentage fields with an explicit Apply position action are the fallback; accept exact0–100, preserve invalid input/errors and do not round retained values just for display.

Capture Guide ID, generation, original point and coordinate Item IDs at gesture/field review. Peer changes to either coordinate cancel the stale proposal and show the current position with a fresh-review action. Selection, generation, authority, structural pending/unknown or unloaded/failed image cancels stage manipulation. Independent peer labels may continue. Applied position uses existing native autosave/offline recovery; it does not introduce semantic actor-UUID Check. Retain pending edits and existing save/reconnect status; access loss clears private geometry/image. Position fields and marker share the confirmed/preview source, with readable keyboard instructions and focused marker preserved after movement.

Desktop retains rail/stage/inspector; narrow uses current accessible picker/full-width stage/stacked inspector. Reuse shared Button/Input/Error controls and semantic tokens. Original octopus/theme assets remain. Root inspected actual `w-6mmqzx3Q` and `RCUXPbjq_w`; those future-tool frames contain rectangle/body/destination controls outside this slice. Add current-scope selected/keyboard/invalid/offline/stale desktop/narrow frames and inspect actual renders before UI implementation.

## Verification and ownership

Meaningful failing shared edit/bounds/hidden identity tests first, real-Yjs actor coordinate Undo with peer preservation, and server allowed-position/denied hidden/container/unsupported-field changes. Test equal-value point ownership round trips fencing original Screen/Chapter sources even after later own edits. Verify atomic authority/session/lease rollback and existing native reconnect behavior with affected suites. Client gesture geometry tests cover landscape/portrait, boundaries, stale coordinate ownership, Escape and group boundaries. Final `bun run check` after code; actual two-account desktop/narrow drag/keyboard/numeric/Undo, peer stale, save/reconnect and private clearing, plus readonly native identities/media/contiguous History/Audit proof.

Root owns plan, UI/gesture/numeric interaction, browser QA and Git. Backend owns shared edits/exports, server allowlist/causality/Audit/tests. Client owns facade/native boundary/history tests. Frames agent owns scoped Doop references. Delegates preserve other owners' files and do not mutate Git. Exclusive DB/service lease752063402 remains required; root returned it after056 and no QA service runs. Backend may take it for serialized tests with explicit notification; no parallel main/test DB services.
