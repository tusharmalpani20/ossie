# Guarded Document block ordering

Status: bounded implementation verified, 2026-10-02. Builds on 015.

## Smallest useful path

Project Members, Owners and Organization Admins can move an existing Step or Text within its section or into another existing section. Stable block IDs, bodies, source URLs, annotations and protected assets remain unchanged. Step numbers derive from the resulting order. Named Move up/down and an explicit destination gap use a shared Dialog, including narrow layouts and empty destinations. Section creation/moves, duplication/deletion and drag handles follow later; no enabled control implies they ship here.

Governing contracts: product/product-spec, authoring-spec, document-ordering-flow, distribution-spec, architecture and accepted decisions 12–14. Actual ordering frames 5WxbLSdmEG/NIwajs19Qx, saved DpMVqKfsTC/8_OU-4fyqo and generic failure acToprI-fy/VBzrUZgPYU were inspected during 015 preparation. The implementation reuses packages/ui Dialog, Select, Button and named error/recovery anatomy; the actual listed references were inspected. No order-specific failure pair is indexed.

## Persistence and collaboration

Native scalar-ID Y.Array moves are unsafe: concurrent moves duplicate membership, and native Undo can duplicate membership even after sequential peer moves. Keep raw collaboration structure restrictions. Generate moves on a validated server scratch document; join the existing room tail before taking database locks. Require the single-owner lease and fresh portal session, Project authority and Draft generation. Commit bytes/projection, revision, actor audit, retained history, media protection and actor-scoped operation receipt atomically before applying the committed delta to the room. Preserve schema version 1.

Each proposal names a stable block, exact source neighbors and exact destination neighbors after excluding the moving block. Reject missing/stale anchors and no-ops without relocation. A forward proposal checks a refreshed revision after pending local updates are acknowledged. Guarded Undo/Redo additionally checks the latest successful move identity for that block, preventing an inverse from reversing another actor's later move even if it returned to the same position. Unrelated body edits survive an inverse.

An independent UUID identifies each immutable proposal. Serialize submit/status for the actor and scope before checking absence. Unknown outcomes retain their exact proposal and identity until receipt recovery or confirmed absence; never mint a replacement while a prior outcome is unknown. Purge strips private receipt data while preventing resurrection. GET/POST `/api/contents/:id/move-operations/:operationId` returns `{operation,content,draft,stateBase64}`; POST adds `recovered`. GET requires the generation. The receipt retains the original before/after placements and committed revision, while returned Draft/state always describes the current durable state. POST requires a loaded room; cold status reads remain freshly authorized under the owner lease.

## Client history and recovery

One chronological session history combines native label/body/Text-insertion actions and guarded semantic moves, bounded to 100 grouped actions. Native body keyboard Undo invokes that controller. Received server moves use a remote origin and never enter native array Undo. Stop native grouping at semantic boundaries; preserve binding selections and release retained native payloads when actions are evicted.

Flush and await pending writes before a move/inverse. Retain the proposed destination visibly until confirmation without mutating authoritative arrays. Saving/uncertain/conflict states block another ordering action; offer exact-status recovery, explicit destination review and explicit discard of confirmed-uncommitted proposals. Navigation warns about pending work. Permission loss clears private content and closes ordering controls; generation replacement cannot replay a proposal into the new Draft.

Native label/body/Text-insertion Undo is preflighted on a scratch document. A Text insertion followed by a semantic move can make its native inverse unavailable; it remains in history with an explicit Skip action rather than applying invalid membership arrays. Unified history and unconfirmed proposals remain in browser memory only; browser-process restart recovery is not implemented.

## Verification

Shared tests exercise exact within/cross-section placement, empty destinations, unchanged nested object identity/body/media, no-op/stale atomic rejection and valid replicated state. PostgreSQL/HTTP/provider tests cover atomic audit/history/receipts, duplicate replay, unknown response recovery, stale anchors/revisions, peer move followed by actor Undo, away-and-back guards, fresh authority, generation and lease failure, purge tombstones and two-account propagation. Unified-history tests cover interleaved native/semantic actions, redo invalidation, 100-group retention, pending and failed inverse behavior.

Run affected checks and bun run check. Actual synthetic accounts verify moves, Step numbering, body preservation, peer conflict/Undo, a lost successful response and server interruption. Inspect desktop/narrow screenshots, keyboard/focus and accessibility; record exact evidence and limitations. Commit small logical changes and push only a coherent verified checkpoint to origin/main.

### Recorded results

The full server regression passes 155 tests / 2,802 assertions across 15 files; shared/client checks pass 38 / 321, and focused client checks pass 15 / 115. `bun run check` passes. Server ordering contributes eight / 103, including atomic audit/history/receipt rollback, final owner loss, lock-wait expiry, streamed submit/status admission, fresh tenant/session/origin/generation checks, non-owner/cold denial, purge tombstones, peer away/back and disconnect during commit followed by revision-correct reload.

Actual two-account Chromium checks at desktop 1440×1000 and narrow 390×844 cover within-section moves, an empty cross-section destination, derived Step numbers, peer-body-preserving Undo and keyboard Redo. A peer move away and back rejected the earlier actor's Undo. A successful move response was deliberately dropped; exact GET recovery found the original operation with one receipt and one move audit. With the real server stopped, a 100,001-character local body proposal was undone locally; after restart the editor reported All changes saved with peer text/order preserved. This interruption/recovery scenario does not establish online body-overflow or paste behavior.

Desktop/narrow axe checks found zero violations with two/one incomplete manual-review categories respectively (inert focus guards and desktop overlapping contrast). Actual forward/reverse Tab wraps inside the Dialog at both widths; narrow Escape closes the clean Dialog and returns focus to Move this block. Narrow page width is 390/390, and keyboard focus scrolls the footer into view. Latest-build explicit Skip clears the rejected inverse error and restores All changes saved. SQL inspection confirms one receipt for the deliberately dropped response, matching move/audit counts, two protected assets and unchanged captured Step metadata.

The named Move controls deliberately precede the target drag handles. Six-theme checks, zoom, online overflow and paste remain unverified. Section creation/moves, duplication/deletion and broader structural authoring remain excluded. The overall application goal remains active.
