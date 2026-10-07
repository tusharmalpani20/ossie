# Content metadata — slice108

Purpose: complete authored Document locale, tags, cover/icon and Demo cover while
preserving existing title/summary, same-Project protected media, actor history and
immutable Publications. Admins, Owners and Project Members retain ordinary edit
access; Publish/whole-Draft Restore permissions stay unchanged.

First focused checkpoint: strict saved Document locale/tag grammar and native
round-trip/copy boundaries. Existing defaults remain locale en/tags empty. Locale
is a canonical BCP47 language tag validated by the runtime Intl parser (maximum
80 ASCII characters); this describes content language, not automatic translation.
Tags are ordered literal strings, at most20 tags/80 UTF-16 units each, nonempty,
without surrounding whitespace, controls or malformed Unicode, and without exact
duplicates. Unicode and punctuation remain literal; no case folding or HTML.
These are bounded input constraints, not new privacy or permission rules.

Do not admit live metadata updates merely by broadening saved decoding. Existing
collaboration supported-structure comparison must still refuse locale/tag writes
until owned native causality, stale proposal review and actor Undo are integrated.
No database mutation, migration, fixture restart or SQL acceptance in this
checkpoint. Existing default saved bytes and duplication remain compatible.

Subsequent implementation must integrate reviewed metadata Save with exact source
values, peer-safe native admission, truthful Audit summaries and shared actor100
history; expose locale/tags plus same-Project cover/icon selection using existing
shared controls. Cover media must participate in Draft, retained history,
duplication, Restore, Publication and export reference protection before enabling
selection. Inspect actual matching Doop editor/inspector desktop/narrow and state
frames before UI work; record any missing metadata-specific reference rather than
claim an unrelated frame covers it. No UI change in the first contract checkpoint.

Verify meaningful failing-first saved-native tests: supported non-English locale
and Unicode tags, boundary/malformed inputs, preserved literal tags and independent
copy, and continued refusal of raw live writes. Run affected Draft/copy/publication
and collaboration checks plus required bun run check. Follow with actual desktop/
narrow editor validation, keyboard/focus, peer-stale/recovery/Undo and publication/
export proof when those paths are implemented. The full feature is not complete
from a decoding checkpoint. Keep unrelated work and existing restrictions intact;
small local commits, no push while restricted.

## First contract checkpoint

Saved-native decoding now accepts canonical content-language tags and bounded
literal ordered tags; defaults/schema version/field order remain unchanged. Actual
native encoded round trips and independent whole-Document copies pass. Local
malformed-Unicode validation is separate from wire decoding: Yjs UTF8 encoding
replaces lone surrogates, so wire bytes cannot establish their original spelling.

Changed locale/tag values remain unsupported raw structure. A meaningful failing
native test also exposed canonical-equal ownership changes. The existing raw record
boundary now freezes root locale/tag winning Items, tag container identity and
normalized live/deleted list runs. It rejects locale away/back, temporary tag
insert/delete and equal container replacement, while existing labels/body/clone
checks pass. This is not reviewed metadata Save admission or database persistence
acceptance. No UI/browser/SQL resources were started.

Initial new contracts failed0/3 for unsupported metadata; ownership regression
failed1/2 before its guard. Final isolated checks pass42tests/380assertions in
/tmp/ossie-metadata108-final-focused.log. An earlier broader command inadvertently
included the database-backed collaboration.test.ts: setup failed before database
access because DATABASE_URL was absent. It was not retried with environment or
application writes. Relevant isolated checks remain separate from that failure.

Required final bun run check exits0 in
/tmp/ossie-metadata108-final-workspace.log. Independent read-only review found no
material grammar/copy/ownership-fence issue. Existing large-bundle build warnings
remain. Full metadata authoring and its release acceptance are still required;
this checkpoint changes no browser-visible editor controls.

## Atomic local editing and inverse preflight

The shared metadata validator now also copies strict plain proposals. The local
expected-source setter rejects stale values, malformed proposals and Demo targets
without mutation; canonical-equal no-op changes emit no update. Locale and tags
change in one transaction. Existing tags container and unchanged prefix/suffix
Items survive. A gc:false scratch using the caller's client identity checks full
encoded/canonical bounds, including retained tombstones, before any live change.
The actor wrapper isolates one Save from adjacent history groups.

Production native-history preflight is exercised against real two-document Yjs
peer updates. Valid peer locale/tag work survives own Undo/Redo. Restoring an own
deleted tag alongside a peer's identical tag, or restoring20 old tags beside a peer
addition, is refused without changing live bytes or consuming history. The shared
ActorDraftUndo manager itself still requires its caller's existing inverse
preflight; no safe direct-Undo claim is made. This source-value guard is not a
native ownership/room-generation review: the future mounted action must also
check those identities, readiness and unsynced operations.

Meaningful editing RED:1pass/3fail on unsupported editing, then GREEN. Final
focused shared editing/metadata/Step-source/history and server-gate checks pass
26tests/177assertions in /tmp/ossie-metadata108-edit-focused.log. Required
bun run check exits0 in /tmp/ossie-metadata108-edit-workspace.log; existing bundle
warnings remain. No live room, database, browser or UI was started/changed here.
Live metadata admission remains closed. Reviewed Save integration, native
ownership/peer round-trip guards, audit, UI, cover/icon/media and publication/
export language presentation remain required.

## Live source admission and reviewed Apply

The temporary blanket metadata freeze is now deliberately replaced by ordinary
native editing admission, consistent with existing title/summary and Step-source
coediting. Canonical comparison allows locale/string tag values while retaining
cover/icon/Section/block/media structure. Raw native comparison keeps the original
tags container. Authoritative scratch decoding rejects invalid merged duplicate
or21tag state before persistence. Locale/tag edit-away/back is a supported native
effect; it is no longer claimed to be refused at raw admission. Client review,
rather than a value-only comparison, detects those changes before Apply.

