# Guarded Document Section ordering

Status: verified, 2026-10-02. Builds on verified slice 017 (`90330dc`).

## Purpose and scope

Project editors (Admin, Owner, Member) can move an existing Document Section with all its blocks attached, including empty Sections, then Undo/Redo their own confirmed move. Preserve Section/block IDs, nested labels/bodies, media, annotations and source metadata. Step numbers derive from the resulting reading order. No Section creation/deletion, block duplication/deletion, drag, Demo ordering or Publication work in this slice.

Read product, product-spec permission matrix, authoring-spec, document-ordering-flow, distribution-spec and architecture; accepted decisions 12–14 govern live collaboration, actor history and retained state. Actual Doop populated ordering `5WxbLSdmEG` / `NIwajs19Qx`, blank `5uM2q_lH5L` / `bm8FgbAFrB`, and failure `acToprI-fy` / `VBzrUZgPYU` were inspected. There is no dedicated Document Section ordering frame in the reference index: adapt the established ordering Dialog and narrow composition with readable Section titles/positions, retaining the focused editor and shared controls. Design targets outside this subset stay deferred.

## Shared contract

Schema version 1 is unchanged. `DocumentSectionPlacement={previousSectionId:string|null,nextSectionId:string|null}` names an exact gap with the moving Section excluded. `DocumentSectionMove={sectionId,source,destination}`. `documentSectionPlacement(draft,id)` returns current neighbors. Server-only `moveDocumentSection(doc,move,origin)` validates exact known fields, current source, adjacent destination and non-no-op before changing only `sectionOrder`; returns `{before,after,fromPosition,toPosition}` with 1-based positions. Original nested maps/arrays/fragments stay identical. Raw client Section order edits remain rejected.

## Server and data

GET/POST `/api/contents/:id/section-move-operations/:UUID`; GET requires `generation=N`. POST exact `{generation,move,expectedRevision,expectedMoveOperationId}`: forward uses fresh positive revision/null operation; inverse uses null revision/latest confirmed Section-move UUID. Receipt `{operationId,sectionId,before,after,generation,revision}` plus authoritative `{content,draft,stateBase64}`; POST also `recovered`.

Migration 011 stores a ULID receipt row with actor-scoped UUID/proposal digest and latest Section-move index. Inverse validates the latest Section move actor/UUID and that its saved destination equals the current exact source. The requested destination must be a current exact gap. Do not require the latest receipt’s former source as the destination: after two own moves and Undo of the second, that would incorrectly block Undo of the first. Editors already have permission to reorder; the latest actor/UUID/source guard prevents overwriting peer moves without inventing a narrower inverse capability. Peer move away/back conflicts; child body edits or block moves do not themselves invalidate a Section inverse. Neighbors changing still conflict. Use existing admission before bounded body parsing, room-tail before SQL locks, loaded-room pin, fresh portal/session/Project/generation/lease checks and atomic state/projection/revision/audit/history/media/receipt before apply/fan-out. Recovery returns current authoritative state, never unsafe non-owner absence. Purge keeps only actor/UUID tombstones; no new retention policy.

## Client and UI

Reuse DraftStructureController for immutable UUID/ACK flush/status-before-replay behavior. Add Section move entries to the same 100-group chronology, with original orientation and a separate latest own Section receipt guard per retained Section; never track remote Section array transactions as native Undo. Selected Section exposes Move this Section. Existing shared Dialog/Button/Select show current position, full attached block count, Move up/down with edge explanations, exact destination position and last confirmed order. Keep selection stable; restore trigger focus and announce confirmed position. Single-Section Documents explain the boundary.

Pending/unknown operations disable conflicting edits/navigation and retain a frozen human proposal. Definite rejection retains destination for review; unknown outcome offers exact Check status. Authority/generation loss clears private controller context and closes the panel. History conflicts retain explicit Skip; local native body correction still works. Desktop/narrow controls stay keyboard reachable within the bounded Dialog. No new primitive/dependency is required.

## Verification

