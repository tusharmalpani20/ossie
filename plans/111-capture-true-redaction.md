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

## Protected extension recovery continuation — 2026-10-08

Extend frozen Finish with an optional receipt UUID for both kinds/destinations,
preserving exact legacy absence and already persisted UUID casing. Introduce an
optional capture-local redaction record with one immutable pending UUID/proposal
and at most200 latest confirmed results, distinct by original action. Persist no
additional pixels. Pending copies are separate from unconfirmed screenshots and
Finish; creation cannot start while either is unresolved. Strict local shape,
copied storage reads and bounded quotas do not establish server asset ownership.
Every network outcome/selection must still resolve exact server scope/digest.

Fixed transport methods canonicalize and copy intent before asynchronous work,
hash it with WebCrypto, validate exact receipt envelopes and recheck the original
current credential after successful bounded JSON/image reads. Credentials and
arbitrary fetch paths stay out of UI messages. A timeout or malformed success is
unknown; exact GET never silently resends POST. Retain pending bytes on failure,
and restore original actor/instance authority before recovery. Review selections
are explicit and separate from immutable created Library copies.

Before mounting broker/controllers, add admission regression for a status GET
while its original POST body is still being streamed. The actor/UUID lock must
cover body consumption before tenant locks, so Check cannot report false absence.
Use the current capture-action lock order and durable reservation strategy.

Actual UI references inspected by the bounded read-only agent: capture review
`TwL6wYsiqf`/`ZnfBexRmB-`, Document confirmation `9EaSdrcNaZ`/`kmkfKgQujj`,
definite failure `OzKYslh8QH`/`D8s8ik4QEb`, and shared state atlas
`a6GKor2wn8`/`Dc6xm_pXb_`. Document-specific Step-save copy cannot describe capture
creation/selection or unknown outcomes. Capture-specific confirmation/result/Check
adaptations are still required before UI implementation. Shared single-region
source geometry must additionally support downscaled capture thumbnails without
treating thumbnail size as source geometry. No browser/UI acceptance is claimed yet.

## Protected extension primitives result — 2026-10-08

The streamed Request regression first fails for the intended false absence:
actual API body reading begins, the second login's real HTTP Check returns200/null,
and the first request later creates201. Actor/UUID serialization now starts before
body consumption and before tenant locks, following capture upload admission.
The corrected test returns the same committed receipt only after the held body
finishes. This uses a modeled Request stream and real authorization/API/PostgreSQL;
it does not establish native network cancellation timing. Final full server cohort
passes12 tests/433 assertions in `/tmp/ossie-capture-redaction-stream-green.log`.
The source defect/fix checkpoint is `596ec52`.

Shared transient intent validation copies strict data before asynchronous work
without invoking accessors; canonical bytes remain exact. Protected recovery storage
keeps one pending proposal and a bounded unique result map, rejects simultaneous
unconfirmed screenshot/Finish and freezes pending bytes/results during recovery.
Stored result shape cannot independently attest original ownership or proposal
digest; fresh server resolution remains mandatory. Frozen Finish now round-trips
redaction references for new/existing Document/Demo and refuses replacement of an
unknown proposal. Legacy absence and already saved UUID casing remain exact.

Fixed transport Create/Check and operation-bound preview methods validate copied
intent, compute WebCrypto digests, check strict response envelopes and recheck
the captured original credential after bounded successful JSON/WebP reads.
Credential replacement withholds the result; explicit authority failures retain
their status. Malformed/unconfirmable successes remain unknown. GET never
automatically resends POST. Existing original preview/JSON authority lookup behavior
is unchanged. These tests model Chrome permissions/fetch, not installed capture.

Final root client/shared native run passes81 tests/947 assertions across8files in
`/tmp/ossie-capture-redaction111-client-native.log`. Required `bun run check` exits0
in `/tmp/ossie-capture-redaction111-client-workspace.log`, with existing bundle
advisories. Independent cleanup confirms no owned redaction schema/media remains;
main ledger stays70. Local checkpoints: `e409a6e` (intent copying), `07e7c54`
(storage/frozen Finish), `df931dd` (transport). The unrelated destination-choice
test edit remains unstaged. No deployment or remote push occurs.

The production CaptureController now invokes these primitives and exposes copied
redaction recovery state. It persists immutable UUID/proposal intent before POST,
checks its own canonical digest and exact receipt scope, and recovers by GET only.
Confirmed absence requires another explicit Create. Pending intent gates capture
events, Resume, Review and Finish; explicit offline whole-capture Discard remains
available. Derived preview requires a known same-action receipt. Successful Finish
clears staging recovery for both kinds and destination types.