The action is mounted on the existing collaboration hook. Reviews copy Content,
generation, literal values, locale winning Item, tags field/container and normalized
live/deleted list runs. Apply compares that scope synchronously, requiring the
current ready authorized room, no unsynced updates/common pending/unknown action or
busy history, and dispatches through the isolated actor command plus existing
provider flush. Unrelated peer title edits do not stale metadata review. Actual
native Undo/Redo admission retains the list container; existing inverse preflight
continues to refuse duplicate/limit collisions. No separate semantic metadata
receipt or SQL watermark is added; existing structural causal barriers remain.

Existing atomic state/projection/history/Audit persistence now receives additive
documentLocale/documentTags booleans only for changed literal values. Legacy
unchanged summaries omit those keys; no locale/tag labels enter general summaries.
Canonical-equal native effects keep the existing generic Draft-edited summary.
Doop history populated desktop QTmmI37M0y and narrow vYM0kpx3Gk were actually
screenshot inspected; these are history anatomy references, not a new metadata
form or runtime browser acceptance.

Meaningful admission RED1pass/2fail precedes the new admission. Final focused
native admission/record guards/history/source/local editing and reviewed action
checks pass66tests/344assertions in /tmp/ossie-metadata108-live-focused.log.
Their real Yjs inverse/merge checks and provider-interface action checks are not
SQL, socket or HTTP persistence proof. No application/SQL/browser fixture was
started. Metadata form, native runtime acceptance, cover/icon/media and language
presentation in readers/exports still remain.

After the requested pause, the former process handle and /tmp logs were absent.
Fresh isolated checks on7October pass66tests/344assertions in
/tmp/ossie-metadata108-resume-focused.log, and required bun run check exits0 in
/tmp/ossie-metadata108-resume-workspace.log. No old fixture or SQL acceptance was
restarted. Independent read-only review found no material source gate/history/
identity issue; browser-visible metadata authoring is still pending.

## Packaged HTML language checkpoint

Packaged HTML now declares the saved Document locale in its escaped root lang
attribute rather than always en. Author text remains literal escaped content;
this does not translate content. The regression failed before the change and the
fresh HTML archive suite passes9tests/53assertions in
/tmp/ossie-metadata108-html-current.log. Required bun run check exits0 in
/tmp/ossie-metadata108-current-workspace.log (existing bundle warnings remain).
Reader/PDF/Markdown language presentation and cover/icon remain separate work.

## Mounted metadata proposals and client-only browser acceptance

The Document editor now mounts shared Language/Tags controls above its outline.
Typing stays local; explicit Apply validates canonical language and literal tag
lines. Blank/trailing lines and duplicate tags remain visible invalid proposals.
Proposals survive outline changes, disable navigation/Publish/history/lifecycle
and structural actions, and cannot be reported as saved. Existing explicit leave
and discard paths clear them. Peer metadata changes show current values separately
and require explicit review before Apply. A changed generation disables the old
proposal; another Content clears it. Null authorized context masks saved/proposed
values. Existing native facade readiness/pending/history gates still apply.

Actual Doop screenshot inspection covered populated desktop HGF9FFFsKF and narrow
7U4aSl2lFF, empty 5uM2q_lH5L/bm8FgbAFrB, failed save acToprI-fy/VBzrUZgPYU,
and invalid control atlas e3GY5vueEQ/MUEFjDlK-F. No dedicated metadata frame is
present; the form uses the shared control, theme, invalid and narrow anatomy.
The multi-field summary was added after browser verification exposed its absence.
It links to both invalid fields, supports keyboard Enter and preserves submit's
first-invalid focus without changing URL/history.

Fresh bounded client-only fixture /tmp/ossie-metadata108-oct7 used the actual
component, hook, reviewed facade and actor command against in-memory Yjs. It had
no application routes, authentication, database, socket or proxy, and rejected
application fetches. Owned GET-only listener43320 and named browser
ossie-metadata108-oct7 were closed normally after checks; no old cohort restarted.
Normal browser input showed zero native updates/flushes on typing. A peer change
preserved proposals and disabled Apply; explicit review then Apply produced one
metadata transaction/one provider flush and preserved literal Unicode/punctuation.
Invalid two-field input produced no native updates/flushes, retained raw input and
focused Language. The summary Tags link focused Tags by keyboard with no hash
change. Outline-switch and navigation guards were modeled fixture controls, not
proof of the full DraftEditor navigation path. Disconnect preserved proposals and
disabled Apply; retired room removed private form values; another Content removed
the proposal; generation change disabled old input/Apply.

Screenshots summary-desktop.png (1280x800 viewport) and summary-narrow.png
(390x844 viewport) were actually inspected under the fixture directory. Narrow
DOM overflow was false. Read-only axe checks report zero violations/incomplete at
both widths (a11y-desktop.json/a11y-narrow.json). Required bun run check exits0 in
/tmp/ossie-metadata108-ui-workspace.log; existing bundle warnings remain.
Source review covered mounted guards and readiness. These component and in-memory
checks are not authoritative socket/SQL, full-editor inverse/Skip, immutable
Publication, all themes/zoom/touch or release acceptance. Cover/icon/Demo cover and
other reader/export language presentation remain outstanding.

## Cover/icon format decision — 7 October

The specification names cover/icon without specifying their representations. The
user delegated this choice after being offered image cover plus emoji icon versus
images for both. Use an existing same-Project Media Library image as the optional
Document or Demo cover and an optional emoji as the Document icon. The icon has no
media reference. This is an agreed format target, not shipped cover/icon behavior.
No selection is enabled until retained Draft/history, independent copy, immutable
Publication, Restore, delivery and export protection all include the cover.
Existing image formats/immutable originals apply; presentation is a fitted full
image, with no new cover crop/redaction editor. Image accessibility must be explicit,
as for other authored images. These presentation details will be documented and
verified during integration rather than inferred from the current null-only model.

## Export language semantics

Non-English HTML retains the saved root language and explicitly marks generated
English source/Contents/callout/source-link/annotation labels. Literal annotation
labels and Contents titles retain the selected authored language. PDF consumes
that HTML and marks its generated animation note English; browser locale remains
deterministic en-US for interface formatting. Actual sandboxed Chromium output
now proves /Lang (hi-IN) in the native tagged PDF catalog. The isolated PDF suite
passes14tests/76assertions in /tmp/ossie-metadata108-language-pdf-native.log.
An initial restricted-process attempt failed sandboxed Chromium startup (3pass/
11fail); rerun with process permissions passes, without database/application work.

