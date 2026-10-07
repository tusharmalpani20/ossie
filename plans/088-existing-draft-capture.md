# Capture into existing Working Drafts — slice088

Status: implementation in progress; no existing-Draft capture UI/server Finish is accepted yet. The full application goal, including both Document and Demo destinations, remains unchanged.

## Authorized original destination SQL acceptance plan — 2026-10-07

Run the prepared production Start transaction against a fresh owned schema/current
migrations with real account/Project/blank target creation and extension sign-in.
For both kinds, concurrent identical Start must freeze one exact original, one
receipt/Audit and one Project increment without changing native authoring/history.
Change only fixture authoring fences: exact original recovery must precede today's
source checks, while new stale Starts and changed UUID intent must refuse writes.
Check foreign Content, wrong kind, missing exact gap, cancelled requests and expired
sessions, with full source/write pins. Existing Start HTTP/UI stays gated until
Finish and the pending navigation/Undo choices integrate. Close owned listener/SQL
and remove only its fresh schema; no media/public Links/Publish or unrelated cleanup.
This tests real SQL locks/persistence for the command, not mounted existing capture.

The accepted actual PostgreSQL run passes3 tests/84 assertions in
`/tmp/ossie-capture-start-088-postgres-accepted.log`. Two separate extension logins
concurrently create/recover exactly one original for each kind. Native Content,
Draft and History rows remain unchanged; one receipt/Start Audit and Project
increment persist. Migration058's trigger refuses replacing the frozen destination.
After fixture-only revision changes, exact recovery still returns the original,
whereas a new stale Start or changed intent under the same UUID refuses writes.
Foreign Content, wrong kind, missing gap, entry cancellation and expired session
also refuse without changing source/session/receipt/Audit/Project pins.

The first assertion omitted baseline `project.created`; corrected to actual setup.
An unnecessary widened test cast initially fails typecheck and is removed. Direct
`expect(SQLQuery).rejects` then hangs: the query must be awaited inside a real Promise.
That run times out, teardown removes its schema, and the remaining verified owned
process is stopped with terminal143. The corrected Promise assertion passes. Catalog
checks confirm the stopped and accepted schemas absent; no fixture is restarted.
These are command tests on empty target Chapters/Sections. Genuine authoring/gap
races, late cancellation/session/lease loss, HTTP/UI Start, media capture/Finish,
batch history/Undo and installed extension remain required.
Required `bun run check` exits0 in
`/tmp/ossie-capture-start-088-workspace-accepted.log`; only test indentation follows.

## Purpose and rules

Finish reviewed confirmed capture actions into an existing authorized same-Project Draft of the originally selected kind. Freeze the Content and Section/Chapter gap before Start; Finish requires a current explicit review of that destination, authoring generation/revision and neighbors. Deleted/hidden/moved/stale destinations never silently become append, another Project or new Content. Keep capture recovery until the original operation is confirmed or explicitly discarded. Existing title/summary, native labels/bodies, images, annotations, Overlays, immutable Publications and Links remain intact.

Governing documents: product/product-spec, authoring-spec17 and capture rules, extension-spec destination/recovery, demo-authoring-spec start paths/navigation, distribution-spec immutable snapshots and architecture capture/room persistence. Current capture-finish.ts/createContent and extension capture types/controller only support new destinations; content-validation rejects an existing destination. Existing shared placement validators, captured payload construction and semantic creation/history boundaries are the reuse points. This scope does not change privacy, retention or permissions.

## Decisions resolved — 2026-10-07

The user chose continuation to the following existing Screen, with Finish only at
the end of the Demo, and one guarded batch Undo action for the inserting author.
See [the accepted clarification](../docs/accepted-decisions-2026-10-07.md). Historical
pending statements below describe earlier checkpoints. Each reviewed batch remains
all-or-nothing in durable persistence. Stale destination requires explicit re-review;
existing labels and Guide destinations are not rewritten.

## Demo batch preparation plan — 2026-10-07

Add the Demo scratch-state insertion adapter alongside the Document adapter.
Share exact visible Chapter gap geometry with destination review. Add fresh
managed Screens/Guides in reviewed order without replacing existing native nodes,
title/summary/cover/cards/Overlay payloads or existing destinations. New Guides
advance within the batch; the final Guide uses Next if any visible Screen follows
in global Chapter order (including across empty Chapters), otherwise Finish.
Count all retained hidden Screens against200 and validate final canonical/encoded
bounds before returning the whole prepared batch. Expose both Screen and Guide IDs
for future receipt/Undo integration; this adapter does not itself authorize,
persist or mount Start/Finish. Test exact gaps, native-container/source preservation,
empty/following Chapters, invalid/hidden/stale gaps and bounds. No SQL/schema/UI
change; broader atomic Finish/actor chronology remains the next integration path.

Demo scratch adapter now uses the shared exact visible Chapter gap kernel,
preserves existing native Screens/Overlays/cards and clones only newly captured
Screens/Guides. New nodes carry managed deletion flags and Guide owner IDs; both
retained Screen and Overlay counts use the existing aggregate200 bound. Last new
Guide uses Next when a visible Screen follows globally, including across empty
Chapters, otherwise Finish. Returned Screen/Guide identities prepare later receipt
and whole-batch history integration; invoking the adapter twice is not recovery.
Initial valid tests expose missing managed Guide owner IDs; source fixes that
grammar failure. Independent focused tests pass6/63 and preserve native identities
after delta merge, existing URL/Finish Guides, Crop and a rich Finish card body.
Exact middle/end/empty gaps, global continuation, stale/hidden/missing targets,
malformed inputs and hidden-record bounds are covered. No SQL/UI Start/Finish or
actor Undo admission changes; full integration and runtime acceptance remain.
Root combined insertion/gap/bootstrap checks pass29 tests/250 assertions in
`/tmp/ossie-demo-capture-insertion-088-combined.log`. Required `bun run check`
exits0 in `/tmp/ossie-demo-capture-insertion-088-workspace.log`, with existing
bundle advisories. No browser-visible change occurs in this kernel checkpoint.

## Atomic existing Finish transaction plan — 2026-10-07

Implement one production transaction command, initially behind the existing route
gate. Caller must reserve the original Content room tail before entering SQL and
provide live owner checks. Fresh extension/capture/Project authority and actor UUID
serialization precede exact recovery. Existing-target parsing preserves original
Content/kind/gap while allowing explicit refreshed authoring fences. Verify saved
Draft identity/fences, loaded-room revision when present, capture revision/deadline
and immutable original images, then prepare the whole Document/Demo batch.
Reuse collaboration persistence for canonical state, causal watermarks, History,
Audit and retained media. Save inserted identities/payloads/causal anchors on the
Finish receipt for later whole-batch Undo, finish the original session and release
temporary claims in the same transaction. Late session/deadline/owner/abort checks
must roll all writes back. Receipt payload is stripped with existing Project purge.
Exact recovery precedes today's authoring/media checks; no second insertion.
Test real SQL commands with captured originals, both kinds, duplicate recovery,
source conservation and late rollback. Keep HTTP/UI Start gated until collaboration
fanout, actor-bound chronological batch intake and atomic inverse routes integrate.
No public Link/Publish or unrelated cleanup.

## Verified atomic Finish command — 2026-10-07

The production transaction command now inserts a reviewed Document or Demo batch
into its frozen existing Draft. Migration068 retains the actor/Content/capture/UUID
bound batch payload and causal anchors; Project purge strips that payload together
with the other private receipt fields. New Document Steps receive screenshot
anchors as well as structural anchors for the later peer-safe whole-batch inverse.
Document review accepts validated annotations and source-link choices; Demo rejects
those fields. Exact recovery returns the retained batch without inserting again.

Actual private PostgreSQL acceptance passes8 tests/230 assertions in
`/tmp/ossie-existing-finish-088-postgres-accepted.log`. Both targets are populated
through real new capture/Finish before two captured actions are inserted. Existing
units, title/summary, original assets and retained original History remain intact.
Injected final owner failure rolls back every durable write. Successful Finish
transfers media protection before releasing temporary capture claims. Exact retry
does not duplicate persistence. A partial receipt tombstone retaining private batch
data fails the real constraint; production expired-Project purge removes the payload.

Required `bun run check` and final portal typecheck exit0 in
`/tmp/ossie-existing-finish-088-workspace-final.log` and
`/tmp/ossie-existing-finish-088-types-accepted.log`. Existing bundle-size advisories
remain. Independent source review finds no blocking command defect. Catalog reads
confirm all four owned Finish test schemas absent, and all four private media roots
are absent. The first absence query used unsupported Bun array parameter encoding;
the corrected parameterized IN query confirms teardown. No fixture is restarted.

This proves the transaction command on real SQL, not live room lease acquisition,
fanout, editor chronology or batch Undo. HTTP/UI existing Start/Finish admission
remains gated until those integrate. The retained payload still requires strict
shape validation before recovery enters a client or inverse command. No UI changes,
public Link writes, publication, push or deployment occur in this checkpoint.

## Batch receipt validation plan — 2026-10-07

Before batch recovery or inverses consume retained JSON, add a shared exact copied
receipt grammar. Bind actor/Content/capture/operation, kind, generation/revision,
original gap, ordered unique unit/Guide identities and positive causal anchors.
Validate original capture payloads using the existing capture bootstrap grammar;
reject malformed, oversized or extended receipts rather than guessing an inverse.
Use the validator on both new retention and exact recovery, then check real SQL
recovery still works. This has no UI change or HTTP admission. Whole-batch inverse,
room fanout and actor chronology remain the subsequent integration steps.

The shared copied receipt validator now checks exact scope/fences, original gap,
ordered units/Guide IDs/causal anchors, supported original capture payloads and
byte bounds before retention or recovery. New retention orders SQL anchors by
reviewed unit order. Recovery separately binds the original actor/capture/Content,
kind, gap, generation and committed revision to its verified Finish proposal.
No arbitrary new annotation limit or UUID spelling normalization is introduced.
When a named following Screen proves middle insertion, the final Guide must Next;
a null following neighbor still permits Next across Chapters or Finish at Demo end.

Independent focused checks initially expose parent/neighbor and allocated/scope
identity collisions. Review then reproduces rejection of a valid40-Step batch with
100 Highlights each below existing byte bounds, and uppercase operation IDs accepted
by production. Both are corrected. Final review reproduces the middle-insertion
Finish mismatch; its guard is added. Accessors are rejected without invoking them;
cyclic and malformed data cannot become shared mutable authority. Final focused
insertion/parser/receipt checks pass32 tests/408 assertions across four files in
`/tmp/ossie-capture-batch-source-focused-accepted.log`.

Real SQL acceptance passes2 tests/99 assertions in
`/tmp/ossie-capture-batch-source-postgres-final2.log`: both populated destinations,
uppercase Demo operation recovery and damaged anchors/generation/revision refusal
with unchanged persistence pins. An earlier test comparison fails because receipt
rows lack ordering after fixture-only corruption/restoration; explicit operation
ordering corrects that test, without a production workaround. Catalog checks and
private-root absence confirm teardown of every owned run. Initial workspace check
finds a test narrowing error after introducing the typed receipt; the test narrows
on receipt kind instead of the unrelated outer kind. Whole-batch inverses and live
editor admission remain unimplemented; no HTTP gate is relaxed or UI changed.

Required final `bun run check` exits0 on actual handle33141 in
`/tmp/ossie-capture-batch-source-workspace-complete.log`, after final server/source
changes. Bundle-size advisories remain. Diff whitespace passes; this checkpoint
has no native UI change, public write, push or deployment. The goal remains active.

## Whole-batch inverse kernel plan — 2026-10-07

Prepare remove/restore on encoded scratch state as one native transaction, preserving
all original Step/Screen/Guide maps and nested containers. Validate the exact copied
batch, every current retained payload/managed deletion flag and original contiguous
gap before mutation; reject moved, split, changed, mixed-hidden or parent-owned
units. Check Demo navigation against the final whole-batch result rather than each
intermediate removal/restoration. Return validated encoded/canonical state without
changing caller bytes. Independent tests cover both kinds, native identity after
delta merge, full round trips and conflicts. This kernel is not actor/SQL authority:
the later command must verify original causal anchors, peer effects, latest actor
operation, current permissions, media and room lease before atomic persistence.

The shared inverse preparer now validates every batch member before removing or
restoring the full contiguous unit in one scratch transaction. It retains native
Step/Screen maps, labels, rich bodies, annotations, overlay order and original
Guide maps/containers. Restoring cannot expose children owned by a hidden parent.
Final Demo navigation guards match existing insertion inverse rules while avoiding
temporary intermediate Next failures. Conflicts never mutate caller bytes/receipts.

Independent tests begin RED on the missing kernel. First round trips and conflict
checks pass; source review then reproduces a valid legacy-shaped captured Guide
whose managed owner/deleted fields were stripped. Canonical equality alone does
not catch this. The preparer now requires each batch Guide's original Screen owner
and managed false deletion flag; unrelated original legacy Guides remain supported.
Final independent inverse checks pass11 tests/365 assertions and shared typecheck.
Root combined inverse/source/insertion checks pass37 tests/644 assertions across
four files in `/tmp/ossie-capture-batch-inverse-focused-final.log`. Cases include
middle/end/empty round trips, delta-merged native identity, split/moved/stale gaps,
changed/missing/unmanaged/mixed-hidden units, retained hidden-parent ownership,
whole terminal batch removal and cross-Chapter continuation/terminal Redo refusal.

This implements preparation, not user-visible Undo delivery or database authority.
No SQL/schema/HTTP route/UI/publication/push change occurs. The next production
command must persist the whole batch inverse with one receipt/Audit/history entry,
original per-unit structural/screenshot anchors, parent/peer operation barriers,
exact GET recovery, verified media for restoration and original room serialization.
Actor timeline intake and both-kind production extension acceptance remain required.

Required final `bun run check` exits0 on actual handle41801 in
`/tmp/ossie-capture-batch-inverse-workspace-final.log` after the Guide ownership fix.
Existing bundle-size advisories remain. Sources stay below1000 lines; whitespace
checks pass. Original unrelated chooser test edits remain preserved and unstaged.

## Atomic batch inverse transaction plan — 2026-10-07

Add exact remove/restore proposals and actor/scope-bound durable inverse receipts.
Reserve the original room before SQL; authorize the current portal session/Project/
Content and lock the saved Draft. Recover an exact saved result before current room
or structural checks. New actions require the original inserting actor's retained
batch, correct generation/latest inverse, original causal anchors and unchanged
whole-batch gap/payload. Never advance original anchors with own Undo/Redo. Refuse
foreign native edits, screenshot changes, unit movement/lifecycle and parent effects
even after equal-value round trips. Restoration verifies original Project media;
hiding needs no image bytes. Save state, Audit, History, media and one inverse receipt
in one transaction, with final session/lease checks rolling back every write.
Propagate hidden capture Screens through Chapter lifecycle causality. Project purge
strips all private inverse receipt fields. Test both kinds on real owned PostgreSQL
fixtures, repeated exact recovery, whole round trips, late rollback and peer barriers.
HTTP/UI admission and editor timeline remain gated until integration acceptance.

The production inverse command/status reader now retains one actor/scope/proposal
bound result for the complete batch. Current portal/Project/Content authority
precedes recovery. New mutation requires the saved room revision, original actor/
generation, latest inverse and immutable structural/screenshot anchors. Restoration
verifies original media; Demo dimensions must match. Final lease/session failure
rolls back state, Audit, History, media and receipt. Migration069 retains only actor/
operation after purge. Hidden Demo capture Screens receive original Chapter lifecycle
causality; Document parent operations also protect independently hidden batch Steps.