Review caught a stale explicit Check stopping replacement recording before session
validation. Its regression first fails on the heartbeat, then passes after moving
the stop behind exact session validation and pending-work detection. The affected
controller/storage/Finish cohort passes58 tests/769 assertions in
`/tmp/ossie-redaction-controller-111-stale-check.log`; root controller checks pass29
tests/306 assertions in `/tmp/ossie-redaction-controller-root-review.log`. These
use the real controller/storage with modeled browser/transport, not installed
Chrome or SQL. At this controller checkpoint broker dispatch, Doop-reviewed
controls and native acceptance remain incomplete; stored receipt shape alone cannot
grant media authority.
Required `bun run check` exits0 in
`/tmp/ossie-redaction111-controller-check.log`. Controller checkpoint: `778d927`.

## Production broker and shared region stage

The broker copies strict messages synchronously before readiness yields, retains
the original actor/instance/Project and reads authority plus the protected record
together before dispatch and before reply. Controller mutations are allowed only
when their returned state matches the newly saved record; derived preview requires
an unchanged record. Private diagnostics are withheld while deliberate HTTP status
is retained. The production-background cohort passes86 tests/258 assertions in
`/tmp/ossie-redaction-broker-final.log`. Chrome storage/permissions and HTTP are
modeled; this is no installed-extension or SQL claim.

The existing portal CropStage, its stage styles and collapsed-drag helper now live
in shared UI with portal compatibility re-exports. Checked thumbnail dimensions
reuse the existing source/preview matcher; source-relative pointer and keyboard
geometry is retained. Root combined controller/background/crop checks pass58
tests/443 assertions in `/tmp/ossie-redaction111-runtime-root.log`. Capture-specific
Doop references, mounted review controls and composed browser acceptance remain
the next integration work.
Required `bun run check` exits0 in `/tmp/ossie-redaction111-runtime-check.log`,
with existing bundle-size advisories. Local focused checkpoints: `3770943`
(broker) and `448d163` (shared stage). No remote push or deployment occurs.

## Existing Draft redaction acceptance

Actual HTTP/PostgreSQL plus two authenticated loaded collaboration rooms now prove
existing Document and Demo Finish selects the exact derivative for one action and
the legacy original for another. Original action/asset rows and bytes stay intact.
Exact Finish replay adds no assets, state, History, Audit or actor notification.
Guarded actor batch Undo/Redo preserves peer summary edits, native inserted unit
identity and derivative protection in retained Draft/History. Library Delete
returns409 while that media is retained. Both providers remain authenticated and
connected through the operations; close messages occur during intentional teardown.

Root run passes2 tests/126 assertions in `/tmp/ossie-existing-redactions-root.log`;
agent settled evidence is `/tmp/ossie-existing-redactions-final.log`. Final retained
revisions are1–5 with two inverse receipts and one redaction receipt per cohort.
All owned providers/services/schemas/media are cleaned. Test checkpoint: `626289e`.
These use synthetic PNG uploads and actual service inverses, not mounted editor
Undo or installed browser capture authority. Main database remains unmigrated071.

## Mounted copy workbench and saved diagnostic correction

Local `1b19a19` mounts a source-relative shared region stage, explicit Create
confirmation, exact unknown-outcome Check and separately verified copy selection.
The original remains selected until Use redacted copy. A pending UUID locks the
area and close/Finish actions; whole-capture Discard remains separate. Restart
recovery does not require downloading the original. Checked fit-inside thumbnail
rounding preserves source dimensions and source-pixel keyboard increments.
Receipt, preview and callback guards retire replacement contexts; definite401/403
immediately hide private pixels before metadata recovery/connection refresh.
Distinct outcome headings receive focus without repeated preview-load focus.

Root actual-component Chromium regressions pass15 tests/70 assertions in
`/tmp/ossie-redaction111-final-mounted.log`. The browser broker is synthetic;
these do not prove installed Chrome permissions or actual HTTP/SQL integration.
Required `bun run check` exits0 in
`/tmp/ossie-redaction111-final-workspace-check.log`, with existing bundle-size
advisories. Test-owned browser/listener/temporary files close and are removed.

Local `6752de7` fixes a reproduced saved-diagnostic leak: a modeled private server
error was withheld in the first broker reply but persisted in later captureState.
The controller now saves fixed recovery text rather than raw server/storage
diagnostics, retaining intentional response status and pending intent. The real
background/controller modeled cohort first fails the private saved-state assertion,
then passes48 tests/363 assertions (`/tmp/ossie-redaction-privacy-green.log`).

