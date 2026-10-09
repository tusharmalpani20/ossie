# Ossie documentation

These documents specify the **new Ossie product**. They do not inherit the older repository's architecture or skills. Accounts, Organizations, Projects, media, capture protocol, collaborative Document/Demo authoring, immutable Publications, public Links/embeds, analytics, Document exports and appearance settings are implemented with bounded verification. See [implemented behavior and verification](implementation-status.md) for current evidence and limitations. Slice entries below describe their checkpoint date; their older remaining-work lists are historical. A specification or Doop frame alone does not establish shipped behavior or release readiness.

Analytics connects Project, selected Document/Demo and individual Link cohorts. Document reporting is recorded in plans077–079; [Demo Link reporting/distribution](../plans/082-demo-public-links.md) and [combined Project/Demo summaries](../plans/083-demo-summary-project-analytics.md) record their own HTTP/browser evidence and limitations. Current release verification remains separate. No deployed service or GitHub push is claimed.

Start with the plain-language [Start here guide](start-here.md): purpose, user journeys, roles, data rules, feature-to-spec-to-Doop map, and an ordered build sequence. Then read the smallest governing specification for the feature you are building.

The [2026-10-01 independent reference audit](reference-audit-2026-10-01.md) records decision/frame coverage, corrections, and the Goal 2 handoff boundary.

Detailed reference order:

0. [Accepted product decisions (2026-10-01)](accepted-decisions-2026-10-01.md) record all 56 questionnaire answers and follow-up clarifications. The [decision traceability checklist](decision-traceability.md) maps each answer to its owning specification and affected Doop flow and records the completed static-reference checks. The [2026-09-30 decisions](accepted-decisions-2026-09-30.md) remain as historical context.

1. [Product direction](product.md), [detailed product specification](product-spec.md), [membership flow](membership-flow.md), and [Project Settings flow](project-settings-flow.md): purpose, roles, entities, permissions, invitations, ownership, entry, Projects, and settings.
2. [Capture and authoring](authoring-spec.md): extension, Media Library, Documents, Demos, editor and reader details. The [Document annotation contract](document-annotation-flow.md) specifies direct image editing and save recovery; [Document ordering](document-ordering-flow.md) covers block and section moves; [Document history](document-history-flow.md) covers audit inspection and restore; [Document reader navigation](document-reader-flow.md) covers Contents, Scroll, Slides, unavailable states, and analytics boundaries. The [extension contract](extension-spec.md) specifies one connected instance, capture states, recovery, and privacy. The [Demo authoring contract](demo-authoring-spec.md) expands the stage, inspector, navigation, and playback states; [Demo ordering](demo-ordering-flow.md) covers cross-Chapter moves and destination consequences.
3. [Distribution](distribution-spec.md): publication, links, embeds, exports, analytics, self-hosting preparation, and Remotion license boundary. The [distribution interaction contract](distribution-flows.md) expands controls, states, counting, and recovery.
4. [Architecture](architecture.md): current repo/runtime choices. The [self-hosting contract](self-hosting-spec.md) records later deployment and operator preparation; no operator UI or built-in backup workflow is in the initial scope. The [local HTTPS reference](local-https-reference.md) records verified nginx/auth/collaboration/public-media behavior and remaining release limits.
5. [Themes](themes.md), [appearance flow](appearance-flow.md), [design system](design-system.md), and [component atlas](component-atlas.md): original octopus, six themes, font and preview/save states, shared controls, invalid forms, select/combobox open states, motion.
6. [Screen inventory](screen-inventory.md), [design coverage ledger](design-coverage-ledger.md), [Doop design reference](design-reference.md), and [reviewed screen-map additions](doop-screen-map.md): required states, current coverage, viewports, flow proofs, and live canvas mapping.

The [2026-10-03 authoring clarification](accepted-decisions-2026-10-03.md) resolves populated Document Section deletion: delete its contained blocks with it and retain the whole Section for Undo/history. The retained whole-unit path is implemented and verified in [slice049](../plans/049-document-section-deletion.md).

The [2026-10-07 capture clarification](accepted-decisions-2026-10-07.md) resolves
Demo insertion continuation and one guarded batch Undo action for the inserting
author. Existing-Draft capture Start/Finish integration is implemented in
[slice088](../plans/088-existing-draft-capture.md); installed-extension
recording-to-Finish acceptance remains unverified under the recorded permission boundary.

The 2026-10-01 record settles initial sharing, public access, retention, and collection privacy. A stale **Open** label in an older document does not reopen it; update that document before implementing the affected feature. No AI product features are in scope.


