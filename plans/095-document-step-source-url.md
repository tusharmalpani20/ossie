# Document Step source URL editing

Status: local native source command, admission, actor history and mounted UI implemented; browser and durable persistence acceptance remain pending.

## Purpose and boundaries

Complete the selected-Step source URL requirement in `docs/authoring-spec.md`.
Organization Admins, Project Owners and Project Members edit through the existing
authorized collaboration room. Retain the schema-version-1 scalar `string | null`
field, native Step containers, screenshots and annotations. Reuse the existing
source URL grammar: HTTP(S), at most 2048 characters, no credentials, query or
fragment. Clearing explicitly writes null. Accepted literal strings are retained.
Immutable Publications and existing exports are unchanged by Draft edits.

## Small implementation steps

1. Add a shared validated atomic command for visible Steps, separate from Y.Text
   label paths. Verify no-op/rejected edits, clear, native container preservation
   and actor Undo/Redo around peer scalar changes.
2. Narrow native admission to permit visible Step source edits. Count changed
   source links in readable history without recording URL values in summaries.
   Preserve hidden record, structural, media and ownership checks. Verify scalar
   item causality for peer equal-value and away/back changes before enabling UI.
3. Inspect actual Doop populated, empty, narrow and invalid editor references.
   Reuse shared Input/Button/error treatment for a local input with explicit Apply
   and Clear. Avoid broadcasting incomplete URLs. Handle peer changes, denied or
   offline state, pending saves, disposal, focus and Undo chronology through the
   existing editor/session boundary.
4. Verify focused shared/server/client checks and `bun run check`; inspect actual
   desktop/narrow browser behavior against Doop. Record separate evidence for
   native coediting and durable authorized persistence before claiming acceptance.

## Persistence and exclusions

No new schema or endpoint is expected. Existing atomic Draft/history/Audit/media
reference/revision persistence and session/lease gates remain mandatory. No new
URL fetch, preview proxy, media copy or privacy policy is introduced. The denied
fixtures and pending capture/Crop decisions remain independent. Commits stay
small and local under the existing push restriction.

## Evidence

Read-only shared and server audits agree scalar storage avoids a migration and
preserves old Drafts. At the initial audit, canonical native admission froze
source editing. Existing label-only Undo tests did not prove scalar peer behavior.

The first shared checkpoint adds a separate visible-Step scalar command and
isolated actor capture boundaries. Focused shared tests pass 22/161, covering
Apply/Clear, accepted literal values, validation and hidden/missing/Demo rejection,
native container preservation, screenshotless managed Steps, no-op history,
Clear Undo/Redo and later peer overwrite preservation. Independent review caught
a scratch-GC byte-budget defect; preflight now retains tombstones and matches
the native client allocation. A retained native overflow regression passes.
This conservative preflight counts retained bytes before touching caller state.

Raw Yjs Undo can skip superseded source groups and reach an earlier title group;
the focused test records that behavior rather than claiming production session
chronology acceptance. The later session-boundary checks below separately verify
that the production chronology isolates one action rather than skipping it.

Required `bun run check` exits 0 after the final shared/test edits, with the
existing Vite chunk-size warning. Evidence logs are
`/tmp/ossie-step-source-shared-tests-095.log` and
`/tmp/ossie-step-source-shared-check-095.log`. No database, migration, browser or
external write was performed for this checkpoint.

## Native admission and history checkpoint

Visible Step source edits now pass the existing canonical and raw native checks.
Mixed asset, mark, Crop, role, identity, order and Section changes still reject.
Optional source-link counts produce readable history without URL values and leave
unchanged summary bytes compatible. Source map Item ownership now advances full
Step and containing-Section causality on equal-value or away/back writes. Hidden
Step and hidden-parent native inverse checks preserve that ownership. Screenshot
history remains independent of the source field.

