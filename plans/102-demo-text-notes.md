# Demo Text notes

Purpose: readable rich captions on a screenshot, without a Demo navigation action.
This follows checked Highlight101; the complete application goal remains active.

## Governing behavior and implementation choices

Read product/product-spec, authoring-spec/Demo authoring, distribution-spec,
architecture, themes/component atlas/screen inventory/design reference. The target
specifies rich text, placement, contrast and accessible text. Reuse the established
Document rich-body grammar and installed Tiptap/Yjs integration: paragraphs,
headings2/3, hard breaks, bold/italic, lists and existing safe absolute body links.
No arbitrary HTML, scripts, new fonts/colors, forms or analytics are introduced.
No explicit Open security/privacy/retention decision is resolved by this slice.

Canonical `DemoTextNote`: id, type=text, title, body=DraftBody, rect, enabled=true.
A required visible Name supplies rail/selection/region identity; rich body remains
readable to assistive technology rather than being replaced by an aria label.
Use existing Highlight scalar-name validation and CTA finite positive bounded
source rectangle rules. Native records retain title Y.Text, body Y.XmlFragment,
rect Y.Map, permanent Screen owner and managed deleted flag. Hidden records remain
strictly validated and count toward existing record/encoded/canonical budgets.
A new note starts with the standard empty paragraph and a visible Name; authoring
prose then follows existing independent native rich-body collaboration, preserving
peer text through actor Undo. Geometry settings remain separate reviewed semantic
commands; they do not rewrite or couple peer prose. Initial foundation freezes all
raw note writes until those exact admission/history paths are implemented.

An opaque themed surface/foreground/border preserves text contrast. Render the Name
and safe body in a named, keyboard-reachable scroll region when content overflows;
never shrink prose into unreadable text or discard overflow. Exact source-relative
geometry stays canonical across stage zoom/viewport changes. Any stage-fit minimum
for readable controls must be explicit presentation, not stored geometry repair.
Dedicated populated/long/empty/loading/failure desktop/narrow Doop references are
required before corresponding UI implementation. Reuse existing shared controls,
body toolbar and rectangle handles; no new dependency/general primitive planned.

## Small checkpoints

1. Strict visible/retained model, trusted bounded empty-body insertion, raw/native
freeze and full parent causal ownership. Preserve Guide/CTA/Highlight canonical
bytes, mixed order, parent lifecycle and copied independent containers. Update
readiness/navigation/history/private/current/historical/public renderer branches
explicitly; notes add no Next/Finish edge or completion metric.
2. Safe passive stage caption and editor selection after actual Doop inspection.
Verify long rich text, safe links, small rectangles, two source aspect ratios,
all themes, keyboard overflow, overlap and desktop/narrow layouts. This is renderer
proof, not persisted authoring.
3. Dedicated Create/Delete/retained inverses, exact actor UUID GET recovery,
authority/revision/source/latest/foreign-effect fences and atomic Draft/History/
Audit/media/receipt persistence. New migrations are source only until a fresh
owned acceptance cohort is reviewed; no production migration or denied057/058.
4. Visible-only native title/rich-body admission with retained XML/text identity,
hidden/tombstone freeze, own native history and peer-preserving Undo; separate
rectangle Save/inverses. Shared root chronology stays100 grouped actor actions.
5. Mounted Create/body/Delete/settings UI: local placement, Cancel focus, exact
current review, stale/failure proposal retention, locked pending/unknown and Check,
private clearing on lost access, source media readiness and generation retirement.
Fresh actual two-account acceptance reconciles independently declared state and
exact history/audit/receipts/native identities/media claims. Close owned resources
before their immutable deadline and retain evidence outside Git.

## Verification and exclusions

Use the tdd skill for meaningful strict model/raw boundary/parent/copy regressions;
confirm realistic RED before implementing. Run focused affected tests and required
bun run check after code edits. Inspect actual browser desktop1280×800 and
narrow390×844/320 layouts against actual Doop references. Record static/source/
synthetic/SQL/mounted proof separately and leave qualified gaps truthful.

Excludes welcome/finish cards, crop Open semantics, AI, timed actions, new media,
public Link behavior changes, purge acceptance under denied057, capture admission
under denied058, push/deployment. Keep changes in small focused local commits and
preserve unrelated capture-destination test work.

## Preparation

The minimal contract and reuse boundaries above are implementation choices derived
from existing rich-body and Overlay contracts, not shipped behavior. Dedicated
Root inspected actual Doop desktop `4ds0u2_3JY` (1280×800) and narrow
`ped6mZ5HuG` (390×844), after correcting the distinction between caption autosave
and separate position proposals. Both use the original octopus, existing typography,
readable opaque captions, rich-body controls and fixed 44px position actions. Long
caption/settings content scrolls internally; narrow precision fields are below the
fold. Fit, spacing, hierarchy, contrast, alignment, realistic content and branding
were visually reviewed. These populated/long frames are static design evidence;
empty/loading/failure states and actual application behavior remain unverified.
## Checked foundation and passive renderer

Strict visible/retained decoding and bounded trusted empty-paragraph insertion are
implemented. Whole Draft and Screen copies clone independent XML/marks; Screen,
Chapter and replacement inverses retain original note containers. Navigation and
completion events admit only Guide/CTA actions. Read-only selection, retained
reviews, rich History comparisons and strict canonical Publication JSON guards
recognize notes. Raw title/body/geometry writes remain frozen. Native signatures
include XML descendants, formatting runs and tombstoned attributes, so equal-value
temporary edits still fence parent history. No note creation/editing API is shipped.

Canonical rich JSON snapshots convert through the existing native XML grammar and
must match its exact projection, ignoring object-key order. This explicit shared
helper lets immutable replacement receipts validate their original rich bodies
without borrowing newer peer prose. It bounds plain input before XML allocation;
safe URLs, rich structure, limits and literal text still use the existing grammar.

Root combined tests pass163/1,223 across22files; required `bun run check` passes.
Final renderer source check `/tmp/ossie-text-note-caption-final-check-102d.log`
also exits0; existing bundle-size warnings remain. The unrelated capture test edit
is preserved. Checkpoints are small local commits; no push or migration executed.