The latest verified Demo checkpoint is [slice183: Crop editor and playback](../plans/183-demo-crop-editor-playback.md). Actual App Save/Clear, guarded Undo/Redo, recovery, proposal retirement, Guide correction through Publish and private reading pass. Valid cropped public playback has mounted iframe acceptance. The plan records exact setup, viewport and cleanup qualifications; broader application/release acceptance remains.


## Guide bubble appearance — slice062

[Plan062](../plans/062-demo-guide-appearance.md) implements preferred Automatic/Above/Right/Below/Left placement and pointer visibility on existing visible point Guides. Optional nondefault scalars preserve legacy canonical bytes and retained containers. Copied per-field review preserves independent peer edits; overlap and offline reconnect require explicit review. Native actor history composes with full Guide creation/deletion, while whole-unit source guards include appearance tombstones. Desktop/narrow browser acceptance, keyboard reading, private access clearing and required checks pass. Independent read-only revision238 proof verifies42 declared actions,238 atomic History/Audit entries,478 exact media claims and unchanged original history, receipts and media. The private editor preview adapts and scrolls long instructions without moving the selected target. Preview/playback, readable history/Restore, other Overlay kinds and distribution remain targets; the full application goal continues.


Current Document authoring composition is recorded in [slice128: ordered canvas and contextual inspector](../plans/128-document-canvas-inspector.md): all seven ordered blocks, exact-gap insertion and desktop/narrow details reuse the existing native editing and persistence paths. The plan distinguishes actual editor/browser evidence from remaining full-App, design and release work. Earlier direct Project image upload is recorded in [slice093](../plans/093-inline-project-image-upload.md). Full application work remains active; no GitHub push is claimed.


Current Demo editor header and full-App desktop editor layout corrections are
recorded in [slice135](../plans/135-demo-header-composition.md). Actual creation,
recovery, editor bounds and access checks pass; complete Doop alignment, Crop,
installed recording and supported release remain unfinished.


[Slice136](../plans/136-private-demo-preview-workspace.md) records the verified
full-App private Demo Preview width correction and native playback/return journey.
Full design, Crop, installed recording and supported release remain unfinished.


[Slice137](../plans/137-demo-secondary-actions.md) shares the guarded Draft More
menu with Demo in856865c; native e5c0a36 verifies actual full-App History/Back,
keyboard menus, Duplicate/Delete cancellation focus and competing Guide reviews.
Final App5/203, Demo2/95 and Document1/109 pass with required checks and exact
cleanup/main72/latest072/lease0/no fixture schemas. Actual desktop/narrow menu
and dialog captures were inspected against Doop. Menu Rename and fixed-footer
focus clearance remain targets, alongside full design, mixed Crop, installed
capture and supported release. Commits are local; the whole goal remains active.


[Slice138](../plans/138-draft-menu-rename.md) adds Rename to the shared Draft More
menu in `5c89353`, focusing the existing title field after menu closure. Actual
full-App keyboard checks at desktop/narrow preserve Document selection, select
Demo Draft details, clear bottom navigation and conserve saved SQL/media/analytics.
Final App 6/246, Demo 2/95 and Document 1/109 pass; required check and exact cleanup
confirm main 72/latest072, zero leases and no fixture schemas. Actual menu/focus
captures were inspected against Doop. General fixed-footer focus clearance, full
design/themes/devices, mixed Crop, installed capture and supported release remain.
All commits are local and the whole goal stays active.


[Slice139](../plans/139-workspace-footer-scroll-clearance.md) fixes native narrow
scrolling behind the fixed workspace navigation in `a7d7c10`. Actual 390/320 focus,
ShiftTab/Tab, pointer activation and Escape return now expose the Chapter/Screen
picker; prior Preview/Menu/Rename scrolling workarounds are removed. Final App
7/265 and required check pass, with conserved saved data and exact cleanup/main
72/latest072/lease0/no fixture schemas. Root inspected failure and final captures
against Doop. All-field, theme/device/zoom/safe-area acceptance, complete design,
mixed Crop, installed capture and supported release remain. Commits are local;
the whole goal remains active.


[Slice140](../plans/140-demo-narrow-inspector.md) is in progress: `160da34` moves
Guide destination proposal/review ownership above the future responsive inspector;
`3562b20` verifies current native invalid-URL correction, dirty guard and Cancel
without saved writes. Required checks and exact cleanup/main72/latest072/lease0
pass. Root inspected actual validation focus. The Demo sheet is still required
and not implemented; close/reopen, resize and local editor-state retention must
pass before that UI is accepted. Complete design/themes/devices, mixed Crop,
installed capture and supported release remain. The full goal remains active.
