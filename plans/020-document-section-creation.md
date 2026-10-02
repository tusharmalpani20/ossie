# Guarded Document Section creation

Status: planned, 2026-10-02. Builds on verified checkpoint `995fbc9`.

## Purpose, roles and reference

Project editors (Admin, Owner, Member) can add a named empty Section at an exact reviewed position, then Undo/Redo their own insertion within the existing 100-group chronology. Stable Section title/map/block-order identity supports subsequent native label edits, Text insertion and Section moves. Creation is not a general Delete Section control; Undo must refuse attached blocks, changed peer title or peer Section move-away/back. No drag, duplicate, arbitrary Section deletion, Demo creation/editing, Publication or new dependencies.

Read product, product-spec permissions, authoring/order, distribution and architecture plus accepted decisions 12–14. Actual Doop selected editor `HGF9FFFsKF` / `7U4aSl2lFF`, empty `5uM2q_lH5L` / `bm8FgbAFrB` and failure `acToprI-fy` / `VBzrUZgPYU` inspected. Desktop contains Add section. There is no dedicated creation confirmation/recovery frame: compose shared Input/Dialog/Button with the existing focused editor/narrow layout and record the gap. Continue to distinguish the broader editor target from this subset.

## Shared state and boundaries

Retain schema version 1 with an optional Section-only boolean `deleted`, absent on legacy Sections. Active managed Sections use false; insertion Undo removes order membership and sets true without replacing their Y.Map/Y.Text/Y.Array. Hidden Sections must be empty, retain validated nonempty title, count toward the existing 200 Section-record cap and canonical/state byte limits, and never enter the public projection. At least one active Section is required. IDs remain globally unique across Section/block maps.

Export validated all-Section snapshots `{id,managed,deleted,title}` and server-only create/remove/restore helpers. Creation requires an exact adjacent Section gap; remove requires exact current neighbors, a managed active empty Section and another active Section; restore requires managed hidden empty state and an exact current gap. Validate every constraint before mutation. Raw updates freeze Section managed flag presence/state, record membership and hidden title; normal active titles remain collaborative. Extend native scratch preflight to reject lifecycle/hidden-title changes while allowing local correction of invalid active titles.

## API and durability

Migration 012 stores actor-scoped Section lifecycle UUID receipts, ULID rows, exact proposal digest, original title digest, placement, generation/revision and latest structural index. GET/POST `/api/contents/:id/section-operations/:UUID`; GET requires `generation=N`. Exact POST fields: `{generation,action,sectionId,title,placement,expectedRevision,expectedOperationId,expectedTitleDigest}`. Create uses action=create, sectionId=null, reviewed title, fresh positive revision and null operation/digest. Remove/restore use sectionId, title=null, revision=null, latest own Section structural UUID and original title digest. Title is required, nonblank, bounded to 255 with existing plain-label validation.

Receipt `{operationId,action,sectionId,placement,titleDigest,generation,revision}` plus current `{content,draft,stateBase64}`; POST adds recovered. Inverses verify original creation actor/digest, current original title digest, empty state, latest structural actor/UUID across Section moves and lifecycle receipts, exact placement and active/hidden state. Restore must match the retained removal gap. Child block additions prevent removal; peer ordering receipts prevent away/back adoption. A caller cannot replace the original digest with a peer-edited title digest.

Reuse admission before bounded parse, room-tail before SQL, loaded Document pin, fresh session/Project/generation/lease checks and atomic state/projection/revision/audit/history/media/receipt before apply/fan-out. Status must not report non-owner absence or race a streamed submit. Purge strips private receipt fields to actor/UUID tombstones; no retention policy change.

## Client, UI and recovery

Reuse the structural operation controller, immutable UUID and exact status before replay. Add Section lifecycle entries to the shared 100-action chronology. Keep latest own Section structural UUIDs distinct from latest own Section move UUIDs, updating only confirmed own lifecycle/moves/inverses and pruning/disposing consistently. Retain original creation placement/digest/orientation; never adopt a peer receipt.

Expose Add Section after a selected Section and at the end from Draft details. A bounded shared Dialog asks for title and explains the reviewed neighboring Sections. Required/length validation uses shared invalid-form treatment and focus. Preserve title and exact proposed gap on failure; stale order requires explicit review. Pending/unknown disables conflicting edit/navigation, freezes a human proposal and offers exact Check status; authority/generation loss clears private context. On confirmed creation select the new Section and focus its title, announce the result; native labels and Text actions follow ordinary chronology. Desktop/narrow Cancel/Escape restore trigger focus, with keyboard-reachable recovery.

## Verification

Test-first shared helpers/schema cover legacy/managed active/hidden records, strict malformed/over-limit state, atomic stale/occupied/last-Section rejection and stable nested identity across lifecycle/moves. Real HTTP/provider/PostgreSQL tests cover duplicate/exact recovery, guarded inverses, peer title/block/move refusal, raw flags/membership/hidden-title denial, audit/history/media atomicity, fresh access/generation/final owner, streamed status/pin/cold lease and purge. Client tests cover lifecycle/native/Text/Section-move interleaving, distinct guards, conflict retention/Skip and uncertain exact recovery.

Run affected checks and required `bun run check`; actual synthetic two-account desktop/narrow checks cover blank and populated insertion, title validation, identity/history, peer conflicts, true lost successful response, keyboard/focus/width and accessibility. Record actual evidence/deviations/limits, focused commits and a verified origin/main checkpoint. Overall application work remains active.