Synthetic renderer115 failed a stale built-CSS preflight before identity/listener/
timer/database creation; it is terminal and was not retried. Root reviewed fresh
116 sources and launched its only listener at08:45:35.853Z with immutable deadline
09:05:35.853Z. It serves fresh generated1200×750/750×1200 PNGs and actual production
Stage/Caption/Body/shared Button components, with no auth/database/application API.
Root visually reviewed desktop1280×800, narrow390×844 and320×568 captures. The
actual audit reproduced passive name flex shrinking/keyboard scrolling failure;
the fix prevents name shrinking, keeps long names focusable and raises focused
captions above sibling captions while retaining Guide/CTA action priority. Heading
weights were also corrected to the inspected Doop hierarchy. These iterations and
final hashes are recorded separately from the original launch hashes in
`/tmp/ossie-text-note-renderer-116/final-source-provenance.json`; the deadline never
changed. The original built CSS was retained locally before later builds retired
its dist filename; all final theme/aspect observations use the corrected sources.

Final twelve actual theme/aspect samples fit every caption inside the stage without
horizontal page overflow. Computed opaque foreground/background pairs give text
contrast12.02–17.02:1. Named bodies scroll with PageDown; safe link attributes remain
intact and script-looking content stays literal. Keyboard tiny-note selection and
actual overlapping Guide/CTA activation are observed, with no note activation.
Final scoped audits have24passes/0violations/1incomplete contrast category caused
by deliberate overlap; this is not an exhaustive contrast/overlap certification.
Presentation minimum180×96px is bounded by available stage size and centered at
the saved rectangle; it does not rewrite geometry or reduce prose font size.
Overlapping authored content can still cover portions of unfocused captions.

Own116 browser closed; listener exited0 with explicit cleanup at09:01:48.544Z,
before its deadline, no cleanup failure. Source/screenshots/observations remain
private test evidence under `/tmp/ossie-text-note-renderer-116`. Both115 and116 are
terminal; never reuse them. This proves passive rendering, not persisted authoring,
real account/room behavior, native body Undo, source failure/permission retirement,
arbitrary extreme aspect ratios or complete UI-state/accessibility coverage.

Next: retained Create/Delete/inverse contracts and atomic server authority/recovery,
then exact visible native title/body admission/history and separate geometry Save.
Mounted controls and a fresh actual two-account acceptance cohort remain required.

## Checked retained lifecycle contracts

Shared remove/restore helpers retain the original note map, Name, XML fragment and
descendants, rectangle and permanent Screen owner. They validate the exact mixed
Overlay gap and visible parent before scratch budget preflight and live mutation.
Strict Create/Delete proposals bind the reviewed revision; inverses bind original
and latest operation UUIDs without accepting caller-supplied retained prose.
Immutable receipts validate the exact identity, placement, digest and revision.
These helpers grant no authorization, persistence or raw native editing admission.

Root independently reviewed the Highlight-pattern adaptation and ran22 focused
tests/334assertions across4files, all passing. Hidden parents, wrong Overlay types,
stale gaps, malformed retained XML/ownership and exact encoded overflow are covered.
Required `bun run check` exits0 in
`/tmp/ossie-text-note-lifecycle-check-102.log`; existing bundle warnings remain.
Small local checkpoint `6d3b1c3` contains only the lifecycle/contracts and exports.
No migration, SQL acceptance, browser cohort or push ran for this checkpoint.
Server authority, causal tracking, atomic History/Audit/receipt persistence and
GET-only recovery are next; mounted authoring remains unfinished.

## Checked server lifecycle source

The dedicated Note command and source-only migration065 retain full initial rich
Note payloads for both Create and Delete roots. Fresh authorization precedes exact
actor/UUID replay, which precedes generation, current-room, revision and media
fences. Inverses require the original literal payload/digest, permanent owner,
latest own receipt, matching hide orientation/gap and no later foreign operation
or native causal effect. State, History, Audit, media references, watermark and
receipt share the existing transaction; lease/session checks finish inside it.
Project purge source scrubs every private receipt column and watermark, without
claiming purge acceptance under denied057.

The Note causal tracker includes full XML text/formatting/attributes/descendants,
Name, rectangle, native membership Item and retained Screen source/container.
Unrelated sibling edits, parent prose and Chapter/Screen ordering do not fence an
otherwise valid inverse. Tracking runs before canonical-change detection so equal
native roundtrips still receive a durable watermark. Its projection-only test run
exposed29 genuine native-effect failures, separately from one corrected fixture
error; final focused Note/Highlight tests pass63/131.

HTTP dispatch requires admitted request scope before JSON consumption, exact
generation/UUID/schema and portal origin. Uncertain saves use the exact GET route
without reposting. Injected-service tests prove request dispatch and grammar only,
not SQL authorization or transaction acceptance. Root combined7-file tests pass
95/329; required `bun run check` exits0 in
`/tmp/ossie-text-note-server-check-102.log`, with existing bundle warnings only.
Independent source review found no remaining defects in the adapted guards.

Small local commits: causal tracker `2412cec`, atomic command/schema `1e77cfb`,
HTTP/room dispatch `b6f21a2`. No migration or SQL/runtime/browser acceptance ran;
these are verified source checkpoints, not mounted Note authoring acceptance.
Raw Name/body/geometry remain frozen. Client receipt validation/recovery, session
history integration, exact visible native prose admission, geometry commands and
mounted controls/actual two-account acceptance remain required.

## Checked native prose and client recovery source

Visible Note native Name and XML contents now pass the raw boundary in their
original field Items and root containers. Geometry, identity, lifecycle, owner and
mixed membership remain frozen. Hidden Note/Screen/Chapter prose, formatting and
equal-value XML/attribute effects still reject. Rich grammar, unsafe-link rejection
and retained budgets remain enforced by strict scratch materialization. The new
explicit mutable-XML signature option defaults empty for every existing caller;
full causal trackers never use that exemption. Audit summaries add only nonzero
Note-label counts and existing body counts, never private prose values.

Shared native Name/body access checks exact visible Note/Screen/Chapter ownership
without decoding temporarily invalid prose, preserving corrective Undo. Name edits
retain literal whitespace and accept1000Unicode scalars;1001rejects before mutation.
Independent surrogate-pair and actor title/XML Undo tests preserve peer prose,
marks and original roots. A meaningful native-admission regression first failed on
the valid edit, then passed after the scoped guard change. Review additionally
caught and corrected the initial UTF16/scalar helper mismatch with a failing emoji
boundary test before the fix.

The dedicated client controller/result validate strict immutable receipts, current
canonical/native snapshots and retained ownership before room merge. Reviewed
Delete copies the complete literal rich Note before flushing or hashing; stale
formatting-only changes prevent POST. Unknown outcomes keep one attempt and use
GET-only Check. Absence, access loss, old generations, retired/destroyed rooms and
later peer body changes have focused coverage. The new controller avoids duplicate
denial notification; existing controllers are unchanged.

