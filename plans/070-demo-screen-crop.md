# Demo Screen presentation crop — slice070

Status: verified format/coordinates/History and local semantic server Save/Clear/Undo/Redo/recovery. Crop controls, actor browser integration and player/Publish interpretation remain required. The whole-application goal remains active.

## Independent readable-History correction — 8 October 2026

Current source audit reproduces a crop-only comparison returning no History rows;
creation of a retained cropped snapshot incorrectly calls contain "uncropped".
Fix only literal crop comparison/description in demo-history-diff.ts, keeping fit
and crop separate. Show retained source-relative rectangle values without lossy
rounding that hides small changes; legacy absent crop stays full screenshot and
cards stay screenshot-free. Add focused failing-first regression cases for
addition/change/removal, creation, unchanged geometry and legacy/card behavior.
Do not add crop controls, persistence, clipping, clamping, Guide visibility or
Publish admission. The Guide decision was pending when this correction was scoped;
it is now accepted below. Rectangle consequences remain separately under review.

Inspect matching actual History before/after desktop/narrow Doop anatomy and
verify visible production History rows in a bounded read-only component fixture,
including long labels/values. No database writes or new style primitive are needed.
Root reviews the change, reruns affected tests and bun run check, then records
bounded results in a small local commit. Broader crop save/player work remains
separate from this truthful description of an already valid retained snapshot.

### Literal History result

Local `a6d5579` now reports crop addition/change/removal and retained cropped
creation separately from fit. Exact source-image fractions avoid rounding away
small changes; fit says Contain without claiming an image is uncropped. Legacy
absent crop and screenshot-free cards add no false geometry rows. Two focused
regressions fail before the fix; final14/89 and root related27/133 pass. Required
bun run check exits0 (`/tmp/ossie-crop-history-workspace-070.log`).

Actual production DemoHistoryDetail with synthetic fetch receipts passes1280/320
layout, loaded fonts, two/one comparison columns, no horizontal overflow, native
scroll reachability for long labels/exact values and Enter Back/Preview. Matching
actual Doop History references W-XY1ylWNW/ql9CZnaE85 are inspected; root reviews
final desktop/narrow screenshots. The named browser/listener close, runner55477
exits0 and ephemeral fixture/bundle files are removed. Evidence:
`/tmp/ossie-crop-history-ui-070/evidence/report.md`. This is literal read-only
component evidence, not authenticated History, Crop save/player or full App-shell/
theme/accessibility/zoom/touch acceptance. The complete goal remains active.

## Purpose and governing references

Project editors can crop a selected visible Screen's presentation, compare the full source and proposed result, and restore the full screenshot. Original Media Assets, intrinsic dimensions, native Screen/Guide identity, rich text, destinations and immutable Publications remain intact. Editing zoom stays a browser-local view preference, distinct from a saved crop. Fit continues to mean contain; this slice does not invent a cover viewport.

Read product.md, product-spec.md, authoring-spec.md, demo-authoring-spec.md, distribution-spec.md and architecture.md, then themes.md, component-atlas.md, screen-inventory.md and design-reference.md. Root personally inspected actual Document crop eqUSD-UdO0/hgZsU7X38d and Demo selected Screen VbizG6RUPL/PpAlbuLqJR references. Bounded independent reference research also inspected Guide frames6YZ81VjLiV/FXNH_2zEI2 and w-6mmqzx3Q/RCUXPbjq_w. The canvas has no Demo-specific crop review. Add and screenshot-review a matching desktop/narrow adaptation before implementing its UI; preserve existing frames. Document crop's rule for hiding marks does not settle Demo navigation behavior.

## Decision pending before persistence or UI

The user resolves the Guide-point choice on2026-10-08: preserve the original point
when Crop excludes it and require correction before Publish; never clamp it to a
crop edge or silently remove the Guide. See
[accepted decision](../docs/accepted-decisions-2026-10-08.md). This supersedes the
older generic crop-clamping wording. Record retained/excluded targets explicitly
in the crop review and adapt the matching frames before UI implementation.
Rectangle Overlay consequences need current-spec review; this answer names Guide
points only and does not settle clipping/visibility for other Overlay kinds.

Image replacement owns image identity/dimensions, alt text and the explicitly reviewed Guide membership only. Preserve an existing normalized crop literally in replacement and its inverses; do not reset it implicitly or let image Undo add/clear/change independent presentation state. The full comparison must eventually show the preserved crop against each image. This scope clarification permits retained snapshot compatibility work independently of the pending excluded-target crop-save choice.

## Small implementation checkpoints

### First operation prerequisite after the Guide decision

Add a strict shared Crop proposal and pure native set/clear helper before server
admission. Canonical proposal binds Content/generation/Screen, full reviewed Screen
digest and current revision; save carries a validated source-relative rectangle
or explicit null to clear. Undo/Redo carry immutable source/expected UUIDs and
cannot submit replacement geometry. Reuse the existing normalized Crop validator.
Reject unknown/mixed fields. Copy caller values and preserve literal optional
absence; do not synthesize a full-image rectangle.