Actual private SQL acceptance passes2 tests/185 assertions in
`/tmp/ossie-capture-batch-store-postgres-final.log`: both populated kinds Undo/Redo,
original media/history conservation, exact cold status/retry, one concurrent Redo,
stale latest action/premature Redo/changed UUID intent refusal and late owner rollback.
An authorized Project peer cannot invert another author's batch. Production native
equal-title character rewrites preserve canonical Draft/revision but retain foreign
ownership; both inverses then refuse. Production Project purge strips inverse
receipts and original batch sources. This does not exercise a real room lease/socket.

Initial SQL discovers a nonexistent Demo watermark id column; the query now uses
actual actor_id. Two test errors (wrong saved detail variable and typed SQL result
assertion) are corrected. All four owned schemas/private media roots are independently
confirmed absent. Independent read-only review finds no blocking command defect.
Protocol/kernel/source tests pass26/588 in
`/tmp/ossie-capture-batch-store-focused.log`. Required final-source `bun run check`
exits0 on handle18007 (`/tmp/ossie-capture-batch-store-workspace-final.log`); final
test additions pass portal typecheck37378. Existing bundle advisories remain.

Room/HTTP dispatch, actor-bound receipt delivery and single-entry editor chronology
remain gated. Full hidden-parent/screenshot-peer, missing-media restoration and
actual lease/socket race acceptance remain required beyond these bounded checks.
No UI/publication/push/deployment changes occur. Unrelated chooser edits are preserved.

## Original room delivery plan — 2026-10-07

Route existing Finish and batch inverse/status service methods through the existing
room tail and lease. Freeze Finish scope/complete body and inverse proposals before
waiting. Settle loading/unloading, pin a loaded Document through SQL and fanout, and
apply the committed delta only after success with store hooks skipped. Cold Finish
may use saved source; new inverses require a loaded room, while exact cold recovery
remains read-only. Both-kind real SQL/two-socket checks must prove convergent batches,
single Undo/Redo, exact retries without duplicate persistence, retained native
containers and owned teardown. HTTP routes and actor history intake stay gated.

Original-room service methods now reserve the shared tail, settle loading/unloading,
pin a loaded Document through SQL/fanout and apply only the durable delta with store
hooks skipped. Finish freezes scope/body before queueing; batch inverse proposals
are copied through their canonical parser before waiting. The Finish command also
checks its returned Content id/revision inside SQL, preserving explicit types for
fanout rather than using unchecked casts. Cold Finish and exact cold inverse replay
remain supported; fresh cold inverses require reconnect. No HTTP gate is relaxed.

Final real SQL/authenticated Hocuspocus acceptance passes4 tests/194 assertions
in `/tmp/ossie-capture-room-088-disposal-typed-final.log`. Document and Demo Finish
reach both peers; whole-batch Undo/Redo preserve exact native maps/nested containers/
Guides and unrelated peer summary edits. Exact Finish/inverse retries and status
cause no duplicate SQL persistence or socket update. Cold Finish loads correctly
later, new cold inverse refuses, and exact inverse recovery survives replacement
of only this newly owned service. Holding the original room tail while mutating
caller scope/destination/review proves the queued Finish uses its original copies.

Root separately reruns the four runtime cases successfully (4/154 before the final
connection assertions, `/tmp/ossie-capture-room-root-final.log`). Root source review
replaces a meaningless missing Screen overlays field check with exact overlayOrder/
Guide identities and reference comparisons. An initial test expected nonexistent
Finish stateBase64; authoritative saved SQL bytes provide the correct comparison.
Initial typechecks expose generic Content result typing; the transaction now checks
and returns explicit id/revision. The connection status assertion uses the actual
WebSocketStatus enum. Those initial setup/type failures are not passing evidence.

All eight providers prove connected/authenticated/synced with no pending changes or
earlier close callbacks immediately before intentional disposal. Each code4003
closure diagnostic follows its explicit disposal marker; local provider source
confirms destroy emits awareness removal before detach. No ongoing operation closes
its tested connection. Seven owned schemas/media roots are independently confirmed
absent. No retained fixture is restarted. Required final-source `bun run check`
exits0 on handle34475 (`/tmp/ossie-capture-room-workspace-final.log`); final test
source also passes portal typecheck12379. Bundle advisories remain; whitespace passes.

Actor-bound receipt notification/read, one-entry chronological editor intake and
HTTP/extension admission remain required. These service/socket checks are not native
portal/installed-extension UI acceptance or complete lease-loss/loading/disconnect
race coverage. No UI/public Link/publication/push/deployment change occurs here.

## Actor-owned batch receipt read plan — 2026-10-07

Expose a serialized original-room service read of the retained Finish batch for the authenticated inserting actor, after current Content/Project authority and exact active generation checks. Return null for a missing actor-owned eligible batch; never return another actor's receipt. Validate all retained scope bindings and kind, preserve UUID spelling, and return the current authoritative state alongside the copied batch. Recheck session and exclusive lease before disclosure. This read does not grant inverse authority or automatically add historical batches to an editor.

Extend the real both-kind room acceptance tests to check own receipt, authorized peer absence, random UUID absence, stale generation refusal and no persistence change. Keep HTTP admission and editor chronology gated until their separate integration is verified. Run focused PostgreSQL/socket checks and required workspace check; record local-only evidence.

## Actor-owned batch receipt verification — 2026-10-07

The original-room service now reads an inserting actor's retained existing-Draft Finish batch, serialized with the original actor/UUID Finish lock and current room tail. Current portal/Project/Content authority and active generation precede disclosure; strict retained scope/kind/revision checks and final lease/session checks remain required. Missing actor-owned eligible receipts return null. The read returns current saved state and copied source, with no persistence change and no inverse authority. HTTP notification/routes and chronological editor intake remain pending.

The new receipt regression first fails for the missing service method in both loaded cases (`/tmp/ossie-capture-receipt-red.log`). Final real PostgreSQL/two-socket tests pass4 tests/214 assertions (`/tmp/ossie-capture-receipt-final.log`), covering own receipt, peer absence, random UUID absence, stale generation and malformed Content/generation/UUID refusal, alongside previous atomic room delivery and inverse checks. Independent review finds an invalid Content ID could reach PostgreSQL casting; command-boundary validation fixes it. Required final-source `bun run check` exits0 on handle70811 (`/tmp/ossie-capture-receipt-final-check.log`); existing bundle advisories remain. All three owned schemas/media roots are independently confirmed absent. No UI, HTTP admission, public write, push or deployment change is claimed.

## Actor-only batch notification plan — 2026-10-07

After fresh existing Finish commits and applies its durable delta, send a minimal stateless event containing only type, original Content, generation, Finish operation UUID and committed revision. Use Hocuspocus4.7.0's public filtered broadcast while the original room is pinned; filter authenticated current actor connections and retain the existing outgoing fresh-authorization gate. Cold Finish has no recipient; exact retries and inverses send no new original-batch event. Notification grants no Undo eligibility: the actor-owned receipt read supplies checked data. Verify native delta precedes the event, only current actor tabs receive it and retries/Undo/Redo never duplicate it, using existing real database/socket fixtures. HTTP/editor integration remains gated.

## Actor-only notification verification — 2026-10-07

Fresh loaded Finish now applies its committed delta then uses the installed public Hocuspocus filtered stateless API inside the original room pin. Only open authenticated same-actor connections receive type/Content/generation/Finish UUID/revision. The existing outgoing gate freshly authorizes delivery. No private capture source is broadcast. Exact Finish recovery, whole-batch inverses and cold-room later sync send no original-batch event; receipt reads remain independent of notification delivery.

Before implementation the two loaded cases time out waiting for the missing notification (`/tmp/ossie-capture-notice-red.log`), while cold cases pass. Final real database/socket checks pass4 tests/242 assertions (`/tmp/ossie-capture-notice-final.log`): both actor tabs receive exactly one notice with the complete batch already visible, the authorized peer receives none, and retries/Undo/Redo/cold sync add none. All ten providers remain connected/authenticated/synced before intentional teardown. Independent review confirms API, queue order, actor filtering and recovery suppression with no concrete defect. Required final production-source `bun run check` exits0 on handle19132 (`/tmp/ossie-capture-notice-check.log`); final test-only cold-notice assertions pass portal typecheck37331 (`/tmp/ossie-capture-notice-final-types.log`). Existing bundle advisories remain. All three owned schemas/media roots are independently confirmed absent. No HTTP/editor admission, native portal UI, public write, push or deployment is claimed. Single chronological client intake/controller/recovery remains the next increment.

## Editor batch chronology and recovery plan — 2026-10-07

Add portal-only exact source/inverse HTTP paths with body/status admission, preserving Finish UUID spelling. Reserve one actor history entry synchronously when a validated current-room notification arrives, before the asynchronous private source read; later native edits must remain after it. Fill that entry only with a scope-matching strict source. Deduplicate repeated/evicted notices, retain unavailable entries for explicit Skip, keep metadata bounded and keep a stable original source/latest own inverse UUID through Undo/Redo. Handle notifications during a pending semantic inverse without popping a newer entry or recreating Redo after a newer capture.

Build a two-kind inverse controller with copied source/proposal, one operation UUID, native flush/current authority, strict receipt and saved lifecycle verification, and GET-only unknown recovery. Destroy and old-generation outcomes must never repopulate or merge old Draft data. Meaningful real Yjs chronology/controller tests and actual Request route tests precede runtime hook/UI integration. HTTP existing Start/Finish remains gated until chronology, overlapping action locks, Check status and mounted/native acceptance integrate. Source files stay below1000 lines; isolate batch receipt bookkeeping from the existing history coordinator. Required workspace and affected regressions must pass. No database migration or new product decision is required.

## Portal routes and batch chronology verification — 2026-10-07

Local `2979c08` mounts portal-only GET original batch source and GET/POST inverse paths. Actor cookie, exact preserved UUID spelling, one bounded generation query, Origin checks, no-store/private responses and admission before streamed JSON/status are verified by6 actual Request tests/51 assertions. The both-kind real PostgreSQL/authenticated socket suite now composes actual HTTP source reads, peer absence, first whole-batch Undo and exact inverse Check through the mounted API;4 tests/258 assertions pass (`/tmp/ossie-capture-batch-http-room-final.log`, handle47223). Independent cleanup confirms its owned schema/media root absent. Existing capture Start/Finish HTTP remains gated.

Local `9376ad5` reserves one chronological placeholder before asynchronous source confirmation; strict copied source binding fills that same entry. Native actions before/after it retain their order. One retained original source and latest own inverse UUID govern repeated Undo/Redo; source absence or bad inverse receipts remain explicitly unavailable until Skip. High-water dedupe and pruning preserve100 actions and reject resurrection after eviction. Independent review reproduces pending Redo overflowing to101 and an earlier failed Undo offering Skip for the newer batch. Meaningful failing tests reproduce both, and final transfer trimming/top-entry-only Skip fixes them. Pruning reattaches retained in-flight entries. New registry responsibilities stay separate; coordinator is992 lines.

Local `ca6e65f` adds the two-kind immutable batch inverse controller: copied source before native flush/current authority, one POST/UUID, strict matching receipt and exact-revision saved lifecycle/payload/gap checks, bounded encoded state and GET-only unknown recovery. Lost response retains the exact promise/proposal; no automatic repost. Missing receipts, current denial, old generations, disposal and room loss cannot silently merge old state. A submitted-phase boundary prevents duplicate denial/authority callbacks. Eleven controller tests/258 assertions pass (`/tmp/ossie-capture-batch-controller-final.log`); encoded fixtures are real Yjs and transport is modeled.

Root final combined controller/chronology/Request checks pass26 tests/363 assertions (`/tmp/ossie-capture-batch-client-routes-final3.log`). Broader40 history files pass216/2404 (`/tmp/ossie-capture-all-history.log`). Required final production-source `bun run check` exits0 on handle94432 (`/tmp/ossie-capture-batch-chronology-final-check.log`); final controller test additions also pass portal typecheck91186. An initial invalid label-path fixture and inferred receipt action type fail only test setup/typechecking and are corrected; they are not passing evidence. Existing bundle advisories remain. Independent source reviews and whitespace checks find no remaining concrete defect in this increment. All commits remain local.

Mounted provider notice intake, actor/baseline/source-read lifecycle, overlap locks, Check/Skip controls and selected-Screen repair are still required; these prepared chronology/controller tests do not establish full-editor or installed-extension acceptance. The next increment must inspect matching Doop states before visible controls and verify actual native desktop/narrow behavior. Further existing Start/Finish admission and negative lease/media/parent/race acceptance remain required. No UI/public Link/push/deployment change or full application completion is claimed.

## Private receipt intake lifecycle plan — 2026-10-08

Consume only exact current-room notices newer than the editor's opening revision. Reserve the one chronology entry synchronously before reading the actor-private batch source. Serial first reads and exact GET-only Check must preserve multiple queued entries, failed reads and bounded metadata without duplicate POSTs. Validate actor, Content, Project, kind, generation, original UUID and committed revision, bounded encoded canonical state and exact-revision whole-batch lifecycle. Source snapshots never merge into the live Draft; its provider already delivers the committed delta. Late/disposed, retired authority and stale-generation responses cannot fill or resurrect private history.

Verify deferred source reads, own actor isolation, baseline/malformed/duplicate notifications, copied scope/source, reentrant disposal, metadata eviction and overlapping Check through meaningful real Yjs lifecycle tests. Independently review retirement publication so subscribers cannot keep an obsolete pending state. Then compose actual provider notification → private HTTP source → real actor chronology → inverse HTTP/SQL/provider updates with both-kind synthetic fixtures, typing during a held source read and lost-after-commit exact recovery. Required full workspace checks and explicit owned cleanup precede commits. These tests prepare the mounted hook but do not establish full React editor/installed-extension acceptance.

The original actor Undo reference renders XWrd0eJBqx/AXakZPZbik and Pdw8Vkcrth/T0YM1wpm7y are inspected via actual Doop screenshots at1280×800/390×844. Both retain visible actor Undo counts and peer presence, readable contextual panels, original octopus and reachable narrow controls. No frame is changed. Specific new batch receipt recovery and empty/failure states still need matching reference inspection before visible controls change.

## Private intake and actual client composition verification — 2026-10-08

The new private intake class validates exact current-room notices newer than the opening revision, reserves one chronology placeholder synchronously and serializes original actor GETs. It binds copied source to actor/Content/Project/kind/generation/Finish UUID/revision, validates bounded encoded canonical state and exact-revision batch lifecycle, and never applies the saved snapshot to the live Draft. Failed transient reads remain for exact read-only Check; confirmed missing receipts are unavailable conflicts. Pending metadata is bounded to100 and a chronology predicate suppresses evicted work. Derived view also clears an evicted failure without another read.

Review catches obsolete subscriber state after retirement and an unhandled rejection when denied-read authority refresh is offline. Three lifecycle regressions fail before correction (`/tmp/ossie-capture-intake-review-red.log`); retirement now clears before one idempotent notification, and refresh rejection preserves the retired/read outcome. Independent evaluation changes from one unhandled rejection to zero. Source predicates must use current room identity, independent of connectivity, and mounted callers must provide chronology eviction checks. Final intake tests pass21/163; root combined intake/history/controller/Request checks pass47/526 (`/tmp/ossie-capture-intake-settled-focused.log`). Independent final review finds no further concrete defect.

Both-kind real client composition now connects actual authenticated Hocuspocus notices to intake, actor history, controller and mounted HTTP/SQL. Holding the private response reserves the batch before later native summary typing; release fills that same entry without overwriting live prose. Native Undo precedes the one batch Undo; restored batch Redo precedes native Redo. A synthetic loss after the actual HTTP inverse commits leaves history busy and the controller unknown while both sockets receive the durable change; one exact GET confirms it without another POST. Both peers match durable canonical state and retained unit/Guide maps and selected nested containers remain identical.