Root final8-file tests pass114/409 in
`/tmp/ossie-text-note-native-client-final-tests-102b.log`; an additional5-file
Guide/CTA/raw compatibility suite passes26/93. Independent native guard review
found no unintended widening. Required `bun run check` exits0 in
`/tmp/ossie-text-note-native-client-final-check-102b.log`; existing bundle warnings
remain. Shared helpers commit `71c9700`, native guard commit `d4437f5` and client
recovery commit `63ee01c` are local.
No SQL migration, actual account/room acceptance or mounted Note control ran.
Session-history/facade integration, rich editor controls, separate position Save
and fresh actual two-account acceptance remain next.

## Checked session history and collaboration integration

Text note Create/Delete now enter the same actor chronology as native prose and
other server actions. Original source UUID, action and rich-body digest remain
unchanged across inverses; latest own receipts advance independently. Duplicate
recovery registers once, retired rooms cannot register late receipts, and the
combined100-action bound prunes retained receipt bookkeeping. Existing Highlight
lifecycle/Save callback positions remain unchanged.

The current-room action facade, unresolved-action gates, generation retirement,
controller cleanup and trailing Undo callback are wired. Demo body binding resolves
the original visible Note XML fragment. Browser native Undo preflight now treats
Text notes independently from Guides: visible prose is repairable while roots,
field Items, geometry and all hidden native descendants remain frozen. A real
Yjs actor Undo test preserves peer formatting and original paragraph/text/rect
identities. Boundary regressions initially rejected valid prose before the fix;
the full boundary suite checks equal writes, hidden formatting and retained deleted
XML descendants in browser scratch documents.

Root combined8-file checks pass67tests/390assertions in
`/tmp/ossie-text-note-history-integration-tests-102.log`. Required `bun run check`
exits0 in `/tmp/ossie-text-note-history-integration-check-102.log`, with existing
bundle-size warnings only. Independent portal typecheck and27tests/246assertions
pass. Local checkpoints: native boundary `7d07dfe`, session chronology `f2d61e3`,
current-room actions `ea5f936`. No SQL migration, actual account/room acceptance,
mounted Note authoring or push ran.

Dedicated static Create/Delete/pending/unknown and position/media recovery designs
now have actual desktop/narrow screenshot review. The root reviewed all16 frames,
including the retained long rich Delete source and GET-only unknown recovery.
Fit, spacing, hierarchy, contrast, alignment, realistic content and original brand
were checked. Narrow sheets retain reachable footer actions and separate headings;
long source/settings regions scroll internally. Frame IDs are recorded in the
design reference and screen map. These remain static targets. Mounted Create/Delete
and native rich editing, separate position Save and fresh actual two-account
authoring acceptance remain required.

## Native editor control source checkpoint

The selected Text note inspector now exposes literal native Name autosave and the
existing collaborative rich-body editor. Name display/counting follows the1000
Unicode-scalar contract; the input admits surrogate pairs before shared validation.
The original XML fragment and actor Undo manager are borrowed unchanged. A shared
optional accessible label names the Note body without changing Document defaults.
Offline body editing stays local and carets stop; stale or unresolved semantic
actions lock editing. A global exact Check remains available for Note history
uncertainty outside a dialog.

New Create/Delete dialog source reuses shared controls and existing scrolling
review layouts. Create takes a required Name and a parent-reviewed rectangle, with
an initially empty body. Delete renders the full literal rich Note and mixed gap,
keeping original/current sources separate until explicit fresh review. Copied
review validation checks target identity, current source, gap and revision; render-
time context epochs retire late reads. Pending locks dismissal; unknown Check uses
only the request pending flag because the original submission promise remains
unresolved until its exact GET result. Root review caught and corrected an initial
working-state gate that would have disabled this recovery.

Actual ProseMirror/ySync binding regressions verify independently declared canonical
Note rich content, repeated borrowed-view disposal, original XML identities and
peer prose/formatting preservation across own Undo. Root final6-file checks pass
27tests/227assertions in `/tmp/ossie-text-note-editor-controls-final-tests-102.log`.
These are source and native binding checks. Create/Delete dialogs still need their
stage/selection mounting; editable placement, separate position Save, real browser
control/focus/recovery verification and actual two-account persistence acceptance
remain required. No runtime or SQL was launched for this checkpoint.

Required `bun run check` exits0 in
`/tmp/ossie-text-note-editor-controls-final-check-102.log`, with existing bundle
size warnings only. Native inspector and dialog source checkpoints are local; their exact IDs are
recorded in Git history. No push or browser acceptance is
claimed.

## Rectangle-only position Save contract

Position Save will carry only `{rect}` through change/undo/redo proposals and
before/after receipts; Name/body stay independently autosaved and are not part
of a geometry digest. Preflight uses the existing positive finite normalized CTA
rectangle contract and preserves the original Note/map/Name/XML/rect identities.
A separate geometry receipt and native causal watermark are required: the existing
full Note lifecycle tracker intentionally fingerprints prose, while position Undo
must preserve later peer prose. Keep the lifecycle tracker unchanged. Geometry
causality freezes native owner/deleted/enabled, original prose root ownership,
rect container/coordinate Items and Screen image/parent lifecycle; ordinary
parent reordering, sibling order edits and prose contents remain independent.

Follow existing atomic Save authority, generation/revision/room/source/latest/
foreign-effect/final-session guards. Persist Draft, History, Audit, media claims,
immutable receipt and both causal trackers atomically. New migration066 is source
only until a fresh owned persistence acceptance is reviewed; no application
migration or denied057/058 path is authorized by this plan. GET-only recovery and
trailing session callback preserve existing callback positions. Required
regressions include peer rich formatting through geometry inverses, equal-value
foreign geometry/lifecycle/image roundtrips, independent sibling/parent prose,
invalid/no-op/budget no-mutation and final-authority rollback. Mounted numeric/
gesture proposals need inspected stale/image/failure frames and new browser proof.

## Checked Create/Delete editor mounting source

The Demo editor now mounts local Note rectangle placement, Create review, selected
Name/rich body editing and full retained Delete review. Placement uses existing
rectangle move/resize gestures and keyboard handles; normalized source geometry
stays local until explicit Create. Pending/unknown and staged proposals participate
in shared navigation, Preview/publication, other authoring and actor Undo guards.
Confirmed creation/deletion and inverses restore a surviving selection and focus.
Unknown lifecycle history retains a global exact Check outside dialogs.

