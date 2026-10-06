# Demo Highlight overlays

Purpose: explain a screenshot target with a bounded outline or scrim without
creating a navigation action. This is the next small Demo authoring vertical
slice after CTA100; the complete application goal remains active.

## Governing contract and design

Read product/product-spec, authoring-spec and Demo authoring, distribution-spec,
architecture, themes/component atlas/screen inventory/design reference. Highlight
is explicitly a visual target with geometry, semantic color/intensity and optional
tooltip. Chapter/URL jumps already use Guide/CTA destinations. No trigger or
destination is invented for Highlight. Screen crop Open decisions remain open.

New actual Doop references, derived in separate frames from the existing CTA
stage/inspector: desktopJYkZjSPN4_, narrowxqws2o6d6_. Root streamed and reviewed both,
corrected the clipped desktop help and narrow display-font fallback. Fit: all
fields and44px footer actions fit. Spacing: grouped fields/help are distinct.
Hierarchy: Screen/Highlight/name/geometry readable. Contrast: purple/gold theme
tokens and explicit Not saved state. Alignment: repeated fields share edges.
Realism: Website redesign target and specific tooltip. Brand: original octopus.
These static populated references prove no runtime behavior. Reuse existing
Screen empty/loading/failure, stale/unknown review anatomy; inspect those actual
frames and add Highlight-specific variants before corresponding UI implementation.

## Data and source boundary

Canonical Highlight: id, type=highlight, title, tooltip, rect, style=outline|scrim,
intensity=low|medium|high, color=primary|highlight, enabled=true. Required title is
its accessible name (1–1000 Unicode characters, nonblank); optional plain tooltip
is0–4000 characters. Native title/tooltip use retained unformatted Y.Text and rect
uses a retained normalized four-field Y.Map. Permanent Screen owner/deleted flag
remain native metadata, omitted from canonical visible payload. Source geometry
is finite, positive-size and within bounds; decoding never repairs it. Tooltip
renders as text and is readable by keyboard focus as well as pointer, with safe
stage fitting; no HTML or script injection. Semantic theme tokens determine
color; three named emphasis values map to restrained border/scrim presentation.

Legacy Guide/CTA canonical ordering, absent defaults and native identities stay
exact. Hidden Highlights receive the same strict retained validation. All copying,
parent deletion/restore/replacement, readable history and current/historical/public
rendering preserve this visual payload. Navigation/readiness resolve only Guide
and CTA; Highlight contributes no Next/Finish edge. Highlight-only Screens remain
browsable. Existing Guide/CTA APIs explicitly reject Highlight IDs.

Implement the coherent mixed-overlay foundation first: native decoding and trusted
insertion helper, explicit copy/retained/navigation/history/player branches, raw
freeze and parent causal signatures before accepting the new union. No general
native write permission is opened merely by adding a type. Then add dedicated
Create/Delete/Save and retained inverses using existing serialized authoring/audit/
actor100 history patterns. A focused new migration owns receipts/sequences/fences;
do not apply it to the application database or reuse terminal acceptance cohorts.
Full purge integration remains source-only under the existing denied057 boundary.

## Server/client and UI

Project editors may author Highlights under existing Organization/Project/session
authority. Atomic authoring/history/audit/media-reference/receipt writes, current
generation/revision review, foreign-effect barriers and final lease/session checks
must match existing overlays. Actor UUID exact GET recovery never resends an
unknown write; retired rooms cannot merge/register history. Peer label edits and
native containers must survive own semantic Undo/Redo. Native label support, if
added, requires explicit visible-only guards, tombstone/container identity fences
and meaningful native Undo preflight before admission.

Reuse shared Button/Dialog/Field/Input/Select and existing rectangle stage keyboard/
pointer controls; no dependency or new general primitive needed. Loaded Screen
placement is local until named content/style/geometry review. Cancel restores
focus, confirmed creation selects/focuses its name. Selected Highlight offers only
effective fields. Numeric invalid/no-op proposals stay local; peer changes need
fresh review retaining proposals. Pending/unknown locks repeat/dismissal with Check;
offline/stale/media/permission failures keep truthful recovery/clearing behavior.
Desktop inspector and narrow sheet have fixed44px actions and internal scrolling.

