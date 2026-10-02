# Chronological repeated block moves

Status: investigating, 2026-10-02. Builds on verified Section ordering checkpoint `8a39dc3`.

## Purpose and boundaries

Restore the accepted actor-scoped chronological Undo/Redo contract when an editor moves the same Document Step/Text more than once. Existing inverse code requires the referenced latest receipt's former source to equal the destination, and the client passes the selected entry's receipt rather than the latest own block move. Reproduce the suspected failure before implementation. Project editor permissions, exact current placement validation, peer move-away/back refusal and preserved body/media identity must remain enforced.

No new schema, endpoint, UI primitive, dependency, Section creation, general deletion, drag or Demo feature. Governing authoring/order/architecture and accepted actor-history rules are unchanged. Reuse the actual ordering frames inspected for slice 018; this correction changes history behavior, not visual composition.

## Proposed smallest correction, subject to regression

Server block inverses should guard the latest block-move actor/UUID and saved destination matching the exact current source. The shared helper must still validate the requested destination as a current exact gap. A separate latest own block-move map should advance on confirmed moves/inverses and remain distinct from the Text structural map: a lifecycle receipt is not a move receipt. Retain each historical action's original orientation. Prune guards with the 100-group retained chronology and clear on disposal. Never adopt a peer receipt.

Migration 009 receipt, atomic room/lease/authority/state/audit/history/media boundaries and Text lifecycle latest-structural guards stay intact. There is no change to a role's ability to reorder.

## Verification and acceptance

First demonstrate failure through real HTTP/provider/PostgreSQL repeated own moves and the public actor-history interface. Then verify both Undo actions and both Redo actions, native prose interleaving, Text lifecycle interleaving, exact current placements and peer-away/back refusal. Run affected server/client/shared tests and required `bun run check`. Real two-account desktop/narrow browser QA must confirm chronological history, identity, conflict/Skip and keyboard access using existing controls. Record evidence and limits, make focused commits, then push a coherent verified checkpoint before advancing.