Stage readiness withholds handles while loading/failed; Note-only screenshot Retry
is enabled and the parent-owned rectangle proposal survives. Source review caught
and fixed an initial overlap between saved-overlay positionDisabled and the own
Note handle gate. Own handles use their explicit proposal disabled state, while
saved sibling controls remain disabled. CTA/Highlight behavior is unchanged.

Actual Create/Delete desktop/narrow Doop screenshots were reinspected before
mounting. Root focused6-file checks pass30tests/249assertions in
`/tmp/ossie-text-note-mounted-create-delete-tests-102.log`; required `bun run check`
exits0 in `/tmp/ossie-text-note-mounted-create-delete-check-102.log`, with existing
bundle warnings. Stage checkpoint `7fb0c42` and editor checkpoint `58063f6` are
local. Browser acceptance of these mounted components, actual account/room/SQL
persistence and existing-note rectangle Save remain required.

## Checked shared rectangle Save foundation

Shared position Save validation and trusted mutation now carry only the rectangle.
Strict9-field proposals and8-field immutable receipts reject Name/body coupling,
no-ops, malformed geometry and mismatched revision/source fences. Preflight uses
the same GC policy/client clock as live mutation and validates encoded/canonical
budgets before writing only changed scalar coordinates. Original Note/map/Name/
body XML/paragraph/text/rect and unchanged coordinate Items are retained. Peer
Name and rich formatting survive forward/back/forward geometry changes.

The initial existing Highlight boundary rejected valid Note behavior (2 meaningful
RED cases); dedicated Note helpers resolve it without changing that boundary.
Root affected4-file suite passes19tests/259assertions in
`/tmp/ossie-text-note-geometry-shared-tests-102.log`. Shared typecheck and required
`bun run check` pass; workspace log is
`/tmp/ossie-text-note-geometry-shared-check-102.log`, with existing bundle warnings.
Helper checkpoint `23b9042` and strict contract/export checkpoint `0728319` are
local. These expose no position Save route: separate server geometry causality,
atomic persistence, client/history and mounted settings/actual acceptance remain
required. No SQL migration or push ran.

## Synthetic production-control browser check117

The dedicated ten-minute fixture exercised production Stage, placement panel,
Create/Delete dialogs, rich body binding, actor native Undo and Note controller.
Its transport and durable counterpart were synthetic in-memory Y.Docs; it did
not exercise the full mounted parent, authenticated room or PostgreSQL.
Desktop1280×800 checks confirmed keyboard rectangle movement, empty/1001-scalar
Name rejection with no POST, Cancel focus, single Create and an empty initial
paragraph, body Undo/Redo, and a formatting-only stale Delete requiring explicit
review. Pending Delete locked dismissal; unknown Delete kept exact Check enabled
while its original promise remained pending.

Initial recovery failed because the fixture rejected the production generation
query. The fixture-only URL parser was corrected in the same listener, with
before/after hashes recorded in runtime-source-correction.json; no restart,
reseal or deadline extension occurred. After reload, narrow390×844 recovery
confirmed one POST and one exact generation GET for the same UUID, settled the
original promise, closed review and retained the complete deleted native Note.
The narrow Create screenshot was visually inspected: readable stacked review,
visible Name field and fixed two-action footer fit the viewport. The fixture's
background inspection content overflowed horizontally (643px); this does not
establish full-editor narrow fit. Screenshot failure injection never reached the
unavailable state, so Retry/proposal retention remains unverified by this run.
No scoped accessibility audit or accepted1000-scalar boundary is claimed.

Evidence is retained in /tmp/ossie-text-note-controls-117. Only its named browser
was closed. The exact listener stopped at10:09:34.908Z before the original
10:09:40.906Z deadline; terminal.json reports serverClosed:true and failure:null.
Cohort117 is terminal and must not be reused. Actual account/room/database and
full mounted-editor acceptance remain required.

## Checked position Save command and recovery foundation

Dedicated geometry causality now ignores Name/XML contents while retaining their
original field/root ownership, rect winning Items/tombstones, own membership and
owner array, Screen source and Chapter lifecycle barriers. Independent sibling
insertion/reorder and ordinary Screen/Chapter moves do not fence geometry history.
The original full Note lifecycle tracker remains unchanged. Forward Save and actor
inverses use strict rectangle-only bundles, fresh authority before replay, current
generation/room/revision, original source/latest UUID and foreign-effect guards.
Collaboration persistence records both causal trackers with Draft/History/Audit/
media claims; receipt insertion and final lease/session checks share the transaction.
Migration066 and private-payload purge clearing are source preparation only.

The dedicated client controller validates the complete current canonical/native
state and retained owner before merge, preserves later peer Name/rich prose and
retains the original pending promise/UUID through GET-only recovery. Superseded
generation/room outcomes cannot register old history. The subsequent integration checkpoint below connects session chronology, the
action facade, hook and mounted position controls.

History now names Note lifecycle and position Save operations, filters their
families and reports independent Name/body counts without private prose. Review
caught the prior Note body counter incorrectly producing a Guide body label;
two meaningful failing regressions preceded separate Note body counts. Existing
Guide-only and Document summary bytes remain unchanged.

Root geometry/server affected7-file checks pass143tests/445assertions. Final
server/client/history boundary7-file checks pass107/494; new client11/87 and
final native/history3-file regressions34/312 pass. Required `bun run check` exits0
in /tmp/ossie-note-position-final-check-102b.log, with existing bundle warnings.
An earlier check encountered concurrently incomplete client files; the final
check resolves those errors. Two existing SQL History suites could not start
without DATABASE_URL; no database configuration, SQL migration or acceptance
retry ran. Actual atomic persistence/final rollback and mounted-editor browser
acceptance remain required. Local checkpoints: b9a7ba0 causal boundary,9acb936
source receipt schema,508170f server integration,1592335 client recovery and
30e366c truthful History. No push ran.


## Mounted position Save and synthetic browser118

Local checkpoints b4d0828,35ebc24,069cda2 and9f90e19 integrate the appended
position history inverse, current-room facade/controller, shared review dialog and
separate position authoring in DemoDraftEditor. Name and rich body remain native
independent edits during staged geometry; actor Undo/Redo requires proposal Cancel.
Generation replacement/peer removal retains unsent geometry in review until an
explicit decision. Image failure offers Return to screenshot without discarding
geometry, exposing Stage Retry. No server receipt migration was applied.