Test-first shared regressions cover unit moves with original nested identities/metadata, empty and first/last positions, peer body convergence, stale source/destination/no-op/malformed atomic rejection. PostgreSQL/HTTP/provider checks cover durable receipt/audit, duplicate/recovery, latest inverse and peer away/back, unrelated child edits, raw-order rejection, fresh authority/generation/final-owner rollback, status queue/pin and purge. Client checks cover mixed native/block/Text/Section chronology, exact unknown recovery and bounded history.

Run affected checks and required `bun run check`. Actual synthetic two-account desktop/narrow QA covers unit order, Step numbers, body identity/peer edits, Undo/Redo/conflicts, lost response, single-Section boundaries, keyboard/focus and accessibility. Record screenshots, limitations and verified origin/main checkpoint before advancing the overall application build.

## Recorded implementation evidence

Migration 011, the guarded Section command/receipt store, shared identity-preserving helper, client controller, chronological history and selected-Section Dialog are implemented. Two test-first regressions resolved chronological inverses after repeated own moves and preserved attached nested authoring nodes. The client keeps a separate latest own Section receipt per retained Section; peer receipts never become its inverse authority.

Automated verification: all 17 real server files pass **169 tests / 2,987 assertions** (`/tmp/ossie-server-all-018.log`); the affected seven files pass **52 / 641**, including Section operations **9 / 105**. Client/shared pass **57 / 489** across 15 files (`/tmp/ossie-client-shared-018.log`), including four shared Section tests / 38 assertions and mixed native/semantic chronological history. Required `bun run check` passes (`/tmp/ossie-check-018.log`). The last change only shortens recovery review copy; it was included in that build.

Actual two-account Chromium checks used a disposable three-Section Document containing two captured Steps, an explanatory Text and an empty Section. Two own Section moves followed by both Undo actions and both Redo actions preserved the original mounted body fragment, metadata and derived Step numbers. Peer body edits survived an inverse. Peer Section move-away/back refused the older inverse, retained the action and allowed explicit Skip. A duplicate generic error discovered during that check was removed; the final browser check showed one persistent history message. A one-Section Document exposes a disabled move control with its boundary reason. The empty Section moved and undid successfully with attached-block count zero.

Two successful narrow POST responses were deliberately dropped after durable commit. Each frozen proposal recovered through its exact GET without another POST. Operation UUIDs were `aaad60ce-7464-4c80-beda-1b43794d18cf` and `f53ed854-00de-4a4a-8411-973afa67a887`. The first exposed long review-button copy clipping the recovery footer; shorter copy resolved it. Final measurements were page 390/390 and Dialog client/scroll width 386/386. Keyboard Tab reached Check Section move status, and Enter recovered the operation with trigger focus restored. Final read-only SQL inspection found revision 18, 16 Section receipts/16 Section audits, 18 retained history states and two protected assets; captured Step metadata matched the initial state.

Actual normal Dialog checks at desktop 1440×1000 and narrow 390×844 kept forward/reverse Tab within the Dialog and restored trigger focus on Escape. Axe found zero violations: desktop had two incomplete categories (inert guards and obscured/disabled contrast), narrow one (inert guards). The recovered narrow Dialog also had zero violations and one incomplete inert-guard category. These still require manual interpretation; no all-clear automated accessibility claim is made.

Visually inspected final artifacts: `/tmp/ossie-ossie-extension009-section-dialog-final-018.png`, `/tmp/ossie-ossie-collab013-section-dialog-final-018.png`, `/tmp/ossie-section-lost-response-fixed-narrow-018.png` and `/tmp/ossie-section-recovery-footer-narrow-018.png`. Six actual Doop frames listed above were inspected; adapting the existing ordering composition remains an explicit reference gap.

No actual Section-specific server-stop recovery, all-theme, 200% zoom, drag, paste or online body-overflow claim is made. History and proposals remain in-page only. Section creation/deletion, broader block controls, Demo ordering and the remaining application build are still deferred. This checkpoint does not establish completion of the overall goal.