The pure helper changes only the existing native Screen's crop field, after full
source equality and candidate schema/byte-budget preflight. It preserves native
maps/text/order, all four screenshot Overlay kinds and their geometry/payload,
original image/alt/dimensions and unrelated Summary. Cards/hidden/stale/no-op/
invalid requests refuse without changing encoded bytes. Semantic authorization,
causal ownership, receipt recovery and actor history remain caller responsibilities
until their server/client checkpoint integrates; this prerequisite is unmounted.

Use the existing conservative whole-Screen structural guard for the eventual
server inverse, consistent with full-source Screen operations. Refuse affected
Screen peer changes instead of overwriting them; unrelated Summary remains
preserved. Do not create a narrower independent watermark in this checkpoint or
extend image-replacement receipts to own Crop. Both pending rectangle options
preserve source geometry, so this format/helper path chooses neither clipping nor
Publish behavior. Add meaningful failing-first tests and required workspace check,
review and commit this small step before the server/room/actor/UI path.

Shared prerequisite result: local `dc9d68a` defines the strict copied nine-field
Save/Clear/inverse proposal; `b8f3ab3` adds native set/clear/inverse helpers and
coordinated exports. New helper regressions first fail at missing mutation; initial
invalid test color is corrected before intended red evidence. Root five-file
checks pass31 tests/529 assertions and required bun run check exits0. Logs:
`/tmp/ossie-crop-prerequisite-root-070.log` and
`/tmp/ossie-crop-prerequisite-workspace-070.log`.

Mixed real native Guide/CTA/Highlight/Text containers, rich bodies, geometry,
image fields and unrelated Summary survive. Inputs/returned rectangles cannot
mutate the stored field. Full-source, legacy omission, no-op/card/hidden/invalid/
schema rejection and independently established near2MiB candidate overflow leave
caller bytes unchanged without a caller transaction. Geometry uses the existing
normalized format validator; source-pixel previewability belongs to later server/
UI admission with authoritative image dimensions. No geometry clipping or target
repair policy is selected here. The helpers are unmounted; server authorization,
causal receipts, migration/room/actor Undo, UI and player/Publish integration
remain required. No SQL/listeners/browser fixtures are used for this prerequisite.

### Next server checkpoint: semantic Save/Clear and exact recovery

The bounded server audit confirms the existing whole-Screen watermark includes
crop presence/value/native Item and removal tombstones, including canonical-equal
native transactions. Reuse it; keep the original Save anchor immutable. Own
newer Crop Save/Undo must permit an earlier own inverse using the latest Crop
family UUID, while affected foreign changes remain a barrier. Unrelated Summary
does not advance this Screen's watermark.

Add a distinct `demo_screen_crop_operations` receipt table and sibling server
module/routes, rather than extending immutable image replacement receipts.
Original Save snapshots differ only in literal optional crop; validate both,
their canonical digests and actual change. Actor/UUID serialization, fresh
authority before exact replay, current revision/full Screen review, immutable
actor-owned inverse source, room lifecycle pin and final lease/session checks
surround one state/projection/causality/History/Audit/media/receipt transaction.
Reuse verifiedLibraryScreenshot with authoritative dimensions and existing
bounded crop projection arithmetic; do not infer a new one-pixel format minimum.
Exact recovery precedes current generation/loaded-room/original-file fences.
Request admission precedes streamed body consumption. Register private receipt
scrubbing in Project purge, retaining actor/UUID tombstones.

Real isolated SQL/live-room checks must establish mixed native identity/geometry
preservation, Clear versus full-image rectangle, sequential own inverses,
unrelated Summary survival, affected peer semantic/native equal-value barriers,
cold/retired-generation replay, UUID conflict, current authority/deletion,
verified-original failures, raw bypass denial and complete rollback on final
authority/lease or Audit/receipt failure. Include purge and unchanged old image
receipts. Root reviews and independently reruns settled checks plus bun run check
before small local commits; do not overlap actual collaboration lease owners.

This server path is not implemented yet. It preserves all Overlay geometry and
selects neither pending rectangle clipping option. Controls, matching Doop Crop
adaptations, actor browser chronology, renderer/player and accepted Guide Publish
validation remain subsequent integration work; current cropped presentation
Publish refusal stays until the player path is accepted.

### Server checkpoint result — 8 October 2026

Local `a2a5946` validates retained Crop receipt/status/history envelopes; `e1e4203`
adds migration072 with a named strict crop-only snapshot constraint, actor/UUID
uniqueness and complete private Project-purge tombstones. `103c6ff` mounts the
authorized semantic API and serialized room Save/Clear/inverse/exact-recovery
path; `2a9ea78` adds actual PostgreSQL/live-room acceptance. The first mounted
request fails404 before route integration. No original file is altered or created.