All Demo history checks pass75tests/892assertions across16files; final affected
checks pass56/403 across8files. Required bun run check exits0 in
/tmp/ossie-note-position-mounted-final-check-102.log with existing bundle warnings.
Session history is971lines and the collaboration hook986lines. Actual populated,
stale, loading and failure Doop targets were reviewed at desktop/narrow widths;
dedicated position Save pending/unknown frames remain a static design gap.

Fresh sealed synthetic cohort118 exercised production Stage keyboard Move/Resize,
embedded proposal panel, Save dialog, controller/facade and actor history with
independent local/saved in-memory Y.Docs. Desktop1280×800 verified no-op disabled
Save, invalid percentage rejection, rect-only Save, and geometry Undo/Redo retaining
peer italic prose, safe links and original root/overlay/Note/title/body/paragraph/
text/rect identities. Screenshot failure reached the real image error; Return
exposed Retry, which restored readiness with x44%/width43% proposal retained and
no new mutation. A peer rectangle change required explicit fresh review and
retained the local rectangle without a POST.

Narrow390×844 pending Save locked fields/dismissal. Lost acknowledgement retained
the original pending Promise while Check stayed enabled. One exact GET for UUID
1d5ad00f-66e6-4500-98c4-d612ff38d910 with generation=1 resolved the attempt,
closed review and added one history entry; POST count remained4 including the
prior forward/Undo/Redo. Screenshots show readable context, fitting fields and
reachable fixed actions; observed page overflow was false. Scoped axe reports
24passes/0violations/1manual contrast incomplete due overlapping button layers.
Native Name markup/focus and outer inspector are synthetic; full mounted parent,
authenticated provider, SQL atomicity, access/generation loss and broad theme/touch
acceptance are not established by this fixture.

Evidence is retained in /tmp/ossie-text-note-position-118. Sole launch identity
fd7d0f6c-781a-474c-8cbb-880808aa9b21 stopped explicitly at10:34:35.877Z before
its immutable10:42:32.887Z deadline. Named browser close and listener exit0 are
confirmed; terminal.json reports serverClosed:true/failure:null. Cohort118 is
terminal and must not be reused. No push or database/application migration ran.


## Note creation proposal retention follow-up

The mounted parent currently clears an unsent creation rectangle on stale Draft
context, unmounting the review and its typed Name. Preserve the local proposal,
open its existing review for explicit Cancel, and disable outline selection while
creation placement is staged. Stale context must never authorize a fresh Create.
This uses the reviewed Create desktop/narrow anatomy; no schema, server, permission
or retention rule changes. Run focused client/review/generation checks and the
required workspace check. Full parent browser proof remains separate.

The Add Note review must also reach screenshot Retry without unmounting its typed
Name. Separate image readiness from connection, expose a gated read-only Retry in
the existing review, and pass a parent retry counter into Stage metadata loading.
The counter defaults unchanged on other surfaces. Pending/unknown outcomes and
stale context must not retry image/review or create a second semantic operation.


The retention/retry source is committed locally in908fa16. It preserves the
mounted Create dialog and Name, separates connected from imageReady, fences
readiness transitions synchronously before review completion, and invalidates
the old reviewed revision on image loss. Gated in-dialog Retry advances only
Stage's metadata loading dependency, retaining zoom and parent rectangle. Source
review found no further actionable recovery or navigation issue. Root final
controller/review/generation checks pass33tests/341assertions across7files; the
new generation regressions alone pass5/113 and are local4bbad80. They exercise
real lifecycle/position controllers, facades, native Y.Docs and history while
providing synthetic typed request results: pending/unknown retirement keeps one
UUID GET, no resend, no old merge/history, original rich/native identities and
disposal after resolution. Deferred Create digest validation is synchronously
fenced by the new generation. These tests do not establish SQL or browser proof.

Required bun run check exits0 in
/tmp/ossie-note-create-image-recovery-check-102.log; existing bundle warnings remain.
Create desktop/narrow Doop frames AfBsNh2LQX/f2qBlIy2_l were reinspected; readable
Name/context and reachable footer anatomy fit both sizes. Fresh browser proof of
the changed Create retry and parent retention remains pending; terminal117/118
were not reused. No database/application migration or push ran.


## Synthetic Add Note recovery browser119

Fresh119 imported the production Add Note dialog and Stage with imageRetryKey.
Parent orchestration, review and Create callbacks were explicitly synthetic;
shared createDemoTextNote mutated only an in-memory Y.Doc. Desktop1280×800 reached
the actual corrupt-image error with Add blocked and zero Create calls. A Name
typed while unavailable survived in-dialog Retry; image onLoad restored readiness
but required fresh review. A held asynchronous review then crossed an image
readiness transition and was rejected even after readiness returned, preserving
Name and rectangle with no review-accepted event or Create. The second failure
arm did not reproduce another actual image error; that probe establishes the
readiness epoch barrier, not repeat corrupt-image delivery.

Narrow390×844 stale context kept the Name and x31%/y28%/width43%/height32% proposal
visible, disabled Name/Add/fresh review and retained explicit Cancel. After the
synthetic context returned, explicit fresh review and one Add produced exactly
“Retained design review 119”,
the original rectangle and an empty paragraph. Create calls remained zero until
that explicit confirmation and then exactly one. Screenshots show readable
context/Name and reachable44px footer controls; observed page overflow was false.
Scoped axe reports22passes/0violations/1manual contrast incomplete for overlapped
context paragraphs. No actual generation replacement, full parent/room/account,
SQL, final authority/atomic audit or durable receipt acceptance is claimed.

Evidence is retained in /tmp/ossie-note-create-recovery-119. Sole identity
d9f786fd-dcff-43ae-a768-ecc3938d0396 stopped explicitly at10:45:01.487Z before the
immutable10:53:30.530Z deadline. Owned named browser close/listener exit0 and
terminal serverClosed:true/failure:null are confirmed.119 is terminal; no reuse.
Visual review found binary floating point noise in the read-only Create source
percentages; the subsequent display-only fix uses existing one-decimal position
presentation without rounding canonical geometry or numeric Save inputs.

The display repair is local070e463; focused existing review/numeric
checks pass7tests/25assertions across2files, and required bun run check exits0 in
/tmp/ossie-note-create-coordinate-display-check-102.log with existing bundle
warnings. The119 browser screenshots precede this display-only change; the
canonical geometry and exact numeric input contract are unchanged.


