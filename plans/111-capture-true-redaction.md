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

## Server foundation result — 2026-10-08

Shared protocol tests first fail from the intended missing module, then pass with
strict fixed intent, exact receipt scope, copied values, geometry and private-field
checks. Finish parser regressions first refuse the unsupported operation field,
then pass for both new/existing Document/Demo proposals, preserving legacy bytes
and normalizing UUIDs. Final root affected native/source run passes38 tests/517
assertions in `/tmp/ossie-capture-redaction111-native-settled.log`.

The real authenticated HTTP/PostgreSQL fixture first fails at the unmounted route
with404 (all baseline sign-in/capture setup succeeds). Final run passes11 tests/422
assertions in `/tmp/ossie-capture-redactions-final.log`. Two valid extension logins
concurrently create one derivative/receipt/Audit. Exact checks/replay do not render
or write new state; changed intent conflicts. All64 independently known source
pixels verify opaque selected black pixels and identical outside pixels; full
original Asset/action rows and original bytes stay exact. Private derived thumbnail
uses removed pixels, source dimensions and protected headers. Foreign actors and
expired current credentials cannot read the receipt.

Actual new Document/Demo Finish chooses the derivative for its original action and
an unchanged original for the legacy action. Native encoded Draft/projection/GET
agree; wrong actor/session/action receipts, absent receipts and arbitrary asset
overrides reject without partial Content creation. Exact Finish replay returns the
same encoded state without another asset or Audit. A deliberately missing chosen
derivative refuses with409 and retains staging protection.

Paused review permits creation. Discard releases temporary claims without immediate
Library erasure and rejects new copies. Twenty-six real derivatives plus their
source require two bounded expiry batches (25 then2); private receipts are scrubbed
before the second batch, and all54 files enter/drain durable cleanup. A separately
created HTTP Content with an explicitly synthetic Draft-ledger reference protects
its derivative during expiry; this tests retention independently of actual Finish.
Real Library deletion of either source or derivative scrubs its related receipt;
source deletion retains the derivative's minimal expiry identity.

An owned fixture trigger rejects the real Audit insert after both derivative files
are written. All database changes roll back; exactly two files remain covered by
durable cleanup reservations and the ordinary worker removes them. This establishes
transaction/file cleanup, not arbitrary native request interruption timing.

Root existing capture-maintenance/preview PostgreSQL regressions pass10 tests/438
assertions in `/tmp/ossie-capture-redaction111-existing-postgres.log`. Read-only peer
review finds no concrete authority, replay, lock, FK or retention defect. The new
fixture's portal typecheck passes. Independent root cleanup confirms zero matching
schemas and media directories; local main migration ledger remains70. Migration071
is exercised only in owned fresh schemas. No public navigation, Publication,
deployment, remote push or main-schema migration occurs.

Final required `bun run check` exits0 in
`/tmp/ossie-capture-redaction111-workspace-settled.log`, with existing bundle-size
advisories. Final code/test source is settled before this check; subsequent changes
only record this evidence. Local focused commits are `c1b97a0` (plan), `2b08030`
(shared contract) and `1526dfe` (derivative persistence/preview/retention); the
Finish/acceptance checkpoint is `dd487c6`.

Existing-Draft redaction resolution is wired through shared Finish inputs and its
proposal parsing passes, but redaction-specific live-service insertion, retained
batch Undo, Project-purge FK acceptance and broader cancellation/timing cases remain
pending. Extension broker/UI, frozen restart recovery, actual desktop/narrow Doop
comparison and installed-extension capture acceptance remain. Retake is separate.
This is a server foundation checkpoint, not completed extension redaction or Ossie.
