# Stable Text insertion history

Status: implemented and verified, 2026-10-02. Builds on verified 016 (`ca1fde4`).

## Purpose and scope

An authorized Project editor can add a Text at an exact gap, then Undo/Redo its insertion after their own block moves and body edits. Native insertion Undo currently targets the superseded scalar order item and can leave dangling membership. Recreating its map would sever body history. Keep the same nested map/fragment through an explicit server-owned create/remove/restore lifecycle. This is insertion Undo, not a general Delete-block control. Sections, other block kinds and capture insertion remain later slices.

Governing references: product/product-spec permission matrix, authoring-spec, document-ordering-flow, distribution-spec, architecture and accepted decisions 12–14. Retained inactive authoring state follows the existing restorable-history-until-Project-purge rule. No new security/privacy/retention decision is inferred. Actual insertion rtiX6mOT9l/gNpdGbmfdr, blank 5uM2q_lH5L/bm8FgbAFrB and failure acToprI-fy/VBzrUZgPYU screenshots were inspected on 2026-10-02. They lack dedicated Text lifecycle recovery detail; retain the focused editor and shared controls established in 014–016.

## Shared model

Schema version 1 gains an optional Text-only `deleted` boolean. Absence means active for existing states. Active records have exactly one membership; deleted records have none. Validate every inactive body and ID, reject unknown fields, cross-kind collisions and orphan active records. Inactive records count toward the existing 200-record and encoded/canonical limits; do not silently discard retained state.

Remove toggles the flag and deletes only its order membership. Restore toggles it and inserts at the exact retained gap. Both preserve map/fragment identity. The public Draft projection excludes inactive Texts. Expose a validated all-Text snapshot (`id`, flag presence as `managed`, `deleted`, canonical `body`) for hidden-state comparisons: raw updates cannot change lifecycle flags or inactive bodies without a meaningful revision/audit. Retain legacy unflagged raw Text insertion/removal, but reject raw additions/removals of managed records. Native history preflight also rejects hidden-body changes while still allowing Undo to correct an oversized active local proposal. Old native insertion entries retain their safe explicit Skip limitation in existing sessions; new insertion history is semantic.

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

### Recorded implementation evidence

Shared lifecycle helpers are committed in `c366fc1` / `c379997`, client lifecycle integration in `79e68ce`, backend in `131ae6b`, and peer-container Undo protection in `4edbd2c` / `d116375`. Full server regression before the final native Undo fix passes 160 tests / 2,881 assertions across 16 files (`/tmp/ossie-server-all-017.log`). After that fix, all six affected server files pass 43 / 536 in two runs (`/tmp/ossie-server-final-017.log`, `/tmp/ossie-server-native-final-017.log`); all shared/client files pass 50 / 411 across 12 files (`/tmp/ossie-client-shared-017.log`). Required `bun run check` passes (`/tmp/ossie-check-017.log`). PostgreSQL/HTTP/provider checks cover original nested identity, original hash/peer prose/away-back refusal, unrelated peer edits, hidden-body/flag protection, atomic rollback, receipt recovery, authority/generation/purge and streamed first-Text status ordering/non-owner denial.

Actual desktop checks confirm create/body focus → native typing → own move → Undo move/body/create → Redo create/body/move, retaining the exact body fragment reference. Two-account testing exposed a native Undo defect: deleting the author's first XML text container also removed a peer's appended prose. A failing shared regression reproduced it. The pinned Yjs deletion filter now preserves containers with visible foreign-client descendants; scratch preflight uses the same filter. The repeat browser check confirms own typing Undo leaves the peer text in both replicas. Insertion Undo then refuses to remove that Text; explicit Skip clears the error without changing its body or order. The prior fixture was recovered by Redo before the fix and retains both contributions.

At 390px, a successful first-Text POST response was deliberately dropped after the server committed. The immutable proposal stayed visible with editing paused. One exact status GET recovered the original UUID (`28aa74c9-943f-4b36-8f97-e06ae391c32c`), with no repeated POST. Undo removes the first Text and Redo restores the same fragment with body focus. SQL confirms exactly one create receipt for this UUID and seven lifecycle receipts/seven audits across the synthetic fixture. Captured Step metadata and both protected assets remain unchanged.

During a real server stop, a 100,031-character local body proposal showed the limit error. Keyboard Undo restored the 30-character body offline. After restart, reconnect initially encountered the still-held owner lease; subsequent connection saved the corrected body. This verifies local correction and eventual reconnection, not immediate failover, online overflow or paste handling. Screenshots `/tmp/ossie-text-peer-conflict-017.png`, `/tmp/ossie-text-lost-response-narrow-017.png` and `/tmp/ossie-text-body-narrow-017.png` were visually inspected. Narrow width is 390/390; drawer Tab stays inside after focus transfer and Escape restores Open Contents. Axe 4.12.1 reports zero violations on both final editors, one incomplete desktop contrast category for clipped outline rows, and no narrow incomplete categories.

Six actual Doop references were inspected above; dedicated lifecycle recovery detail remains a documented frame gap. General deletion, Section editing, drag, duplication, all-theme/zoom coverage, paste safety and browser-process recovery remain later work. History and uncertain proposals are in-page only; legacy native insertion history can still require explicit Skip. The overall application goal remains active.