## Dedicated position Save state design completion

Root inspected four new actual Doop renders: pending AgqcTqX_7M/DYRwty_L_P and
unknown55n04_YRls/8DeNRZJkTO at1280×800/390×844. Rich read-only context, separate
caption autosave copy, locked rectangle/dismissal and enabled exact-attempt Check
match the implemented state boundaries. Original octopus, readable hierarchy,
aligned fields, visual contrast, internally scrolling long context and reachable
44px footers pass review. Existing frames were preserved. This closes the earlier
dedicated static pending/unknown Save gap; twenty authoring/recovery frames are
indexed. Manifest: /tmp/ossie-text-note-save-state-design-102/summary.json. Static
visual evidence is separate from browser118/119 and pending authenticated SQL
acceptance; no new runtime, database or migration ran for these designs.

## Fresh isolated persistence acceptance121 preparation

Create/Delete/native rich prose/rectangle Save source and memory-only browser
proof still require actual atomic persistence acceptance. Prepare a fresh owned
cohort121, with literal001–056+059–066 migrations, excluding denied057/058 and
all application/production Notes migration/runtime/SQL. Older cohorts remain
terminal; no reuse/restart/cleanup of their resources. Root must review every
executable and exact database binding before any sole seal/launch.

Initial source review identifies two older-fixture hazards: implicit dotenv
configuration and schema,public search-path fallback.121 must have explicit
root-reviewed target binding, no inherited database/dotenv fallback, and prevent
missing owned-table references from authoring public application relations. Merely
choosing an independently named schema is insufficient proof of that boundary.
No role/database/extension changes or deployment are implied by preparation.

Require single-use identity, immutable deadline from launch start, source and
literal migration hashes, exact new owned media/schema/listener cleanup before
deadline, terminal proof, and independently declared Note payload/history/audit/
receipt/media invariants. Test actual actor replay/GET, stale/unauthorized/raw
refusal, native Name/rich body retention through position inverses, foreign
round-trip fences and final lease/session rollback. Separate route/native/SQL
proof from later complete mounted two-account browser acceptance. Current
/tmp/ossie-text-note-persistence-121 preparation is source only; no SQL, migration,
listener, credentials or application mutation has executed for121.

Root selected fixture-only shadow guards for the proposed shared backing database:
metadata-only enumeration of public relations, owned nonupdatable guard views
with an owned volatile raising set-returning function in FROM, and shadows for
missing public sequences. Require exercised-table and foreign-key ownership
checks, explicit-public relation/unreviewed-function exclusion by source review,
and canaries demonstrating forbidden SELECT count/write/nextval failures before
synthetic account setup. These guards are test isolation, not057/058 definitions
or acceptance. The target will be explicitly bound privately to reviewed local
127.0.0.1:5432/ossie_rebuild; unreviewed URL options and inherited configuration
are rejected. Complete fixture/test/runner implementation and review remain
pending; current scope.ts/README are inert preparation only.

Independent full source audits cover all64 literal migrations in two reports
under the proposed121 directory: migration-audit-001-036.md and
migration-audit-037-066.md. Root read both complete reports and matched every
reported SHA256 to current file bytes. Creation order and relation dependencies
are consistent, conditional on a fresh owned-schema-first connection and
fail-stop execution. Existing ULID type/gen_ulid remain trusted prerequisites.
No SQL execution or runtime isolation is established by this source audit.

The selected set has one explicitly reviewed dynamic-SQL exception:056's two
finite pg_constraint loops generate ALTER statements only for four literal Link
family regclass targets. Root personally read full052/056 and recorded
root-migration-review-052-056.md. Assert all four owned Link OIDs plus audit_events
before056, and owned organizations/users before052; preserve exact migration
bytes. Require owned prerequisites before every migration, not posthoc checks
only.002 deferred triggers keep the same controlled path through commit,
001 IF NOT EXISTS must not mask reused objects, and059's six prior indexes must
resolve to owned objects. Any broad claim that this set has no dynamic SQL is
incorrect. Catalog stability/known missing-target guards and actual canaries
remain requirements for the not-yet-reviewed runnable fixture.

## Actual isolated persistence acceptance121

Root reviewed the complete executable fixture, both independent test modules,
literal migrations and the explicit private connection adapter before the sole
seal/launch. The adapter reads only the reviewed existing local DATABASE_URL entry,
rejects another target/options or duplicate entries, and passes it privately in a
minimal environment. Runner/child load no dotenv; no URL/password is logged or
retained. This explicitly chosen connection input does not apply Notes migrations
to the application schema. Exact001–056+059–066 execute only in the fresh owned
schema; denied057/058 remain excluded.

Actual HTTP, authenticated two-provider collaboration and PostgreSQL acceptance
passes9tests/812assertions in /tmp/ossie-text-note-persistence-121/test-output.txt.
Coverage includes Member Create/remove/restore; full rich ordinary Delete and
inverses; padded Unicode Name/H2/list/link retention and recursive native container
identities; independent peer prose surviving rectangle Save Undo/Redo; actor UUID
POST replay/GET and current access; stale/raw/hidden/malformed/refused effects with
unchanged authoritative snapshots and media; foreign formatting/lifecycle/Save/
Screen roundtrip barriers; and reached final lease/session rollback for both
lifecycle and Save. History/Audit actors, revisions, encoded/projection agreement,
receipt digests/immutability, watermark families and original/thumbnail bytes are
checked against independent expectations. Multi-Chapter barriers remain unverified.

Owned namespace/kind, FK/default sequence and public catalog stability checks and
excluded relation/column/sequence canaries pass before synthetic authoring. These
are reviewed-source shadow guards, not arbitrary-SQL privilege isolation; the
documented catalog-change race and trusted ULID prerequisites remain limitations.
Thirty4003 connection-close warnings accompany teardown of thirty providers. Source
review supports queued awareness/closed-gate teardown as the cause; logs lack
frame-level traces, so that explanation is an inference, not an extra assertion.

Sole launch6e98a284-d313-4103-8657-05395922d9f6 (runner915074/child915167) started
11:39:09.174Z on2026-10-06 and finished11:39:29.483Z before the immutable
11:49:09.174Z deadline. Exact owned schema
ossie_text_note_121_948423c78c9b4d248cc9b6efef5d83d7 and media cleanup complete;
all listener/provider/service close flags pass with no failures. Root confirms
matching identities, absent owned media, terminal exit0 and all501 sealed inputs/
Bun executable unchanged.121 is terminal: no restart/reseal/extension/reuse.