Root reproduced three pre-fix failures in native causality/hidden Undo, then ran
combined shared, native admission, history and session tests: 90 pass, 511
assertions, no failures. Actual DraftSessionHistory checks preserve an unavailable
superseded source action without undoing an earlier title; Apply/Clear Undo/Redo
is verified one group at a time. Independent read-only review found no actionable
defect. Final `bun run check` exits 0 with the existing Vite chunk warning.
Logs: `/tmp/ossie-step-source-causality-red-095.log`,
`/tmp/ossie-step-source-combined-tests-095.log` and
`/tmp/ossie-step-source-server-check-095.log`.

Actual Doop desktop `HGF9FFFsKF` and narrow `7U4aSl2lFF` selected-Step references
were inspected. The desktop includes Source link; the narrow reference omits the
field. Dedicated source empty/invalid/peer states and narrow control placement
still need review before UI implementation. Mounted UI, real persistence,
native browser/coediting and full acceptance remain pending. No SQL, migration,
service or new public write was performed for this checkpoint.


## Mounted source-link control checkpoint

Local `0330edf` binds source actions to the actual collaboration runtime's live
connection, sync and authority readiness. The adapter rechecks native map/source
Item identity, semantic pending/unknown actions and unconfirmed native writes;
Apply and Clear use the shared actor command and existing provider flush.
Focused shared/action/session checks pass 13 tests and 141 assertions.

The selected-Step control now uses shared Field, Input and Button primitives.
Typing keeps a local proposal across outline selection without broadcasting;
Apply/Clear are explicit. Format errors remain inline, other apply errors use a
banner, and peer equal-value or away/back changes require explicit current-source
review. Current Draft source is labeled without claiming a durable save. A
reachable global discard handles nonselected or peer-deleted Step proposals.
Navigation, publication, deletion, move, insertion and actor history readiness
include unapplied proposals. Label rendering was extracted along its existing
responsibility to keep DraftEditor below 1,000 lines.

Root inspected all eight actual dedicated Doop states (populated, empty, invalid,
peer change at desktop/narrow) before writing the control. Final design artifacts
and hashes are in `/tmp/ossie-step-source-design-095/manifest.json`; these static
references do not establish runtime visual or accessibility acceptance.
Independent source review found no remaining concrete defect after correcting
orphan discard and structural/history guards. Required `bun run check` exits 0,
with the existing Vite chunk warning; final portal typecheck also exits 0.
Logs: `/tmp/ossie-step-source-mounted-check-095.log`,
`/tmp/ossie-step-source-mounted-tests-095.log`, and
`/tmp/ossie-step-source-final-ui-typecheck-095.log`.

The bounded native browser harness has the actual control/hook/Yjs/actor history
wired, with modeled provider and parent controls. Its build failed in sandbox
when esbuild stopped. Build-only host execution and local Git staging were not
executed: automatic approval review failed because its selected model was at
capacity, explicitly a review failure rather than an unsafe-action finding.
No bypass/retry, service, browser, SQL or migration was performed. That temporary error was resolved through fresh required review in the next
checkpoint; the UI is committed locally as `fbe04ad`. Runtime focus,
keyboard, narrow/theme checks, real collaboration and durable persistence remain
required. Existing denied fixtures, migration057/058 and push boundaries persist.


## Composed native browser checkpoint

Required approval review subsequently accepted staging, local commit and build.
`fbe04ad` commits the source control and local proposal integration. The actual
control/hook/action/native Yjs/actor-session history harness built with installed
Vite. One owned loopback service and named browser ran within a fixed30-minute
expiry; browser closed and exact verified service PID972176 stopped with exit0.
This service is terminal and must not be restarted or extended.

Native controls verified typing without flush/history, explicit Apply/Clear and
Undo/Redo, rejected candidate retention, keyboard Enter/focus, peer changed/equal/
away-back review, outline proposal retention, offline/unconfirmed/external busy
guards, peer-deleted orphan discard, and stale/access/retirement masking. Empty
screenshotless states behave separately.390px controls fit with44px action targets;
320px accepts a literal2048-character link without source overflow and preserves
a rejected2049-character proposal. Populated/empty/invalid/peer renders were
personally inspected at desktop/narrow against the dedicated Doop control anatomy.
This is control-level composition evidence; full editor placement remains pending.