Required final-source `bun run check` exits0 on handle45170 (`/tmp/ossie-capture-intake-workspace-settled.log`), after removing an unused initial-view constant. Existing bundle-size advisories remain; whitespace checks pass and new sources stay below1000 lines.

Root final real SQL/HTTP/provider run passes6 tests/392 assertions (`/tmp/ossie-capture-intake-client-room-final.log`, handle4131). Initial composed run also passes6/392 (`/tmp/ossie-capture-batch-client-room.log`). Both owned schemas/media roots are independently confirmed absent. These are actual providers and HTTP/SQL with a deliberately held/lost client response, rather than a mounted React editor or installed extension. No retained fixture or unrelated edits are changed. No UI/publication/public Link/push/deployment change is claimed. Runtime hook binding, visible source Check/Skip and inverse recovery controls, overlap locks, selected-Screen repair and full-editor/extension acceptance remain required before existing capture admission.

## First independent checkpoint

Implement a shared Document capture insertion preparation kernel on encoded scratch state. Validate all1..200 reviewed inputs and exact visible Section previous/next gap before adding anything. Reuse captured Step payload grammar, add fresh managed nodes and ordered IDs together, preserve all pre-existing native identity/source, include hidden records in aggregate limits and validate final encoded/canonical bounds. Return the prepared state and inserted identities for the later atomic server receipt, not a claimed persisted outcome. No SQL/API/UI is wired by this checkpoint. Meaningful tests cover middle/end/empty gaps, rich native data preservation, changed/hidden gaps, malformed capture geometry/source and aggregate retained limits.

## Remaining vertical path

Next shared review preparation: describe one exact visible Section/Chapter gap from authoritative encoded Draft bytes, returning only copied parent/neighbor IDs, full native titles and positions/numbering. Exclude body/media/Overlay/source payloads. Reuse the same Document gap check in insertion preparation to prevent review/commit geometry drift. Cover empty/start/middle/end, hidden/moved/missing neighbors, both kinds, native padding, numbering and source-byte conservation. This descriptor does not verify Content identity, Project permission or authoring fences; the later server must freshly bind those before serving it. It neither creates a Demo batch nor chooses its final Guide destination, so pending choices remain unchanged.

Destination discovery can proceed before the pending Finish choices: add one fixed Bearer-only GET collection under `/api/extension/projects/:id/capture-destinations`. Delegate exclusively to the existing active Content collection reader and its fresh Project/session checks; never expose portal mutation/detail/history routes or accept arbitrary target URLs. Reduce results to ID/Project/kind/title/authoring fences so100 rows fit the existing256KiB broker bound. Validate exact page counts, scoped row kind/Project and copied fields at the wire boundary; invalid results are failed reads, not empty collections. Exercise real Request dispatch/projection and malformed/denied/interrupted cases with an injected reader without claiming SQL authority from those tests. Existing SQL fixture/migration acceptance remains separate; do not execute denied lifecycle fixtures through incidental migration helpers. Extension broker and UI integration then follow with sender/frozen-scope/late-result tests and native acceptance.

Next independent server preparation: parse an existing-target Finish review separately from the legacy new-Draft route. Reject title/summary/foreign asset metadata, retain the established bounded confirmed-action review grammar, and require kind/Content/parent/neighbor gap to match the server-held frozen destination. Authoring fences may change only through the eventual explicit fresh review; parsing alone cannot validate current authority/state. Test the real parsers without SQL, keep the existing route new-only, and defer mounting/persistence/Undo until the pending choices and runtime gates are resolved.

After decisions resolve, add the corresponding Demo adapter and source-linked batch chronology. A dedicated actor/UUID receipt must retain inserted identities/source/gap independently of current authoring state. Reserve room tail before SQL locks; fresh extension session, Organization/Project/edit access, active Content, generation/revision, capture revision/live deadline and verified immutable originals gate commit. Persist changed Draft/projection/History/Audit/media references/receipt and finished session atomically; release temporary capture references afterward. Apply committed delta/broadcast without replacing existing native containers. Exact status recovery never blindly resends unknown Finish or exposes unavailable destination facts.

Then extend protected extension storage/transport/controller, destination collections and review controls using shared UI primitives. Inspect actual matching Doop populated/empty/narrow/failure/recovery frames before UI; current generic new-Draft capture references are not proof of existing destination review. Add missing targeted adaptations and root-review their screenshots. Cover role/session removal, offline/unknown, stale destination, validation, body/record limits, native edits and caller cancellation. No new dependency is presently needed.

Run focused behavioral tests and required bun run check, real extension and portal desktop/narrow checks, two-editor preservation and independent persisted/media conservation proofs. Respect existing rejected lifecycle SQL/public/push/cleanup boundaries; do not reuse an equivalent denied fixture to validate unrelated-looking paths. Actual new fixture actions must have their own authorization and identity. Small focused local commits, with unverified preparation separate from accepted behavior.


## Document preparation checkpoint

Local `d9b4841` adds `prepareDocumentCaptureInsertion`, which validates the visible Section and exact previous/next gap, reuses the existing capture payload grammar, and clones only newly captured Step nodes into scratch state. It adds managed flags and one ordered batch without copying the temporary Workflow/root or rewriting existing data. Reviewed action order comes from the capture canonical order, not map enumeration. Retained hidden blocks count against the200-record bound; final decode checks canonical/encoded size and native grammar. Failures discard scratch without altering caller bytes. The helper returns prepared state/projection and new identities; it does not authorize or persist an insertion.

Root focused insertion/original Draft checks pass17 tests/122 assertions (`/tmp/ossie-capture-insertion-green-088.log`). Tests check actual existing map/title/body/annotation identities after delta merge, preserved native padding/rich prose/crop/source metadata, exact new batch payload/order, empty/end/middle gaps, hidden destination, stale neighbors, hidden-record aggregate bound and whole-batch canonical overflow. Initial stub failures establish absent insertion behavior; one invalid bold-mark fixture was corrected using the existing rich-body grammar and is not treated as a product regression. Independent read-only review found no concrete defect. Required `bun run check` exits0 (actual handle50358; `/tmp/ossie-capture-insertion-workspace-088.log`), `git diff --check` passes.

The future server must allocate/freeze these generated identities once under its actor/UUID receipt; calling this preparation helper again is not exact-operation recovery. No database/API/extension UI/actor Undo/publication/capture lifecycle change is implemented or verified here. Both-kind final capture delivery remains the target; Demo navigation and Undo questions remain pending, while matching frame discovery proceeds independently.

## Destination contract checkpoint

Local `c8c1171` adds the shared JSON destination grammar without changing existing server or extension consumers. New destinations retain exactly their two fields. Existing destinations bind kind, canonical Content ID, bounded authoring generation/revision and a copied exact Section/Chapter neighbor gap; unexpected JSON fields, wrong-kind placements, identical neighbors and malformed versions/IDs are rejected. Equivalent JSON field order produces a stable copied representation for eventual operation binding. This parser grants no access: the eventual server must freshly authorize the target against the frozen capture scope.

Combined destination/insertion/original Draft checks pass21 tests/212 assertions (`/tmp/ossie-capture-destination-green-088.log`). Initial stub failures establish absent parsing behavior. An initial workspace check exposed a widened test-factory discriminator; the fixture was typed explicitly and the final required `bun run check` exits0 after all four destination cases (actual handle33288; `/tmp/ossie-capture-destination-final-workspace-088.log`). Independent read-only review found no consequential JSON-wire defect; JavaScript-only symbols/nonenumerable properties are outside the stated JSON grammar. `git diff --check` passes. This is preparation, not runtime Finish, destination authority, SQL persistence or active-editor Undo acceptance. The two product choices above remain pending.

## Server review parser checkpoint

Local `f3df521` adds unmounted `existingCaptureFinishProposal`. Its exact four-field JSON proposal excludes title/summary, Organization/Project overrides, fallback and caller media/source claims. It reuses the existing bounded distinct action review validation, retaining trimming and user order. Parsed destination kind/Content/parent/neighbors must match a separately supplied server-held frozen destination; fresh authoring fences may differ, but the eventual caller must prove explicit fresh review, authority and current gap. Mismatch yields generic409 without private data. The existing live Finish route continues using its original new-Draft-only parser; only the shared action grammar was extracted without changing its validation sequence/messages.

Actual parser/shared tests pass26/330 (`/tmp/ossie-capture-existing-validation-green-088.log`); final server-only rerun passes5/118 (`/tmp/ossie-capture-existing-validation-server-final-088.log`). Initial stub produced3 intended positive-case failures. First workspace typecheck found a widened literal in the legacy expected test fixture; corrected literal annotations retain the same assertion. Final required `bun run check` exits0 (actual handle51153; `/tmp/ossie-capture-existing-validation-workspace-final-088.log`); diff whitespace passes. Independent read-only review found no actionable JSON/legacy defect. No SQL, route mounting, capture target persistence, access grant, editor Undo or actual existing-Draft Finish is claimed. Pending product choices and full runtime/source/media acceptance remain required.

## Destination discovery checkpoint

Local `8f22b5a` adds exact copied minimal collection validation: same Project/kind, canonical IDs, retained title bytes, bounded authoring fences, distinct rows and exact page/count relationships. Empty eligible collections stay distinct from literal no-match; requested pages clamp to the actual last page. A100-row maximally JSON-escaped255-character title fixture fits the existing256KiB broker envelope. Metadata selection is not Start/Finish authority.

Local `8786f5f` mounts only GET `/api/extension/projects/:id/capture-destinations` behind the existing Bearer/origin/session wrapper. It constructs the sole internal active Content collection URL, validates single supported query values, passes the same authenticated actor to `contentRoutes`, and returns only ID/Project/kind/title/generation/revision. The existing reader supplies active Project/Content filtering and final session checks; caller URLs, portal writes/details/history, prose and people are not delegated. Invalid reader data becomes a generic failed read, never a false empty result. Abort checks before/after delegation and JSON processing prevent late returned pages; the underlying SQL is not cancellation/deadline bounded, so prompt interruption during lock waits remains unverified.

Focused real parser/Request/shared tests pass34/455 (`/tmp/ossie-capture-destination-discovery-green-088.log`). Shared/route stubs first fail intended positive behavior. Initial workspace check found widened page-size literals in expected test fixtures; explicit literal annotations preserve assertions. Final required `bun run check` exits0 (actual handle42241; `/tmp/ossie-capture-destination-discovery-workspace-final-088.log`), diff whitespace passes. Independent read-only review finds no actionable defect. Injected-reader tests prove fixed dispatch, argument forwarding, projection, invalid/error/abort handling and page validation; they do not prove real Bearer/SQL permissions or native extension behavior. No SQL fixtures/migrations were executed, no destination was selected/frozen and no existing-Draft Finish is accepted. Broker/UI and fresh exact-gap review remain required.

## Protected broker discovery checkpoint

Local `1de9fb6` adds trusted popup/side-panel `captureDestinations` dispatch. It takes only kind/search/pagination, binds selected signed-in instance/actor/Organization/Project, constructs the fixed GET under the saved exact origin and retains existing omitted cookies, redirect rejection and256KiB read cap. Validated copied results exclude prose/people/private extras; server/network diagnostics are replaced by generic read errors while HTTP status remains available. A final protected-storage scope reread rejects successful late results after instance/actor/credential/Project changes. This operation writes neither connection nor capture storage and does not move a paused capture or select/freeze a target.

Root found a whitespace-query normalization gap: the server trims search, but the first broker revision treated whitespace-only q as nonempty when validating totals. Actual dispatch regression first fails on malformed unequal totals; `.trim()` now canonicalizes only surrounding whitespace while preserving literal `%`/`_`/backslash characters. Bad empty-query totals reject; a truthful empty collection succeeds. New+existing worker tests20/60 framework assertions pass; the root combined server/shared/worker rerun passes54/515 across8 files (`/tmp/ossie-capture-destinations-root-final-088.log`). Harnesses import the actual worker and assert real dispatch/network options with modeled Chrome APIs/fetch, no storage writes, malformed/oversized response rejection, diagnostic stripping and scope-change disposal. Final required `bun run check` exits0 (actual handle69766; `/tmp/ossie-capture-destinations-broker-workspace-088.log`), diff whitespace passes. These prove the worker boundary in modeled browser APIs, not native Chrome/SQL authority or full UI capture. Popup controls, exact-gap review, durable target freezing, server insertion/recovery and pending Demo/Undo decisions remain required.

## Design inspection checkpoint

Four additional root-inspected popup references distinguish successfully checked eligible empty `BjPBheMFRv`/`UjleIWpqFq` from literal-search no-match `glX8hH8WwJ`/`6qjSWtljz_`, at380×600/320×568. Empty offers explicit New Document selection without changing mode; no-match preserves `%_`/backslash characters and0matches among3 illustrative eligible Documents with Clear search. No Section/gap is invented and Start stays disabled. All seven visual criteria pass at both widths. Delegated original-detail reinspection of all saved PNGs confirms complete intended fonts; HTML/PNG paths and hashes are in `/tmp/ossie-existing-document-capture-empty-states-088/manifest.json`. Existing source frames remain unchanged and Doop status is cleared. Twelve static existing-Document references are now reviewed, separate from actual collection authority, controls or capture delivery. Open option panels/stale/unavailable/unknown and Demo references remain required.

Four further popup references cover initial loading `9WBJdL1jfw`/`ZpbhT9f125` and failed read `3461h8VOaJ`/`B5jhoDagfB` at380×600/320×568. Known connection/Organization/Project remain visible; unverified Content/Section/gap facts and counts are withheld. Start remains disabled and failure Retry does not claim an empty eligible collection or fallback. Root independently visually inspected both widths and requested plain “Try again” copy. Final artifacts are retained separately in `/tmp/ossie-existing-document-capture-read-states-088/manifest.json`; static references are not runtime authority or recovery proof. Eight existing-Document references now cover ready/review/loading/read-failure; remaining eligible empty/option panels/stale/unavailable/unknown and Demo variants remain required.

Root reopened both corrected failure renders. One transient380 fallback-serif screenshot was superseded by a settled render. An apparent logo-only local preview was not reproduced: original-detail reopening confirms the complete intended380 artifact, and delegated reinspection confirms all four saved PNGs; no file replacement was needed. These transient observations are excluded from visual acceptance. All seven visual criteria pass for final settled renders; this remains separate from measured accessibility and real extension/browser behavior.

Retained frame HTML/PNG paths and per-frame qualifications: `/tmp/ossie-existing-document-capture-088/manifest.json`. Delegated Doop status was cleared after review. No application, SQL or service changes accompanied these frames.

Root personally reopened the original ready `2j4VeLxMZZ`/`65foU4nPyX` and new-Draft review `TwL6wYsiqf`/`ZnfBexRmB-` screenshots; they lack exact existing Content/parent/gap review. Bounded delegated discovery also inspected Project pickers, empty/failed recents, interruption and disclosure references; those do not establish eligible existing destinations or exact Finish recovery. Four new immutable-scope adaptations now show destination ready `Z-i5G2tDQV`/`XwYWqsQuhm` and fresh Finish review `aPjh-7X8Xw`/`ZfAXfMrfsJ`, at380×600/320×568 and420×800/320×844 respectively. Root independently screenshot-reviewed all four: fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original branding pass. Existing source frames remain unchanged. These are design targets only, with no Undo guarantee or Demo default; loading/empty/failure/stale/unavailable/unknown and runtime acceptance remain required.


## Exact-gap review preparation checkpoint

