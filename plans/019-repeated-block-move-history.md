# Chronological repeated block moves

Status: verified, 2026-10-02. Builds on verified Section ordering checkpoint `8a39dc3`.

## Purpose and boundaries

Restore the accepted actor-scoped chronological Undo/Redo contract when an editor moves the same Document Step/Text more than once. Existing inverse code requires the referenced latest receipt's former source to equal the destination, and the client passes the selected entry's receipt rather than the latest own block move. Reproduce the suspected failure before implementation. Project editor permissions, exact current placement validation, peer move-away/back refusal and preserved body/media identity must remain enforced.

No new schema, endpoint, UI primitive, dependency, Section creation, general deletion, drag or Demo feature. Governing authoring/order/architecture and accepted actor-history rules are unchanged. Reuse the actual ordering frames inspected for slice 018; this correction changes history behavior, not visual composition.

## Proposed smallest correction, subject to regression

Server block inverses should guard the latest block-move actor/UUID and saved destination matching the exact current source. The shared helper must still validate the requested destination as a current exact gap. A separate latest own block-move map should advance on confirmed moves/inverses and remain distinct from the Text structural map: a lifecycle receipt is not a move receipt. Retain each historical action's original orientation. Prune guards with the 100-group retained chronology and clear on disposal. Never adopt a peer receipt.

Migration 009 receipt, atomic room/lease/authority/state/audit/history/media boundaries and Text lifecycle latest-structural guards stay intact. There is no change to a role's ability to reorder.

## Verification and acceptance

First demonstrate failure through real HTTP/provider/PostgreSQL repeated own moves and the public actor-history interface. Then verify both Undo actions and both Redo actions, native prose interleaving, Text lifecycle interleaving, exact current placements and peer-away/back refusal. Run affected server/client/shared tests and required `bun run check`. Real two-account desktop/narrow browser QA must confirm chronological history, identity, conflict/Skip and keyboard access using existing controls. Record evidence and limits, make focused commits, then push a coherent verified checkpoint before advancing.

## Recorded result and evidence

The real HTTP/provider regression reproduced Undo1 returning 409 after two own moves and a successful Undo2 (`/tmp/ossie-block-chain-red-019.log`). The public client-history regression separately reproduced a missing latest move argument. The server now guards the latest move actor/UUID and current exact source; the shared helper still validates the exact destination. Client history keeps a separate latest own move map alongside Text structural and Section maps, preserving original action orientation and pruning with retained move entries. There is no database/API change.

Affected real server tests pass **38 / 480 assertions** across moves, Text lifecycle, Section moves, collaboration store and rich bodies (`/tmp/ossie-block-chain-affected-019.log`). The new server regression verifies nonempty attached body/identity, both inverses and both Redos, two-provider propagation and exact audit/history/receipt counts. Existing peer-away/back and authority/atomicity checks remain green. Client/shared pass **58 / 515** across 16 files: client 25 / 229 and shared 33 / 286. The new rich-binding chronology regression contributes 26 assertions and covers Text lifecycle receipt separation, native prose, identity, conflict retention and explicit Skip. Required `bun run check` passes after correcting an inferred null-only placement type in the test (`/tmp/ossie-check-019.log`).

Actual two-account desktop 1440×1000 and narrow 390×844 Chromium checks passed. An existing Text moved Workflow→Review→Empty notes, then both Undo and both Redo actions reached their exact saved placements with the same mounted fragment. A peer appended prose; own inverse/Redo preserved it. Peer move-away/back refused the earlier own action at its original gap. A duplicated controller/history error found during this scenario was fixed by applying the existing Text/Section history-message treatment to block errors. Final-build conflict verification showed exactly one persistent alert, unchanged prose/order, retained history and successful explicit Skip.

On narrow, a new managed Text was created with native prose, moved twice, then both moves, prose and insertion were undone. The hidden record retained its original body fragment. Redo restored insertion, prose and both moves using the correct distinct guards. Final body was “New Text survives two moves and full Undo Redo.” and the same fragment; page/viewport width were 390/390. Final desktop keyboard Ctrl+Z twice and Ctrl+Shift+Z twice also reached the exact saved placements.

Read-only database verification found revision/history 47, 22 block receipts/22 block audits, three Text lifecycle receipts, the unchanged 16 Section receipts/audits and two protected assets. Captured Step metadata matched the initial history state. Final editor axe audits found zero violations; desktop has one incomplete contrast category for two clipped outline rows, narrow none. Visually inspected screenshots: `/tmp/ossie-repeated-block-history-desktop-019.png`, `/tmp/ossie-repeated-text-history-narrow-019.png`, `/tmp/ossie-block-history-conflict-narrow-019.png`.

No new frame composition was introduced; actual ordering frames inspected in slice 018 remain the reference. Animated Select opening required current snapshots/expanded-state waits during automation; locator misses were not application failures. No new lost-response, server-interruption, all-theme, zoom, paste or online-overflow claim is made. Existing slice 016–018 recovery evidence remains historical. History is still in-page, and the full application build remains active.