An initial harness h1→h3 heading jump was corrected by adding its missing h2;
production already places the control beneath a selected-Step h2. All six themed
populated scoped audits pass16 checks, zero violations and zero incomplete checks.
Default/Midnight peer audits pass20/0/0. A Midnight invalid audit during a control
transition reported4.17 contrast; the settled native Clear button has opacity1,
and the settled scoped audit passes16/0/0. Both outputs are retained; no shared
styling change was inferred from the transient result. Initial heading-failure
files are likewise retained.

Evidence: `/tmp/ossie-step-source-browser-095/artifacts/acceptance-summary.json`,
actual PNGs, per-theme/peer/invalid axe output, away/back/stale diagnostics and
long-link320 measurements. No media pixels, real provider/socket ACK, full
DraftEditor, native zoom/touch or SQL acceptance is established. Durable store
source/history/Audit/revision acceptance is being prepared as a separate exact
migration001–056+059 fixture; no057/058 or prior denied resource is included.


## Durable PostgreSQL source-store checkpoint

A separately reviewed and authorized run executes only
`collaboration-step-source-persistence.test.ts` against its fresh random
`ossie_step_source_095` schema. The explicit migration list is001–056 plus059;
its exact schema_migrations and absent lifecycle fields are asserted before
source actions. No057/058, prior denied fixture, public Link or media file is used.
The existing fixture teardown stops its loopback API, closes connections and
awaits DROP of only its independently created schema; suite exits0.

Three actual PostgreSQL tests pass88 assertions. Real semantic creation supplies
one managed screenshotless Step. Owner Apply and Member Clear advance Content,
Draft and Project revisions exactly once, preserve generation/other fields/native
containers/creation receipt/unrelated Content, persist encoded/projection and
actor-linked History/Audit source counts, and retain the earlier source values.
Exact replay conserves bytes, rows, causal metadata and revisions. Source effects
advance actual Step watermarks. Foreign, expired-session, stale-revision and
mixed source/media payloads reject. An asserted reached final ownership guard
rejects after SQL writes, and all pinned Draft/history/Audit/references/receipts/
Step-and-Section watermarks and Project metadata roll back.

Source review caught and corrected a test setup error before execution: Section
title editing is supported native work and cannot represent an unsupported mixed
payload. The final test uses a valid-shaped source plus unauthorized asset change.
Logs: `/tmp/ossie-step-source-persistence-tests-095.log` and
`/tmp/ossie-step-source-persistence-typecheck-095.log`. This establishes source
store durability/current authorization, not Hocuspocus socket ACK, full mounted
editor chronology, real screenshot pixels or production release acceptance.


Local `842a2d4` commits the durable acceptance suite. Final required
`bun run check` exits0 (existing Vite chunk-size warning), with evidence in
`/tmp/ossie-step-source-persistence-check-095.log`. The unrelated retained capture
choice test edit is preserved and excluded from095 commits. All commits remain
local under the earlier push restriction. The whole-application goal is active.


## Next acceptance scope: full live portal

Prepare a new independently named `/tmp/ossie-step-source-live-095` fixture; the
previous composed browser service remains terminal. This scope uses a fresh
random schema and the same explicit001–056+059 migrations. Load the actual built
portal with production API/collaboration modules, two screenshotless managed
Steps and independent Owner/Member sessions. Credentials/browser state stay in
private0700/0600 files outside served artifacts and transcripts. Keep a fixed
30-minute lifetime; final cleanup affects only this fixture's own service/schema.
Check the existing database-wide collaboration lease first and refuse to evict or
modify another owner. No deletion/restoration, publishing/public Link, capture,
media files,057/058 or previously denied resource is in this scope.

Verify initial synchronization, local-only proposals, native Apply/Clear and
actor Undo/Redo ACK against independent SQL source/revision/History/Audit reads.
Use the actual outline, navigation/history/publication gates and current-source
peer review at desktop/narrow widths. Independent browser sessions provide real
co-editing; read-only observations must not mutate app state. Record any remaining
placement, socket recovery, screenshot, touch/zoom or theme limitations without
substituting the prior modeled harness for this acceptance.