Independent root shared/helper/route checks pass20/333; real migration passes1/77.
Fresh root Crop plus existing replacement-Crop and mixed Project-purge checks
pass14/483 (`/tmp/ossie-crop-server-root-070.log`); required final bun run check
exits0 (`/tmp/ossie-crop-server-final-workspace-070.log`). An earlier typecheck
overlaps the shared test-first implementation and fails on its then-unsettled
map type; settled shared/portal and required checks pass. The native suite is
SQL/socket acceptance, not a mounted browser Crop control.

Member Save preserves the excluded Guide point, all four Overlay geometry/
payloads, original bytes and native containers. Clear removes the optional field;
Save's full-image rectangle remains distinct. Sequential own inverse chronology
preserves unrelated peer Summary and immutable original receipts. Independently
declared eight History revisions, exact six Crop Audit events and retained media
claims reconcile. Peer Crop and native Guide-body away/back remain barriers even
after own Crop round trips. Strict/stale/tenant/member-loss requests refuse;
cold older-generation exact recovery works without revalidating a missing image.
New/inverse changes reject missing, corrupt-hash/dimension and unpreviewable
original geometry. Raw crop bypass rejects. Final lease/session and receipt
insertion failure roll back state, all causal families, History/Audit/claims and
room fanout. Purge scrubs every private receipt column.

Independent observers confirm zero owned Crop/migration schemas/media roots,
the exact mixed-purge schema removed, regression media directories absent and
zero collaboration lease holders. A similarly named retained plan file initially
trips the directory observer; its corrected directory-only scan passes without
deleting that file. Main remains071: migration072 is checked in and exercised only
in disposable schemas here. Prior populated-schema upgrade/backup is not claimed.
No browser/listener/SQL test service remains. All commits are local.

Actor chronology/controller, Crop review Doop adaptation, controls, cropped stage/
Preview/public player and accepted Guide Publish correction checks remain. The
rectangle clipping/visibility choice is still pending; the server preserves all
geometry and chooses neither option. Current cropped Publish refusal remains.

### Editor controller and actor-history checkpoint

Connect the mounted collaboration hook to a strict Crop controller/actions family
and the existing100-group actor chronology before exposing controls. Review freezes
the full authoritative Screen and revision; Save sends only copied literal crop
or explicit Clear, and inverses resolve immutable retained source snapshots.
Validate exact receipt/source/result digests and native ownership before merging.
Uncertain requests use exact GET Check without resending; stale/generation/access
retirement clears authority and prevents late callbacks. Pending/unknown Crop
participates in every common action and navigation gate, teardown and view update.

Keep the collaboration hook under1000 lines by extracting its existing semantic
inverse dispatch into a meaningful helper; preserve all existing positional family
callbacks. Add focused controller/actions/native chronology and hook integration
regressions for forged native Crop tombstones/other-field changes, old/current
receipts, peer-preserving sequential inverses, unavailable Skip, pruning and room
retirement. Root reviews contributions, independently reruns affected tests and
required bun run check before small local commits.

In parallel inspect actual matching Doop frames and add desktop/narrow Crop review
adaptations before UI coding. The controls must retain source geometry and warn
about excluded Guide repair, with candidate Cancel/Apply, guarded Save/recovery,
keyboard and narrow scroll/footer behavior. This checkpoint chooses no rectangle
clipping or Publish rule; those remain pending. Controller/history integration
alone does not certify cropped stage/player behavior or expose misleading Save UI.

1. Settle excluded-target behavior and screenshot replacement's crop consequence explicitly. Define a strict normalized rectangle and minimum previewable geometry using existing source-coordinate patterns. Legacy absent crop must preserve canonical bytes and existing receipt hashes; no implicit full-image crop is stored. Removing crop omits it again. Draft validation accepts valid presentation geometry without rewriting unrelated data.
2. Add a narrowly scoped semantic crop operation with full reviewed source/revision, source-linked actor Undo/Redo, frozen exact UUID GET recovery and current authorization before recovery. Migration constraints, replacement snapshots, duplication, native source ownership, room validation, causal fences and readable history must understand optional crop together. Raw collaborative updates cannot bypass the semantic crop boundary. Successful crop and Audit/History/reference updates commit atomically with final session/lease checks. Preserve existing immutable receipt and History payloads.
3. Reuse shared Dialog/sheet, Button, Field and Input controls. Draw/resize only in an explicit crop mode, with keyboard/numeric alternatives, Escape cancellation and one stage mode active. Review source/result, retained Guide consequences and original-media preservation. Cancel changes no Draft or actor history; confirmation is one meaningful action. Handle loading/image Retry, invalid geometry, stale peer edits, offline reconnect requiring fresh review, unknown Check without resend, generation retirement and access clearing.
4. Use the same source-to-crop transform for image, targets, bubbles and pointer/keyboard movement across editor, current Preview and historical playback. Original source coordinates remain distinct from displayed crop coordinates. Keep excluded targets discoverable according to the settled rule and make validation point to their exact Screen/Guide. Small/narrow screenshots retain readable controls and reachable actions.
5. Verify meaningful source geometry, legacy bytes, optional-schema snapshots, replacement/duplication compatibility, native causal ownership, actor chronology, authorized exact recovery, transaction rollback and retained media. Run focused affected tests and bun run check. Actual desktop/narrow two-actor browser acceptance must cover landscape/portrait crop/remove, Undo/Redo, stale/offline/unknown/image failure/access loss and both preview contexts. Independent declared checkpoint proofs verify canonical/native state, original immutable prefixes, Audit/History/receipts/references and original SHA/decode. Record theme/zoom/touch limits honestly.

