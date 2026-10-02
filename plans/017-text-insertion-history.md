# Stable Text insertion history

Status: implementation plan, 2026-10-02. Builds on verified 016 (`ca1fde4`).

## Purpose and scope

An authorized Project editor can add a Text at an exact gap, then Undo/Redo its insertion after their own block moves and body edits. Native insertion Undo currently targets the superseded scalar order item and can leave dangling membership. Recreating its map would sever body history. Keep the same nested map/fragment through an explicit server-owned create/remove/restore lifecycle. This is insertion Undo, not a general Delete-block control. Sections, other block kinds and capture insertion remain later slices.

Governing references: product/product-spec permission matrix, authoring-spec, document-ordering-flow, distribution-spec, architecture and accepted decisions 12–14. Retained inactive authoring state follows the existing restorable-history-until-Project-purge rule. No new security/privacy/retention decision is inferred. Actual insertion rtiX6mOT9l/gNpdGbmfdr, blank 5uM2q_lH5L/bm8FgbAFrB and failure acToprI-fy/VBzrUZgPYU screenshots were inspected on 2026-10-02. They lack dedicated Text lifecycle recovery detail; retain the focused editor and shared controls established in 014–016.

## Shared model

Schema version 1 gains an optional Text-only `deleted` boolean. Absence means active for existing states. Active records have exactly one membership; deleted records have none. Validate every inactive body and ID, reject unknown fields, cross-kind collisions and orphan active records. Inactive records count toward the existing 200-record and encoded/canonical limits; do not silently discard retained state.

Remove toggles the flag and deletes only its order membership. Restore toggles it and inserts at the exact retained gap. Both preserve map/fragment identity. The public Draft projection excludes inactive Texts. Expose a validated all-Text snapshot for hidden-state comparisons: raw updates cannot change lifecycle flags or inactive bodies without a meaningful revision/audit. Native history preflight also rejects hidden-body changes. Old native insertion entries retain their safe explicit Skip limitation in existing sessions; new insertion history is semantic.

## Server contract

GET/POST `/api/contents/:id/text-operations/:operationUUID`, with GET `?generation=N`. POST exact fields:

`{generation,action,blockId,placement,expectedRevision,expectedOperationId,expectedBodyDigest}`.

`placement` is the existing exact `{sectionId,previousBlockId,nextBlockId}` gap. Create requires `action:create`, `blockId:null`, a fresh revision, and null operation/body guards. The server allocates the block ULID. Remove/restore require a block ULID, null revision, exact latest known structural operation UUID and the original canonical body SHA-256 digest. Receipt: `{operationId,action,blockId,placement,bodyDigest,generation,revision}` alongside current `{content,draft,stateBase64}`; POST adds `recovered`.

Use an actor-scoped UUID receipt table with native ULID row identity and a proposal digest. The server looks up the original create receipt for the block/generation and verifies that its actor and stored body digest match the inverse; a client cannot substitute a new digest. Inverse also checks the latest structural receipt across moves and Text lifecycle operations, current actor, exact placement, expected active/deleted state and unchanged original body. A peer move away/back or peer prose must reject without erasing their work. An unrelated body edit survives. Move inverses retain their existing latest-move guard; a same-actor Text remove/restore does not repoint move history.

Reuse bounded admission before body parsing, room-tail-before-database-lock order, loaded-room pin, fresh portal/session/Project/generation/owner checks, scratch validation, atomic state/projection/revision/audit/history/media/receipt and commit-before-fan-out. Exact status queues behind submit, returns current authoritative state and refuses false absence on a non-owner. Purge strips private lifecycle receipt fields to actor/UUID tombstones. Avoid duplicating the complete transport implementation; factor only the shared request/room mutation boundary needed by the two operation types.

## Client and states

Keep one 100-group chronology. Add semantic Text creation entries and remember the latest own confirmed operation per block, updating it after move/inverse and lifecycle receipts. Flush native proposals and await ACK before structure operations. Body and label Undo remains local and correctable offline. After creation, native body Redo must still target the original fragment through semantic remove/restore.

Preserve one immutable proposal/UUID for uncertain outcomes and recover its exact status. Add selection/focus only after confirmed creation; disable conflicting edits/navigation while pending. Use the existing persistent error, Check status, explicit Skip and reconnect controls, with human-readable insertion copy. Missing/stale gaps require an explicit new choice. Permission or generation loss clears private context and cannot replay into another Draft. Recovery/history remain in-page only.

## Verification and closeout

Write focused failing regressions for create → body edits → own move → Undo move/body/create → Redo create/body/move, preserving original nested identity. Cover invalid inactive state, hidden-body mutation, map/state limits and legacy states. PostgreSQL/HTTP/provider checks cover atomic rollback, UUID duplicate/status recovery, peer prose/move-away-back refusal, unrelated peer edits, session/tenant/generation/lease and purge. Existing moves/native bodies must continue passing.

Run affected tests, required `bun run check`, then actual two-account desktop/narrow first-Text and populated insertion, rich-body Undo/Redo, peer conflict, lost response and server interruption. Inspect screenshots, keyboard/focus and accessibility. Record actual evidence/limits, focused commits and a verified origin/main checkpoint before advancing.