Local `1b6dfa8` adds `describeCaptureGap` for both Document and Demo encoded Drafts. It copies only visible parent/neighbor IDs, canonical native labels, parent-local positions and global Step/Screen numbering. Exact empty/start/middle/end gaps are supported; malformed, hidden, missing or nonadjacent targets reject without choosing another position. Document scratch insertion now reuses the same exact-gap geometry check. Source bytes, existing maps, rich payloads and Guide destinations remain unchanged. This helper establishes geometry only; Content identity, permissions and current authoring fences must still be bound by the server.

Focused shared checks pass30 tests/309 assertions across5 files (`/tmp/ossie-capture-gap-review-final-088.log`). Initial stub failures establish missing behavior. One invalid test fixture directly hid the final visible Section; it was corrected through existing Section creation/removal rather than weakening validation. Independent read-only review found no actionable defect. Required `bun run check` exits0 (actual handle3090; `/tmp/ossie-capture-gap-review-workspace-088.log`), and diff whitespace passes. No SQL, route mounting, durable frozen target, actual existing-Draft Finish or active-editor Undo acceptance follows.

Four further root-inspected recovery references cover stale Finish review `D9Sb5K-5Bg`/`vZZknTwJx8` and unknown Finish outcome `ni1qayW-Bn`/`IfrNKYXz8p`, at420×800/320×844. Stale clearly labels the previous reviewed snapshot and requires Check destination again. Unknown states do not claim insertion success or failure; Check result addresses the same attempt while Add, Back and Close stay disabled. Four confirmed capture Steps are distinguished from an unconfirmed insertion. Fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original branding pass. Final local artifacts and hashes are retained in `/tmp/ossie-existing-document-capture-recovery-states-088/manifest.json`; delegated original-detail inspection confirms complete, settled PNGs. Sixteen static existing-Document references are now reviewed. Populated option panels, access-unavailable states, Demo variants and actual runtime/accessibility remain required. Existing source frames were preserved and Doop status cleared.


## Current server review path

Implement a fixed read-only GET `/api/extension/projects/:projectId/capture-destinations/:contentId/review` behind the existing Bearer wrapper. Require exact kind, authoring generation/revision, parent and previous/next neighbor query fields; empty neighbor values mean explicit null. Fresh active Project/edit authority precedes a same-Project active Content/Draft row lock. Read encoded state only, verify matching schema/fences/kind, describe the exact selected gap and return only scoped Content labels/fences plus copied parent/neighbors/numbering. Abort before/after reads suppresses late disclosure. No caller URL, projection/body/media export, mutation, target freezing or Start/Finish acceptance. Exercise real Request grammar and encoded both-kind geometry through an injected source reader; those tests do not establish SQL permissions or lock races. No SQL fixture/migration execution is authorized by this read-path preparation. The protected broker contract independently validates exact scope/fences/geometry before the UI can use it. Runtime authority, native browser integration and durable freeze remain required.


## Checked current destination review

Local `cef2b98` adds the shared strict review response validator. It binds exact Content/Project/kind/authoring fences, parent/neighbor IDs, local adjacent geometry and global numbering. Full native Step/Header/Screen titles up to1000 characters remain copied without trimming; Content/parent labels retain their255 bound. Structural neighbors carry null title/ordinal, except Header title. An end gap after200 visible entries may have position201; geometry does not grant capacity to insert. Private/unknown fields, malformed types and inconsistent labels/positions are rejected.

Local `765497a` mounts the fixed GET review route and requires complete single kind/generation/revision/parentId/previousId/nextId fields. Empty neighbor strings mean explicit null. The production reader freshly locks the actor session and active Project, then locks only active same-Project Content/Draft rows, verifies Organization/Project/schema/fence consistency and rereads session validity. The response derives from authoritative encoded Draft bytes; title/kind consistency, exact neighbor geometry and the shared wire validator gate delivery. Changed versions/gaps yield generic409 without new target facts; invalid source yields generic503. Final abort checks suppress late responses. The read neither writes authoring state nor prepares legacy Guide bodies, and it does not accept Start/Finish, freeze a destination, expose body/media/Overlay payloads or grant Undo. SQL lock-wait cancellation remains unverified.

Root tests pass33/471 across seven explicit file paths (`/tmp/ossie-capture-review-root-final-088.log`), including real Request dispatch and real both-kind encoded Draft materialization with an injected source reader. Root route stub first failed0/4 after an initial unavailable test-only dependency was replaced by local deterministic fixture IDs; no new dependency was installed. A shared test invocation initially selected the server same-basename test through Bun filtering, so no qualified shared-contract RED is claimed from that run. Subsequent commands use explicit `./` paths and distinct root logs. An initial workspace check caught a widened discriminator in a test expected value; explicit discriminated expectations retain the assertion. Final required `bun run check` exits0 (actual handle61842; `/tmp/ossie-capture-review-server-final-workspace-088.log`); diff whitespace passes. Independent read-only scope/locking review found no confirmed defect. A proposed whitespace-label issue is excluded: the native text grammar already rejects whitespace-only labels. The final shared response validator is nevertheless applied for wire-contract consistency.

These tests do not prove SQL authority, transaction/room races or native browser delivery. No SQL fixtures, migrations or services were executed for this checkpoint. Protected broker integration, parent/gap option discovery, durable target freezing, atomic existing-Draft Finish/recovery and pending Demo/Undo decisions remain required.


## Protected review broker checkpoint

Local `1e50992` adds the trusted popup/side-panel `captureDestinationReview` action, which takes only an existing destination. It copies the proposal before awaiting storage/network, binds the selected protected instance/actor/Organization/Project and constructs the fixed review GET with exactly kind/generation/revision/parentId/previousId/nextId. Null neighbors have explicit empty query values. Caller origins, credentials and Project overrides are rejected; no new-Draft destination is accepted here. The existing API transport retains exact-origin permission, Bearer credentials, omitted cookies, rejected redirects,15-second timeout and256KiB envelope. The shared review validator checks exact response scope/fences/neighbor geometry and returns copied minimal facts. A final protected-storage reread rejects late successful responses after saved origin/instance/actor/credential/Organization/Project changes or unknown sign-out. Server/network diagnostics are replaced by generic errors; HTTP statuses remain available. Neither connection nor capture state is written.

Actual-worker modeled Chrome/fetch tests cover both kinds, empty neighbors, trusted senders, malformed/override proposals, caller mutation after dispatch, late scope changes, wrong/private response fields, denial, missing host permission, network errors and oversized/malformed responses. They assert zero writes and byte-equivalent serialized paused capture/connection state. Intended RED verifies the absent broker action; affected tests pass32/96 framework assertions, including Node assertions inside each worker harness. Root independently reviewed source and ran the combined real Request/shared/worker checks:65 tests/567 framework assertions across ten explicit paths (`/tmp/ossie-capture-review-broker-root-final-088.log`). Final required root `bun run check` exits0 (actual handle59398; `/tmp/ossie-capture-review-broker-root-workspace-088.log`), diff whitespace passes. Delegated workspace check also exits0 on its original handle42942. These checks model browser APIs; they do not establish native Chrome/SQL permission or end-to-end UI acceptance. Parent/gap option discovery, durable target freezing, existing-Draft Finish/receipts/media/room/history and pending Demo/Undo decisions remain required. No SQL/migration/service was executed.


## Parent and position choice reads

Add fixed read-only `/api/extension/projects/:projectId/capture-destinations/:contentId/parents` and `/entries` endpoints. Both require exact kind/generation/revision and optional canonical page; entries also require parentId. Each read binds the same active authorized Content/Draft snapshot as exact review. Return only copied native parent/entry labels, local positions/global numbering and current authoring fences. Fixed25-row pages bound1000-character fully escaped entry labels below the existing256KiB broker cap; an entries page also includes the exact preceding entry needed to describe its first gap. End and empty gaps are explicit geometry, not auto-append defaults or insertion capacity grants. Parent counts reflect visible items only. Stale versions, hidden/missing parents and invalid data never become an empty result or alternate target. Shared strict response contracts, real encoded both-kind projection and protected worker tests precede controls. No database schema/write/target freeze/Start/Finish is enabled by these reads; SQL/native acceptance remains required. Matching populated open-panel Doop references are inspected independently before UI work.


## Checked parent and entry choice path

Local `fe34ec2` extracts the existing active Project/Content/Draft source reader and checked identity/version gate without changing its authorization. Local `a230265` shares canonical parent/neighbor geometry and field grammar between exact review and choice discovery. `cd2d5de` adds exact four-field Content target descriptors and bounded both-kind parent/entry pages. All metadata comes from decoded active native structure; hidden parents/entries stay excluded. Full native labels, parent-local positions and global Step/Screen ordinals remain copied, with no body/media/Overlay/source payload. Fixed25 entry rows plus the preceding boundary fit the256KiB broker envelope even with26 fully escaped1000-character labels. A51-Screen valid encoded fixture exercises that maximum response shape; a27-Section fixture verifies parent pagination, clamping, preserved native padding and source bytes.

Root identified an uncommitted response-validation defect: known Step numbering could reset across a structural row, accepting Step1→Divider→Step20. The focused malformed-receipt test first fails (`/tmp/ossie-capture-choices-numbering-red-088.log`); retaining the last numbered ordinal across null-ordinal structural entries fixes it. Discovery and exact review now use the same canonical geometry helper to prevent their labels/numbering from drifting. Parent and entry descriptors establish geometry only; they grant neither insertion capacity nor current Content authority.

Local `e58d1c8` mounts only the fixed parents/entries GET endpoints behind extension authentication. Exact kind/generation/revision and optional canonical page are required; entries also bind parentId. Unknown/duplicate/query override fields, unsupported page sizes and invalid selectors reject before source reading. The common source reader freshly checks active same-Project Content, current Project/session authority and matching Content/Draft schema/fences. Changed versions and missing/hidden parents return generic409 without private facts or an alternate target. Bad encoded/scope data is a generic failed read, never an empty list. Final abort checks suppress late choice responses; SQL lock-wait cancellation and real authority/race behavior remain unverified. No schema, Guide-body preparation, source/history/Audit/receipt or media write is introduced.

Local `71ea351` adds protected trusted-popup/side-panel `captureParents`/`captureEntries` reads. They accept only a copied exact target, optional page and entries parentId, construct the fixed saved-origin/saved-Project GET, and retain the existing exact host permission/Bearer/omitted-cookie/redirect/timeout/response-cap boundary. Shared validators bind response scope/fences, page counts, preceding boundary and copied native geometry. Final protected-storage rereads reject late origin/instance/actor/credential/Organization/Project changes; server/network diagnostics remain generic. Actual worker harnesses assert no writes and unchanged paused capture/connection records, including caller-mutation, empty/late-page, permission, network, denial, malformed and oversized responses.

Root combined Request/shared/actual-worker modeled tests pass76/557 framework assertions across ten explicit files (`/tmp/ossie-capture-choices-root-final-tests-088.log`); Node assertions inside worker harnesses are additional. Final shared-only rerun passes7/73 (`/tmp/ossie-capture-choices-shared-final-088.log`). Server stub first fails0/4 after a27-character fixture ID was corrected to the canonical26-character grammar; that setup failure is not a product regression. An intermediate workspace check finds widened literals in the new expected receipt fixture; explicit CaptureEntryPage annotation preserves its assertions. Final required `bun run check` exits0 (actual handle97465; `/tmp/ossie-capture-choices-root-final-workspace-2-088.log`), diff whitespace passes. Independent read-only review finds no concrete defect. No SQL fixtures/migrations/services were executed, and injected/model tests do not prove database authority or native browser behavior. Parent/gap UI, durable destination freezing and all-or-nothing existing-Draft Finish/room/media/history/receipt recovery remain required; pending Demo/Undo choices are unchanged.


## Populated option design checkpoint

Root-inspected Section-open references `P7VECd1Cnn`/`GuNwvHU9Sm` and position-open `h3TXQf7v-g`/`eAARx69SzW` cover380×600/320×568. The initially interrupted Section frame was completed rather than duplicated; existing source and other frames were preserved. Known checked Content/Section labels, visible counts, selected/keyboard-active markers and explicit choice precede Start, which stays disabled until exact-gap review. Root requested a targeted position-panel correction: the example six-block Section has seven gaps, so all seven now exist in an ordered bounded scroller with a visible hint, rather than presenting only three representative positions. Root personally reinspected both corrected live Doop renders. Fit, spacing, hierarchy, visual contrast, alignment, plausible named data and original octopus branding pass at both widths.

Twenty static existing-Document references are now inspected, separate from implemented controls or actual native keyboard/accessibility/authorization. All final HTML/PNG paths, dimensions and hashes are retained in `/tmp/ossie-existing-document-capture-options-088/manifest.json`; root independently recomputed all eight hashes. Delegated original-detail inspections confirm settled complete renders. A logo-only local-tool preview is excluded: the actual320×568 PNG has populated rows through its controls/footer and the independent full Doop screenshot is complete. No image transformation/replacement was needed. Doop status is cleared. Access-unavailable, Demo variants and full runtime acceptance remain required.

## Next client state checkpoint

Add an in-memory existing-destination chooser using the protected broker reads. A connection/kind change, new search/page, Content choice, parent choice or gap choice retires earlier reads and clears dependent selection/review. Only current validated page rows can be selected; there is no implicit first row, append or empty-parent selection. Derive every displayed gap from verified entry geometry, including the preceding-page boundary; expose end only on the last page. Explicit review must bind the selected target/fences and exact gap again. Invalid receipts are failures, not confirmed emptiness. Denial clears all private facts; stale review requires fresh discovery. Copy exposed state so callers cannot mutate a checked row into another target. Disposal and bounded interrupted reads suppress late results without pretending to cancel the worker request.

Test the controller's public behavior with injected broker replies and controlled pending reads: both kinds, every gap, empty/multiple pages, malformed replies, rejection/denial, reentrant context changes, stale/late results, deadline and state-copy conservation. No SQL/schema, capture storage, Start/Finish, durable freezing or editor Undo changes belong to this checkpoint. Existing twenty Doop references guide later shared controls; no browser-visible UI is changed here, so UI/native acceptance remains pending. Run focused tests and required workspace checks, then commit this state boundary separately from later control integration.

## Checked chooser state preparation

Local `aa02602` adds the in-memory `CaptureDestinationChooser`, using only the four protected broker reads. Current connection/kind identity and each selection transition retire previous work; bounded interruption settles superseded reads while consuming late results/rejections. Safe connection fields exclude credentials. Exposed view and request arguments are copied. Only validated current-page Content/parent rows and verified gap positions can be selected, with no implicit row, append or empty-parent default. Earlier entry pages expose their exact preceding boundary and no end gap; the last/empty page exposes explicit end geometry. Explicit review is required before the view returns an existing-destination descriptor. Same saved fences must retain already checked Content labels, parent positions/counts and complete neighbor geometry. Denial clears every private fact and stays terminal for that context; stale responses require current discovery. No capture or connection storage is written.

The initial stub fails all nine intended public behavior cases (`/tmp/ossie-capture-chooser-red-088.log`). Root then reproduces contradictory same-fence descriptor acceptance and immediate deadline expiry without an error (`/tmp/ossie-capture-chooser-consistency-red-088.log`); both are corrected. The interrupted-read helper also consumes rejection when injected transport synchronously retires the context. Final focused controller, actual-worker modeled browser and shared contracts pass62 tests/510 framework assertions across seven explicit files (`/tmp/ossie-capture-chooser-root-final-tests-088.log`). The twelve controller cases also cover unavailable scopes. Node assertions inside the worker harnesses are additional. Final required `bun run check` exits0 on actual handle55269 (`/tmp/ossie-capture-chooser-final-workspace-088.log`); diff whitespace passes. Independent final read-only review finds no further defect; its earlier review missed the two root-reproduced cases, so the final evidence includes their regressions.