Commit each coherent verified checkpoint on existing main. No new branch/worktree or dependencies are needed for this plan. GitHub push remains under the existing approval blocker. Other Overlay types, capture into existing Drafts, immutable Publications/Links/public reading and embeds, Document exports, analytics, appearance settings and verified self-host delivery remain required.

## Compatibility review before adding a schema field

Root inspected these actual integration boundaries; none has been changed by this plan:

- `packages/shared/src/draft-validation.ts`: both `materializeDemoScreen` and the separate `visitScreen` exact native-key list must accept optional crop. Canonical field order must keep the old eight-field Screen byte representation exact when crop is absent; hidden Screens also pass these validators.
- `packages/shared/src/demo-screen-duplication.ts`: `copiedDemoScreen` enumerates fields and `insertCopy` creates native fields separately. Both must copy optional geometry by value; updating only materialization would silently lose a copied crop.
- `packages/shared/src/demo-screen-replacement.ts`: `validatedTarget` requires exactly eight fields and `patch` edits image scalars/alt/membership only. `replaceDemoScreenImage` spreads the source, implicitly retaining any newly allowed crop. Settle that consequence explicitly and ensure inverse patching covers the agreed result.
- `apps/portal/server/demo-screen-replacements.ts`: `snapshot` reconstructs the original eight native fields to verify JSONB snapshots. Optional crop must reconstruct without normalizing old snapshots. Migration047 exact JSONB allowed-key constraints also need a forward migration; do not rewrite the applied migration or old receipts.
- `apps/portal/src/draft-guide-point-actions.ts`, `apps/portal/src/draft-demo-screen-replacement-controller.ts` and `apps/portal/server/collaboration-demo-screen-causality.ts`: source image ownership currently covers assetId/width/height/fit. Crop presence, removal tombstones and equal-value native Item round trips must fence stale point/replacement history as appropriate, rather than relying only on canonical value comparisons.
- `apps/portal/src/demo-guide-position.ts`, `demo-stage-zoom.ts`, `DemoScreenStage.tsx` and `document-crop.ts`: existing image/point arithmetic assumes full source bounds, while Document projection already preserves source geometry and rejects unpreviewable display arithmetic. Reuse that responsibility rather than silently interpreting stored source points as cropped viewport percentages.

The first compatibility tests should independently assert old canonical bytes/digests, retained hidden Screen validation, crop-preserving independent duplication, replacement inverse snapshots, raw-update denial and foreign crop/remove round trips. These protect concrete regressions revealed by current code; browser acceptance remains required for the eventual visible feature.

The independent bounded review also identifies `collaboration-demo-guide-causality.ts` parent context, `draft-demo-native-boundary.ts` active Screen native fields and `collaboration-demo-records.ts` raw Screen assertions. All need explicit crop presence/value/Item handling, including tombstones after removal. Canonical equality alone cannot reject native equal-value crop replacement. Pure crop does not require broadening destination-only causal guards. Existing `demo-screen-operations.ts` retained originals store the whole Screen without an eight-key SQL restriction; correctly copied/materialized optional crop must still participate in their complete digest and inverse comparisons.

## Verified coordinate preparation

The existing point helpers now accept an optional source viewport. Pointer/drag input describes the displayed crop but returns original source-normalized coordinates; dragging preserves the grab offset and clamps explicit interaction to the viewport. Keyboard increments remain source-normalized. Existing callers omit the optional argument and retain full-image behavior. No save, crop application or existing-point migration happens through this helper. The excluded-target crop-save decision remains pending.

Five new meaningful regression cases failed against the old helpers for the expected missing crop mapping/clamping/validation. Root implemented the bounded calculation and independently reviewed it with the client reviewer. Both reviews caught source-edge rectangles whose tiny positive width/height round back to one; the helpers now reject those invalid origins consistently with existing crop validation. Tests check both axes and pointer/drag/keyboard entry points. Decimal edge comparisons use twelve-place tolerance rather than rounding stored geometry.