Markdown records the selected language in README.txt, retaining identical guide.md
and media bytes across language-only changes. CommonMark has no portable automatic
language declaration; external Markdown readers control language presentation.
HTML/Markdown meaningful new regressions first failed2tests, then pass28tests/
147assertions in /tmp/ossie-metadata108-language-export-green.log. Required check
exits0 in /tmp/ossie-metadata108-language-workspace.log, with existing bundle
warnings. This export checkpoint does not implement cover/icon or reader language.

## Reader language checkpoint

The shared reader now marks authored title, summary, Section/block headings, rich
body, mixed Contents/Previous/Next names, alt descriptions and annotation labels
with the selected saved locale. English interface labels remain en; Contents and
screenshot zoom portals explicitly establish both boundaries. Optional language
props leave other shared body/image callers' inheritance unchanged. Static native
React rendering checks cover all three reader contexts; focused18tests/
103assertions pass in /tmp/ossie-metadata108-reader-language-focused.log.

Actual Doop populated2OCpXeiz13/1iBO46gPnG, zoomg9CmuhjSMm/1aMBAI9-0P and
failureNPzYFxv3nV/n4WfbI3f6l screenshots were inspected. No dedicated language
frame exists. Fresh GET-only client fixture /tmp/ossie-reader-language108-oct7 used
actual reader/media components with a synthetic local SVG and no application
routes, database, auth, analytics transport or socket. Normal input verified
Contents, zoom and Escape, source failure/description, and image-source recovery.
Read-only DOM evidence confirms English portal/interface with hi-IN authored text,
image alt and annotation spans. Desktop1280x800 and narrow390x844 renders were
actually inspected (reader-desktop, zoom-desktop, contents-narrow, zoom-narrow,
failure-narrow PNGs). DOM horizontal overflow was false.

Scoped axe desktop reader23passes and narrow failed-reader19passes have zero
violations/incomplete. Narrow zoom26passes has zero violations and one incomplete
contrast check on DialogDescription (background overlap undetermined); its visible
render was inspected, without claiming that automated check complete. Required
bun run check exits0 in /tmp/ossie-metadata108-reader-workspace.log; existing bundle
warnings remain. Owned browser ossie-reader-language108-oct7 and listener43321
were closed normally. This is composed local semantic/render proof, not actual
public Link/HTTP/SQL or all theme/zoom/touch acceptance. Cover/icon remains separate.

## Cover model and protection prerequisite

Optional Document/Demo covers now decode as strict copied plain image references
{assetId, altText, decorative?:true}; IDs remain ULIDs and accessible nondecorative
images require a nonblank literal description (maximum1000 UTF-16 units, no NUL or
malformed Unicode). Extra/inherited/accessor/symbol/native-container fields are
rejected. Null defaults, schema version and canonical null payloads remain
unchanged. Native duplication preserves cover payload independently.

Covers enter retainedDraftAssets (Draft/history), duplicateMedia (verified-original
copy/create claims) and both publication-readiness asset sets. Document Restore
collects cover-only/reused originals with a named Document cover location; Demo
Restore also counts and names Demo cover. Existing retained-claim/hash/full-image
verification is reused. Both Publish reviewMedia paths require the cover's exact
same-Project Draft claim and verified immutable original before proceeding, with
an existing generic422 failure while selection remains unavailable.

Canonical comparison still refuses changed covers. Native raw comparison now
also freezes cover winning Item identity for both kinds, including null/equal
rewrite and away/back. Locale/tag admission remains supported and existing tests
pass. This is deliberately a prerequisite: no cover setter/selection controls,
emoji icon, reader/publication-response parser, rendered cover/export or named
Publish cover issue/repair UI is enabled here. Those paths must be integrated
before allowing an author to select a cover. No migration is needed for existing
Draft/history/publication media reference kinds.

Meaningful model decoding, asset-collector and canonical-equal native-ownership
regressions failed before the corresponding changes. Root fresh8-file focused
suite passes45tests/358assertions in /tmp/ossie-cover108-root-focused.log; required
bun run check exits0 in /tmp/ossie-cover108-root-workspace.log with existing bundle
warnings. Source review checked mandatory claim/original verification and root
reviewed changes. The Demo missing-claim test uses a modeled absent SQL row and
proves the blocker/count only; actual SQL cross-Project/missing original Publish,
atomic claims, Replace/Clear/Undo/peer preservation and end-to-end release
acceptance remain unexecuted. No application/runtime/browser/SQL/migration was
started for this cover prerequisite. All commits remain local; no push claimed.

## Publication response metadata integration

A fresh review found that the canonical public/selected-copy Document parser still
required en/empty tags. Its regression rejected a newly valid saved hi-IN Document
before rendering. Both Document locale/tags and Document/Demo covers now use shared
strict validators without relaxing block IDs, body/Overlay shape, readiness, byte
bounds or the unsupported null-only icon. Returned payloads remain independent
copies and mounted immutable readers still reject changed metadata or cover IDs.

Root public/neutral response suite passes27tests/188assertions in
/tmp/ossie-cover108-response-root.log after meaningful pre-fix valid-response
failures. Required bun run check exits0 in
/tmp/ossie-cover108-delivery-workspace.log (existing bundle warnings remain).
No database, HTTP fixture or browser was started for this response checkpoint;
actual delivery/rendering, Cover authoring and emoji icons remain separate work.

## Saved cover export checkpoint

HTML and Markdown exports include the selected cover original, deduplicate a cover
also used by a Step/GIF, preserve literal alternative text (empty when decorative),
and reject missing/extraneous media. HTML fits the complete image without cropping.
PDF's existing Include cover option now governs the image as well as the title
cover page; original verification/input limits remain mandatory even when omitted.