## Verification and acceptance

Use focused RED tests for strict visible/hidden model, legacy byte compatibility,
independent copied containers, retained parent operations, actionable navigation,
raw/tombstone denial and parent causality. Implement/recheck one boundary at a
time; run bun run check before code checkpoints. Source tests are not SQL/browser
acceptance. Review any fresh disposable acceptance source and exact migrations
before one bounded root-only runtime; denied057/058 and terminal105–108 remain
excluded. Actual desktop/narrow keyboard/pointer, tooltip focus, invalid/error,
Save/Delete/Undo/Redo, peer/stale/unknown, media immutability and scoped accessibility
must have retained evidence. Record gaps and distinguish source, synthetic composed
rendering and actual persisted behavior. Use very small local focused commits.

Initial exclusions: Text notes, welcome/finish cards, new crop semantics, arbitrary
color/HTML, timed actions, AI, broad release/deployment claims. Continue subsequent
ordered build after this vertical slice; do not mark the application goal complete.


## Initial source checkpoint

The strict visible/hidden Highlight model, trusted bounded insertion helper, mixed-overlay copying, parent lifecycle preservation, navigation exclusion, publication readiness, readable history and passive themed renderer are implemented locally. Raw updates freeze every Highlight field, native container, scalar ownership and deleted text run; parent Screen causality includes equal-value visual round trips. The raw guard regression exposed a parent signature crash and now verifies the real admission boundary. Guide/CTA canonical bytes remain exact.

Replacement snapshots reconstruct literal Highlight labels/geometry without normalizing retained data. Saved-source duplication reviews count only visible Highlights and preserve original media dimensions; the regression first failed because the review omitted its Highlight count, then passed after the optional nonzero field was added. Existing server fixtures narrow to actual Guides before using Guide-only fields; no assertions or database checks were removed.

Root focused verification:89 tests/467 assertions across10 files, covering strict model, raw/native parent fences, mixed duplication, escaped readable rendering, playback/history, inbound replacement review and analytics exclusion. Portal compatibility review additionally reports122 tests/983 assertions and a successful typecheck. The required final workspace check is recorded after completion below. No Highlight authoring API, receipt migration, editor mutation or SQL/browser acceptance is claimed. Tooltip interaction, tiny target reachability and actual desktop/narrow renderer inspection are the next checks; separate fresh synthetic cohort109 preparation has begun. All terminal105–108 cohorts remain closed.

Required `bun run check` completed with exit0 after the final duplication-review change; existing bundle-size warnings remain. Logs: `/tmp/ossie-highlight-foundation-final-check-101.log` and `/tmp/ossie-highlight-foundation-root-final-101.log`. Local focused checkpoints: model `1bf6a28`, native/parent guards `215748d`, shared compatibility `22e5b5f`, saved reviews `8cc3d22`, passive renderer `ee45bf9`, editor/history `4c9b5f6`, parent reviews `888c88b`, explicit Guide boundaries `46da7fe`. The unrelated capture-destination test remains uncommitted. No push, migration or application completion is claimed.


## Retained lifecycle/settings and renderer follow-up

Local `328d01d` adds exact lifecycle contracts and budget-preflight retained helpers; `df2967c` verifies optional removed/restored parent Highlight counts. `32ad49d` adds separate full six-field Save settings/receipts preserving literal Unicode labels and native containers, rejecting effective no-ops and both retained budgets before live changes. Raw labels remain frozen. Root source checks92 tests/435 assertions across11 files pass and required workspace check exits0 before later route wiring.