Final point/stage zoom/existing Document crop checks pass18 tests/86 assertions. `bun run check` passes all workspace typechecks and portal/extension builds; `git diff --check` passes. Logs are `/tmp/ossie-demo-crop-coordinate-tests-070.log` and `/tmp/ossie-demo-crop-coordinate-check-070.log`. No database, Media Asset, QA service, browser, persisted Draft or Doop frame changed. This is coordinate preparation only; optional schema, semantic history/recovery, crop UI, Preview integration and browser acceptance remain required before slice070 can ship.

## Verified optional format and raw-update safety preparation

Optional `DemoScreen.crop` now reuses the existing strict normalized rectangle contract. Both native Screen key lists recognize it, including hidden Screens; absent crop still materializes exactly the old eight fields in their original order. Reads copy geometry without changing encoded bytes or adding defaults. Duplication copies literal crop by value and allocates independent native crop ownership. The format preserves Guide points exactly; it does not decide what a crop-save action should do with excluded targets.

Guide point reviews, active native actor boundaries, Screen/Guide causal signatures and raw Screen assertions now track crop presence/value/native Item, including tombstones after removal. A crop-add/clear round trip cannot escape stale review simply because the visible canonical Draft matches its earlier value. Raw crop add/change/clear and equal-value ownership rewrites reject; existing native label and unrelated destination behavior remains covered. No mutation endpoint, receipt migration, crop UI or playback interpretation is enabled by this preparation.

Five shared format cases and five native/review guard cases failed for the intended missing behavior before implementation. Root reviewed the bounded shared contribution, added raw add/change/clear/replace checks and independently inspected the HTTP raw persistence path: native assertions and supported-structure comparison run before persistence. Final combined shared crop/duplication/lifecycle/replacement, client point/history/native/appearance/replacement and server Guide/destination causality checks pass103 tests/752 assertions. Final `bun run check` passes all workspace typechecks and both builds; `git diff --check` passes. Logs are `/tmp/ossie-demo-crop-format-guards-tests-070.log` and `/tmp/ossie-demo-crop-format-check-070.log`. An earlier workspace check overlapped the shared test-first edits and failed on the then-missing optional type; the stable final check is green.

Tests use isolated in-memory native fixtures. No application database, originals, existing receipt/History rows, QA service or browser changed. Existing replacement's optional-crop snapshot/SQL compatibility and its explicit crop consequence remain unfinished, alongside semantic crop receipts, save/player behavior, readable history, Doop adaptations and browser acceptance. Crop cannot currently be authored through the application, and this slice is not accepted. The excluded-target question remains pending; the whole goal continues and no push was attempted.

## Verified replacement compatibility preparation

Replacement and image inverses now preserve an existing crop literally, including native ownership. Inverses reject adding, clearing or changing independent crop state. Client receipt checks also protect absent crop tombstones: a forged add/clear response remains unknown and merges no state. Review snapshots copy crop by value and detect a changed source crop. The existing eight-field request and nine-field receipt envelope stay unchanged.

Server snapshots reconstruct optional crop through the strict native validator, with JSONB key order independent of canonical receipt digests. Forward migration048 extends the retained replacement constraint while requiring identical crop presence/value before and after; migration047 remains unchanged. Geometry sums use the shared validator's IEEE-754 behavior. A populated synthetic old-format table upgraded with the actual forward SQL retains its complete rows unchanged. This probe and all HTTP tests ran in disposable schemas; no application database migration was applied.

The initial cropped HTTP tests failed at replacement POST under the old receipt constraint. Diagnostic checks established successful authorized source loading and provider synchronization before attributing that failure; connection-close warnings alone did not establish its cause. After implementation, the existing replacement suite plus crop tests pass16 tests/240 assertions. Root then strengthened the two crop tests to independently verify every declared History Screen, exact Audit sequence and media claims, unchanged original metadata/files, invalid SQL crop rejection, floating boundary rollback and the legacy upgrade probe; the final crop-only run passes2 tests/82 assertions. Shared/client checks pass52 tests/456 assertions. Final `bun run check` and `git diff --check` pass.

Evidence: `/tmp/ossie-demo-replacement-crop-shared-client-070.log`, `/tmp/ossie-demo-replacement-crop-server-diagnostic-red-070.log`, `/tmp/ossie-demo-replacement-crop-server-green-070.log`, `/tmp/ossie-demo-replacement-crop-server-final-070.log` and `/tmp/ossie-demo-replacement-crop-final-check-070.log`. Fixtures close their services and remove schemas/media. Generic collaboration connection-close warnings occurred during the passing HTTP runs; these tests establish loaded-room API compatibility, not continuous browser crop collaboration. No browser-visible crop behavior was added or accepted.

Local focused commits:6707a7d shared inverse/review compatibility,0f05fb7 client native crop recovery guard and30bf197 server snapshots/forward constraint/regression tests. Semantic crop operations, excluded-target save policy, Doop desktop/narrow adaptations, editor/Preview/history presentation and real browser acceptance remain unfinished. The user choice is still pending and the complete goal remains active. No GitHub push was attempted.