Meaningful missing-cover regressions failed before implementation. Focused HTML
and Markdown checks pass30tests/158assertions in /tmp/ossie-cover108-export-green.log.
Actual native PDF checks pass15tests/81assertions in
/tmp/ossie-cover108-export-pdf.log, including pdfimages evidence that the distinct
120x60 cover appears only when included while the100x50 Step remains in both.
Required bun run check passes in /tmp/ossie-cover108-display-workspace.log.
Actual generated HTML package was served by a finite GET-only local fixture43322;
root inspected desktop1280x800 and narrow390x844 screenshots, loaded cover/Step
originals, hi-IN root language, literal alt and no narrow horizontal overflow.
Desktop axe reports30passes, zero violations/incomplete. Evidence is in
/tmp/ossie-cover108-display-oct7/export-{desktop,narrow}.png and export-a11y.json.
This verifies composed synthetic output, not authenticated export HTTP/SQL access.
The owned browser and listener were closed normally; this fixture is terminal.

## Shared saved-cover display checkpoint

Document readers and Demo playback now mount one shared fitted original-image
component using the caller's scoped route. Loading/failure/keyboard Retry retains
the saved alternative text; decorative covers use empty alt. Source/scope changes
retire the prior local image/failure state. Document alt uses its saved language;
English status/control text declares English. Null cover renders no media request.
The cover adds no reading item, Demo Screen, readiness prerequisite or Finish action.

Root focused display checks pass18tests/128assertions across3files in
/tmp/ossie-cover108-display-focused.log; required bun run check exits0 in
/tmp/ossie-cover108-display-workspace.log (existing bundle warning remains).
Root inspected actual Document desktop and narrow failure/Retry in finite fixture43322.
The first fixture deliberately disabled application fetch and used a generic media
base, so it could not confirm Demo Screen readiness. It was closed, not extended.
Separate finite GET-only synthetic fixture43323 used exact reduced public metadata
and only two owned originals, no auth/database/application writes. Its actual
Demo Screen remains ready and Finish enabled through cover failure, keyboard Retry,
Clear-equivalent null source and restored source; completion stayed0. Root inspected
styled desktop1280x800/narrow390x844 loaded/failure screenshots; no overflow.
Initial fixture omitted production Demo styles, producing oversized Guide SVGs;
including the existing shell styles corrected the fixture before visual acceptance.
Final screenshots: /tmp/ossie-cover109-demo-readiness/{desktop-styled,narrow-styled,
failure-narrow-styled}.png. Scoped cover failure axe reports9passes, zero
violations/incomplete; this narrow component scan is not whole-app acceptance.
Both owned browser/listener cohorts closed normally and are terminal.

Agent inspected12 actual Doop reader/editor populated/empty/failure desktop/narrow
frames. Existing reader/image/error anatomy was followed; no dedicated cover frame
exists, so this addition has a reference gap. Actual protected HTTP/auth/SQL,
authoring Replace/Clear/Undo/peer preservation and all themes/zoom/touch remain.

## Cover publication count prerequisite

A further source review found recovery validators and historical SQL CHECK bounds
assumed every original belonged to a block/Screen. A distinct cover adds one.
Document/Demo operation validators now allow at most that one additional original,
retaining required positive counts, step bounds, exact attribution/source/UUID and
all metadata shape checks. Two new valid-cover regressions failed before the fix;
the old impossible-count cases now exceed the correct new bound. Focused operation
and metadata response suite passes15tests/100assertions in
/tmp/ossie-cover108-count-green.log. Additive migration067 updates only the two
CHECK bounds; existing rows, snapshots and claims are untouched. It is prepared
source only, not applied or database-tested. Actual distinct-cover Publish remains
blocked by the unapplied prerequisite, and Cover authoring is still frozen.
Required bun run check exits0 in /tmp/ossie-cover108-count-workspace.log with the
existing bundle warning. Agent independently confirmed the same count bounds and
identified a separate duplicate-review count prerequisite. Named cover issue and
working cover repair control remain separate, unimplemented paths.

## Cover duplicate-review count prerequisite

Both-kind duplicate review now permits one extra distinct original for the cover,
including empty content with a cover. Media alone may reach201; visible block,
Screen, parent and mixed Overlay bounds stay200. Exact shape/source/receipt and
original verification/authorization stay unchanged. A new realistic valid-cover
review failed before this fix; focused suite passes8tests/125assertions in
/tmp/ossie-cover108-copy-count-green.log. This is response-contract proof, not
actual SQL duplication or authoring acceptance. Named cover issues/repair, guarded
cover selection/Undo and emoji icon remain pending.
Required bun run check exits0 in /tmp/ossie-cover108-copy-count-workspace.log after
correcting a new test fixture's widened TypeScript kind literal. Existing bundle
warnings remain. No database or runtime was started for this count checkpoint.

## Next integration: named cover Publish review

Authorized reviews should return a media-unavailable issue at field cover for an
unclaimed/unverified saved original, rather than abort the entire review with a
cover-specific422. Existing authority/session/source fences remain before and
after review; unexpected infrastructure errors still fail the request. Reused
cover/Step/Screen originals share one verification cache and report each named
location. Client accepts only the exact saved cover asset, strict keys and one
cover issue; blocked Publish remains unchanged. UI must not offer a cover repair
control until guarded cover selection exists. No database migration or live SQL
will run for this bounded response integration. Tests use real entry/controller
logic with explicitly modeled missing media rows; they are not SQL acceptance.

## Named cover review contract checkpoint

Both authorized server reviews now accumulate a cover media-unavailable issue at
{field:cover} for missing exact Draft claims or expected verified-original ApiErrors.
They cache the failed original so a reused Step/Screen reports its own image issue
without rereading it. Unexpected infrastructure errors propagate. Authorization
and final session fences, immutable Publish proposals and nonempty-issue rejection
are unchanged. Both controllers require exact issue/location keys, exact saved
cover asset and one cover issue; wrong scope/count/digest, malformed cover, widened
keys and duplicate issues cannot confirm a review. Document now validates cover
grammar at this boundary too. Existing Demo crop completeness remains mandatory.