This closes the isolated persistence gate. Full mounted two-account editor/browser,
broader failure/generation/media/distribution acceptance, application migration and
deployment remain separate and unverified; the complete goal continues.


## Full-editor acceptance preparation and failed private build122

Fresh /tmp/ossie-text-note-editor-122 prepares the actual production portal/API/
collaboration service, disposable Owner/Member accounts, two Chapters/Screens,
two distinct generated PNG assets and a padded rich Note. Its declared browser
sequence expects sixteen saved revisions with exact History/Audit/receipt/claim
counts, peer Name/body preservation through position inverses, and foreign
Chapter roundtrip refusals. Those are expectations, not observed results.

Root read every executable and the acceptance scope. Independent review identified
an incomplete cleanup-success predicate and missing native/media observation
fields. Revised source requires exactly five true cleanup flags and matching
launch/child/parent/schema/deadline identities, and observes Chapter/Screen/Guide/
Note roots, parent watermarks, full owned media/upload metadata and bytes hashes.
Root reviewed those corrections; independent follow-up found no concrete source
blocker. Standalone fixture typecheck and pure seed/migration preflight pass.
The private local connection adapter is fingerprinted but has not run or read
credentials. Installed dependency bytes are not individually sealed; reviewed
source guards remain distinct from privilege-enforced database isolation.

The sole private build attempt consumed build identity122 and exited1 before any
SQL, schema, portal listener or browser opened. build-terminal.json records
success=false, timedOut=false, exitCode1 at2026-10-06T12:00:03.922Z. Vite config
loading failed because its esbuild service stopped. An independent read-only
esbuild transform reproduced the failure inside the execution sandbox and passed
with approved escalation outside it. This supports an execution-environment cause;
it does not prove the full production build passes.122 build is terminal and will
not be retried, sealed or launched. Its source/negative evidence stays unchanged.
Fresh successor123 source preparation continues with the same reviewed scope.
No full-editor, database, browser, cleanup or release acceptance is claimed here.


## Fresh full-editor source/build seal123

Root reviewed successor123 by normalized byte comparison of all reviewed
executables/config/adapter against frozen122, plus complete README/acceptance
scope diffs. Only cohort/path/env/schema/approval identities changed; historical
migration audits remain byte-identical. No generated122 artifacts were copied.
Standalone fixture typecheck and pure seed/migration preflight pass.

The sole approved escalated private build succeeds (handle20802 terminal exit0).
Build terminal123 records success=true, timedOut=false, exitCode0 at
2026-10-06T12:03:39.058Z. Root independently recomputed all851 source and48 built
asset SHA256 hashes plus the Bun executable hash, then produced the sole source/
build seal. No SQL, schema, credential adapter, service, listener or browser ran.
The ten-minute runtime deadline begins only at the not-yet-invoked single launch.

An independently declared offline verifier is prepared outside fixture inputs at
/tmp/ossie-text-note-editor-123-acceptance-check.ts. Root read its full source;
it checks intended sixteen revisions, literal Note payloads, receipt digests/
source links, immutable History/Audit prefixes, retained native roots, original
media/upload receipts, claims and both final refusal no-ops. It has no runtime
observations yet and supplies no provider-specific native or UI/focus proof.
The next step remains actual mounted acceptance against the reviewed Doop frames,
followed by identity-bound terminal cleanup and independent reconciliation.


## Actual full-editor attempt123: connection refusal, no authoring acceptance

The sole sealed123 launch92dd51e2-1c22-4ed1-b4e7-98193c6089c0 used runner975479/
child975540 and the fresh schema
ossie_text_note_editor_123_03dbd36522664f52ac027e17ae4d909f. Its immutable deadline
was2026-10-06T12:15:16.444Z. Both disposable accounts signed in through normal
production portal controls and loaded the saved Demo. Both then opened the actual
editor, but neither reached synced state. No authoring action was attempted.
The selected authenticated WebSocket upgrade returned503; PostgreSQL metadata
showed no held collaboration-owner advisory lock. These are actual failures,
not completed mounted Note acceptance. Desktop1280x800 and narrow390x844 failure
screenshots were inspected; saved content/editor controls and sync-unconfirmed
message are visible, but populated authoring/Doop alignment is not established.

Complete selected authoritative observations opening-state.json and
refused-opening-state.json are identical: revision1,History1,Audit1,no Note
receipts, unchanged native data/media/claims. Root closed both owned browser
sessions then requested exact owned stop. The stop HTTP response reset because
the listener closed; the authoritative runner nevertheless exited0 with matching
terminal identity and five true cleanup flags, no failures. Close finished at
12:10:57.970Z, before the unchanged deadline. Owned media and private inputs are
absent; all851 sealed source/48 built asset hashes still match.123 is terminal.

A bounded metadata-only diagnostic with own random session advisory keys found
that a reserved SQL connection configured idleTimeout1 could not query after
1.7seconds idle; idleTimeout0 retained the same backend PID and its own lock.
No table/schema/data mutation or global owner-lock acquisition occurred in this
diagnostic. Source review identifies a fixture mismatch: http123.ts explicitly
uses idleTimeout10 for the pool holding the lease, whereas production database.ts
uses new SQL(url); installed bun-types documents idleTimeout/maxLifetime defaults
as0. The idle loss is supported by driver evidence, source and the observed503;
no claim that the production defaults have this defect is warranted.

Fresh124 preparation corrects the fixture to production-equivalent no automatic
pool expiry, retains finite query/connect/lock timeouts and fixed outer lifetime,
and adds an explicit twelve-second idle ownership gate before browser readiness.
No global lease key/ownership guard, heartbeat or reacquisition behavior changes.
The declared sixteen-revision authoring sequence still requires actual execution.


## Mounted two-account evidence124 — partial acceptance

Root and an independent reviewer checked fresh124 source, the production-equivalent
service pool and metadata-only idle gate. Private production build47363 succeeds;
root sealed and independently matched all852 source/48 asset hashes. Sole launch
e07d5440-86ba-4016-a66f-78bfa3d96afc (runner1003125/child1003187) starts at
2026-10-06T12:17:45.984Z with immutable12:27:45.984Z deadline and90second cleanup
reserve. Exact schema is ossie_text_note_editor_124_625d0e25c0684cb9972a530790acb0d0.
The lease idle gate passes12001ms: empty owner lock before service, own named pool
backend1003219 held before/after idle, no gates/heartbeat/reacquisition. Both real
portal accounts then sign in and reach actual synced editors.