## Shared stage integration review and reciprocal point preparation

Root and the bounded client reviewer inspected the actual stage, playback, bubble layout and coordinate callers. Editor, current Preview and historical playback converge through `DemoScreenStage`; reuse existing `cropProjection` for source-image offsets/scales and cropped aspect ratio. Do not add a parallel image renderer. The missing reciprocal point calculation now lives in `demo-guide-position.ts`: source points project through the viewport without clamping or deciding visibility. Invalid source/viewport or unbounded display arithmetic rejects. Existing pointer mapping is its inverse for points within the viewport; outside points remain literal outside coordinates and stored geometry remains untouched.

Integration must measure pointer/drag bounds from the visible crop viewport, not the enlarged inner image. Freeze that viewport with drag bounds in `useDemoGuidePosition`; numeric fields retain original-source percentages. Stage targets, provisional points and bubble layout must receive the same projected coordinates. `demoStageWidth` will use visible cropped pixel dimensions while preserving original-pixel zoom. Bubble layout currently rejects outside points; handling them remains dependent on the pending user decision. Replacement, duplication and retained-Screen comparisons must consistently distinguish full-source review from saved presentation.

Four new reciprocal-contract tests initially failed because the export did not exist. After implementation, focused point/Document projection/zoom/bubble suites pass37 tests/278 assertions. The examples independently assert full-source identity, portrait crop edges/center, landscape round trips across resize/scroll, literal outside points and invalid/unpreviewable arithmetic. Final `bun run check` and `git diff --check` pass. Evidence is `/tmp/ossie-demo-crop-point-projection-red-070.log`, `/tmp/ossie-demo-crop-point-projection-tests-070.log` and `/tmp/ossie-demo-crop-point-projection-check-070.log`. This is pure helper preparation: no stage caller, save endpoint, player behavior, browser, database or Doop frame changed.

## Verified Crop client and actor-history checkpoint

Local `5f20eaa` adds strict review/Save/Clear/inverse controllers and exact GET-only
uncertain recovery. Local `6ac5a22` mounts them in collaboration lifecycle, common
pending/navigation gates and the existing actor chronology. Frozen receipt checks
protect rich Text-note native XML, unrelated field ownership and Clear tombstones.
Room/access retirement prevents late merging; confirmed operations alone enter
history. Semantic dispatch preserves existing family callbacks and guarded Skip.

Root independently passes85 tests/541 assertions across11 affected controller,
actions, history and overlap suites. Required `bun run check` and `git diff --check`
pass. Evidence: `/tmp/ossie-crop-client-root-070.log` and
`/tmp/ossie-crop-client-workspace-070.log`. These are in-memory controller/history
checks, without SQL or browser fixtures. Real client/server and two-actor browser
Crop acceptance remain required. Existing Editor status/Check presentation will
need Crop integration when controls are mounted; common action/navigation gates
already include it. No Crop trigger or stage/player rendering is exposed yet.

Six new actual Doop frames are screenshot-reviewed by root and the bounded design
reviewer: candidate `X9zYkaGAJ6`/`4WgEIKysP6`, media failure
`ecEeV34s7w`/`oyJIdwMGdn`, stale review `uFEsYJo6vh`/`jIw3OisQcB`.
They adapt the inspected Document Crop and selected Demo Screen/Guide references,
retain original branding and all existing frames, and use identical source pixels
with exact source/crop coordinates. Desktop1280×800 and narrow390×844 maintain
fixed actions around scrolling content. Guide exclusion remains explicit;
rectangle clipping/Publish policy stays pending. These are static composition
targets, not runtime drag, keyboard, authority or accessibility acceptance.
Design evidence: `/tmp/ossie-demo-crop-design-070/review.md` and `manifest.json`.
Main remains071; local migration072 upgrade and full UI/player/Publish work remain.
No external publish or GitHub push was attempted; the complete goal remains active.


## Approved populated local migration072 upgrade

Root acquired the database-wide collaboration lease before preparing a fresh
private custom-format backup and validating its archive listing. The exact ledger
preflight allowed only072; the application migration runner applied it in its
advisory-locked transaction. All92 pre-existing application tables retain identical
complete sorted-row SHA256 snapshots. The new Crop receipt table is empty.
Independent read-only postflight confirms72 entries, the six explicit migration
constraints and zero collaboration lease holders. PostgreSQL18 separately catalogs
three NOT NULL constraints; the initial observer incorrectly counted them together,
then was corrected without changing database data. Main is now072, superseding
prior main071 readiness statements. No application service or media change ran.

Evidence: `/tmp/ossie-local-upgrade-072.log` and
`/tmp/ossie-local-upgrade-postflight-072.log`. Backup retained with0600 file/0700
parent permissions at `/tmp/ossie-local-upgrade-072-hn0SAO/before-migration.dump`;
credentials remain outside Git. This is local development schema readiness,
not a fresh restore proof or production deployment. Crop UI/player/Publish and
browser acceptance remain unfinished; the complete goal continues.


