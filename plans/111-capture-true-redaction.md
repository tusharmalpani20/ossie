# Capture review True Redaction — slice111

Status: implementation in progress. This extends capture review; it does not claim
installed-extension or whole-application acceptance.

## Contract and scope

Follow accepted decision18, authoring/extension media contracts and the existing
Document pixel renderer. A confirmed action keeps its immutable original Media
Asset. Explicit True Redaction creates a same-Project derivative with removed
pixels. Finish selects only a derivative resolved from an actor-owned receipt for
that exact Capture Session/action/original. No client-supplied replacement asset
can grant that authority. Support captured Document and Demo images; Document
annotations remain their existing separate presentation field.

The proposal binds the original session, action and source asset, one normalized
source-relative region and explicit confirmation. Fixed canonical JSON binds
exact intent without trimming or rounding geometry. Actor/UUID receipt recovery
must check current extension session, instance/origin and Project access. Changed
intent conflicts; status is GET-only and replay never renders twice. Receipt
validation must check the frozen scope and digest before displaying or applying
a result. Legacy Finish omission retains its exact proposal bytes.

## Database and server

Add a forward migration for actor/UUID derivative receipts and minimal associated
capture derivative asset identities. Keep action asset associations immutable.
Serialize ordinary authority and original live-session checks using current lock
order. Reuse bounded all-frame pixel removal, verified retained byte/hash/source
dimensions and durable file-cleanup reservations. Commit derivative, capture claim,
receipt, targeted Audit Event and Project revision atomically; do not invent a
Draft edit or publication. Active/paused review can create a copy; discarded,
finished or expired sessions cannot create new copies. Exact recovery cannot grant
fresh Finish authority.

Resolve optional Finish redaction operation references on the server, rechecking
actor/session/action/source/Project and protected derivative availability. Reuse
both new and existing Finish inputs and their existing reference handoff. Extend
private thumbnail authorization using exact receipt identity, not arbitrary media
URLs. Original and derivative dimensions must agree.

Discard releases capture protection without immediate Library erasure. Expiry
scrubs private derivative proposals/receipts and considers only that capture's
associated derivatives under existing unreferenced/manual-reuse protections.
Keep minimal asset identities across bounded cleanup retries. Explicit asset
deletion and Project purge scrub receipts and remove associations safely.

## Client and UI

Extend fixed broker routes and protected frozen Finish recovery with validated
operation references. A separate region candidate uses shared source geometry,
controls and explicit confirmation. State the original was already uploaded and
may remain in Library/history; a visual Blur never counts as pixel removal.
Keep applied annotations separate. Copy creation, result selection and Finish
remain distinct, with unknown outcome locking retries until exact Check. Retire
callbacks and discard late results on actor/instance/session/action changes.
Cancel does not imply deletion of an already confirmed Library derivative.

Before UI work inspect Doop capture review `TwL6wYsiqf`/`ZnfBexRmB-`, existing
redaction confirmation `9EaSdrcNaZ`/`kmkfKgQujj` and failure
`OzKYslh8QH`/`D8s8ik4QEb`, plus shared anatomy/theme references. Add necessary
capture-specific state adaptations before implementation. Verify actual runtime
at desktop/narrow widths with keyboard access and reachable fixed actions.
Retake remains a separate subsequent capture operation.

## Verification and delivery

Start with strict proposal/receipt regression tests: source/scope/digest mismatch,
malformed geometry/UUIDs and foreign/private fields. Then real authorized HTTP/SQL
fixtures prove pixel removal, unchanged original/action rows, one receipt/asset
under concurrency/replay, authority loss, rollback cleanup, Finish into both kinds
and existing destinations, and bounded expiry/manual-reuse/purge behavior. Mounted
broker/UI checks prove fresh geometry, late/unknown outcomes and frozen recovery;
these do not substitute for native installed capture acceptance. Run affected
tests and `bun run check`; record cleanup and remaining limits. Use small local
commits and preserve the unrelated destination-choice test edit.