This controller is not yet mounted in popup/side-panel controls and is not durable target freezing or Start/Finish authority. No browser-visible application UI, SQL fixture/migration, service, authoring/source/media/history, active-editor Undo or Publication/Link behavior changes here. Existing Doop references remain static targets; native UI and SQL authority/end-to-end acceptance remain required. Pending Demo navigation and batch Undo decisions remain unresolved, and the full application goal stays active. Commits are local; no push/deployment is claimed.

## Next durable local binding checkpoint

Extend the existing version1 protected recovery record with an optional shared destination descriptor on scope and server receipt. Absence means only the legacy new destination; an explicit existing Content/Section/Chapter/gap/fences must survive restart and every serialized save. Equivalent JSON field order normalizes for binding, but another Content, gap, kind or version cannot replace the frozen original within the same create operation. An existing scope requires an exactly matching server descriptor; a missing descriptor cannot be treated as a new destination. Confirmed finished Content must equal the original existing Content. Until existing Finish is implemented, reject new-Draft Finish proposals against an existing scope so no fallback can be submitted. Existing new records and wire shape remain compatible.

Use actual CaptureStorage public saves/reads with the injected bounded device adapter to prove durable copying, restart retention, failed replacement conservation and matching/malformed receipts for both kinds. Extend validation tests rather than inventing database authority. No server API/schema/migration, UI Start control, storage key/version change, media upload or live existing capture is enabled by this local binding checkpoint. Existing server freezing/atomic Finish/native extension verification and pending Demo/Undo decisions remain required. Run focused storage/controller/broker tests and required workspace checks, then record a separate small local commit and exact limits.

## Checked local destination binding

Local `b09e38d` extends the existing version1 scope/receipt grammar with the optional shared destination descriptor. Legacy absence means new Content of the original kind; an explicit existing target binds Content, Section/Chapter, exact neighbors and initial authoring fences. Canonical shared parsing makes equivalent JSON field order compare equally. Serialized saves reject changing/removing that binding within the original create operation. Existing scopes require an exactly matching server descriptor and matching final saved Content; omitted/new/foreign receipts and new-only Finish proposals reject. Existing legacy new records retain their original bytes, and the storage key/version/bounds remain unchanged.

Root identifies a controller replay hazard after enabling the record grammar: create-operation absence could POST the old kind-only request against an existing binding. Both actual controller regressions first fail (`/tmp/ossie-capture-local-binding-controller-red-088.log`); existing Start now refuses before tab access/storage/network, and exact-operation absence retains the original recovery item without legacy creation. These temporary guards remain until full server Start/Finish admission is integrated. Current new-capture behavior is preserved.

Initial storage tests pass the four legacy cases plus malformed-field rejection and fail five intended positive/binding cases (`/tmp/ossie-capture-local-binding-red-088.log`). Final focused actual storage/controller, chooser and actual-worker modeled tests pass71/485 framework assertions across seven explicit paths (`/tmp/ossie-capture-local-binding-final-tests-088.log`). Coverage includes both kinds, copied caller/read descriptors, paused restart with retained pending PNG, quota preservation, parallel replacement refusal, canonical key order, mismatched receipts, new-Finish fallback refusal and foreign saved Content. Node assertions inside existing worker/controller harnesses are additional. Final required `bun run check` exits0 on actual handle33652 (`/tmp/ossie-capture-local-binding-final-workspace-088.log`), diff whitespace passes; the later edit adds only pending-PNG/quota test assertions and the focused final set is rerun. Independent read-only review finds no concrete defect.

This is a checked protected-record/controller boundary with injected device storage and modeled network/browser drivers, not actual Chrome durable-storage or server Freeze/Finish acceptance. No existing capture UI is enabled, no SQL schema/migration/service/public write is executed, and no live source/media/history/Undo behavior changes. Server-held destination freezing, existing atomic Finish/recovery, native popup/side-panel and portal/room conservation evidence remain required. Pending Demo/Undo choices are unchanged. Commits stay local; the full application goal stays active.

## Next server Start contract checkpoint

Normalize the exact legacy operation/kind Start body and the prepared explicit operation/destination body through the shared destination grammar. Preserve UUID spelling and the existing new-capture digest bytes so already saved create-operation recovery stays compatible. Bind existing Content/kind/initial fences/parent/exact neighbors in a stable canonical digest, independently of JSON field order. Caller Project/instance/origin/labels/media/fallback claims are not accepted from the body. Keep the mounted route restricted to its existing legacy new-only body until durable server freezing and existing Finish are integrated; reuse the checked legacy parser/digest there now rather than maintaining two different new-capture definitions.

Test actual parsers/digests for both kinds, empty/end gaps, input-copy conservation, equivalent wire order and changed scope/target/fences. Test actual Request dispatch with a database-access trap to verify existing/explicit/new malformed bodies reject before transaction access; this does not prove SQL or permission behavior. No migration/database/service/UI/write fixture belongs to this checkpoint. Run affected pure/broker tests and the required workspace check, then commit the contract boundary separately from later durable server admission.

## Checked compatible Start operation contract

Local `b468bb9` adds exact Start parsing for legacy operation/kind or the prepared explicit operation/destination grammar. Shared validation copies canonical both-kind existing Content/fences/parent/neighbor fields and rejects ambiguous shapes, missing neighbors, rename/source/media/fallback or caller scope claims. Original UUID spelling is retained because existing operation keys are case-sensitive. New-capture digests preserve the original SHA-256 input bytes in the same Project/instance/origin/kind field order; prepared existing digests bind the trusted scope and canonical full destination. Equivalent JSON key order remains the same binding, while changed scope, target, kind, fences or exact gap changes it. The mounted creation route reuses only the checked legacy new parser and compatible digest; explicit new/existing destination bodies still reject before database access. No stored session gains an existing destination from this checkpoint.

Initial stub fails five intended parser/digest cases while the existing mounted rejection case passes (`/tmp/ossie-capture-start-contract-red-088.log`). Final new contract checks pass6/133. Combined affected actual parser/Request/shared/storage/controller checks pass40/502 framework assertions across six explicit paths (`/tmp/ossie-capture-start-contract-final-tests-088.log`); existing controller harness Node assertions are additional. The actual Request tests use a database-access trap and prove no access for unsupported bodies, not SQL authority or persistence. Final required `bun run check` exits0 on actual handle12402 (`/tmp/ossie-capture-start-contract-workspace-088.log`), diff whitespace passes. Independent read-only review finds no concrete compatibility/binding/admission defect.

Server schema/transactional target freezing, original destination receipts and atomic existing Finish remain required. No SQL fixture/migration/service/public write or native UI is executed here, and the prepared explicit Start grammar remains unmounted. Client temporary admission/fallback guards stay in place. Pending Demo navigation and active-editor batch Undo choices are unchanged; the complete application goal stays active and commits remain local.

## Next transactional source and freeze preparation

Extract the existing active Project/Content/Draft source read into an in-transaction function, preserving its Project/session locks, active Content filter, matching schema/fences and final abort/session checks. Existing read endpoints keep their authenticated outer transaction; later Start can reuse the same reader inside its creation transaction without opening another transaction. Prepare the copied original destination and minimal review geometry together from those saved bytes, binding exact Content/Project/kind/fences/parent/neighbors. Reuse this preparation from the mounted review endpoint to prevent review/freeze drift; malformed destinations, stale gaps and bad source remain distinct generic failures, never append or another target.

Test actual encoded both-kind saved Drafts for beginning/middle/end/empty gaps, copied labels/anchors, native source conservation and malformed/stale source/gaps. Rerun actual mounted read Request and shared/broker checks; injected-source tests are not SQL authority/lock proof. No database migration/fixture/service, Start admission, capture mutation or UI is enabled by this extraction/preparation. Durable server persistence, cleanup receipts, actual SQL/native acceptance and pending Finish choices remain required. Record verified source separately from accepted runtime freezing.

## Checked transactional source and destination snapshot preparation

Local `87576f9` extracts `readCaptureDestinationSourceInTransaction` while retaining the authenticated outer wrapper for existing endpoints. The inner reader preserves Project authority, active same-Project Content/Draft locks, matching organization/schema/generation/revision, copied encoded bytes and final current-session/abort checks. A later authenticated Start transaction can reuse it without opening a second transaction. The caller must already own the authenticated transaction; this helper does not replace session admission or add authoring/media writes. SQL lock-wait cancellation and real lock/session races remain unverified.

Local `046a836` adds `prepareCaptureDestinationFreeze`, returning copied original destination plus minimal reviewed Content/parent/neighbor geometry from saved encoded source. It validates shared destination grammar and exact source identity/fences, then reuses canonical gap description and strict review validation. New/malformed targets reject422, changed fences/nonadjacent/missing gaps reject409 and corrupt/inconsistent source rejects503, all without private response data or alternate placement. The mounted exact-review endpoint now uses this same preparation, preserving fixed query parsing, auth/method/abort handling and no-store/private responses. The helper grants no authority and neither persists a target nor inserts captured data.

Initial preparation stub fails both intended behavioral cases (`/tmp/ossie-capture-freeze-preparation-red-088.log`). Actual encoded both-kind tests cover every beginning/middle/end gap and blank-parent gap, copied fields, full canonical/byte conservation, private payload exclusion, malformed destinations and wrong/stale source/gap rejection. New and mounted Request checks pass10/396; final combined actual Request/shared/worker-modeled checks pass50/723 framework assertions across eight explicit paths (`/tmp/ossie-capture-freeze-preparation-final-tests-088.log`). Worker Node assertions are additional. Final required `bun run check` exits0 on actual handle14824 (`/tmp/ossie-capture-freeze-preparation-workspace-088.log`), diff whitespace passes. Independent read-only review finds no concrete authority/geometry/error drift.

No SQL fixture/migration/service, Start admission, authoring/source/media/history/Audit mutation or browser-visible UI is exercised by these checks. Injected saved source and modeled worker tests do not prove database permissions/locking or native extension behavior. Durable server destination persistence and retention/receipt handling, full atomic existing Finish, native controls and room/source/media conservation remain required. Pending Demo/Undo choices are unchanged. All commits are local and the complete application goal remains active.

## Next durable server record checkpoint

Add migration058 for immutable destination type and bounded exact original existing-destination JSON on Capture Sessions. Existing rows default to legacy new with no extra receipt field. Existing rows must have their matching kind/Content/fences/Section-or-Chapter/neighbors descriptor, including explicit null anchors; invalid/missing/private extra facts cannot be interpreted as new. Enforce immutability through updates, with only one-way target erasure after an unfinished session has expired at its original recovery deadline. Keep minimal finished/create binding while finished Content lives, following the existing finished-receipt retention rule; Project purge/session deletion removes the stored facts normally. Do not add target labels, source bytes, media, body or native payloads to this record.

Update the receipt projection to return a copied checked destination only for existing sessions, keeping legacy new wire shape. A missing/corrupt existing descriptor fails generically; expired existing records cannot fall back to new. Existing cleanup erases expired unfinished destination facts atomically with expiry. The mounted new-only Finish must reject an existing session even if a caller supplies its old valid new proposal. Prepare and statically review migration/transaction changes, test pure receipt binding and actual parser/controller contracts, run required workspace checks. Do not run SQL fixtures or migrations incidentally while057's denied acceptance is unresolved; migration058/trigger/retention SQL acceptance remains explicit pending work, separate from source preparation. Existing Start/Finish admission is not enabled by this checkpoint.


## Checked server destination receipt preparation

Local `667db5e` prepares migration058 with immutable new/existing type and bounded exact original existing-destination JSON. Shape checks bind kind, canonical Content/parent/neighbor IDs, integer fences, explicit null anchors and finished Content identity; extra private payloads reject. The trigger permits only one-way unfinished target erasure after the saved recovery deadline, alongside expiry. Finished original binding stays with the existing minimal finished/create receipt; Project/session deletion removes it normally. No additional target Content foreign key prevents purge.

The receipt projection now copies checked existing destinations, preserves the legacy new wire shape and rejects missing/corrupt existing facts. Expired existing records return generic410 before revealing either pending or erased target facts. Cleanup prepares atomic expiry/target erasure, preserving finished binding. The mounted new-only Finish rejects existing destinations rather than accepting its old valid proposal. These changes do not persist an existing target through Start or implement existing Finish.

Initial pure receipt stub fails all five intended cases (`/tmp/ossie-capture-server-binding-red-088.log`). Final pure receipt, actual Start/review Request, encoded-source snapshot, shared descriptor and actual storage/controller modeled checks pass38 tests/864 framework assertions across eight explicit files (`/tmp/ossie-capture-server-binding-final-tests-088.log`). Controller Node assertions are additional. Required `bun run check` exits0 on actual handle95776 (`/tmp/ossie-capture-server-binding-final-workspace-088.log`); diff whitespace passes. Independent static review finds no concrete defect; root additionally tightens primitive kind/state checks and the finished Content SQL constraint before the final rerun.

Migration058 and its constraints/trigger/retention transitions have not run in PostgreSQL. No SQL fixture, service, public write or native UI runs here, and pure/model tests do not prove SQL authority, cleanup/purge execution or native behavior. The unresolved automatic-approval rejection of057 acceptance is not bypassed incidentally. Durable existing Start, atomic Finish/room/history/media integration, native controls and actual database acceptance remain required. Pending Demo/Undo decisions are unchanged. Commits remain local, not pushed or deployed; the complete goal remains active.


## Next atomic Start source checkpoint

Extract the mounted new Start transaction into a reusable in-transaction command, retaining actor/create serialization, current Project/session checks, exact prior-operation recovery, atomic session/create receipt/Audit/Project revision writes and legacy proposal digest bytes. Prepare existing Start in the same command: read active saved Content/Draft under its locks, validate exact initial fences/parent/gap and insert only the canonical original descriptor with its immutable marker. Recovery precedes fresh target/gap reads so a later authoring change cannot prevent finding the original capture; the saved receipt must still match the original digest and protected scope. Caller cancellation and final current-session checks guard admission/response. Retain the mounted new-only body restriction until existing Finish integration is ready.

Exercise the real command and source/receipt validators with a bounded SQL adapter supplying raw rows and recording parameterized writes. Cover both kinds, exact target serialization, native source conservation, stale/missing/invalid target refusal before writes, prior recovery with later unavailable source, changed proposal and corrupt saved binding refusal, access/cancellation/final-session failure. Model rollback explicitly when checking the outer transaction. This adapter is not PostgreSQL constraint/locking/permission acceptance. No SQL migration/fixture/service or native UI executes in this checkpoint;057/058 database acceptance remains pending. Run affected tests and required workspace checks, review and commit separately from later public admission/Finish.


## Checked atomic Start command preparation

Local `dca2174` adds the reusable `startCaptureInTransaction`, which owns actor/create serialization, current Project/session admission and exact prior operation recovery inside its caller's authenticated transaction. It copies trusted scope and canonical proposal before awaits. Existing preparation reads active saved Content/Draft under its existing locks, checks initial authoring fences and exact gap, then parameterizes only the original bounded descriptor with the immutable destination marker. Session/create receipt/Audit/Project revision writes share that transaction. Recovery checks original digest and protected session scope before returning its stored matching binding, without requiring the original authoring gap still to exist. Caller cancellation and a final database-clock session check reject admission/response; the outer transaction handles rollback.

Mounted legacy new Start uses this command with unchanged body restriction, operation digest bytes,30-day retention and omitted destination response field. Actual Request tests verify201/private no-store creation and200 exact recovery with no additional writes, plus foreign-instance refusal. Existing explicit Start remains rejected before database access, until atomic existing Finish is integrated. No live existing capture is enabled.