The first full-live fixture launch was separately autoapproved, but failed during
setup source seeding after reporting duplicate Yjs imports. The absolute package
directory import can select the CJS entry while application package imports select
the ESM export, so this is fixture module-identity evidence, not a production
source-control failure. Its awaited cleanup completed (process session82471
exit1); retained identity is terminal. No browser was opened and no full-editor
acceptance is claimed. Preserve this fixture and do not restart it. Prepare a
separate095b fixture with canonical package-export resolution and an offline
native-command import preflight before any new separately reviewed launch.

## Full portal live source checkpoint and recovery correction

The separate095b fixture resolves the canonical ESM package exports; its offline
native Step Apply/Clear preflight passes without duplicate Yjs warnings. Its
separately reviewed live launch uses real portal/API/Hocuspocus and fixed expiry
13:55:15.811Z (PID1054582, process session73868). Setup verifies provider ACK plus
independent durable revision3→4 before admitting browser sessions. The original
095 fixture stays terminal. Setup/socket-close authorization warnings are retained;
they do not replace actual browser/store observations.

Actual Owner Apply, Clear, actor Undo and Redo each acknowledge and append one
linked History/Audit pair (revisions5–8). Member Apply/Clear reach9–10, update the
Owner's current source, retain its local candidate and require explicit review
even after returning to the earlier null value. Local typing, rejected query
syntax and offline typing conserve stored revision/history/Audit/hashes. History
navigation stays in the editor with the proposal retained; narrow outline changes
retain it per Step. Pending proposals disable structural/publication/Undo controls.
No deletion, publication, public Link, media or capture mutation was invoked.

Reconnect exposed a real UI readiness mismatch: Apply could appear enabled while
the synchronous adapter still awaited access confirmation. Initial attempts were
safely refused, retained and made no store change (revision10); a later retry
saved once at11. The UI now publishes the same native source readiness, including
when an authority check starts, and gates source writes separately from typing.
Reconnect requests access confirmation immediately rather than awaiting the
30-second visible-page poll. Syntax blur preserves nonvalidation Apply notices,
preventing their removal from moving the retry button during a pointer click.
The synchronous adapter guard remains authoritative. The first corrected ready
click saves once at12. Independent review found no additional concrete defect.

Required workspace checks pass (existing chunk-size warning); the five focused
source-action tests pass69 assertions. Actual screenshots were inspected at1280,
390 and320 widths. At320, document width and scroll width both equal320; source
Input/Apply/Clear have44px heights. The actual corrected source-form scoped axe
audit passes16 checks with zero violations/incomplete checks. Evidence is retained
under `/tmp/ossie-step-source-live-095b/artifacts/`; check logs are
`/tmp/ossie-step-source-ready-check-095.log` and
`/tmp/ossie-step-source-ready-final-check-095.log`.

Offline evidence review passes231 assertions across13 retained snapshots through
revision11: seven append-only actor-linked History/Audit changes, URL-free Audit
summaries and conserved observed Step2/order/creation metadata. The observer's
reduced native facts omit full body/alt/annotation containers, so that review
cannot independently prove omitted-field conservation; the earlier native/store
suites cover those fields. Screenshotless Steps do not prove actual image pixels,
full screenshot-layout acceptance or native touch/zoom. Final reconnect timing
and owned fixture/browser closeout remain to be recorded.

Final checked build reconnects and confirms source readiness before its first
Apply; that click acknowledges and stores revision13 with exactly one new linked
History/Audit pair. Updated offline evidence review passes271 assertions across15
snapshots (nine linked changes from4→13: Owner7, Member2), including both corrected
recovery edits. Local commits `63c4cf1` (write readiness) and `8450e6a` (blur notice)
keep the fixes separate. Both owned browser sessions were closed. Verified host
PID1054582 was sent SIGTERM; the original process handle73868 exits0 after awaited
own-resource cleanup, and its retained identity is terminal/SIGTERM. No fixture
is live or may restart. No push was attempted. The broader application goal
remains active;095 establishes the documented source-link scope, with the above
media/touch/zoom and release limitations retained.
