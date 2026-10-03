# Slice067: retained Demo Screen duplication

Status: shared/server/controller/history checkpoint verified locally; UI integration in progress, browser acceptance pending. Slice066 is accepted locally. The complete-application goal continues.

## Purpose and interaction

Project editors (Admin, Owner, Member) can duplicate a selected visible Screen into an explicitly reviewed adjacent gap in an existing Chapter. Copy its visible ordered Guides, exact title/alt/body/accessibility strings, point geometry, same-Project immutable image/dimensions/fit and nondefault appearance into fresh Screen/Guide IDs and native containers. Independently hidden Guides remain in source history and are not part of the visible copy. No image file or Media Asset is created. The title remains exact; an explicit self-Screen destination points to the new copy, while other explicit Screen/Chapter/URL/Finish destinations stay unchanged and Next resolves through the new order. Inbound destinations continue pointing to the source. These routine duplication choices are stated here because the specification does not prescribe a title suffix or self-link rule.

The copied Screen is independent of later source editing/deletion. Review names source, destination Chapter and neighbors, Guide count, shared original-media boundary and navigation consequences. Confirm selects/focuses the copy. Empty/no-Guides, source/media unavailable, loading, stale source/gap, offline, pending, definitely failed, unknown exact Check and access-cleared states use existing shared controls and responsive review anatomy. Unknown outcomes prohibit resend/navigation until exact recovery or existing supported retirement flow.

## Model and server boundary

Extend the existing strict Screen operation family with a distinct duplicate original; preserve legacy create/delete/remove/restore proposal bytes and empty insertion invariants. The duplicate proposal binds source Screen ID, reviewed generation/revision and destination gap. Server copies its authoritative materialized source under the existing room/transaction lease and verifies the same-Project original's durable size/SHA/full decode/dimensions. Record immutable copied full Screen/digest, source identity/digest, actor, gap and post-persistence causal anchor. Migration extends the existing receipt checks; Project purge scrubs new source metadata into existing UUID tombstones.

Undo hides the whole duplicate and Redo restores the same retained payload/containers, with repairable navigation permitted as for ordinary deletion. Full duplicate/native and foreign parent/lifecycle/move effects fence older inverses even after equal-value round trips; harmless source or sibling edits remain independent. Include duplicate originals in hidden-parent causal propagation. Existing generation, permission, authority-before-exact-replay, cold recovery and final session/lease guards remain. Persist Draft bytes/projection/revision, exact retained media claims, History/Audit, Project revision, receipt and causal state atomically. Raw structural writes remain denied. Hidden copied units count toward record/byte limits; no retention/publication policy changes.

## Client and design

Reuse the Screen controller/history/pending-generation contracts while validating distinct duplicate receipt source/target identities and exact immutable copied payload. Freeze review before async work; never merge/register old-generation outcomes. Native labels/bodies/points, Guide destination/lifecycle, Screen/Chapter movement and duplication compose in the same100-action actor history. Source and copied ownership remain separate.

Root read governing product, Demo/authoring/distribution, accepted editing decisions and architecture. Relevant semantic tokens and component atlas are reused. Root personally inspected selected screenshot source frames VbizG6RUPL/PpAlbuLqJR at1280×800/390×844 and the canvas design guideline, then all eight completed adaptation renders: ready jPXmLiJrW9/MqRXEtggFr, unknown Bc1sLqROOR/R6PDrCTJSo, stale9qanKOTNw9/mGwyYP_qZR and confirmed FyGWlE8Wu5/65c5F080Uv. Fit, spacing, hierarchy, contrast, alignment, realistic full payload and original branding were inspected. The dense narrow static references are illustrative: runtime must use readable shared typography and scrolling, including separate original/current comparisons. Existing source frames remain unchanged. These are design targets, never runtime proof. No new primitive or dependency is planned.

## Verification

Use test-first focused shared lifecycle/protocol coverage for populated/empty copies, exact padded Unicode/body/appearance preservation, fresh IDs/containers, self-target remapping, retained other/broken routes, source independence and record bounds. Real disposable-schema HTTP/room tests cover roles/tenant/source/gap/revision/media, atomic rollback, immutable original receipts, peer/native/parent round-trip fences, protected references, exact recovery and generation retirement. Client/history tests cover copied review, digest/identity rejection, stale/late/cancel/unknown outcomes and actor chronology. Run required bun run check after final code changes.

Root owns main DB/service and real synthetic browser acceptance. Declare fixture mutations before actions and independently verify complete native/source/history/audit/receipt/media evidence. Compare real desktop/narrow populated/review/error/recovery/access states to inspected Doop frames, keyboard/focus, actor Undo/Redo, source independence, peer conflict and exact GET-only lost-success recovery. Record simulated delivery probes separately from durable operations and scoped accessibility/zoom/theme limitations. Keep credentials/private proofs outside Git and commits small on existing main. GitHub push remains pending earlier direct destination/payload authorization.

Broader Overlay types, crop/fit, screenshot replacement, capture into existing Drafts, publication/distribution/exports/analytics and verified deployment remain required.

## Local implementation checkpoint

Shared independent-copy logic is committed as ded1985; strict compatible wire contract86cbd11; immutable recovery validation26e3d25; actor Undo/historyecb8237; private-safe saved-history labelsa149a09; guarded transactional server and migration880741a. Migration046 has only been applied by disposable test fixtures; the application database is unchanged by this slice so far.

Focused verification passed: shared core36 tests/212 assertions, wire2/8, controller15/102, actor history21/206 and saved-history mapping/diff17/145. Server combined duplication/existing Screen/move/Chapter regression74/933 passed; root's independent duplication rerun8/91 passed. Tests cover complete copied payload and native ownership, strict source metadata, source independence, peer equal-value ownership and hidden-parent fences, cold old-generation receipt recovery, purge scrubbing and audit/final-lease rollback. Required bun run check passed all workspace typechecks/builds before UI integration.

Root's first independent HTTP run overlapped the regression fixture's deployment-wide collaboration lease and timed out waiting for provider synchronization. Both processes finished; the exclusive rerun passed. This was a test scheduling issue, and shared lease services must run sequentially. Earlier red tests exposed missing duplicate admission/controller/history support and canonical-equal malformed native Guide ownership before implementation.

UI integration and live desktop/narrow acceptance are still required before accepting this slice. Private test logs and exact design exports remain outside Git. Local commits have not been pushed; the earlier automatic push-review restriction remains unresolved.
