# Ordinary Document Divider deletion

Status: planned active slice, 2026-10-03, following verified pushed `8cd897e`. Complete application goal remains active.

## Purpose and scope

Allow an Organization Admin, Project Owner or ordinary Project Member to delete a selected existing Divider regardless of its creator. This is ordinary block editing, distinct from Owner/Admin whole-Document deletion. First bounded part of general block deletion; Text, Step, Tip, Alert, Header and GIF deletion, duplication, drag, GIF payload editing and capture insertion remain outside this slice. Governing product permission matrix, authoring editor contract, accepted actor history, ordering, retained history/media and distribution rules are unchanged. No new privacy, permission or retention decision is introduced.

Reuse the strict Divider lifecycle and endpoint. Add an original `delete` action bound to the current generation, reviewed revision and exact current block gap, with null source/latest guards. Existing insertion `remove`/`restore` inverses remain distinct: their immutable source may be original creation or original deletion. A deletion Undo restores the same retained map at the reviewed gap; Redo hides it again. Never require ownership of the block's creation for a fresh ordinary deletion. Do require ownership of the deletion receipt for its inverses. No physical map removal, media mutation or schema relaxation.

## Persistence and collaboration

Extend the existing receipt table constraint through a focused migration, preserving creation uniqueness, tombstones and purge. Original deletion has its own UUID and atomic targeted Audit Event/readable history, Draft bytes/projection/revision and Project revision. Current ordinary authorization, fresh session, origin, admission, loaded-room pins/tail and final lease checks remain. Exact actor/UUID recovery precedes cold-room/generation fences and never resends automatically. Bind inverse eligibility to immutable original deletion, exact fixed payload, current orientation, shared latest Divider lifecycle/move UUID and foreign movement after that deletion; later own moves cannot erase a peer movement barrier. Existing insertion inverses must also see ordinary deletion in their latest-operation guard.

The supported current Divider records are managed fixed payloads with no editable native content. If source inspection finds a legacy active Divider without a lifecycle flag, handle it explicitly rather than silently weakening native validation. Existing strict hidden state stays validated and bounded. Saved and historical views omit hidden Dividers without changing neighboring Step identity/numbering or existing Publications.

## Client and UI

Reuse packages/ui Button/Dialog and existing Divider controller; no new general-purpose primitive/dependency. Add named Delete Divider action to selected contextual controls. Confirmation states named Section/adjacent position and explains retained Draft history and unchanged Publications. Keep Cancel/close/Escape before submission, disable dismissal and duplicate mutation during pending or uncertain outcome, offer one explicit Check status for unknown and review/cancel after definite stale rejection. On confirmed deletion focus a surviving adjacent block or Section; Undo restores selection access without silently changing peer work. Add original deletion to the same 100-group actor chronology; creation history continues to invert correctly.

Inspect actual new matching desktop/narrow Doop confirmation, pending/unknown and stale rejection frames before UI implementation. Existing selected Divider and blank frames provide surrounding composition. Preserve original octopus, semantic tokens, narrow action wrapping and useful error/focus hierarchy. Delegated design creation owns only new frames; root must personally review their screenshots. No unrelated browser state is saved.

## Verification and ownership

Write meaningful failing shared/server contract cases before implementation: another actor deletes, original actor alone inverses own deletion, stale gap/revision, exact idempotency and mismatched UUID, original creation history conflicts with later deletion, peer away/back plus later own move, restored gap unavailable, old-generation/cold exact recovery, authorization and final guard rollback, atomic history/audit/reference integrity. Extend client receipt/controller and real-Yjs chronological history tests for deletion orientation, unknown GET-only recovery, peer-preserving native history and malformed receipts.

Root owns Git/index, service/DB leases and client integration. Delegate shared/server implementation and tests with explicit file boundaries; no agent commits, migrates the local DB or starts services. Run focused gates and required `bun run check` after final source edits. Apply only verified migration with the root service lease. Actual desktop 1440×1000/narrow 390×844 two-account acceptance covers creator-independent Delete, Cancel/focus, Undo/Redo with unrelated peer Summary, stale review, unavailable gap, lost-response one-POST/one-GET recovery, saved/history rendering and exact read-only durable integrity. Record precise limits, small focused commits and verified coherent origin/main push; then continue the ordered build.