Real browser controls execute Note Create/Undo/Redo, independent Owner Name/plain
body/Bold edits, Member position Save/Undo/Redo retaining peer prose, ordinary rich
Delete/Undo/Redo, seeded rich Note Save, and foreign Owner Chapter Delete/Undo.
An automation error used an unsupported focus locator; subsequent body text landed
in Name. Root acknowledged it, corrected through actual UI, preserved both saved
revisions, and declared the eighteen-revision deviation before subsequent actions.
It is not a clean pass of the original sixteen-revision sequence.

Independent offline partial verification is completed:false in
/tmp/ossie-text-note-editor-124-partial-verification.json. It passes all eighteen
independently declared state/History/Audit revisions and actors, six Note lifecycle,
four position Save and two Chapter receipts, original/proposal digests/source UUIDs,
retained native roots/rich payloads, unchanged full media/upload/byte hashes, two
Draft/thirty-six History claims and immutable prior records. The first older Save
Undo refuses after foreign Chapter roundtrip; complete authoritative JSON remains
unchanged. Both final foreign Note causal marks exceed their original Save/Delete
anchors. The second lifecycle Undo refusal lacks authoritative before/after proof:
its attempt occurred after the fixed work cutoff, when the listener was gone.
Desktop/narrow visual, keyboard/a11y and broader failures remain unaccepted.

Scheduled runtime cleanup fails: runner exits143 at12:26:16.021Z, fixture terminal
is absent, cleanupComplete=false, owned schema/media/private inputs remain. Source
shows a shutdown race: fixture removes SIGTERM handlers before awaited cleanup,
while the runner separately sends SIGTERM at the same cutoff. Exit143 supports
that explanation, but callback ordering was not traced; it is not proven cause.
Both owned browsers close before the absolute deadline. No124 restart/reseal/
extension/reuse occurs and the failure is retained.

A separately reviewed, approved one-off recovery then verifies both owner processes
are gone, exact schema/Content/Project/revision18 identity and no external object/FK
dependencies before dropping only that owned schema and removing only its media/
private files. Actual recovery exits0 at12:29:13.152Z, recorded in
/tmp/ossie-note124-cleanup-recovery.json. This later recovery does not make the
original deadline-bound cleanup successful. All852 source/48 asset hashes remain
unchanged.124 is terminal. Fresh125 preparation targets the missing lifecycle
refusal and actual design/accessibility checks, with corrected shutdown handlers;
other current application/distribution/release gaps remain separate.


## Fresh125 targeted preparation — runtime not yet performed

Root reviewed every non-identifier delta from terminal124 and an independent
reviewer found no material blocker. Fresh125 adds a second trusted rich Note
for the outstanding older Delete inverse refusal; setup is not UI prose/Create
proof. The declared sequence ends at revision5 with one Note Delete, one position
Save and two Chapter lifecycle operations, then both Member inverses must refuse
without changing the complete authoritative state. Desktop/narrow Doop, keyboard
and focus checks remain required.

The NEW lifetime is fifteen minutes with ninety seconds reserved for cleanup; no
prior cohort deadline is extended. Idempotent signal handlers stay installed
through awaited cleanup and terminal writes, while the hard deadline remains.
Pure preflight and production private build83247 exit0. Root seals the fresh
inputs; no SQL/application/browser launch or runtime acceptance is claimed here.
Artifacts are in /tmp/ossie-text-note-editor-125.


## Actual125 targeted editor acceptance and normal cleanup

Sole launch c5aeec57-b101-42d4-b28a-382ceed7a57c runs1049814/child1049876
with exact schema ossie_text_note_editor_125_71798fa92fd84479ade182e82a9aa1fc,
immutable deadline2026-10-06T12:52:41.063Z. Actual twelve-second idle gate
retains named backend1049972 without heartbeat/reacquisition. Two disposable
accounts sign in through normal controls and mount synchronized production editors.

Actual Member Delete N and Save S, then Owner Chapter Delete/Undo produce the
predeclared revision5. Both older Member inverses refuse through actual Undo
controls; explicit Skip reaches the older Delete. Complete before/after proof for
each refusal is identical. Root fully reads the independently authored targeted
verifier; root and independent reviewer execute it offline, exit0/passed:true.
It checks every declared canonical state/History/Audit/actor, one lifecycle/one
Save/two Chapter receipts and independent literal/proposal digests/source UUIDs,
retained native roots/rich bodies, full immutable media/upload hashes and two Draft/
ten History claims. Results: /tmp/ossie-note125-targeted-verification.json; manifest
/tmp/ossie-note125-observation-manifest.json; checker
/tmp/ossie-text-note-editor-125-targeted-check.ts. Trusted initial N is not UI Create
or native prose-edit proof. Provider memory snapshots and an independent native
winning-item byte decoder are not included. Prior124 evidence remains separate.

Root inspects actual1280x800 and settled390x844 editor/deletion/position renders.
Both rich deletion dialogs preserve full Name/body/source position/gap; settled
narrow dialogs fit390px with reachable footer. An immediate post-resize capture
shows a transient old desktop layout; the settled repeat fits with document width390
and dialog0..390, so it is not recorded as a persistent overflow defect. Zero width
is rejected with aria-invalid and focus on Width; Escape cancels/restores trigger
focus. Ten actual Tab steps traverse body/link/Cancel/Delete/Close, then the Base UI
focus guard and back into the dialog; no background control is reached. Both settled
delete axe scans report0 violations and two incomplete categories (hidden focus/
contrast), not a complete accessibility clearance. Entire ui-checks-after.json
equals revision-five.json. Screenshots and focus/a11y JSON are under
/tmp/ossie-note125-*. Current Doop session reaches sign-in instead of requested
frame; fresh frame comparison is blocked, distinct from earlier inspected targets.

Root closes all three owned browser sessions and requests normal early stop.
Runner66411 exits0; matching fixture closes12:44:18.895Z and runner finishes
12:44:18.904Z, before the immutable deadline. Five cleanup flags are true, failures
empty, exact own media/private inputs absent. All852 sealed sources/48 assets still
match. No separate recovery is needed;125 is terminal, never restarted. This proves
normal early shutdown, not simultaneous scheduled-cutoff signal-race execution.
Broader failures, mixed-overlay publication/distribution, theme/zoom/touch and
current design comparison remain separate.
