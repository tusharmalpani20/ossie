# One screenshot attached to the existing empty Step

Status: one-shot capture, recovery and Return-to-attachment are locally implemented;
backend and lifecycle checks are verified against isolated PostgreSQL. Composed
App/Popup/HTTP/collaboration/SQL acceptance passes. Native acquisition uses a tested adapter;
installed permission and restart remain unverified.

## Accepted behavior and scope

The user chose “Take one screenshot and attach it to the existing Step”; see
[`accepted-decisions-2026-10-08.md#empty-step-capture`](../docs/accepted-decisions-2026-10-08.md#empty-step-capture).
This closes authoring-spec's Capture entry in an empty screenshot area. It takes
one screenshot of the chosen tab, records no workflow and creates no additional
Steps, Guides, Capture Session or new Document. Preserve Step identity, title,
body, source link, native containers and order. Reuse031 informative alt/purpose,
fresh screenshot verification, explicit Attach, exact recovery and guarded Undo.

Read product/product-spec permissions, authoring-spec capture/empty screenshot
requirements, distribution-spec immutable snapshots and architecture's media,
broker and attachment boundaries. Accepted2026-10-01 decisions govern original
instance/account/Project, independent credentials and bounded unconfirmed recovery.
No new authorization, image deletion, screenshot masking or origin-transfer policy.
Plans157/159 workflow gap hints and CaptureDestination remain unchanged.

## Smallest coherent flow

The empty-Step panel gains Capture beside Select from Library. Portal explicitly
prepares the original saved empty Step: origin, actor/Organization/Project,
Document ID/generation, Step ID, empty screenshot baseline and target causal fence.
Require current saved room/actor ownership and no unconfirmed local proposals
before/after bounded preparation, including the room's independent confirmed
authority (`sourceReady`), not merely connected/synced transport. Retire the inert intent when those conditions,
target or scope change. Reject unknown fields/accessors/prototypes/oversized input.

Extension reads only that bounded inert hint on explicit toolbar invocation,
using original-document double-read and actual connected-origin/Project/Document
route checks. Keep the own-extension sender boundary, temporary trusted session
scope and explicit Clear. The user switches to the desired browser tab and
invokes Ossie there, then explicitly chooses Take screenshot. No web-triggered
acquisition, click collector, recording indicator or background automatic retry.

Use a separate read-only native snapshot binding and exact active tab/window/
main-document pre/post pixel checks, sharing existing validation responsibilities.
Read no cookies, inputs, scripts or application globals; invent no click/Guide
metadata. Do not relax the existing workflow capture gate. Preserve the exact
popup startup allowance only where the existing original-window checks prove it.

Persist only a bounded unconfirmed PNG with original scope/target and stable media
UUID before submission; share the existing byte/quota protections. Check the exact
original operation before replay. Confirmation removes local pixels. Popup closure
or restart can recover that operation but cannot reacquire pixels or resume capture.
Any active workflow recovery blocks a second capture owner. Unsupported storage or
permission fails closed; never request blanket persistent host access.
The reciprocal guard also blocks workflow Start while a one-shot acquisition or
unconfirmed image owns capture. Enforce this at the broker boundary, including
concurrent popup/side-panel requests; disabled controls alone are insufficient.

After media confirmation, explicit Review attachment in Ossie opens the original
Document/Step with bounded untrusted receipt identifiers, not credentials. Portal
independently resolves the same actor/Project/target/asset and invokes031 review.
User reviews alt/purpose and explicitly Attach; Cancel leaves the confirmed Project
asset available. No automatic attachment, source-link change or target relocation.

## Shared/server minimum and guards

Current `capture-actions.ts` requires a Session and click metadata; do not fabricate
them. `media-upload.ts` is portal-origin protected. Add one-shot Bearer PNG media
operation/status routes under extension-auth, using fresh same-Project authority,
independent UUID/receipt recovery and final session/signal checks. Share only the
existing bounded decode, same-Project SHA reuse, original/thumbnail writes and
cleanup reservation responsibilities. Use capture provenance without overwriting
reused asset metadata. Operation-kind separation must prevent upload/screenshot
UUID aliasing; retain durable receipt scope and original target fences with the
minimum migration, lifecycle cleanup and purge tombstones needed for that receipt.

Freeze a server-checked Step baseline and target causal sequence at preparation;
recheck it before accepting the image and before Attach. Existing screenshot
causality already records image/marks/alt/native-alt ownership and Step deletion
in `document_screenshot_watermarks`; compare a bounded decimal bigint fence across
all actors. This prevents image attach→remove or target edit→restore from reviving
old intent, while preserving031's unrelated prose/order behavior. A projected
baseline digest alone cannot prove this requirement. Preparation needs a bounded
authorized target read exposing this fence, not client-claimed authority.

Reuse existing031 `reviewAttachment`, `readAttachment`, `attachScreenshot` room
services and persistence. Add only an optional capture-operation reference for
this return flow to the attachment proposal/digest. Inside the existing attachment
transaction resolve the server-owned receipt, original actor/Project/Document/
generation/Step/asset and unchanged target fence. Ordinary Library proposals keep
their current grammar and behavior. Exact prior receipt recovery precedes current
target checks as031 already requires. Keep final room lease/session guards and
fanout. No new Bearer attachment or media-preview proxy is necessary.

## Verification

First demonstrate absent empty-Step Capture entry and missing one-shot media route.
Pure tests cover strict target/return parsing, copied inputs, scope/expiry/deadline
retirement, one explicit pixel call without collector/Start, and bounded original
operation recovery. Real HTTP/SQL tests verify same-Project media confirmation,
sameUUID replay/status, receipt-kind isolation, cleanup after failed writes,
authority loss, causal changes away/back and generation/deleted/imaged targets.
Assert no Capture Session/action, added Step, rewritten prose/source or Publication.

One composed mounted portal→extension→portal path uses real saved target reads,
Bearer media writes, cookie attachment and collaboration/SQL. Synthetic native
ports must not supply server success or claim an installed permission grant.
Inspect desktop/390 portal and380/320 extension, explicit Return/Attach, alt/purpose,
Cancel retention, exact lost-response Check and actor Undo/Redo. Verify original
Step/native identities, durable History/Audit/references and immutable bytes.
Use existing031 and additive160 Doop references indexed in design-reference.md;
inspect matching populated/empty/narrow/failure frames before UI implementation.
Serialize owned fixtures and required `bun run check`;
record small local commits and limitations after root review. Do not retry the
previously unavailable installed native permission path.

No consequential product rule remains unresolved for this scope. One-shot media
receipt storage and capture-only causal attachment guard need root implementation
review, rather than inventing workflow/Retake/annotation or retention behavior.


## Preparation checkpoint — 2026-10-08

Shared strict one-shot hint/target/original-return grammar is implemented in
`packages/shared/src/step-screenshot-capture.ts` (0d2e0a9), without widening the
workflow hint grammar. Root reran the shared grammar regressions: 14 tests,
219 assertions passed. The portal-only saved empty-Step baseline/all-actor
causal watermark helper is implemented in
`apps/portal/server/step-screenshot-capture-target.ts` (96d5e76). Root reran its
pure projection/comparison tests with the new grammar: 9 tests, 122 assertions
passed. These counts overlap and are separate commands. Real SQL authority and
causal changes are not yet verified by these pure checks.

Root personally reviewed ten additive desktop/narrow Doop renders, indexed in
`docs/design-reference.md`; they remain proposed targets. Receipt migration,
Bearer media operation/status, capture-only031 guard, native/broker ownership,
portal/extension UI and composed verification remain pending. No one-shot route,
media write, acquisition or attachment is shipped by this preparation checkpoint.
The coordinated required repository check69979 passed before the additions below.

Independent extension-compatible saved-source target validation is implemented
(55deb9a), preserving portal-only Draft authority and allowing unrelated Content
revision changes. Root reviewed the source and ran the target, existing destination
freeze and review suites: 15 tests, 349 assertions passed. Pure encoded-source
checks do not prove real SQL/session locks.

The shared optional capture attachment reference preserves exact omitted-field
canonical bytes and the historical receipt digest (e7e2a6c). The existing server
attachment parser explicitly refuses that reference until trusted receipt/causal
resolution is integrated; it cannot silently ignore the prepared field. The
bounded one-shot multipart input parser accepts an original target and actual
PNG bytes without workflow/source/click metadata (4c88383). It uses the existing
decoder and upload/body limits, cancels oversized/interrupted reads, and fixes
the server filename. Bun may infer multipart File.type from filename; actual
decoded PNG bytes establish format. Root's combined six focused suites passed
24 tests, 206 assertions, including intended failing input/admission regressions.
These separate commands overlap. Final required repository check22593 exits0
after these additions (`/tmp/ossie-demo-capture-handoff159-workspace-native-final.log`).

Backend receipt design: use a separate actor/UUID table and kind-specific status,
with complete original scope/target/result fields or a fully stripped tombstone.
Integrate explicit asset deletion, Content/Project purge and Project operation
counts. A live independent one-shot acquisition must also be excluded from
automatic workflow-expiry asset cleanup, like a manual upload; SHA reuse must not
erase it when an unrelated workflow expires. This adds no media reference and
must not prevent explicit deletion of an otherwise unused asset. No migration or
receipt route is implemented at this checkpoint.


## Media backend verification checkpoint — 2026-10-08

The read-only cookie/room target endpoint, native one-screenshot adapter,
independent Bearer media POST/status routes and migration073 are implemented
(c2ba1c3, bc5835c, b899550, ffeedec). The adapter checks the original active
window/tab/main document before and after one pixel call. Its 14 tests /112
assertions use synthetic native ports, not an installed permission grant.

The backend freezes original actor/instance/origin/Organization/Project/target,
uses independent actor/UUID receipts, validates actual bounded PNG bytes, preserves
same-Project reused metadata and checks fresh session and causal authority. Exact
confirmed status/replay precedes current target staleness. It creates no Capture
Session/action, Draft change or attachment. Confirmed images stay in the Library
on Cancel; receipts add no usage reference or protection from explicit deletion.
Deletion/purge strip receipt scope, and independently confirmed media survives
unrelated workflow expiry.

Actual HTTP/collaboration/PostgreSQL verification is committed in34964ee.
Five of six cases passed in command72296 (207 assertions across the whole run).
The remaining case failed only because its fixture cast a legacy upload TEXT
operation ID to UUID; after correction, that case passed separately in85076
(1 test /47 assertions). These are separate commands, not one all-green six-case
run. Verified behavior includes read-only target preparation, new PNG confirmation,
exact status/replay, SHA reuse and operation-kind isolation, real causal edit/restore
rejection, cookie/Bearer separation, foreign scope, signout, abort and session expiry
while waiting on the operation lock. Original media, Draft/History, Publications,
Links, analytics and workflow state are pinned by the fixture.

Actual lifecycle checks passed separately: Project media15/227 (6559), workflow
maintenance5/375 (46298) and mixed Project purge1/241 (57626). Final required
`bun run check`80649 passed after source and fixture corrections, with the existing
Vite chunk-size advisory. Logs are under `/tmp/ossie-step-capture160-*.log`.
Root's independent read-only cleanup observer confirms all owned test schemas and
known storage roots removed, zero collaboration leases, and main migration ledger
still72/latest072. Migration073 ran only in isolated fixtures; it is not applied
to the main database. No deployment or push is claimed.

Remaining: fresh Bearer target review before pixels (source prepared, successful
SQL verification pending), trusted capture-only031 attachment resolution, durable
broker ownership/recovery, Portal and extension UI, and a composed capture→explicit
Attach→guarded Undo/Redo browser path compared against Doop. One-shot rollback
cleanup after a post-file-write failure also needs dedicated verification. The
current attachment parser continues to refuse capture-operation references until
trusted receipt and causal resolution are integrated.


## Pre-acquisition Bearer review checkpoint

The fixed POST `step-screenshot-capture-target-review` now accepts only bounded
`{target}` JSON and verifies a fresh extension session plus the original saved
empty-Step target before any native pixels. It returns only `{target}` with
no-store/nosniff/no-referrer. It changes no media/status recovery behavior.
Focused grammar/abort/source tests pass11/65; successful authority is covered
by the actual HTTP fixture, not the pure tests.

Actual command3033 passed five of six extended HTTP cases (220 assertions across
the whole run). The remaining test initially expected401 for a Portal-origin
cookie POST, but the existing extension Origin gate correctly rejected it403.
After correcting only the test, command77742 passed the affected denial case
(1/38, five filtered), including separate cookie-only/no-Origin401 and unchanged
private state. Fresh target/read-only pins, causal stale409/fresh review, real
signout/foreign-scope denial, abort and expired-session checks are covered across
these separate commands. No single all-green six-case run is claimed. The owner
read-only observer confirms main72, zero leases and all owned schemas/storage
removed. Final required check85515 passed (`/tmp/ossie-step-capture160-preflight-workspace-final.log`). Root independently confirmed main72/latest072, zero leases, no owned schemas and all five known storage roots absent in a bounded read-only transaction.


## Capture attachment source checkpoint

Shared strict protected receipt validation is committed in ece3441; root reran
12 tests /177 assertions. It copies exact original scope/target and rejects
foreign metadata, malformed asset/date/flags and descriptor tricks. This validates
a reply; private broker actor/session authority still needs integration.

The capture-only031 server guard is implemented in fcd8df6. It resolves only the
current actor's committed screenshot receipt, compares trusted deployment identity,
configured origin and locked Organization/Project/Content/generation/Step/asset,
and rechecks the stored baseline plus all-actor causal watermark. It takes no
capture-operation advisory lock after tenant locks. Exact prior031 recovery remains
before current capture/target checks. Capture review carries an optional operation
reference; ordinary Library grammar remains unchanged. The old temporary parser
rejection is replaced by this atomic trusted resolution.

Controller integration in8b2efc1 requires the exact server review echo and freezes
it privately in Attach; staged form fields cannot replace or introduce it. Existing
unknown-proposal recovery remains exact GET without resending. Root's five focused
attachment/controller/shared suites pass25/148 (overlapping earlier focused runs).
Independent source review found no concrete blocker. Real capture→031 HTTP/SQL
acceptance and the coordinated required check after these changes remain pending.
No empty-Step Capture UI or end-to-end acquisition/Attach flow is claimed yet.


The two bounded actual capture→031 HTTP/PostgreSQL cases passed in31863:
2 tests /142 assertions, six earlier cases filtered. They use real one-shot media
POST receipts and cookie/collaboration attachment, not lifecycle receipt seeds.
They verify canonical Step and native container/body/source/order preservation,
linked History/Audit, exact Draft/history media references and immutable source,
Publication, Link and workflow records. A later real semantic Remove remains
intact when prior031 GET/POST recovers the original attachment receipt. Own alt
away/back produces the same baseline but a newer causal fence: capture review and
new Attach refuse it409 without writes, while separately reviewed ordinary Library
attachment succeeds. Affected Portal typecheck40490 passed. Cross-actor capture
receipt, mismatched asset, tombstone/concurrent-deletion and peer-fence cases remain
additional acceptance work; the pure scope tests do not prove those SQL races.
Existing Library attachment regression and final workspace check are in progress.


Existing Library attachment regression17563 passed11/138. Standard fixture
teardown closed its service/server/schema/storage; its random media root was not
logged, so no independently checked exact Library path is claimed. Root's bounded
read-only observer independently confirms main72/latest072, zero collaboration
leases, zero owned capture/generic/purge schemas and all six known media roots
absent, including the new capture attachment fixture.

Separate one-shot recovery storage is implemented in4bd34df. It stores one strict
copied pending or confirmed record with original scope/target/UUID, 6MiB PNG and
9MiB whole-record bounds. Expected identities prevent reassignment; confirmation
replaces pixels with the exact checked receipt. Invalid/unavailable storage fails
closed. A write that commits but loses its acknowledgment still fails the caller's
barrier; a fresh read can recover that valid durable state without rollback writes.
Root reran new and legacy storage suites:30/419 passed. These use an injected
adapter, not real Chrome protected storage or installed restart. The module has no
broker/UI wiring and does not enforce Check-before-Retry or mutual capture ownership
by itself. Final coordinated required `bun run check`31883 passed with all code frozen (`/tmp/ossie-step-capture160-attachment-storage-workspace-final.log`): all package types and Portal/extension builds, with the existing Vite chunk-size advisory only.


## Extension transport and admission checkpoint — 2026-10-09

The separate original-Document hint reader is implemented in7d3ee83. It copies
strict private actor/Organization/Project scope before awaiting the native read,
binds both isolated main-frame reads to the original document ID, checks active
window/tab/URL throughout and validates any Step URL selector. It reads only the
bounded separate inert script. Root ran it alongside unchanged workflow reader
and admission tests:25/222 passed. Native ports are synthetic; this is no installed
permission or actual browser acquisition proof.

Shared capture admission is implemented inb555f93. One worker reservation is
claimed before asynchronous storage reads. Workflow Start is wired through it:
a pending or malformed one-shot item blocks it before page binding/network;
a confirmed Return receipt permits existing workflow checks. The reciprocal
single-screenshot acquisition method rejects workflow recovery and any unresolved
single-screenshot slot, but its Take dispatch is not wired yet. Root ran core and
actual-worker harness tests:8/31 passed plus harness assertions. Concurrent core
claims are tested; no actual concurrent workflow/one-shot dispatch is claimed.
Worker/controller/storage are real code; HTTP/native ports remain synthetic.

The fixed-route one-shot transport is implemented in65e0555. Original deployment
identity is checked before credentials, permissions and private scope/credential/
expiry are fenced across every await, reply reads are bounded/cancelled, and an
overall deadline retires ports that ignore abort. Review, status and PNG save use
strict target/receipt envelopes; PNG multipart has no workflow/click/source data.
UUID coercion is rejected before any authority/network call. Root ran new and
legacy transport suites:15/96 passed. It remains unwired to the broker, so these
injected transport tests do not establish real one-shot recovery or native grants.
The separate command counts above overlap and must not be summed.

Final required `bun run check`36949 passed with all code frozen; all package types
and both builds completed with the existing Vite chunk advisory only. Evidence:
`/tmp/ossie-step-capture160-hint-admission-transport-workspace.log`. No SQL, browser
or native permissions were exercised by this checkpoint. Main remains at072 as
independently verified in the preceding attachment checkpoint.

Next connect protected preparation and explicit Take/Check/Retry/Return, using
current own-extension sender and private authority. A Take command must match the
original prepared intent ID so another popup's Prepare cannot silently retarget it.
Persist an attempted marker before native acquisition: a worker restart with no
saved PNG must offer recovery/clear, never reacquire for that same intent. Persist
PNG before POST, preserve unknown operations, check exact status before Retry,
and retain confirmed Library assets on Cancel. Clear/scope retirement invalidates
the native epoch immediately; late callbacks must neither save nor upload pixels.
Then wire the Portal/extension controls and verify the composed Doop-aligned path.

## Broker lifecycle checkpoint — 2026-10-09

Temporary intent preparation is implemented in2bcd42a; strict action/intent command
parsing infae0b4a; queued storage retirement in949713f; the controller and abortable
shared reservation in7f4ad6d; own-extension dispatch and fixed Return in420c746.
The controller writes an attempted marker before pixels and persists the original
PNG before POST. Check reads exact status before current-target preflight; Retry
checks again and submits only the original UUID and saved bytes. Restart recovery
uses durable local state without requiring the temporary preparation. Private
scope or credential changes withhold replies and preserve original recovery.
Explicit Discard removes local recovery, retaining confirmed Library assets.

Independent review reproduced two cancellation defects and their regressions now
pass: ignored admission reads no longer reserve capture indefinitely, and retired
queued storage mutations cannot begin writes/removal after a held read. The owned
liveness callback guards queue execution, post-read continuation and dispatch;
already dispatched Chrome writes cannot be retracted. Lost acknowledgments still
require a fresh original-state read, never rollback writes or automatic capture.

Root's final focused combined run passed50 tests/351 Bun assertions across seven
files, plus Node assertions inside the actual-worker harness. The worker harness
verifies trusted popup/panel Check, identifier-only Return and explicit Discard
with no temporary preparation, script injection or pixel acquisition. Foreign
senders and extra caller authority fields reject before HTTP; a changed account
during receipt reading withholds the reply and preserves original pending bytes.
An initial scope-change fixture expected403; the transport intentionally returns
an unknown outcome0 when its private authority fence changes. The corrected
assertion passes; the earlier failed expectation is not a passing authorization
status test. HTTP/native/Chrome storage ports are synthetic; no actual native
permission, acquisition, protected storage or installed restart proof is claimed.
Extension typecheck81400 passed after transient store-arity errors in68807 were
resolved by the completed guard API. Final required workspace check11706 passed
all package typechecks and both builds, with the existing Vite chunk-size advisory
only (`/tmp/ossie-step-capture160-broker-portal-workspace.log`).

Later review closed three broker integration gaps in975ff9e: Return now owns its
status, authority reads and tab dispatch under the controller deadline/epoch; a
synchronous transition gate blocks new screenshot commands throughout account
persistence; hosts without a session-storage API can still discard durable local
recovery. An actual session-storage read failure remains an error, not absence.
Return tests cover held initial/final authority reads, retirement and bounded
already-dispatched tab creation. Worker fixtures verify recovery/discard without
the session API and denial during held signout cleanup. Already dispatched tabs
cannot be retracted; no stronger cancellation claim is made. Root's final affected
broker/Portal run passed35/188 across six files, plus worker Node assertions
(`/tmp/ossie-step-capture160-broker-portal-pure-final.log`). These counts overlap
the earlier combined run and must not be summed.

Portal preparation is implemented inb7313f0/372ad57/f6f3eac. Native observational
Step tokens retire relevant screenshot edits away/back, map replacement and
disappearance while retaining unrelated prose/source/order changes. The fixed
cookie GET and owned dialog expose only the separate inert saved-target script;
no pixels or attachment are created there. Workflow and one-shot dialogs share
exclusive ownership that resets across room/scope replacement. The agent inspected
the actual desktop/narrow Portal preparation Doop frames before implementation.
Agent Portal tests passed21/94, overlapping root's affected run; both typechecks
and required11706 pass. Browser-visible mounted acceptance remains pending.

Extension controls, Return-to-031 Portal integration and composed browser
acceptance remain in progress. This checkpoint does not claim the whole one-shot
user flow ships.

## Return and controls checkpoint — 2026-10-09

Strict copied attachment destination validation is implemented in618acd9. The
fixed cookie lookup in671d585 resolves only the authenticated author's original
capture UUID, Project, Document generation and Step. It reuses the saved empty
target and capture-only031 causal guard; the response exposes asset/UUID only.
Read-only lookup cannot create a reference, change the Draft, revive a tombstone
or use another author's receipt. It follows existing room/Project/Draft locks
without introducing an inverted capture-operation advisory lock.

Actual HTTP/PostgreSQL mapping checks77699 pass2/138 with seven filtered tests
(`/tmp/ossie-step-capture160-return-mapping-http.log`). They cover real Bearer
capture followed by cookie mapping/review, a same-Project peer's refusal, stale
generation and target, malformed/duplicate queries, absent/foreign receipts,
authentication and method boundaries, deleted-asset tombstones, and an own target
edit away/back. Reads pin Draft, History, references, Audit, Media, Project,
Publication and Link records unchanged. These overlap earlier attachment cases;
counts are separate commands, not a combined total. The initial sandbox database
connection failed before fixture setup; the authorized isolated run passed.
Independent cleanup confirms the exact owned schema and seven known storage
roots absent, main72/latest072 and zero leases. Migration073 remains isolated.
Evidence: `/tmp/ossie-step-capture160-return-mapping-cleanup.json`.

Extension controls are implemented in6455b4e/d17ef6c. Popup and SidePanel share the
same explicit Prepare, Take, Check-before-Retry, Return and Discard controls.
Failed Take/Retry reads safe state only; reopened pending recovery cannot acquire
again or enable Retry without Check. Connection expiry and scope changes mask
stale replies. Workflow and screenshot controls combine ownership rather than
overwriting each other's busy/recovery flags. Visible scope uses authoritative
instance/Organization/Project labels and does not invent Document or Step titles.
The owner inspected all matching Take/confirmed/unknown/unavailable Doop pairs.
Focused extension typecheck80190 passed; pure client and route checks pass13/69
in a separate overlapping command. Browser composition is still pending here.

Portal Return reads and ownership are implemented in0e74228; original empty-Step
review wiring in32390e9. Exact identifier-only Return parsing enters the original
Document editor. Bounded cookie lookup gates every await on the original actor,
room and native Step identity. Late denied replies cannot retire a replacement
owner. Return waits for existing unresolved031 recovery, then opens capture-bound
031 comparison with the stored asset/UUID and no Library fallback. After opening,
031 owns exact submitted-operation recovery; Return does not recheck a now-changed
target first. Alt/purpose and Attach remain explicit; Cancel retains the asset.
Independent source review found no consequential blocker. Focused client/controller
tests pass25/122 across three files, including the existing attachment controller
(`/tmp/ossie-step-capture160-return-client-final.log`).

The owner inspected additive Return failure frames6AAPKb5tsr/Jkyuqw97OO and the
existing031 comparison pair. They are indexed in the design references; Retry
checks the original capture/Step and Close exits without choosing other media.
Required `bun run check`20012 passed all package typechecks and both builds with
the existing Vite chunk-size advisory only
(`/tmp/ossie-step-capture160-return-workspace.log`). Composed actual App/Popup/
HTTP/collaboration/SQL acceptance is the next verification; synthetic native ports
will not be described as installed Chrome permission or restart proof.

## Composed local acceptance — 2026-10-09

The opt-in `apps/portal/server/step-screenshot-capture-mounted.test.ts` runs the
actual built App and Popup, production one-shot controller/storage/native adapters,
real independent Bearer and cookie HTTP, collaboration and isolated PostgreSQL.
Only Chrome acquisition/identity/storage ports and tab creation are controlled.
The page hint comes from the actual prepared Portal DOM; ports do not supply
server success. Final80419 passes1/143
(`/tmp/ossie-step-capture160-mounted.log`). Exact proof and thirteen screenshots:
`/tmp/ossie-step-screenshot160-evidence-cDIVUc/proof.json`.

Actual preparation checks the original saved empty Step. One explicit pixel call
and one actual mediaPOST201 occur. A deliberately lost acknowledgment after that
real commit leaves the exact UUID and PNG pending; Popup reopening cannot acquire
again or Retry before Check. Explicit Check200 confirms the same receipt and
removes local pixels. Return opens that exact original Step's capture-bound031
comparison. Cancel preserves the empty Draft and confirmed asset; returning again,
editing alt/purpose and explicitly Attach saves the original capture reference.
Actor Undo/Redo passes with the same native Step/title/alt/annotations/body objects.
The original source, prose, order, original/thumbnail bytes, old History/Audit,
Publication and Link records remain intact. No Capture Session/action or new Step
is created. Three intentional attachment/Undo/Redo revisions and Audit Events,
two inverse receipts and retained media references are accounted.

The composed RED exposed a real self-retirement defect: generic
`prepareAnnotations()` refresh temporarily drops confirmed source readiness and
invalidates the very Return that requested it.67fbdcb fixes only capture-bound
opening, whose fresh fixed mapping already checks original receipt/session/room
and causal target. The native scope/identity/no-unconfirmed guards remain in place;
ordinary Library/annotation openings still prepare normally. Independent source
review agrees. RED evidence is
`/tmp/ossie-step-capture160-mounted-self-retirement-red.log`; the unchanged composed
regression passes after the fix. Affected pure25/122 and required61435 pass.

Earlier fixture failures are retained separately: seed removal needed a real
loaded observer room; a wait returned a DOM node instead of a boolean; Return
needed its actual asynchronous callback; focus sampled an unfinished responsive
animation; and an option text wait matched the already-selected trigger. The
corrections preserve actual room/URL/UI behavior and all strict assertions. None
of those setup failures is claimed as a passing check or a product defect. Final
fixture typecheck84700 passed. Diagnostic focus records prove complete44px
controls, hit visibility, loaded fonts and no horizontal overflow at Portal
1280/390 and Popup380/320, after finite animations finish.

Root visually reviewed actual prepared/unknown/confirmed controls and attachment
comparison/Attach/editor captures against inspected160 and031 Doop references.
Purple shared controls, original octopus, explicit recovery and alt/purpose/Attach
follow their direction. Focus captures intentionally scroll to reachable actions;
they do not show the full comparison heading simultaneously. This is bounded
responsive/focus evidence, not all-theme, native200% zoom, real touch or complete
accessibility acceptance.

Named browser `ossie-step-screenshot160-3b24d207`, server, observer and collaboration
are closed. Schema `ossie_step_screenshot160_mounted_100fc72e455a464c97a3746e43386e93`
is dropped; exact mediaVfXNc4/harnessykPhkM and all twenty known retry paths are
absent. Read-only cleanup confirms main72/latest072, zero leases and no owned
prefix schemas (`/tmp/ossie-step-capture160-mounted-cleanup.json`). Migration073
remains isolated. Installed native grants/protected Chrome storage/worker restart,
broader theme/device/accessibility and release acceptance remain unverified.
Commits are local; no push/deployment is claimed. The whole goal stays active.

Final coordinated required `bun run check`14849 passes with all production and
acceptance sources frozen: all four package typechecks and both builds complete,
with the existing chunk-size advisory only
(`/tmp/ossie-step-capture160-final-check.log`). No new native rerun is needed after
this check; no source changed. Acceptance test checkpoint is e5ffb10.