Local `80d8b29` makes tooltip hit areas stage-fitted44px, preserves exact visual geometry, supports pointer travel and Escape, and restores target focus when dismissing a focused tooltip. Actual synthetic renderer110 acceptance is recorded in `/tmp/ossie-highlight-renderer-110/ACCEPTANCE.md`: desktop/narrow/320 fit, tiny geometry, six semantic themes, hover/keyboard scroll/Escape and action overlap verified; scoped axe zero violations with qualified overlap contrast incompletes.109 failed sandbox bind and remains terminal;110 browser/listener closed before deadline. Temporary compiled-base CSS import ordering and the reproduced dismissal specificity fix are documented. No persisted Highlight authoring/server/Public Link browser acceptance is established.

Dedicated server migrations063 lifecycle and064 Save receipts are source-only. Save reuses063’s full target/source/parent causal watermark, so no redundant watermark is added. Route/room/store atomic persistence wiring is being checked; injected service routes prove grammar/dispatch only. Valid maximum Unicode payloads first failed with CTA’s16KiB body bound; lifecycle64KiB and Save128KiB now fit strict scalar-limited labels (including escaped surrogate pairs). Project purge receipt scrubbing is source-only; no purge/057 execution or migration/runtime acceptance is claimed. Fresh111 acceptance preparation excludes057/058 and terminal cohorts explicitly.


## Dedicated server acceptance112

Checked local commits: lifecycle/server063 `d7e1aa8`, full Save/server064 `1b3ac96`, bounded routes/room/store/source-purge compatibility `139f40e`, canonical reader/fixed history names `70f7bcd`. Root injected/pure boundaries81/237 and current history/Unicode reader/routes27/249 pass; required full workspace check exits0. The canonical reader regression first rejected a valid Highlight, then accepted strict maximum Unicode while rejecting actions/native metadata/invalid visual payloads.

Initial111 stopped on package-directory CommonJS dependency resolution before fixture setup/SQL; launcher terminal records exit1 and no expiry. No fixture identity/schema/media was created;111 is never reopened. Fresh112 uses explicit Yjs .mjs/provider .esm.js independently loaded by root, with exact62 migrations001–056+059–064 and no057/058. Root sole launch id71719ea6-5c31-4665-af82-2233837fe957, parent312397/child312402, started2026-10-06T07:31:37.725Z, deadline07:41:37.725Z, completed07:31:45.116Z exit0/not expired.

Actual API/provider/PostgreSQL acceptance passes7 tests/312 assertions: Member Create/Remove/Restore, ordinary Delete retaining literal padded labels/full native containers, six-field Save/Undo/Redo preserving independent Owner Summary, source/latest UUID and proposal digest receipts, authority-before-GET/replay and zero-write denials, wrong Guide/CTA APIs, foreign Save and lifecycle equal-payload causal barriers, escaped1000/4000-scalar Unicode and both maximum Save bundles, final lease/session rollback of Draft/History/Audit/receipts/effect marks/claims. Success cases independently reconcile actor sequences/revisions/claim counts; original/thumbnail metadata and hashes stay unchanged where asserted. Strict receipt root rows remain immutable. Provider4003 close logs occur in owned connection teardown; completed fanout/native assertions passed.

Owned schema `ossie_highlight_api_112_62aa1a4bdb5245a09cd81ba05c9f7446`, media, providers and listeners closed successfully; fixture-terminal reports all cleanup true/failures[], root confirms owned media path absent. No production migration, public Link/capture/purge execution or old resource reuse.112 is terminal. Raw WS denial, source-image replacement, generation retirement, full purge/publication and actual browser editor authoring remain unverified by this API suite. Source and logs remain in `/tmp/ossie-highlight-api-112`. Client lifecycle is separately source-tested18/118 and remains unmounted pending hook/actor100 integration.


## Client and mounted source integration

Local lifecycle client `bd48375`, full Save client `a840399`, actor chronology `edc1255`, current-room hook/actions `e5de72d`, shared stage controls `70697f8` are checked. Lifecycle/Save controllers32/213 and facade/history19/168 focused root assertions pass. Broader history209/2159 passes in agent verification. Required integration check exits0 at `/tmp/ossie-highlight-editor-integration-check-101.log`; an earlier workspace check overlapped the history agent's expected missing-API RED tests and was rerun after implementation. Original callback positions remain exact, new Highlight callbacks24/25 append. Public history types were extracted with compatible re-exports; hook967/history975 lines stay below1000.