Root missing-cover entry tests failed at the expected whole-review422 before the
change. Agent reproduced4client acceptance failures against original controllers.
Fresh root combined5file suite passes56tests/633assertions in
/tmp/ossie-cover108-review-root-focused.log. Required bun run check exits0 in
/tmp/ossie-cover108-review-workspace.log with existing bundle warnings. Server
entry tests model absent claim/asset rows through the real review function and
check exact scoped query parameters, cached reuse, access rejection before media
reads and infrastructure propagation; they do not prove SQL isolation or commit.
No database/migration/application write was performed.

Dialogs identify Document cover and Demo cover rather than a block/Screen/title.
The ordinary Back to editor remains reachable. No cover Fix button is shown until
the guarded setter/repair target exists; this is an integration prerequisite, not
completed cover authoring. Root inspected actual Doop jU8bQm7Jq8/Ox6ykoKkzA and
jgR2wEgIuU/gigdG3XG1l desktop/narrow media failure references; no dedicated cover
repair frame exists. Finite client-only GET fixture43324 rendered both real dialogs
at1280x800/390x844, with named cover issue, no Publish action, no false Fix action,
no settled overflow and Escape restoring Open review focus. Initial viewport/
dialog-transition screenshots looked clipped; settled DOM and replacement screenshots
prove correct bounds, so no product CSS change was needed. Both scoped narrow axe
scans report22passes/zero violations/one incomplete contrast category; automated
contrast acceptance is not claimed. Evidence under
/tmp/ossie-cover108-publish-dialog-oct7/{document,demo}-{desktop,narrow-settled}.png
and {document,demo}-a11y.json. The owned browser/listener closed normally; cohort
is terminal. Actual SQL/publication POST and full-editor repair remain unverified.

## Cover authoring save/history integration plan

Implement Document/Demo cover edits as isolated native metadata transactions,
like reviewed locale/tags, rather than adding a second operation-receipt family
for one scalar field. Expected saved cover, Content/kind/generation and winning
native Item fence proposals; explicit Apply/Clear is one actor group. Scratch
preflight preserves aggregate limits before local mutation. Existing actor Undo
must preserve unrelated peer labels and refuse conflicting cover ownership.

Server admission will permit strict cover references only after adding full
same-Project original verification inside the existing authorized room transaction,
before any state/history/Audit/media write. Storage is passed explicitly from the
owned collaboration service; absent storage cannot authorize a non-null cover
change. Null Clear needs no image read. Saved history keeps previous cover originals
protected; current cover enters existing Draft/history claims. The Audit summary
records only cover change, not alt text/asset IDs. Published content stays immutable.

Use one shared Project Library chooser and alt/decorative/local proposal form in
both Draft inspectors, with peer/generation review, disconnected/pending locking,
invalid focus, explicit discard and existing navigation/history/Publish guards.
Cover repair review links focus this control after it mounts. Use existing shared
UI controls; no crop/editor is added. Actual SQL/browser co-edit acceptance remains
separate from modeled row/native and client-only tests, within the standing runtime
permission boundary. Do not apply migration067 or run previously denied cohorts.

## Native cover save/history checkpoint

Shared reviewed Apply/Clear now uses one isolated actor Undo group, strict copied
cover values and scratch retained-byte preflight. The client facade fences Content,
kind, generation, room identity and the winning native Item, and refuses unresolved,
unready, denied or unsynced rooms. Different, equal and away/back peer cover writes
stale the proposal; real native inverse preflight preserves unrelated peer text and
refuses cover supersession without consuming history. No-op writes emit no flush.

Native server admission now permits this metadata field. Inside the existing
session/tenant/Project/Content transaction it verifies the selected same-Project
original's retained byte size, SHA and complete decoded oriented dimensions before
reference/state/history/Audit persistence. Clear null requires no original read.
Absent storage or unavailable originals cannot authorize a changed non-null cover.
Audit history names a cover edit without storing asset IDs or descriptions in the
summary; existing saved history protects prior originals.

Focused root suite43tests/333assertions passes in
/tmp/ossie-cover108-native-root-final.log. Owned temporary original tests exercise
hash, dimensions and truncated-byte rejection and a valid original larger than the
current upload cap, stopping at retained-reference validation; these are modeled
row/native and real file/decode checks, not PostgreSQL transaction acceptance.
Required bun run check exits0 in /tmp/ossie-cover108-native-workspace-final.log.
An earlier check ran while the UI agent's hook file was unfinished and failed its
missing import; the final check passes. No application SQL, migration, authenticated
runtime or push was attempted. Cover chooser and mounted browser acceptance remain
a separate checkpoint; emoji icon remains unimplemented.

## Shared cover authoring and repair controls

Both editors now mount the same Library chooser and explicit local Apply/Clear
form in Draft details. Parent-global proposals survive outline selection; a dirty
banner returns to cover review or discards. Actor/Project/Content/room changes mask
retired private fields, original-loading callbacks are scope-fenced, and access
loss hides the control. Literal descriptions are retained; informative covers need
nonblank alt text and decorative covers use empty image alt without discarding the
stored description. Applying requires the candidate original to load; Retry retains
the proposal. Clear null needs no old original. Typing/selection sends no mutation.

Mounted navigation/unload, history, Undo/Redo, ordering, lifecycle, duplicate,
Publish and Demo preview eligibility include cover proposals. Both Publish issue
repair actions select Draft details and focus the stable chooser trigger after
mount, rechecking Content/generation. No crop, upload control, emoji icon or new
primitive was introduced; shared metadata/replacement CSS and controls are reused.

Actual Doop populated/empty/failure/invalid-field frames were inspected by the UI
agent (Document HGF9FFFsKF/7U4aSl2lFF,5uM2q_lH5L/bm8FgbAFrB,
acToprI-fy/VBzrUZgPYU; Demo w-6mmqzx3Q/RCUXPbjq_w,
J2uVMzYGvy/6yfE-vtokJ,I996E9IQYN/gigdG3XG1l; atlas
 e3GY5vueEQ/MUEFjDlK-F). Root freshly viewed HGF9FFFsKF and RCUXPbjq_w.