## Approved local database readiness

The populated local `ossie_rebuild` database is now at071. Before applying only
the additive capture-redaction migration, pg_dump creates and pg_restore validates
the private0600 archive
`/tmp/ossie-local-upgrade-088-0utaBa/before-migration.dump` (directory0700).
The guarded explicit runner `/tmp/ossie-local-upgrade-071.ts` checks the exact
pending ledger, migrates transactionally and verifies identical row hashes across
every original public application table. New receipt/derivative tables are empty.
Evidence: `/tmp/ossie-redaction111-local-backup.log` and
`/tmp/ossie-redaction111-local-upgrade.log`. No application maintenance, deployment
or media deletion ran. Earlier main-ledger70 statements describe prior checkpoints.

## Production review composition

Local `a9520ab` wires both-kind new/existing review to the copy workbench, exact
derived preview and frozen Finish operation references. Explicit image selection
invalidates prior Finish and existing-gap review; Use original omits the reference.
Exact restart Check keeps the workbench mounted for explicit recovered selection
or preserves the candidate for reviewed retry after confirmed absence. Definite
redaction access loss clears the private parent review and requests connection
refresh; the original durable recovery remains. A deadline timer retires expired
private review without a poll or new parent props. Pending-sign-in/exchange/signout
states also withhold it. Whole-capture Discard copy includes retained derivatives.

The bounded `/tmp/ossie-capture-composed-111` fixture mounts real CaptureControls,
CaptureReview, CaptureRedaction, shared CropStage, CaptureController and
CaptureStorage. It models typed transport and the runtime adapter: this is not
production-background, installed Chrome permission or SQL acceptance. Native
Chromium checks pass new/existing Document/Demo Create→explicit select→frozen
Finish, destination recheck, original selection omission, unknown exact GET,
restart without original preview, definite422/GET absence and reviewed retry,
command/derived-preview403 masking, real deadline/signout retirement and explicit
offline whole-capture Discard. Intent is durable before POST; Check adds no POST.
ArrowRight moves one source pixel (1/1200 within floating-point tolerance).

Root inspected final420/320 confirmation/success and narrow focused action
screenshots against the previously inspected capture-specific Doop references.
Native Tab scrolls narrow Edit/Create/Cancel above the sticky footer: observed
bounds398–442,452–496 and464–508 with footer700. Use copy is452–496. The full
confirmation requires normal scrolling; top-aligned screenshots alone do not
prove action visibility. Scoped workbench axe reports zero violations/incomplete
checks; this does not claim full review/App-shell/all-theme/zoom/touch accessibility.
Driver inputs, browser transcript and synthetic screenshots remain in that owned
temporary evidence directory. Early no-dispatch click and stale-label timeouts
are harness observations excluded from production failure claims; final native
focus/Enter/Tab paths are verified. No publication or installed recording occurs.

Final composed proof: `/tmp/ossie-capture-composed-111/proof.md`. Its owned named
browser closes and server handle90192 terminates exit130; root independently
confirms listener43872 absent. The user browser is untouched. Native installed
recording/permissions/restart, full theme/zoom/touch/accessibility and broader
release acceptance remain required. All checkpoints remain local.

## Six-theme workbench follow-on

A fresh actual-component matrix covers all six Organization themes at420 and320:
12 cells/48 phase renders with loaded expected body/display fonts and no horizontal
overflow. Actual Doop theme comparison `vDZBVt6gLB` is inspected. Twenty-four
scoped confirmation/rejection axe scans report zero violations/incomplete checks;
normal text/control contrast minimum is4.961:1. Twelve source-focus cases verify
3px outlines with minimum5.211:1, native Enter/Arrow/Shift/Alt behavior and exact
Check without another Create. Disabled controls and screenshot content are outside
the measured normal-text contrast set.

Root reviews actual theme contact sheets and verifies current component/CSS hashes
against `/tmp/ossie-redaction-six-theme-111-audit/evidence/manifest.json`. Settled
unknown sheets supersede transient-opacity initial captures. Production stays
unchanged. Main/focus runners exit0, named browser closes, and root independently
confirms ports40409/46817 absent. Ephemeral fixture/bundle files are removed;
credential-free reports/metrics/screenshots remain. This is synthetic UI broker
evidence, with full-scroll layouts, not server authority, screen-reader, browser
zoom, forced-color/reduced-motion, Organization settings or whole-app WCAG proof.