Root inspected all eight recovery Doop frames recorded in design-reference/screen map. UI source now mounts local rectangle placement, Add/Delete/full six-field Save, literal scalar-counted fields, current saved comparison, fixed-footer Check for unknown Save, explicit review after failure/staleness and confirmed focus/selection wiring. Numeric invalid proposals remain local; raw Highlight labels stay frozen and use dedicated Save. Highlight editor selection uses shared Button while playback remains passive. CTA rectangle math/handles are reused with explicit Highlight labels; no new dependencies/primitives.

Root UI source43 tests/293 assertions pass, covering scalar maximum/literal labels/untouched numeric precision, geometry bounds, renderer selection/default playback, shared rectangle gestures and client lifecycle/Save. Required UI workspace check exits0 at `/tmp/ossie-highlight-authoring-ui-check-101.log` before later style/review fixes. These are source checks, not mounted browser interaction proof. Fresh113 browser acceptance preparation has begun; none of its runtime/SQL/browser has launched. Actual focus, pointer/keyboard, desktop/narrow dialogs, unknown/stale/failure and persisted authoring/history evidence remains required before slice closeout. All old terminal cohorts and denied057/058 remain excluded.

Final source-only UI check exits0 at `/tmp/ossie-highlight-authoring-final-source-check-101.log` after the semantic CSS/fixed-footer review and Cancel focus changes. Local `2f93f9e` stores shared literal fields/geometry validation and `820319d` mounts the dialogs/editor controls. Final focused root26 tests/216 assertions pass. Independent composed UI source review found no blocking defect and identified mounted focus, numeric parent effects, interrupted preparation and peer-proposal retention for actual113 checks. All required code checkpoints remain local; no browser authoring completion is claimed.


## Actual mounted editor checkpoint113

Fresh root-only cohort113 launched at 2026-10-06T07:55:23.214Z with the immutable
20-minute deadline08:15:23.214Z. Only the owned loopback schema
`ossie_highlight_editor_113_25dbbca21c194ed5873eca02c8fa2db7` executed literal
migrations001–056+059–064. No057/058, Capture admission, Publication/Link, purge,
replacement or crop mutation ran. Genuine protected landscape/portrait uploads and
a mixed Guide/CTA/Highlight seed support the production app/server/provider.

Actual Member UI performed full six-field Save, sequential confirmed Undo and
Redo, Delete, then Undo Delete. Name `  Reviewed 🐙 project  ` and tooltip
`<script>literal text</script> 🧭` remain literal, with scrim/high/primary and the
original rectangle. The fixture replaced one committed Save response with503;
fields/dismissal stayed locked, fixed-footer Check recovered the exact operation
without another POST, and focus returned to the selected Edit Highlight button.
Deletion focused the owning Screen heading; restore recovered the full payload.
The separate Owner browser received the changed visible label and reported saved.
Local Add placement cancellation wrote nothing; confirmed Create is still pending.

Actual390×844 and320×568 dialogs fit without horizontal document overflow. Save is
disabled for a no-op; Width99 at X6 is rejected locally with the named bounds error
and focus on Width. Cancellation returns to Edit Highlight and writes nothing.
Screenshots under `/tmp/ossie-highlight-editor-113` were visually reviewed against
the previously inspected Doop anatomy: purple shared controls, grouped appearance,
internal body scroll, fixed footer and literal text. The320px scoped axe result is
24 passes, zero violations, one incomplete contrast rule affecting two nodes.
Visual inspection does not replace exhaustive contrast/touch/zoom verification.

Independent declarations derive every full intermediate/final Draft and retained
Highlight from the initial seed and intended literals, with operation metadata
checked separately. Offline verification passes all five actions: finalrevision6,
six matching History/Audit records, three Save receipts, two lifecycle receipts,
14 exact Draft/history media claims, unchanged originals/thumbnails, retained
native identities, exact inverse roots/latest/digests and one POST per Save UUID.
Invalid/no-op/review/Check actions add no commit. Observer media checks are settled
read-only observations; no concurrent media writer was permitted. Evidence:
`declarations.json`, `final-observation.json`, `verification.json`, screenshots and
`a11y-invalid-320.json`, all outside Git. No private authentication is recorded here.