Repair agent inspected blockers vW1aFWnhJK/ASPsfUcdoB and return frames
F3L2K4Qdia/TR_20p30PM. There is no dedicated cover chooser frame; existing
inspector/field/validation anatomy governs this adaptation.

Focused client suite60tests/581assertions passes in
/tmp/ossie-cover110-ui-focused-final.log. Owned finite GET fixture43325 exercised
real shared native command/facade, local hook, controls and publication flows with
synthetic authority responses, never authentication/database/application writes.
Root inspected desktop1280x800 and narrow390x844 renders, invalid focus/error
association, literal description/one actor group, peer review gating, decorative
empty alt with retained text, failed original/Retry, Clear and Undo, and both Fix
chooser focus with zero horizontal overflow. A native broken-image icon was
removed from failure presentation and the corrected render rechecked. Scoped
Document, Demo and corrected failure axe scans each report23passes/zero violations/
zero incomplete categories. Evidence is /tmp/ossie-cover110-authoring/ (desktop,
narrow and demo-failure-narrow-final PNGs and three a11y JSONs). Browser and listener
closed normally; this cohort is terminal. These checks do not establish full mounted
editor/live room, SQL save, all themes/zoom/touch or release acceptance. Final
required workspace check is recorded separately after final parent guards.

Final parent review also caught that constructing the cover facade on every React
render reset its room token sequence. The collaboration hook now retains one
facade for its mounted lifetime, so an identical-byte replacement room still
retires the prior review as the focused facade tests require. Document cover
controls are restricted to Draft details, matching the outline/inspector anatomy;
its parent-global proposal banner remains reachable from another selected block.

Final required bun run check exits0 in
/tmp/ossie-cover110-ui-workspace-final-mounted.log after the final inspector guards
and persistent facade fix (existing bundle-size warnings remain). All changes are
local commits; no push or application database mutation is claimed.

## Document emoji icon integration plan

The user-approved optional emoji is authored Document metadata, separate from
product/action icons and the octopus brand. Preserve the literal null/string field
through saved-native decoding, independent duplication, retained History/Restore,
immutable Publication responses, readers and HTML/Markdown/PDF exports before
admitting live selection. Demo has no icon field. No media claim/count or migration
is needed. Default null remains compatible with existing drafts.

Use a pinned Unicode17.0 fully-qualified emoji sequence membership set, generated
from the official emoji-test data with provenance/hash and its Unicode LicenseV3.
This keeps accepted literals consistent between Bun and browsers; engine RGI regex
membership depends on engine Unicode version and v-flag support. Null or one exact
listed sequence, at most64 UTF-16 units, is accepted without normalization/trim;
prose, multiple emoji, bare digits and malformed sequences fail. Font glyph support
is separate from validation and must be checked on visible/export paths.

Implement reviewed expected-value native command and isolated actor group with
scratch retained-byte preflight; capture Content/generation/room/native winning
Item in a persistent facade. Peer equal/away-back writes stale proposals. Shared
local input/Apply/Clear/discard and invalid focus follow metadata controls in Draft
details; all proposal/navigation/History/Publish guards apply. Readers/title export
show the icon as a decorative visual beside the real title. Publication fixes do
not need new icon readiness issues. During the saved-contract prerequisite, keep
canonical changes unsupported and freeze icon winning identity, including equal
writes, until native Save/Undo/admission are integrated.

Meaningful tests cover emoji sequence families and invalid literals, saved/native
round trips and independent copies, strict matched Publication responses, frozen
raw admission, peer ownership, no-op/grouping/retained-byte and native inverse
behavior. Run focused checks and bun run check; inspect actual Doop title/inspector
populated/empty/narrow/failure anatomy before UI and actual owned browser/PDF
behavior. Existing SQL/runtime/push restrictions and unrelated Capture changes stay
intact; do not invoke denied cohorts or apply migration067.

## Pinned emoji data prerequisite

The shared predicate uses3,944 exact fully-qualified Unicode17.0 sequences from
https://www.unicode.org/Public/17.0.0/emoji/emoji-test.txt, source SHA256
1d8a944f88d7952f7ef7c5167fef3c67995bcae24543949710231b03a201acda.
Components/minimally-qualified/unqualified forms are excluded. Generator checks
version/hash/count/duplicates/64UTF16 limit and preserves every literal code point.
Repeated generation matches output SHA256
53ef7942fb38cba9e2293314dbed28383fcacb24cc8083c8911a1810b519b1d1.
Copyright/provenance and the unchanged Unicode LicenseV3 accompany the data. This
is authored metadata data, not an icon library or replacement for product icons.

Meaningful shared/server saved-contract regressions initially fail5/6, including
valid emoji rejection and canonical-equal winning identity rewrites. Their focused
suite then passes18tests/254assertions with round trips/copies and the temporary
raw admission freeze. Required initial bun run check exits0 in
/tmp/ossie-icon108-contract-workspace.log. Production minification strips the
source legal comment, so data-license build assets/GET notice delivery are being
integrated before distribution acceptance. Saved contract/native command and
strict delivery changes are separate checkpoints; title presentation, authoring
controls/native admission and actual browser/PDF acceptance remain unfinished.

## Saved icon and guarded command checkpoint

Document saved-native decoding now accepts the strict literal icon; default null
and Demo's exact field whitelist remain unchanged. Native independent duplication
preserves it. A reviewed expected-value command scratch-checks retained bytes before
one isolated actor transaction; no-op sends no update/flush. Its facade captures
Content/generation/room/doc/value/winning Item and refuses unresolved, unsynced,
unready or denied rooms. Real native history preflight preserves unrelated peer
text and refuses different/equal/away-back peer icon ownership without consuming
history. Canonical and native raw server admission remain frozen, including
canonical-equal winning identity rewrites, until presentation and controls integrate.
No application SQL, migration or live room was run.

Root focused shared/native/server/client/distribution suite60tests/619assertions
passes in /tmp/ossie-icon108-core-final.log; required bun run check exits0 in
/tmp/ossie-icon108-core-workspace-final.log with existing bundle warnings. These are
native and modeled/synthetic checks, not PostgreSQL persistence or full editor
acceptance. Public response and Unicode notice delivery are separate checkpoints.