The initial placeholder fails all five intended command behaviors (`/tmp/ossie-capture-start-transaction-red-088.log`). An intermediate test adapter fails to classify the existing WITH/INSERT statement; this setup failure is corrected and is not a product regression. The bounded adapter supplies raw rows and records parameterized writes while real command/source/gap/receipt/Project/session validators run. It models operation records and rollback explicitly. Both-kind cases cover native encoded-source conservation, exact original JSON/digest writes, legacy new behavior, stale/missing/bad source or gap refusal before writes, recovery after source removal, changed proposal and corrupt binding refusal, membership/cancellation/final-session failure and deep caller mutation. Initial combined checks pass44/1060. Independent review then identifies a carried-forward replay integrity gap: a matching digest did not explicitly bind the operation/session pointers to the requested Project. Root reproduces acceptance before the fix (six earlier cases pass and the new case fails, `/tmp/ossie-capture-start-pointer-red-088.log`). Local `e05abec` now checks original operation Project plus returned session Project/Organization before saved-destination digest comparison or return; proposal mismatch retains its409 conflict behavior. The final both-kind regression covers three wrong pointers with no writes/source reads. Independent read-only follow-up finds no further concrete issue. Final combined checks pass45 tests/1090 framework assertions across nine explicit files (`/tmp/ossie-capture-start-transaction-final-tests-088.log`); existing controller Node assertions are additional. Initial required workspace check exits0 on actual handle50034 (`/tmp/ossie-capture-start-transaction-workspace-088.log`); the production pointer fix triggers a fresh final required `bun run check`, which exits0 on actual handle44882 (`/tmp/ossie-capture-start-transaction-final-workspace-088.log`). Diff whitespace passes.

These checks do not execute PostgreSQL or prove actual transactions, locks, constraints, membership races, retention/cleanup/purge or native browser behavior. No migration/SQL fixture/service/public write runs, and denied057 acceptance is not bypassed. Migration058 acceptance, existing public Start/Finish/room/media/history integration and native controls remain required; pending Demo/Undo decisions are unchanged. Commits remain local and the full application goal stays active.


## Next confirmed-action original verification checkpoint

Share Finish input preparation between the mounted new path and future existing insertion. Copy/revalidate the exact reviewed action list before awaits; keep user order and only instruction/alt edits from the body. Read immutable action/source/click and same-Project asset geometry exclusively from the original authorized locked live Capture Session. Require its capture media claim. Verify each distinct original once in sorted asset order through the existing bounded size/SHA/full-image/oriented-dimension verifier, independently of today's upload cap. Return all inputs only after every chosen original passes; missing/corrupt originals produce a generic recoverable failure without paths/private labels or writes. Preserve exact prior Finish recovery before this work so a saved result never depends on re-reading originals.

Wire MediaStorage through extension Finish dispatch and use the shared preparer in the mounted new path. Exercise real private local file reads/hash/Sharp decoding with a raw-row SQL adapter: reordered/subset actions, shared originals, caller mutation, missing actions/claims/files, changed hash/size/dimensions, corrupt complete image and cancellation. Use only uniquely created local temporary files, not existing retained fixtures or PostgreSQL. Do not run denied SQL fixtures/migrations; actual locks/atomic persistence/native acceptance remain pending. Run focused tests and required checks; this checkpoint does not choose Demo navigation, batch Undo or enable existing Finish.


## Checked confirmed-action original verification

Local `3810a5f` adds `readCaptureFinishInputs` and wires configured MediaStorage through extension Finish dispatch. The helper copies/revalidates the reviewed action list before awaits, preserves user-selected order/instruction/alt edits and reads source/click/asset geometry only from the original locked live capture's same-Project action and capture media claim. Distinct assets are verified once in stable sorted order through existing retained-byte-size/SHA/full accepted-image/oriented-dimension checks, independently of today's upload cap. Missing actions/claims reject422; unavailable/corrupt originals or inconsistent geometry reject generic409 without paths/private labels. No partial input result or writes are produced. Exact prior Finish recovery remains ahead of original reads.

On resume, the prior temporary logs were absent, so they are not current acceptance evidence. The saved test adapter mistakenly classifies SELECT FOR UPDATE as a write; limiting its mutation trap to actual leading mutation statements corrects this setup failure. Actual private local files/hash/Sharp tests then pass, including two separate originals, selected subset/order, copy conservation, missing action/claim, missing files, changed size/hash/dimensions, hash-matching corrupt image and interruption. Independent read-only review finds a carried-forward late-write cancellation gap. Root reproduces actual Request acceptance before its final abort guard (five cases pass, the Request case fails; `/tmp/ossie-capture-finish-late-abort-red-088.log`). Finish now checks cancellation immediately before authoring writes and after final receipt/session checks before transaction return.

The real mounted POST/GET Request regression uses raw-row/write adapters with explicitly modeled rollback. Both kinds refuse a missing original before writes, recover an exact saved result without rereading that missing file and reject late first-write cancellation with modeled write/receipt restoration. Follow-up read-only review finds no further concrete issue. Final combined actual-file/Request/shared/native-scratch/storage/controller-model checks pass48 tests/949 framework assertions across eight explicit files (`/tmp/ossie-capture-original-inputs-final-tests-088.log`); existing controller Node assertions are additional. Required `bun run check` exits0 on actual handle58566 (`/tmp/ossie-capture-original-inputs-workspace-088.log`); final test-only separate-file strengthening reruns the combined set and production source is unchanged. Diff whitespace passes.

Only unique test-owned local temporary media files are created/removed. No PostgreSQL fixture/migration, service, public write or native UI runs, and adapters do not establish actual lock/claim authorization or rollback/persistence. Existing-Draft Start/Finish/batch chronology and native/database acceptance remain incomplete; pending Demo navigation and Undo choices are unchanged. Denied lifecycle/public/push/retained-cleanup actions are not retried. All commits remain local, not deployed, and the full application goal stays active.


## Next original-session Finish review read

Add a fixed Bearer read of the original Capture Session destination before existing Finish. GET accepts only the session ID, no caller Content/Project/parent/gap override. Its authenticated transaction checks original actor/instance/origin, current Project access, active/paused live capture and immutable existing binding, then locks/reads the active same-Project saved Content/Draft. Refresh only authoring fences from current saved source; preserve original kind/Content/parent/neighbors. Describe the exact gap with existing geometry checks and return minimal copied capture revision/count plus refreshed destination/review. Missing/hidden/stale geometry rejects rather than append or another destination. Final current session/deadline/abort checks precede disclosure; no authoring/capture/media writes occur.

Use a strict shared response validator binding original capture/Project/Content/gap while permitting explicitly refreshed fences. Test both-kind encoded source, actual Request routing/method/query/auth/cancellation, copied response and malformed/changed source/binding. Injected read tests prove route/geometry contracts, not database authority or locking. Keep existing Start/Finish admission and pending Demo/Undo choices unchanged. No migrations, denied fixtures, services or native UI execute. Commit the validated read separately from later broker/controller/UI/Finish integration.


## Checked original-session destination review read

Local `72e527f` mounts fixed GET `/api/extension/capture-sessions/:id/destination-review` behind extension Bearer dispatch. It accepts no caller Content/Project/parent/gap/version query override. Its production authenticated reader reuses original actor/instance/origin capture authority, current Project membership, live active/paused state and the immutable existing destination. It reads active same-Project saved Content/Draft with existing locks and final session/deadline/abort checks. New captures reject422; ended/discarded/unavailable scopes do not return destination facts. The response refreshes only saved authoring generation/revision, retaining original kind/Content/parent/exact neighbors. Missing/nonadjacent/hidden original geometry remains409; bad source remains503. No capture, authoring, media, Guide preparation or history writes occur.

The strict shared receipt validator copies minimal capture ID/revision/count, refreshed destination and reviewed Content/parent/neighbors. It binds capture/Project/original Content/kind/gap, permits explicitly refreshed authoring fences and rejects mismatched review fences or private extra payloads. This checked snapshot grants no Finish authority and does not replace the protected record's original initial fences.

The initial placeholder fails all four intended route/receipt cases (`/tmp/ossie-capture-finish-review-red-088.log`). Actual Request/injected encoded-source checks cover both kinds, current-generation refresh, private cache treatment, full source conservation, copied result, invalid scope/retarget/private extras, missing original geometry, corrupted source, fixed methods/queries/auth and early/late cancellation. A production-reader raw-row adapter additionally exercises actual capture/Project/source helper calls with original actor/instance/origin refusal, membership/session loss, new/discarded/expired/finished records, absent source and interruption. It traps writes; it does not execute database locks, clock transitions or authority races.

Final combined read/receipt/actual-file Finish/encoded-snapshot/shared checks pass36 tests/1094 framework assertions across eight explicit files (`/tmp/ossie-capture-finish-review-final-tests-088.log`). Required `bun run check` exits0 on actual handle2015 (`/tmp/ossie-capture-finish-review-workspace-088.log`); the final actor/instance/origin test-only additions rerun the combined set without changing production source. Diff whitespace passes. Independent read-only review finds no concrete defect.

No PostgreSQL fixture/migration, service, public write or browser-visible UI executes. The new read is not existing-Draft Start/Finish delivery or SQL/native acceptance; temporary admission guards remain. Protected broker/controller/UI consumption and actual atomic insertion/history/room/media recovery remain required. Pending Demo/Undo choices and denied acceptance boundaries are unchanged. Commits remain local and the full application goal stays active.


## Next protected Finish review broker checkpoint

Add a trusted popup/sidepanel `captureFinishDestinationReview` action accepting only its action field. Share the actual protected CaptureStorage queue with the controller; read without startup/state mutations. Require an existing original destination, matching live receipt, unexpired recovery deadline, paused/interrupted/reviewing local state and no unconfirmed action, Finish or saved result. Resolve only the original actor/instance/origin and session; current selected Organization/Project cannot retarget it. The server independently checks current membership in the original Project.

Use the fixed session GET, existing exact host permission and bounded Bearer transport. Validate the strict minimal DTO against original session/Project/Content/kind/gap; allow refreshed authoring fences but require capture revision/count equal to the local confirmed receipt, otherwise require recovery first. Re-read authentication and protected record after the response; changed authentication or any record change rejects disclosure. Return generic errors with HTTP status only, never private diagnostics, and write no state.

Test real worker message dispatch and real CaptureStorage validation with modeled Chrome/HTTP only: both kinds/empty and populated geometry, changed selected Project without retargeting, sender/override refusal, missing/corrupt/pending/ended records, original actor binding, stale revision/count, late record/authentication changes, malformed/private DTOs, denied/oversized/network responses and byte conservation. Run focused tests and required workspace checks; independent review follows. No SQL, migrations, retained fixtures, service or native UI runs. Existing Start/Finish admission, Demo navigation and batch Undo decisions remain unchanged; native controls and atomic insertion remain required.


## Checked protected original Finish review broker

Local `28411c0` adds trusted popup/sidepanel `captureFinishDestinationReview`, accepting only its action field. The initial read shares the controller's actual protected CaptureStorage queue without restart mutation. It requires an original existing binding, matching active/paused receipt, live recovery deadline, confirmed1–200 actions, paused/interrupted/reviewing local state and no pending action/Finish/saved result. The fixed Bearer GET derives only the original session/instance/actor; a different or absent current selected Project never retargets the original capture. Current original-Project authority remains independently checked by the server.

The strict shared response copies current authoring fences and exact original Content/kind/parent/neighbors. Confirmed capture revision/count must equal the local receipt; differences require capture recovery first. Generic transport errors preserve status without server diagnostics or private fields. The final single trusted Chrome storage snapshot checks connection and actual validated capture together, including authorityOverlay and exact record equality/deadline, before returning private labels. No local/server state writes occur.

Initial actual-worker tests reproduce unavailable valid reads (six negative cases pass; seven fail, including two late-response harness timeouts because the unimplemented action never starts HTTP; `/tmp/ossie-capture-finish-review-broker-red-088.log`). Independent review identifies a genuine race in the first implementation's separate final authentication/capture reads. Root reproduces private-result acceptance after signout during the final storage read with a focused failing test (`/tmp/ossie-capture-finish-review-broker-final-auth-red-088.log`), then replaces those reads with one combined snapshot. All14 broker scenarios pass, including the final-read regression. Read-only follow-up finds no further concrete defect.

Final related actual-worker/storage, actual server Request/raw-row, and shared geometry checks pass68 tests/524 framework assertions across seven explicit files (`/tmp/ossie-capture-finish-review-broker-final-tests-088.log`); harness Node assertions are additional. An earlier combined invocation included a nonexistent shared test path; Bun ran only four real files, so that result is not used as shared-validator evidence. The final invocation uses the actual source test path and server Finish review tests. Required final `bun run check` exits0 on actual handle77374 (`/tmp/ossie-capture-finish-review-broker-final-workspace-088.log`), after the race fix; prior handle45420 also exits0 before that fix. Diff whitespace passes.

Chrome storage/permissions/HTTP are modeled around the actual worker and CaptureStorage; these checks do not prove native extension behavior, PostgreSQL locks/transactions/constraints or atomic insertion. No SQL fixture/migration, service, public write, retained-fixture cleanup or browser-visible UI executes. Controller/UI consumption, existing Start/Finish admission and atomic room/history/media insertion remain required. Pending Demo navigation/Undo decisions and denied057/058 acceptance boundaries are preserved. Commits remain local, not pushed or deployed; the full goal stays active.


## Next Finish review client lifecycle checkpoint

Prepare the in-memory review lifecycle consuming only `captureFinishDestinationReview` with no overrides. Add the already-protected optional destination to the safe UI scope type. Bind review to the current original actor/instance/origin, original capture scope/session/revision/count/status and canonical frozen descriptor; current selected Project cannot move it. Own context and output copies. Each explicit check clears earlier details, retires superseded work and has a20-second deadline independent of runtime transport cancellation. Context changes, unmount, pending/unknown/ended state, expired sign-in and late results cannot retain private review. Validate the minimal response again, permit only refreshed authoring fences and require unchanged confirmed revision/count. Denied/expired responses clear details; stale responses require fresh recovery/review; explicit retry remains possible after transient or renewed-authority failures.

Test public lifecycle methods with real strict validators and deterministic deferred runtime reads/deadlines: both kinds/empty/populated original gaps, copied inputs/output, no override/body writes, unavailable contexts, late success/error after replacement/disposal, supersession, timeout/noncooperative transport, reentrant callback retirement and private detail clearing on denial/stale/malformed receipts. This checkpoint is data preparation, not mounted UI or Start/Finish admission; no Doop/native browser, SQL or retained fixture mutation runs. Keep pending Demo/Undo decisions and approval boundaries intact. Run focused/related tests and required workspace checks, independently review and commit in small checkpoints.


## Checked Finish review client lifecycle

Local `a18980d` adds the unmounted `CaptureFinishReviewClient` and expresses the already-protected optional destination in the safe UI scope type. It owns canonical original context before reads and exposes only copied minimal review state. Eligibility binds original actor/instance/origin/kind, capture Project/session/revision/count, usable sign-in and paused/interrupted/reviewing state; pending/unknown/saved/ended or malformed facts cannot read. Current selected Organization/Project never moves the original target. Each explicit check sends only the fixed action and empty arguments, clears earlier details and validates the shared response plus exact confirmed revision/count. Fresh authoring fences remain separate from the original descriptor.

Superseding/context changes/disposal retire earlier reads immediately. A20-second independent deadline resolves even if runtime messaging never settles; late success/error cannot repopulate details. Loading, denied/expired/stale and malformed/transient failures clear review; generic messages do not forward private diagnostics. Explicit retry uses the same read-only original binding. Expired sign-in withholds previously checked details immediately and rejects responses arriving after expiry. Reentrant context retirement during notification stops dispatch. This lifecycle grants no submission authority and writes no durable state.