Both own browsers closed. Guarded runtime close completed08:08:41.983Z before the
deadline, launcherexit0/notexpired; server/collaboration/schema/media/privateAuth
cleanup flags are true with no failures. Cohort113 is terminal and must not be
reused. Browser snapshot delays recovered; a transient automatic reviewer capacity
failure did not execute an action or constitute an unsafe-action determination.

Remaining mounted proof: confirmed Create/inverses, peer changes during retained
local proposal/fresh review, interrupted preparation, permission/generation/media
loss, touch/zoom/all themes and publication integration. Prior source/final required
check remains green; this increment changes documentation only. The complete
application goal continues, all checkpoints remain local and denied boundaries
remain unchanged.


## Actual creation and peer-review checkpoint114

Fresh isolated114 launched08:13:15.339Z, fixeddeadline08:33:15.339Z, with only owned
`ossie_highlight_editor_114_7f58e52a9c6749578a60f2dd24598a49` and literal62 migrations
001–056+059–064. All previous cohorts remain terminal; no denied057/058 or public
mutation ran. Root alone launched runtime and own fresh Owner/Member browsers.

Member retained a local full proposal while Owner changed the same Highlight.
Actual fields preserved Member review 🐙 / Member retained proposal / outline /
low / primary / rect .06,.4,.4,.25. Current saved comparison separately showed
Owner current 🐙 / Owner reviewed value / scrim / high / primary / original rect.
Save was replaced with explicit Review current Highlight; the complete before/after
read-only snapshots of that fresh review are identical. Member Save then Undo
restores the freshly reviewed Owner bundle; Redo restores the Member proposal.

Member created New review area / Plain text target 🧭 / outline / medium /
highlight / rect .3,.3,.3,.2 at the existing landscape end gap. Confirmed Create
focuses its allocated Edit Highlight button. Sequential insertion Undo/Redo
preserves that same map/title/tooltip/rect and returns focus to the same button.
Keyboard placement ArrowRight then Escape cancels locally and returns Add Highlight
focus; movement coordinates were not separately measured. An Owner local proposal
also survives the peer's insertion Undo and receives explicit fresh review at390px;
Cancel discards it without a commit.

Root visually reviewed desktop1280×800 peer review, narrow390×844 Create and the
settled narrow stale review against inspected Doop anatomy. No horizontal document
overflow; fixed footer, grouped fields and internal scroll remain usable. The first
immediate-resize stale screenshot captured the previous wide layout before it
settled and is excluded from fit proof; the replacement awaits actual dialog bounds
and fresh-review state. Scoped settled-narrow axe:24 passes/zero violations/one
incomplete contrast rule. This is not exhaustive contrast/touch/zoom proof.

Independent literal seven-action plan verifies every whole intermediate/final
Draft, actor, proposal hash, immutable inverse root/latest fence, original and
created native identity, protected upload metadata/file hashes and exact claims.
Finalrevision8 has eight matching History/Audit rows, four Save receipts, three
lifecycle receipts,18 claims and zero response faults/repeated Save POSTs. New
native identities come only from the immediate post-Create revision6 observation;
expected payloads never copy final/History observations. Evidence remains private
outside Git under `/tmp/ossie-highlight-editor-114`, including source declarations,
created-state/final-observation/verification and screenshots/axe.

Both own browsers closed. Guarded cleanup08:17:53.795Z precedes deadline, launcher
exit0/notexpired; server/collaboration/schema/media/privateAuth all true, nofailures.
114 is terminal. No code changed after the prior required green workspace check.
Create/Delete/Save and their actor inverses now have actual mounted acceptance.
Interrupted preparation, live access/generation/media loss, unknown inverses,
all-theme touch/zoom, public integration and source-purge remain qualified gaps.
Continue the ordered build with Text notes; the full application is not complete.