## Strict icon delivery and distribution notices

Public/selected-copy Document validation and publication review now validate the
icon through the shared pinned grammar. Before the fix, public reading rejected a
valid emoji and a malformed icon with a recomputed matching source digest passed
Publish review; both meaningful regressions fail first and then pass. The two
focused delivery suites pass31tests/274assertions. Exact response keys, source
identity/digest and readiness stay strict; Demo cannot acquire an icon field.

Shared build-only data notices now accompany both portal and extension outputs.
Both Unicode files are emitted byte-identically under data-licenses/, independently
of minifier comment policy. The portal serves only these two exact build filenames
for GET/HEAD with bounded regular-file reads, symlink refusal, literal path/no query
admission and text/nosniff headers. The existing font notice behavior is preserved
through the same private read helper. Focused notice suites fail first, then pass
8tests/134assertions; final root core suite/check includes them. Actual production
build outputs in both apps were compared against both source files with cmp; all
four comparisons exit0. No live HTTP server, credentials, private content, application
SQL or migration was needed. Icon title/browser/export acceptance remains pending.

## Icon reader and export checkpoint

The user delegated the unresolved formats to the agent: Project Media Library
image cover and one literal emoji Document icon are the chosen formats. Authored
emoji metadata does not replace the consistent product icon set or octopus brand.
The shared reader renders the icon decoratively beside the unchanged title in all
three contexts. HTML uses semantic highlight/border/radius tokens; Markdown escapes
keycaps before prefixing its title. Both export entries strictly validate icons.
The native PDF retains a compound emoji in searchable text and leaves the selected
snapshot unchanged. Three native PDF regressions pass11assertions in
/tmp/ossie-icon111-pdf.log; an actual owned PDF page was rasterized and inspected at
/tmp/ossie-icon111-authoring/pdf-page.png. Emoji appearance depends on the reader's
available system fallback font, as already documented for export characters.
Actual Doop populated HGF9FFFsKF and empty narrow bm8FgbAFrB were reinspected by root:
the separate bounded title icon, purple-led controls, spacing and narrow wrapping
match the reference anatomy. No dedicated emoji proposal frame exists. This is
bounded component presentation evidence, not full editor or authenticated SQL QA.

## Reviewed icon authoring checkpoint

Document Draft details mount the local literal emoji form with explicit Apply,
Clear and Discard; other selections retain a Review/Discard proposal banner.
Shared Input/Field/Button and existing metadata error/current-review anatomy are
reused; no picker dependency or new primitive is introduced. The persistent facade
keeps room identity across renders. Actor/Project/generation/room/winning native
Item guards, peer review and scoped invalid focus are tested. Parent navigation,
History, Preview/Publish, structural actions and other metadata controls respect
unapplied icon proposals without disabling the icon's own Apply.

Owned finite GET-only fixture43326 /tmp/ossie-icon111-authoring exercises the real
hook/control/native facade/reader; no authentication, SQL or application writes.
Root browser tests confirm invalid Apply focuses the input, compound emoji Apply,
Clear, Undo, Redo, peer-changed Apply refusal then explicit review, and disconnect/
reconnect retaining the proposal. Desktop/narrow screenshots were inspected;
390px has no horizontal overflow and the authored title wraps beside its icon.
Scoped narrow axe reports16passes/0violations/0incomplete in axe.json. Dedicated
proposal frames remain absent; UI agent inspected eight actual populated/empty/
failure/invalid atlas frames. The complete mounted authenticated editor, six-theme
matrix, native zoom/touch and database persistence remain unverified.

Focused combined suite122tests/741assertions passes in
/tmp/ossie-icon111-focused.log; required final bun run check exits0 in
/tmp/ossie-icon111-final-workspace.log with existing bundle warnings. No denied
cohort was restarted and no migration, production write or push was attempted.

## Native icon admission checkpoint

After reader/export/control/history integration, canonical collaboration admits
strict Document icon changes and retains every existing structural comparison.
Fresh native materialization rejects malformed literals. The temporary winning-
Item freeze is removed: equal-value and away/back writes can update native ownership
without inventing a canonical icon edit summary; actor Apply/Undo still refuses
stale peer ownership. Audit changes emit only documentIcon:true when changed,
with the readable summary “Document icon edited.” No literal emoji/private value
is added to Audit summary. Existing room authorization/atomic persistence paths
remain in use; icon editing adds no media claims, SQL schema or migration.
Focused admission/history tests are included in the122test suite and final check.
Actual PostgreSQL commit/ACK acceptance remains unverified. Fixture111 is terminal
once its owned browser and finite listener close; do not restart it as live-room QA.

## Metadata room scope follow-up

Fresh post-icon source inspection finds language/tag reviews bind Content,
generation/value/native Items but not the current room/doc. An identical-byte
replacement can therefore accept an old proposal. A native facade regression
reproduces old acceptance (6pass/1fail, old review returns true) in
/tmp/ossie-metadata108-room-red.log. Bind review to a persistent facade room/doc
identity, add actor/Project scope masking to the local hook, and fence obsolete
handlers/focus. Keep changed-generation proposals explicitly retired until
Discard; unchanged values must produce no transport flush. No SQL, schema,
permission, retention or public policy changes. Native/hook regressions, bounded
actual form browser tests and required workspace checks remain the acceptance path.

Follow-up acceptance: persistent metadata facade now fences both replacement room
objects and replacement documents on the same room, even with identical encoded
state. No-op metadata returns success without a provider flush. Hook scope includes
actor/Project; old callbacks cannot mutate, apply or discard a replacement proposal.
Changed-generation proposals remain retained and disabled until explicit discard.
Every form focus path checks current scope; root review additionally fixes direct
Discard/Use-current/error-link focus, beyond deferred invalid focus.