Initial public-method tests against a placeholder produce two unavailable/reentrancy passes and seven intended behavior failures (`/tmp/ossie-capture-finish-review-client-red-088.log`). Final10 lifecycle tests pass139 assertions, covering both-kind empty/populated gaps, copied inputs/output, unavailable context, context replacement/dispose late success/error, supersession, noncooperative deadline/retry, known denial/expiry/stale/private-invalid responses, irrelevant selected Project and clock expiry. Final related lifecycle/chooser/actual-worker/storage/server Request/shared geometry checks pass56 tests/783 framework assertions across six explicit files (`/tmp/ossie-capture-finish-review-client-final-tests-088.log`); worker harness Node assertions are additional. Required `bun run check` exits0 on actual handle13793 (`/tmp/ossie-capture-finish-review-client-workspace-088.log`); diff whitespace passes. Independent read-only review finds no concrete defect.

These are in-memory lifecycle and modeled transport/Chrome checks around real validators and worker code; they are not native mounted UI, SQL constraints/locks/transactions or actual existing capture insertion proof. No SQL/migration/service/browser-visible UI/retained fixture mutation executes. Mounted controls and both-kind atomic Finish/room/history/media integration remain required. Pending Demo/Undo decisions and denied acceptance boundaries remain unchanged. All commits remain local, not pushed/deployed, and the full goal stays active.


## Next mounted existing destination read checkpoint

Root re-inspects actual fresh/stale existing-Document Doop frames at420/320 and the failed-read reference, plus current shared control/token guidance. Mount a shared read-only destination detail card in captured review when the protected scope is existing. Pass the current safe connection from CaptureControls, consume the checked Finish review lifecycle, synchronously withhold old details when rendered context differs and dispose on unmount. Show only freshly confirmed Content/Section-or-Chapter/exact gap with structural neighbor labels and explicit loading/Retry/stale/permission/expired recovery. Keep unavailable previous details cleared.

Existing review hides new-title/summary fields and cannot invoke the old new-Draft confirmation; its Finish remains unavailable until atomic existing insertion is delivered. The existing descriptor stays separate from refreshed review fences. Reuse shared Button and semantic tokens; no new general-purpose primitive/dependency. Delegate four missing fresh/stale Demo references, inspect their actual renders before corresponding UI acceptance. Read display does not choose Demo navigation/Undo or enable Start/Finish.

Verify actual React/shared components and runtime read lifecycle in a new isolated local temporary browser fixture with synthetic safe connection/capture and modeled runtime messaging only. No SQL/migration/authenticated server/service, public write, old retained-fixture restart or real capture occurs. Compare420/320, long labels/structural and empty gaps, fresh/loading/transient/stale/denied/expired states, Retry, keyboard/zoom and re-render scope clearing; verify new-only controls remain and existing cannot call Create. Record native fixture evidence as component acceptance, not production extension/SQL/insertion proof. Run relevant tests and required workspace checks, review and commit.


## Checked mounted original destination read

Local `309a551` mounts `CaptureFinishDestination` in existing capture review using the current safe connection, actual strict client and shared Button. It displays freshly checked Content/Section-or-Chapter and exact native neighbor labels, with loading, generic failure, Retry and access/recovery states. A render context mismatch immediately masks private details; replacement/unmount disposes the client. Existing review hides new-title/summary inputs, rejects the old new proposal and disables Add pending atomic insertion. No durable state or authority is created by the card.

Independent review found that a previously open new-Draft dialog could survive a replacement of the same mounted capture context. Root reproduced the actual React dialog and modeled Finish callback before the fix in `confirmation-red.log`. Scope/session/authentication proposal binding now masks the dialog synchronously, clears it on replacement and repeats guards in the callback. `confirmation-fixed.log` records no dialog/title input and no callback after replacement; `confirmation-new.log` verifies unchanged stable new-Draft confirmation invokes its modeled callback once. These are synthetic callbacks, not server writes. Read-only follow-up found no further concrete defect.

The new owned `/tmp/ossie-capture-finish-display-088` fixture runs actual React review, shared controls and strict lifecycle with synthetic connection/actions and modeled action-only Chrome messaging. Its20 native cases pass for both kinds:420/320 fresh,320 loading/transient Retry/stale/denied/expired, empty and long labels, and signout clearing. Held late success after signout cannot restore details. Existing Add remains disabled and no new-title control appears; Retry sends only the original fixed action. Tab/Enter activates recheck.320 and160 logical viewport reflow have no horizontal overflow;160 is not proof of native200% zoom. Destination targets are44px minimum. Screenshot previews are intentionally unavailable and their successful delivery is excluded.

Settled axe checks report zero violations/incomplete results:20 passing rules for the Document card and each of six theme cards,27 for the full synthetic Demo review. An initial audit caught the shared Button mid-opacity transition; final audits wait for settled animations. Final screenshots likewise wait for enabled controls to settle. Initial Vite/module setup failures and transient serif Doop exports are excluded from acceptance. Four fresh/stale Demo references at420/320 are personally inspected and indexed in design-reference, screen-map and inventory; retained manifest hashes match their HTML/PNG files. Static targets do not establish runtime authority or insertion.

Final related six-file checks pass56 tests/783 framework assertions (`/tmp/ossie-capture-finish-display-final-tests-088.log`); worker Node assertions are additional. Required final `bun run check` exits0 on actual handle65284 (`/tmp/ossie-capture-finish-display-workspace-088.log`) after the context guard; production source is unchanged since. Diff whitespace passes. Native final acceptance handle67316 and settled six-theme handle93095 exit0. Evidence scripts/logs/PNGs are owned temporary artifacts, not durable application records.

The isolated synthetic Vite service handle49169 is explicitly stopped with Ctrl-C (terminal exit1); the named browser session is closed. No PostgreSQL fixture/migration, authenticated service/public write, real capture, retained-fixture restart or denied action executes. Production extension, migration058, atomic existing Start/Finish and history/room/media acceptance remain incomplete. Pending Demo navigation/Undo decisions and permission boundaries are preserved. All commits remain local; no push/deployment is claimed, and the complete application goal remains active.

## Next mounted Document destination selection checkpoint

Mount the read-only chooser in Document Start review: explicit new/existing mode, scoped Content search/pagination, checked Section choices and every exact gap including empty/start/end and preceding-page boundaries. Use shared controls and actual Document ready/empty/failure/open Section/position Doop frames; preserve new-only Demo until its corresponding chooser references exist. Keep existing Start unavailable until atomic existing Finish is delivered, repeat that mode guard in the handler and fence mode/context replacements before legacy new Start. This UI does not grant Start authority or persist a destination.

Before mounting, close a time-based lifecycle gap: constructor-time validity must not keep checked labels or admit a response after sign-in expiry without a setContext call. Add focused public-method regressions for both kinds, already checked labels, reads held across expiry and reentrant expiry before dispatch. Expired views withhold every private fact, no further reads or retired access-loss callback occurs, and renewed context starts empty. Do not retain caller connection references. No server/SQL/fixture mutation is required. Test native UI in a fresh synthetic fixture only and run affected tests and required workspace checks; record limitations and separate small commits. Denied migrations/fixtures/push and pending Demo navigation/Undo decisions remain unchanged.


## Checked destination chooser sign-in expiry

Local expiry fix now withholds all private chooser state when the original sign-in deadline passes, even without another connection snapshot. Public reads/selections and before-dispatch/after-response gates recheck that deadline. Late success or denial cannot populate labels or invoke obsolete access loss; final state clears. Renewed context begins empty. No connection object is retained as mutable authority.

The first two public-method regressions reproduce the problem (12 pass/2 fail, `/tmp/ossie-capture-chooser-expiry-red-088.log`). They cover both kinds, checked full gap review, expired views, no further reads, renewed context and held success/denial across expiry plus expiry during initial notification. Independent review identifies an additional reentrant denial-notification callback gap. Root reproduces it (14 pass/1 fail, `/tmp/ossie-capture-chooser-denial-expiry-red-088.log`) and guards accessLoss after notification with current sequence plus unexpired sign-in. Read-only follow-up finds no further concrete issue.

Final chooser/Finish-client/actual-worker modeled-runtime checks pass39 tests/458 framework assertions across three files (`/tmp/ossie-capture-chooser-expiry-final-tests-088.log`). Required final `bun run check` exits0 on actual handle51077 (`/tmp/ossie-capture-chooser-expiry-final-workspace-088.log`), after the callback fix; earlier handle63482 also exits0 before it. Diff whitespace passes. These are controlled-clock public-method and modeled Chrome/transport checks, not production extension/SQL acceptance. No SQL, migration, service, native UI, retained fixture or denied action executes for this fix. The concurrently delegated mounted Document UI is a separate checkpoint and is not claimed by these results. Pending existing insertion and Demo/Undo decisions remain unchanged; commits stay local and the full goal stays active.


## Checked Finish review notification expiry

Local `CaptureFinishReviewClient` now repeats usable original sign-in checks after its initial notification before runtime dispatch and after its final notification before access-loss callback. Root reproduced dispatch after expiry during notification (10 pass/1 fail, `/tmp/ossie-capture-finish-notification-expiry-red-088.log`). The public regression covers both kinds and both403/410 final callbacks with a controlled clock; view remains unavailable and neither obsolete dispatch nor access loss occurs. Read-only follow-up finds no further issue. Final affected chooser/Finish-client/actual-worker modeled checks pass40 tests/470 assertions (`/tmp/ossie-capture-finish-notification-expiry-final-tests-088.log`). Required `bun run check` exits0 on actual handle76641 (`/tmp/ossie-capture-finish-notification-expiry-workspace-088.log`); its bundle-size advisory is not a failure. The concurrent mounted picker remains a separate checkpoint requiring final acceptance and workspace checks. No SQL, migrations, authenticated/public writes or denied actions execute for this fix; temporary artifacts are not durable acceptance.


## Checked mounted Document destination selection

Local `9ad2555` mounts Document new/existing mode and read-only existing destination selection in Start review. Default new behavior stays available; Demo remains new-only pending its chooser references. Search is server-scoped with literal query,300ms editing debounce, immediate Enter, Clear and25/50/100 page sizes. Shared VirtualList windows Content rows with position metadata and keyboard reachability. Shared Select exposes paged Sections and every exact gap on the current25-block page, including its preceding boundary; only the final page offers the end. Empty Sections expose one explicit first gap. No Content/Section/gap is automatically selected. Checked review is explicit and never reserves or persists a target.

Mode changes retire reads. Rendered actor/instance/Project/connection replacement masks the dialog before effects and rejects held legacy new Start callbacks. Existing mode always disables Start and its handler separately rejects fallback; no public existing admission is enabled. Sign-in expiry without a new connection snapshot clears private checked labels and refuses late reads. Search composition suppresses partial debounce and composing Enter until completion; old checked review is withheld while text is being edited/composed. Current selected labels explicitly display native title/gap text instead of raw IDs. The fixed new-capture dialog title/footer retain action access while its body scrolls; scoped capture buttons wrap at narrow widths. No new primitive/dependency is added. Local `197f381` gives shared CollectionPagination an optional distinct accessible name, preserving its default for existing callers.

Delegate inspects actual Document ready380/320, literal search/no-match, confirmed empty, failed read and open Section/exact-gap frames before UI acceptance. Root independently re-inspects open narrow Section/position renders and personally views final320/160 native PNGs. Source-only independent review finds the IME gap; it is corrected before the final native cases. Browser inspection also catches raw selected IDs and a whole-dialog scroll that hides header/actions, both corrected. Native audit identifies duplicate pagination landmarks; separate Document/Section/position names fix them. No Guide navigation or actor Undo decision is made.

The owned synthetic React fixture is `/tmp/ossie-capture-picker-panel-088-1005` at127.0.0.1:38913, using actual CaptureControls/chooser/shared primitives and modeled Chrome action replies only. Final evidence lives outside its served root at `/tmp/ossie-capture-picker-evidence-088-1005`. Writing audit JSON inside the served directory reproducibly resets the fixture's page/timeOrigin after a delay; exact Vite mechanism is unconfirmed. Moving artifacts out prevents that reset. Initial module/path/selector setup failures, too-short expiry harness wait, raw-ID/scroll screenshots, initial fixture missing-html-language finding, initial160overflow and interrupted theme rerun are excluded from final acceptance. These are corrected test setup or observed UI issues, not silent passing evidence.

Final native handles3142,97892 and18724 each exit0. Final three native scripts pass:11 functional cases (`native-functional-final.log`),8 expiry/scope/late/new-flow cases (`native-scope-final.log`) and11 windowing/footer/theme/reflow checks (`native-virtual-themes-final.log`). They cover explicit Section/gap selection;25+end gap page and26th Section/Content page; clearing old review on paging; old new-mode handler refusal; literal no-match versus failure/empty; explicit New without automatic Start; synthetic composition events; no-snapshot expiry; stale/denied clearing; held read after expiry/mode switch; dialog scope replacement; modeled Demo new Start once; long labels; DOM-window count and End/Home/Enter reaching every Content row with exact metadata; reachable fixed footer320; all six themes; and no horizontal overflow at160 logical width.160 is not native browser/OS200% zoom proof. Component fixture does not include production extension shell/capture/permissions or server authority.

Final scoped chooser axe audits each report25 passing rules, zero violations and zero incomplete across all six themes. Full synthetic dialog audit reports zero violations and one incomplete `aria-hidden-focus` check involving BaseUI focus guards/inert background. Thirty native Tab moves remain within modal/focus guards (`focus-proof.json`); this does not convert the incomplete automated check into full assistive-technology acceptance. Original branding remains inherited from the production Popup; no new mascot/assets are created.

Final related six-file checks pass60 tests/850 framework assertions (`/tmp/ossie-capture-picker-final-tests-088.log`), with worker Node assertions additional. Required final `bun run check` exits0 on actual handle35651 after final reflow CSS (`/tmp/ossie-capture-picker-final-reflow-workspace-088.log`); earlier handle50144 passes before that CSS. Bundle-size advisories remain. Production source stays unchanged after that final check. Diff whitespace passes and sources remain below1000 lines.

No PostgreSQL fixture/migration, authenticated/public write, real capture or retained-fixture restart executes. Native runtime messaging and replies are modeled; actual production extension, migration058 and existing atomic Start/Finish/history/room/media acceptance remain required. Pending Demo navigation/Undo and previously denied boundaries stay unchanged. Commits remain local, not pushed/deployed, and the full application goal stays active.

Owned browser `ossie-capture-picker-panel-088-1005` closes successfully (exit0). Original synthetic Vite handle59679 is confirmed terminal exit143, with no matching live service process; it is not restarted. Temporary fixture/evidence directories remain as diagnostics, and no retained old fixtures are touched.

## Next mounted Demo destination selection checkpoint

Add and inspect actual Doop380/320 Demo chooser pairs for checked ready, open Chapter options, all exact Screen gaps, loading, failed-read, confirmed eligible-empty and literal no-match. Preserve existing frames, original octopus and established shared anatomy. Static targets make no Guide navigation or Undo decision. Use these references before implementing corresponding Demo controls.

Extend the mounted Document chooser as one shared kind-bound implementation. Demo labels use Chapter/Screen native ordinals and titles, including empty/start/end gaps and preceding-page boundaries. Bind client/snapshot key to kind plus original current connection so switched-kind responses cannot repopulate labels. Both dialogs offer explicit New/Existing, while existing Start remains disabled and the legacy handler repeats original dialog/kind/connection/new-mode checks. Preserve Document behavior, server-scoped search, windowing, composition gating, expiry retirement, scoped states and shared primitives. No new dependencies, durable writes, migration, Guide destination or batch Undo choice.