## Next checkpoint: exact excluded-Guide Publish repair

Implement the accepted point rule in shared publication readiness, deriving an
exact Chapter/Screen/Guide `point` repair location for every visible target outside
its literal crop. Include crop edges, retain source/native bytes and unchanged
uncropped behavior. Keep rectangle policy untouched and retain the current
server-wide cropped-presentation refusal until player support is verified. Existing
strict client review must independently derive the same issues and refuse missing
or forged locations; shared publication Dialog uses its existing repair anatomy.
Read and inspect actual publication blockers desktop/narrow before UI copy changes.
Focused readiness/controller and real publication SQL checks, workspace check and
small local commit are required. In parallel, a separate disposable full-room test
will exercise real Crop controller/history/HTTP commits and exact recovery; no
real application rows or ambient browser changes.


## Verified excluded Guide Publish repair and live client chronology

Local `e6a4fd3` derives every visible Guide point outside its literal crop as
`guide-outside-crop`, with exact Chapter/Screen/Overlay `point` location. Crop
edges remain valid and uncropped behavior remains unchanged. It preserves source
geometry/native bytes and selects no rectangular Overlay rule. Strict client
review independently requires the same issue and refuses omitted/forged targets.
The production review names the Guide and Fix focuses its existing X position
field after selection. Cropped-presentation refusal remains until rendering is
verified; correcting a point alone does not currently enable cropped Publish.

A meaningful new shared regression failed with the old readiness helper. Final
shared/client25 tests/300 assertions and actual publication SQL13/164 pass. Refused
Publish preserves complete Draft, History, Audit, claims and original bytes, with
no Publication or operation receipt. Root cleanup observer finds no disposable
publication schemas/media. Logs: `/tmp/ossie-crop-guide-readiness-red-070.log`,
`/tmp/ossie-crop-guide-readiness-green-070.log`,
`/tmp/ossie-crop-guide-publication-sql-070.log` and
`/tmp/ossie-crop-guide-publication-cleanup-070.log`. The initial new SQL assertion
used a nonexistent media-reference `id`; it was corrected to the actual composite
key before the passing run.

Local `1f1c9d1` verifies the real controller, actor chronology, HTTP, SQL and
live providers: fresh root3 tests/136 assertions pass. Ten declared History
revisions reconcile six exact Crop receipts/Audits through Save/Clear and
interleaved native Summary Undo/Redo. Retained maps/text/XML, all four Overlay
payloads and originals survive. Discarding a successful committed response
recovers by one exact GET after a real peer Summary edit, without resending. A
peer Crop round trip refuses an older own inverse and leaves chronology/durable
state intact until Skip. Root observer confirms no owned schemas/media, lease0
and main072. Logs: `/tmp/ossie-crop-client-sql-root-070.log` and
`/tmp/ossie-crop-client-sql-root-cleanup-070.log`. Connection-close warnings in
passing teardown do not establish an access-loss race. This is actual client/server
acceptance, without the full mounted browser editor/hook/control journey.

Required `bun run check` passes at `/tmp/ossie-crop-guide-workspace-070.log`;
existing Vite chunk-size warnings remain. The first check overlapped unfinished
new test typing; both narrow type errors were fixed before the final green run.
All commits remain local and the complete goal stays active.


Production `useDemoPublicationFlow`, controller, Dialog and Guide position fields
pass a composed native browser check at1280×800/390×844/320×844. Actual Doop
blocker frames `XbmBsMZM_J`/`jvh7Dg-yyS` were inspected first. Root reviewed the
rendered desktop/narrow warning, focused inspector and narrow scrolled state.
Native Enter selects exactly the retained Guide, dismisses review and focuses
`demo-guide-x`. Complete canonical Draft stays unchanged, including point20%/40%
and crop30%/10%/60%/75%. Three synthetic GET reads and zero POST occur per run.
Fonts load, horizontal overflow is absent and footer remains inside narrow844px;
inner scrolling reaches the secondary presentation issue and policy. The existing
blocked review omits Publish instead of showing the design's disabled button.

Evidence: `/tmp/ossie-crop-publish-repair-070/evidence/report.md` and
`/tmp/ossie-crop-publish-repair-070/run-final.log`. Named browser/listener and
ephemeral bundle/fixture are retired. Protected responses and outer selection
state are synthetic; this proves production repair selection/focus, not full
authenticated editor/server repair, applying coordinates, six themes or touch/zoom.
No Crop controls/player acceptance is inferred.


## Next checkpoint: local Crop review control