Final six-file focused suite passes56tests/412assertions in
/tmp/ossie-metadata112-final-focused.log. Required final bun run check exits0 on
handle37683 in /tmp/ossie-metadata112-final-workspace.log, existing bundle warnings.
Owned finite GET-only fixture43327 imports actual metadata form/hook/facade with
synthetic room controls, no database/auth/application routes. Browser confirms room
and actor/Project replacement clears private proposals without a flush, same-room
peer edit requires Review then Apply, and invalid language keeps literal text and
focuses the current field. Root inspects desktop/narrow screenshots; narrow has
no horizontal overflow. Scoped invalid form axe has22passes/0violations/0incomplete.
Final rebuilt form is reloaded on the same confirmed-live handle; observable wait
for the scheduled animation frame confirms current invalid focus. An immediate
pre-frame focus observation is excluded. Browser/listener close after verification;
fixture112 becomes terminal. Full authenticated editor/SQL acceptance is unchanged.


## Authenticated metadata acceptance continuation — 8 October

Previous goal turn made progress: existing capture admission/control commits and a preserved local schema upgrade to069 are verified. This continuation completes the metadata vertical path's distinct missing live proof. Use new disposable synthetic schemas/media and real authenticated collaboration, never restart terminal client-only fixtures110–112 or inject simulated persistence.

Exercise actual Document language/tags/icon and both-kind covers in the mounted editors at desktop/narrow widths: typing/selection is local; explicit Apply persists; actor Undo/Redo preserves peer title/summary; peer metadata changes require rereview; failed original blocks cover Apply and Retry recovers; navigation respects dirty proposals. Verify durable encoded state/projections/History/Audit, exact retained media claims and original hashes. Cover-only originals must stay protected through clear/history and immutable Publication; cross-Project/missing original Save/Publish must reject atomically. Existing publication/default-null compatibility and no-op behavior remain unchanged.

Reuse existing shared controls/styles and actual Doop populated/empty/failure/invalid anatomy. No dedicated metadata frame exists; record that limitation rather than claiming one. Native browser tests may exclude the App shell only if stated; full authenticated editor is required. No migration/dependency/security decision is planned. Fix only failures revealed in this path, with focused failing regressions and required workspace check. Record scoped acceptance and remaining native touch/zoom/theme/release limits; small local commits, remote-write boundary unchanged.


Source review identifies a possible cover/icon callback lifetime gap: their hooks mask retired proposals but do not bind retained callbacks to the render's actor/Project/Content/room as the language/tag hook already does. Add independent held-callback regressions before changing behavior; old callbacks must neither create/apply nor discard a replacement scope proposal, including replacement before another render. Preserve generation-retired proposal/discard semantics and same-room peer rereview. If reproduced, apply the existing metadata binding pattern to cover/icon and fence corresponding immediate/deferred focus and old picker callbacks. This is a scoped correction to accepted private editor behavior, not a new policy.


## Authenticated acceptance and callback lifetime result

Local `bcd5596` binds cover/icon hook callbacks to the rendered actor/Project/Content/generation/native room, following the existing language/tag pattern. Their old callbacks cannot create, apply or discard a replacement proposal; replacement before another render also refuses. Current generation-retired proposals remain available for explicit Discard. Picker selection, old failure callbacks and immediate/deferred focus recheck scope. Isolated original-source regressions fail14 cases for the intended old behaviors, with21 existing cases passing (`/tmp/ossie-cover-icon-held-callback-original-expanded-red.log`); final UI-agent focused44/274 pass. Root seven-file affected checks83/574 pass (`/tmp/ossie-metadata-guard-root-focused.log`) and settled combined `bun run check` exits0 (`/tmp/ossie-metadata-live-root-workspace.log`). No new primitive/style, dependency or schema.

Local `c4117b4` adds new real PostgreSQL/HTTP acceptance:8 tests/191 assertions pass in `/tmp/ossie-metadata-live-108-foreign-final.log`. Actual native metadata/icon/cover Save and no-op, both-kind cover Clear without the old original, exact private History/Audit, cover-only asset claims, original hash/dimensions, cross-Project/missing/corrupt rejection and immutable Publication through Clear/icon changes/Restore are verified. Demo uses a supported captured Screen and a distinct cover-only asset; no authored-card admission is broadened. An explicitly corrupted synthetic foreign-cover source proves Publish rejects without changing either Project's protected state. The final ownership callback case uses a deliberate callback refusal to verify transaction rollback; it does not claim an actual session/role revocation. Owned schemas/media are independently removed.

Local `e692d24` adds opt-in actual Chromium/full-editor acceptance through real cookies/API/Hocuspocus/PostgreSQL. Final2 tests/102 assertions pass (`/tmp/ossie-metadata-mounted-final.log`), with strict portal typecheck. Document language/tag/icon typing stays local, invalid input focuses Language, own Undo/Redo persists, and real peer metadata requires explicit rereview. Both-kind Library selection/description remain local, an aborted real original GET blocks Apply until genuine Retry, cover Apply/Undo/Redo/Clear use actual durable ACKs, and independent peer Summary survives. Keyboard Cancel returns chooser focus at desktop1280×800/narrow390×844; dirty proposals disable History/Undo. Final15 Document/7 Demo History entries decode to their exact stored projections, peer and durable current states agree, four retained cover History claims and one current Draft claim survive Clear/Undo, original SHA remains unchanged, and peer connections do not close prematurely. Final owned schema `ossie_metadata_mount_dc97c5ad77e9499a992baee1aad80127` and media directory are independently confirmed absent; named browser closes in finally. Default native tests deliberately skip unless OSSIE_BROWSER_ACCEPTANCE=1.

Root freshly inspected actual Doop populated/empty/failure/invalid Document and Demo narrow anatomy, then final production renders under `/tmp/ossie-metadata-131fb205-` (Document saved narrow and Demo failed-cover desktop). Controls remain readable/reachable, the source failure has no broken-image icon, and no horizontal overflow is found. Earlier modal/selection and textarea waits were harness artifacts, corrected before final acceptance; no product defect is attributed to them. No dedicated Cover/Icon proposal frame exists. These authenticated editors exclude the surrounding App shell, full six-theme/accessibility matrix, native browser zoom and touch; Public Link/export release integration remains separately bounded by prior checkpoints. Full-application work continues, with all commits local under the existing remote-write boundary.