Verify both-kind exact runtime actions and mirrored new-only Start semantics with meaningful existing lifecycle/worker/shared tests. Use a fresh uniquely owned synthetic native React fixture, with evidence outside its served root to avoid the observed evidence-write reload. Check380/320, keyboard/windowed results, counts/pagination, native ordinal labels, empty/missing/error/stale/denied/expired recovery, late mode/kind/connection reads, old Start callback refusal, unchanged New flow, six-theme scoped accessibility and logical narrow reflow without claiming native zoom. No denied SQL fixture/migration/push, authenticated/public write or retained-fixture restart. Run required workspace checks, independently review and commit in small pieces, recording production/SQL limits.

## Checked pending-read kind replacement

Local `ede910c` adds a controller regression for Document→Demo and Demo→Document replacement while each of the four destination read stages is pending. Each scenario accepts the new-kind Content page before resolving or denying the obsolete read. Old results cannot restore private Content/parent/entry/review/destination data, deny the new context or invoke obsolete access loss. This protects the shared mounted chooser's underlying lifecycle; it does not prove mounted rendering or production capture admission.

The chooser file passes16 tests/469 assertions. Related six-file checks pass61 tests/1042 framework assertions (`/tmp/ossie-demo-picker-focused-tests-088.log`). Required `bun run check` exits0 on actual handle87024 (`/tmp/ossie-demo-picker-kind-workspace-088.log`) with unchanged production source; existing bundle-size advisories remain. Independent read-only review finds no concrete gap in the regression's stated controller behavior. Demo mounted UI, settled frame typography and browser acceptance are still underway at this checkpoint. No SQL, migration, authenticated/public write or previously denied action runs; commits remain local.

## Shared mounted chooser implementation checkpoint

One `CaptureExistingDestinationChooser` now serves both kinds. Kind plus connection binds the client and synchronous snapshot mask; obsolete handlers cannot operate replacement choices, change parent callbacks or leave focus intent. Demo names Chapters and native Screen ordinals/titles, including empty/start/end and preceding-page gaps; Document preserves structural block labels and Step ordinals. Both dialogs offer explicit New/Existing, while existing Start stays disabled and the legacy handler repeats original kind/dialog/mode/connection/deadline guards. No new dependency, primitive, CSS override or durable write is introduced.

Root and independent source review identify and correct obsolete notification/parent-callback/focus effects and an already queued search debounce crossing compositionstart. The debounce now rechecks the synchronous composition flag before dispatch. Read-only follow-up finds no further concrete issue. Required final-source `bun run check` exits0 on actual handle31401 (`/tmp/ossie-demo-picker-composition-workspace-088.log`); related six-file final tests pass61/1042 (`/tmp/ossie-demo-picker-final-tests-088.log`). Earlier source checks are not substituted for this final check. Bundle-size advisories remain, and sources remain below1000 lines.

Fresh synthetic fixture uses actual controls/shared chooser and modeled Chrome actions at127.0.0.1:38923, owned service96223 and browser `ossie-capture-demo-panel-088-1005a`; artifacts are outside the served root in `/tmp/ossie-capture-demo-evidence-088-1005a`. Document basic handle62072 and Demo basic96167 exit0, each11 cases: explicit parent/gap, keyboard native labels, preceding/final-page boundaries,26th parent/Content, old review clearing, held New callback refusal, literal no-match, failed versus empty, explicit New without Start and composition gating. Root views Document/Demo320 review and Demo open gap PNGs. Native actions and new Start are synthetic; production extension/HTTP/SQL/insertion are unproven. Extended context/expiry/theme acceptance and remaining static state references are underway, and the owned service/browser are still live at this checkpoint.

## Extended shared chooser native verification

Final native evidence adds eight Demo expiry/context cases (`demo-extra.log`, handle48826 exit0), eight mixed Document lifecycle/stable New Demo cases (`document-extra.log`,32484 exit0), twelve substantive kind/obsolete-callback cases (`kind-replacement-final3.log`,43773 exit0), eleven windowing/footer/theme/reflow checks (`demo-virtual-themes.log`,3766 exit0) and two mirrored New Start scenarios (`start-mirror.log`, exit0). Together with the22 basic cases above,63 substantive scenarios pass; the kind script's completion sentinel is not counted as another scenario. Both exact new-kind runtime arguments are checked, and retained opposite-kind callbacks cannot submit from Existing mode. No capture actually starts on a server.

Both-direction native held Content/parent/entry/review responses cannot restore old labels. Obsolete empty/denied parent callbacks and review/paging/search handlers cannot refresh, change New selection, dispatch a read, mutate search or steal replacement focus. Initial overly broad combobox assertion, unsettled option lookup and zero-denial-refresh assumption fail only the test harness and are excluded; final3 checks the correct parent control and pre/post callback counters. The genuine current denial legitimately invokes refresh before the obsolete callback is tested. No production workaround is added for these harness errors.

Six scoped Demo chooser axe audits each report25 passing rules, zero violations and zero incomplete. Full synthetic dialog reports36 passing rules, zero violations and one incomplete `aria-hidden-focus` on BaseUI focus guards/inert background (`demo-a11y-final.json`). Thirty native Tab moves remain in dialog/guards (`focus.log`, `focus-proof.json`); this does not establish full assistive-technology acceptance. Root inspects320 review/open options and160 logical reflow PNGs. End/Home/Enter reaches windowed Content rows with correct position metadata; fixed footer remains visible at320;160 has no horizontal overflow and is not native browser zoom proof. Final-source checks remain valid because production code is unchanged since `5091c77`. Remaining static state inspection and owned browser/service closure follow separately.

Final14 Demo Start references are inspected at380/320 and indexed in design-reference, screen-map and inventory. Root verifies every retained HTML/PNG hash and image dimension in `/tmp/ossie-existing-demo-capture-start-088/manifest.json`. Loading/failed-read/eligible-empty/literal no-match stay distinct; empty has the separate Demo screen SVG. Earlier serif exports are excluded, corrected fallbacks are visually inspected without a computed-font claim. Static references grant no capture authority. Owned native browser closes exit0; original fresh service96223 reports terminal143 after exact PID350323 termination. Root confirms that PID is absent. Temporary evidence remains; no retained fixture is restarted. Worktree is clean after checkpoint commits, all local. Existing atomic Start/Finish, migration058, production/SQL/history/room/media acceptance and the previously asked Demo navigation/batch Undo decisions remain required. The full application goal remains active.

## Mounted actor batch history increment

Mount the verified private intake and inverse controller in the actual collaboration hook for both editors. Bind intake to the opening actor, Content, Project, kind, generation and revision; reserve each valid stateless notification synchronously before its private source GET. Retire old rooms and actors, retain GET-only unknown inverse recovery across generation loss, and never merge a source-read snapshot into the live editor. Add inverse operations to the shared overlap boundary; source reads remain independent of native typing. Dispatch one guarded whole-batch inverse through the existing chronological history.

Expose persistent source-read and inverse recovery with existing shared controls at desktop/narrow widths, preserving existing explicit Skip and valid selection when captured units disappear. Inspect matching actual Doop references before visible changes. No schema change, dependency or existing Start/Finish admission change belongs to this increment. Verify mounted behavior where feasible, affected chronology/controller/room tests and required `bun run check`; record evidence and remaining full-editor/extension acceptance separately. Keep all commits small and local under the recorded remote-write boundary.

## Verified mounted actor history and recovery

Local `52abd44` connects the actual React collaboration hook to actor-bound stateless intake and whole-batch inverse history in both Document and Demo editors. It reserves chronology before the private source read, uses the opening actor/revision scope, retires actor/room replacements, and preserves exact unresolved inverse identity across generation retirement. Source reading does not lock native typing; pending/unknown inverses share the existing overlap boundary. A still-reading top batch waits before Undo, while native actions above it remain available. Selected vanished units repair to a visible outline entry. Meaningful Section proposal helper extraction keeps the hook below1000 lines. Local `2addbe2` corrects the capture-specific Document status and uses the existing shared alert style.

Personally inspected actual Doop actor-history Document desktop/narrow `XWrd0eJBqx`/`AXakZPZbik` and recovery references `VqCUWXws1F`/`kE29DyvgrG`; these are adapted history/recovery references, not dedicated batch frames. Root inspects actual rendered editor recovery at1280×800 and390×844, including shared danger alerts, reachable Check, disabled repeat edits and valid selection. The fixture mounts real DraftEditor with real production CSS/fonts but excludes the surrounding App shell; whole-shell design conformance, all themes, keyboard/touch/zoom and installed extension acceptance are not claimed.

Local `3cd4736` adds opt-in native acceptance: build the portal, then `OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/capture-batch-mounted.test.ts`. Final settled root handle87985 exits0:4 tests/126 assertions (`/tmp/ossie-mounted-batch-native-final.log`). Both kinds prove actual hook notification/source loading with later native chronology, actual editor source-read failure/Check without locking fields, one unknown committed inverse, disabled overlapping edits, exact GET recovery without repeat POST, whole-batch Redo, peer convergence, durable SQL equality and exactly two inverse receipts. The actor-prop remount checks chronology retirement under the original authenticated cookie; it does not claim an authenticated account switch. Sixteen final desktop/narrow screenshots use the prefix recorded in that log. Native tests skip without the explicit flag and do not set up a database in that mode.

Root focused tests pass53/626 in seven files (`/tmp/ossie-mounted-batch-focused.log`); delegated related checks pass146/1327 in26 files (`/tmp/ossie-capture-hook-focused.log`). Required final production-source `bun run check` handle59850 exits0 (`/tmp/ossie-mounted-batch-settled-workspace.log`), with existing bundle advisories only. Final settled acceptance fixture portal typecheck46284 exits0 (`/tmp/ossie-mounted-batch-settled-types.log`). Diff whitespace passes. Browser/service/schema/media cleanup is explicit; root independently confirms final owned schema `ossie_capture_mount_9cab82e2611a49b985d01c82e7b3b22f` and media root `/tmp/ossie-capture-mounted-088-2RcOmJ` absent, as well as preceding owned fixtures. Code4003 disposal diagnostics occur after intentional peer disposal; premature peer closes are asserted absent. Unrelated shared test edits remain unstaged.

Existing capture Start/Finish HTTP and extension admission remain gated. Next connect the original protected Start/review/Finish controls to the verified atomic path, preserve unknown exact recovery and fresh destination checks, and complete installed-extension both-kind acceptance plus parent/media/lease/disconnect/race cases before describing existing capture insertion as generally available. No remote push, public write or deployment is claimed. The complete Ossie goal remains active.

## Existing Start/Finish admission increment

Connect the prepared existing-destination command to the extension HTTP route and original collaboration room service, then carry the fixed reviewed destination through protected extension storage/transport and mounted Start/Finish controls. Keep legacy new-capture requests and saved operation digests compatible. Original actor/instance/Organization/Project/kind/Content/parent/exact gap remain fixed; Finish may refresh only authoring fences through the checked original review. Persist one copied operation UUID/proposal before dispatch and recover unknown outcomes by exact status reads without automatic repost. Fresh permissions/session/deadline/media/room checks remain server authority.

No new schema or dependency is needed. Test actual both-kind HTTP admission and exact recovery against isolated SQL/live rooms, and sender/storage/late-context regressions in the actual extension controller/broker. Inspect actual populated/narrow/stale/failure/recovery Doop references before enabling UI controls; verify rendered desktop/narrow controls and installed extension where available. Keep atomicity, publications/media conservation, active-editor one-action history and legacy new capture intact. Do not claim full existing capture availability until the end-to-end path is verified. Separate small local commits and required workspace checks continue under the existing remote-write boundary.


### Existing Start/Finish admission checkpoint — 2026-10-08

Local `88939bd`, `25ffd91` and `0db817a` connect existing Document/Demo selection, protected worker and public Bearer Start/Finish routes. Start retains the checked original destination; Finish refreshes authoring fences only through an explicit original-gap review. The worker copies and persists the full proposal and UUID before POST. Existing uncertain outcomes use exact GET; confirmed absence returns to explicit review instead of automatically reposting. Original actor, instance, Project, Content, kind and gap remain fixed. Selecting another Project does not retarget a pending capture. Document source links and reviewed annotations follow the existing server grammar.

With the complete collaboration service, actor/Project Start and actor/session Finish admission precede streamed body reading and cover corresponding exact status GETs across logins. The bounded service queue and singleton lease protect this ordering; SQL locks do not span room waits. Existing paths return 503 without the complete service. No-service legacy new capture retains its prior behavior and legacy request digests. Extension receipts remain minimal; actor batch sources stay portal-only.

Verification: final real HTTP/PostgreSQL/socket suite10 tests/326 assertions (`/tmp/ossie-existing-http-settled.log`), focused server29/760, strict portal test types, all extension148/1237 (`/tmp/ossie-existing-admission-root-extension-tests.log`), and root combined `bun run check` exit0 (`/tmp/ossie-existing-admission-combined-check.log`). Final owned HTTP schema/media independently confirmed removed. Production components with a synthetic broker were reviewed against actual Doop ready/stale/unknown chooser/review frames at desktop1280×800 and narrow320×844. Root screenshots: `/tmp/ossie-existing-admission-root-desktop.png` and `/tmp/ossie-existing-admission-root-narrow.png`. Held stale Check callbacks issued no GET; authority loss retired confirmation; explicit recheck restored availability without automatic Finish. This is component/browser and real server/socket evidence, not installed recording-to-Finish acceptance. Installed extension verification continues separately. No dependency or migration added. All checkpoints remain local under the recorded remote-write boundary.


### Installed-extension acceptance attempt and local schema readiness

A separate installed unpacked Chromium session attempted the native action shortcut on a disposable HTTP site: no popup target or temporary activeTab grant was observed. A genuine Verify click in the installed popup tab stayed pending with no optional host origins granted. Available browser automation cannot accept those native Chrome permission controls, and native computer control is unavailable. No credentials, host permission or recording authority were injected to bypass this boundary. Consequently actual authentication, recording-to-existing-Finish and installed confirmation keyboard acceptance remain unverified. `/tmp/ossie-installed-worker-permission-088.png` records the permission-limited attempt. Owned browser/listener, PostgreSQL schema and media were independently confirmed removed; this attempt adds no passing integration claim.

Read-only readiness inspection found the configured local `ossie_rebuild` public schema has47 applied migrations001–047, compared with69 expected migrations. It contains existing records and is preserved as populated local data. Root prepared and validated a private0600 custom-format database backup before any upgrade. Review of pending048–069 found no destructive table/column/data deletions; prospective existing-row constraint checks precede the authorized transactional migration. This is local development readiness work, not deployment or production backup/restore acceptance. Full-goal work continues.


Local upgrade preflight found zero rejected existing rows under the actual pending048/059 CHECK expressions, and all eight Organizations meet052 backfill prerequisites. Root then ran `bun --env-file=.env.local scripts/migrate.ts`: exit0, migrations complete. The explicit runner avoids starting application maintenance/services and uses one advisory-locked transaction. No database/media fixtures or product data were deleted. Read-only postflight follows; the private database archive remains outside Git.


Postflight confirms69/69 migration ledger entries with no missing/unexpected entries, Content deletion/recovery fields and existing-capture destination/source/inverse schema plus immutable trigger present. A private read-only comparison against the validated archive checks all original columns/rows:Contents56, Drafts56, History942, Audit1550, Capture Sessions6, Actions7 and Finish operations4; all seven hashes match, including retained native bytes. Earlier Audit1551 was a statistics estimate; exact archive/current count is1550. No application service or maintenance ran. This verifies the local schema upgrade and retained database data, not installed extension recording or production deployment.
