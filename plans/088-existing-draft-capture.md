# Capture into existing Working Drafts — slice088

Status: implementation in progress; no existing-Draft capture UI/server Finish is accepted yet. The full application goal, including both Document and Demo destinations, remains unchanged.

## Purpose and rules

Finish reviewed confirmed capture actions into an existing authorized same-Project Draft of the originally selected kind. Freeze the Content and Section/Chapter gap before Start; Finish requires a current explicit review of that destination, authoring generation/revision and neighbors. Deleted/hidden/moved/stale destinations never silently become append, another Project or new Content. Keep capture recovery until the original operation is confirmed or explicitly discarded. Existing title/summary, native labels/bodies, images, annotations, Overlays, immutable Publications and Links remain intact.

Governing documents: product/product-spec, authoring-spec17 and capture rules, extension-spec destination/recovery, demo-authoring-spec start paths/navigation, distribution-spec immutable snapshots and architecture capture/room persistence. Current capture-finish.ts/createContent and extension capture types/controller only support new destinations; content-validation rejects an existing destination. Existing shared placement validators, captured payload construction and semantic creation/history boundaries are the reuse points. This scope does not change privacy, retention or permissions.

## Decisions pending

New questions ask whether the last inserted Demo Guide continues to a following Screen (Finish only at the end), and whether the batch enters an active editor's Undo as one action or saved History only. Do not implement dependent Demo destination defaults or Undo admission before resolution. Each reviewed batch is all-or-nothing in durable persistence, independently of the Undo choice. Stale destination requires explicit re-review; existing labels and Guide destinations are not rewritten.

## First independent checkpoint

Implement a shared Document capture insertion preparation kernel on encoded scratch state. Validate all1..200 reviewed inputs and exact visible Section previous/next gap before adding anything. Reuse captured Step payload grammar, add fresh managed nodes and ordered IDs together, preserve all pre-existing native identity/source, include hidden records in aggregate limits and validate final encoded/canonical bounds. Return the prepared state and inserted identities for the later atomic server receipt, not a claimed persisted outcome. No SQL/API/UI is wired by this checkpoint. Meaningful tests cover middle/end/empty gaps, rich native data preservation, changed/hidden gaps, malformed capture geometry/source and aggregate retained limits.

## Remaining vertical path

After decisions resolve, add the corresponding Demo adapter and source-linked batch chronology. A dedicated actor/UUID receipt must retain inserted identities/source/gap independently of current authoring state. Reserve room tail before SQL locks; fresh extension session, Organization/Project/edit access, active Content, generation/revision, capture revision/live deadline and verified immutable originals gate commit. Persist changed Draft/projection/History/Audit/media references/receipt and finished session atomically; release temporary capture references afterward. Apply committed delta/broadcast without replacing existing native containers. Exact status recovery never blindly resends unknown Finish or exposes unavailable destination facts.

Then extend protected extension storage/transport/controller, destination collections and review controls using shared UI primitives. Inspect actual matching Doop populated/empty/narrow/failure/recovery frames before UI; current generic new-Draft capture references are not proof of existing destination review. Add missing targeted adaptations and root-review their screenshots. Cover role/session removal, offline/unknown, stale destination, validation, body/record limits, native edits and caller cancellation. No new dependency is presently needed.

Run focused behavioral tests and required bun run check, real extension and portal desktop/narrow checks, two-editor preservation and independent persisted/media conservation proofs. Respect existing rejected lifecycle SQL/public/push/cleanup boundaries; do not reuse an equivalent denied fixture to validate unrelated-looking paths. Actual new fixture actions must have their own authorization and identity. Small focused local commits, with unverified preparation separate from accepted behavior.