Build a production DemoCropDialog before mounting saved Crop controls in the editor.
Reuse shared CropStage/Dialog/Button/Input and literal projection, with full source
and candidate pixels at the same viewport, retained source field/Overlay summaries,
excluded Guide warning, direct draw/move/resize plus source-pixel keyboard actions
and precise percentages. Local Undo/Redo is separate from author history. Cancel
and Apply return cloned candidates only; no Draft/server/history write occurs.
Source failure/Retry blocks Apply until both images load; changed source retains
candidate read-only and requires explicit fresh review. Pending/offline/access
constraints are parent inputs, not inferred authority. Match actual reviewed six
Doop frames at desktop/narrow, scrolling content with fixed actions. Rectangular
Overlay presentation stays neutral; do not mount a Crop save path before coherent
stage/player behavior is available. Root owns the exact numeric conversion helper
and reviews delegated component; focused tests, real browser gestures/keyboard/
failure/stale/cancel and required workspace check precede focused local commits.


## Verified local Crop review component and shared corner controls

Small local checkpoints `cd9995b` precise fields, `468c902` shared corner controls,
`5c61fc2` native bounds fix and `144f4f3` production DemoCropDialog are committed.
The new Dialog is not mounted in the application editor yet. It freezes reviewed
source/src and stages only cloned crop/null candidates with private local history.
All original source/Overlay payloads remain unchanged. Same-image source/result
projections, exact excluded-Guide warnings, precise percentages, Remove, Cancel
and Apply use shared primitives. Failure verifies both intrinsic images before
Apply, preserves the candidate and offers same-source Retry. Stale props retain
previous source/candidate read-only with explicit fresh review. Rectangle rules
remain neutral and no Draft/server/author-history write occurs through this Dialog.

Shared CropStage now offers four named, anchored corner handles and source-pixel
keyboard alternatives. Exact outline markers stay separate from44px hit areas.
Frozen gestures cancel on source/layout changes or Escape; pointer IDs and final
bounds are checked. Near-edge subpixel crops retain valid available space instead
of being expanded beyond the image by the one-pixel interaction floor. Existing
Document image/thumbnail intrinsic checks are unchanged. The prior server-render
Resize-label assertion was removed because handles need client measurement; actual
mounted Document acceptance verifies its unchanged southeast accessible name.

Final root checks pass18 tests/1393 assertions and `bun run check`; logs:
`/tmp/ossie-crop-review-root-tests-070.log` and
`/tmp/ossie-crop-review-root-workspace-070.log`. Existing Vite chunk-size warnings
remain. Pure helper tests first failed on the missing module; meaningful subpixel
edge and native DOMRect regressions failed before their fixes. The DOMRect red log
`/tmp/ossie-crop-domrect-red-070.log` shows prototype getters lost by object spread.
Coordinates are now explicitly copied; no plain-object-only success is inferred
as native gesture proof.

Actual native browser acceptance mounts production Demo/Document dialogs with
synthetic typed source fixtures, protected-delivery simulations and copied settled
production styles/fonts. All six Doop state references were inspected; root also
reviewed actual candidate desktop/narrow, failure pairs and stale narrow renders.
1280×800/390×844/320×844/844×390 candidate checks preserve absent source crop and
confirm enabled Apply for30/10/60/75, same original pixels and independent image
scale/offset arithmetic within0.1px, no horizontal overflow and reachable fixed
footer. Native corner resize/move/draw, pixel/Shift/Alt keys, local Undo/Redo,
invalid focus, input Undo isolation, cloned Apply and Cancel pass. Portrait and
existing Document keyboard/name/Cancel regressions pass. Failure preserves values
with disabled Apply and no substitute; restoring the same URL then Retry restores
visible controls. Stale review is explicit and performs no Apply.

Native testing found a second actual defect: changing the exclusion warning moved
the stage during a resize crossing its Guide. The warning is now frozen through
the gesture and refreshed on commit/cancel. Exact native red x30→17.0466→30
rollback now progresses x30→17.0466→15.7513 and commits; Undo and Escape restore
correctly. The initial unstyled fixture failed composition review because a stale
build CSS URL disappeared; final evidence uses copied settled styles/font assets.
Final failure polish hides disabled corner glyphs over missing-source panels and
provides truthful Retry instructions. Its bounded native rerun also passes.

Evidence: `/tmp/ossie-demo-crop-native-070/evidence/report.md`, final-candidate
PNG/JSON files, `warning-green.log` and `full-edge-handles.json`. All owned browser/
listeners terminate; temporary bundle/fonts/symlink/live index are removed. No
database, app record or user tab changed. Composition retains Doop's hierarchy,
shared themes, comparison and fixed actions; additional local-history controls
and full retained details require more internal scrolling than the static frames.
This is component proof, not full authenticated editor/server Save, actor-history
browser journey, player/Publish, six themes, touch or200% zoom acceptance. Four
nonoverlapping44px targets cannot fit a stage smaller than88px on both axes; no
such fit is claimed. Saved editor Crop controls and coherent rendering remain
required before slice070 is accepted. The complete goal continues; no push.
