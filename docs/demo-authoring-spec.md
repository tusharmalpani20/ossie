# Demo authoring and playback interaction contract

Status: detailed design target, not shipped behavior. This expands [authoring-spec.md](authoring-spec.md). The first release is a screenshot-based, guided Demo made from Project Media Assets; it has no AI copy, voice, video avatar, or generated interaction.

Implemented subset: [slice051](../plans/051-demo-screen-library-insertion.md) adds existing same-Project Library images to existing Chapters at explicitly reviewed adjacent gaps. The dedicated responsive editor shows protected uncropped Screens, native title/alt labels, existing captured Guide labels/read-only points, live presence and actor100-action insertion/native Undo/Redo. New Screens have no Overlays; GIFs display as stills. Retained hidden Screens preserve native identity and media for Undo/history. Exact unknown outcomes use Check without resend; peer changes require explicit position review. Screen and Chapter deletion ship in slices055/056 below; new Overlay geometry/destinations, Preview, whole-Demo history/Restore and publishing remain targets. Screen moves ship in slice053 and Chapter moves in slice054 below. The narrow implementation uses the shared bottom sheet for review and a stacked inspector; the plan records actual Doop comparison and verification limits.

## Demo data and editing boundaries

A Demo belongs to exactly one Project and has a mutable Draft, zero or more immutable Publications, audit events, title, summary, optional cover, current internal Organization theme for editing, ordered Chapters, ordered Screens, and ordered Overlays per Screen. A Screen references one immutable Project Media Asset and records intrinsic width/height plus presentation crop or fit settings. An Overlay stores type, text/accessibility labels, normalized target geometry, click trigger, destination, visual style, and enabled state where relevant. A Draft edit is not visible through existing Shared Links until a separate Publish decision creates a new Publication. Public playback uses the Organization's current publication theme, with no per-Demo override.

The editor must show **what will happen to a viewer**. The selected Screen and Overlay have one source of truth for stage geometry and inspector values. Updating either updates the other; there is no hidden second set of coordinates. Target geometry is relative to the source image bounds, clamped on resize/crop changes, and preserved across editor zoom. A viewer at a different viewport must see the hotspot attached to the same captured target rather than a fixed page pixel.

Authored Welcome/Finish cards use a media-free ordered Screen with a title, safe
rich body and one explicit accessible CTA. The action appears in normal flow;
it has no screenshot geometry controls. Entering a Finish card alone does not
complete playback: its Finish action does. A Welcome is the start only when it
occupies the first Screen of the first Chapter. Creating a card does not rewrite
existing captured destinations. [Plan109](../plans/109-demo-authored-cards.md)
records locally verified saved-model, guarded creation/recovery, authenticated
body/action/history, media-free immutable Publish/public reading/Restore and
explicit public Finish analytics. Desktop/narrow native editor acceptance passes;
private card Preview and Welcome destination/style settings also pass native
authenticated checks, including retained editor selection/Undo and zero public
analytics. Broader App-shell/theme/zoom/touch and release acceptance remain;
these checkpoints do not establish complete release readiness.

## Ways to begin

| Start path | First state | Result |
| --- | --- | --- |
| New blank Demo | Title/summary prompt and a real empty stage | Add screenshot from Project Media Library, upload, or capture |
| Save extension capture as Demo | Review ordered captured Screens and destination Project | Each screenshot enters that Project's Media Library; Demo Screen references asset ID |
| Add to an existing Draft | Choose an authorized Demo in the same Project and destination Chapter/position | New Screens insert at the chosen position; existing Publication is unchanged |
| Duplicate Demo | Name a new Draft and copy references safely | Project boundaries and media usage references remain accurate |

The blank editor should offer a primary **Add first screen** action, not a disabled canvas full of controls. A missing/unreadable Screen asset shows a repair action to authorized editors and blocks publishing; it is never silently omitted.

## Desktop and narrow composition

[Slice142](../plans/142-demo-outline-thumbnails.md) locally implements canonical
numbered protected Screen thumbnails and titles in the desktop rail and existing
accessible narrow picker. Welcome/Finish previews are media-free. Explicit Retry
retains row focus, missing thumbnails leave a permitted editor intact, and real
Member access loss clears private context. Native1280/390/320 numbering, recovery,
cards and media-lifetime acceptance passes with saved data conserved for navigation.
These source-image previews do not establish unfinished mixed Crop presentation;
full theme/device/zoom/touch and release acceptance remain.

Desktop has a fixed header, compact editing toolbar, central screenshot stage, and settings opened on demand. A collapsible horizontal thumbnail strip groups existing Screens by Chapter; choosing a Screen changes the canvas without opening settings. Selected Guide titles and bodies edit directly in their anchored bubble using the existing autosave bindings. Its settings icon opens the same fields plus destination, accessibility, and advanced position/appearance controls in a sheet at every width. Fit stage avoids an inner screenshot scrollbar; explicit zoom retains panning. The header Contents icon opens the Chapter/Screen outline on demand, including Chapter and Demo-end insertion controls. Header actions and Undo/Redo use icons with hover and focus labels. Settled save status and Undo-session guidance are visually hidden; errors and recovery controls remain visible. Header shows the Demo title, contextual status, Preview, Publish/Share where permitted, and a menu for rename, duplicate, history, and delete. The Contents outline groups Screens by Chapter, displays numbered thumbnails and titles, and has Add Screen controls at chapter boundaries and at the end. Stage scales the capture without changing normalized overlay geometry; zoom is for editing, not a content mutation. Settings only show controls valid for the selection. The screenshot owns the available editor width; there is no permanent details rail.

At 390px, keep the stage readable and the active Screen obvious. Selected Guide fields sit directly below the screenshot, preserving the image and target rather than squeezing inputs inside a small bubble. Contents uses the same accessible Screen/Chapter picker; settings use the same on-demand sheet with their own scroll area and existing Apply/Close actions. Do not shrink all three desktop columns into a tiny view. When a sheet opens, focus moves to its heading or first field; closing returns focus to the selected overlay or rail item. Dragging has a keyboard alternative, and touch targets remain at least 44px.

## Screen and Chapter operations

[Slice145](../plans/145-contextual-demo-editor-tools.md) locally composes
selection-relative Add Screen, image-only Guide/Highlight/Text note/CTA and
existing zoom in one contextual tool group. The active creation/position proposal
and selected Overlay have truthful labels from existing state. Shared controls
retain full accessible names,44px targets, admission guards and reviewed actions;
selection/Cancel retain zoom and loaded-image identity. Cards/empty Chapters omit
image tools; media failure disables placement while preserving recovery/insertion.
Actual desktop/390/320 tools, affected Demo/card and full-App checks pass. Direct
rectangle manipulation, complete theme/device design and release remain.

[Slice144](../plans/144-persistent-desktop-editor-header.md) locally keeps the
shared desktop Document/Demo identity, existing actions and compact save summary
visible while scrolling. Detailed live recovery, presence and help stay normal
flow. Measured header clearance protects focused fields and is retired on leaving
the editor. Narrow remains normal flow. Actual scroll/menu/focus, real disconnect/
reconnect, Preview/history disposal and required checks pass; full compact toolbar,
theme/device and release acceptance remain.

[Slice143](../plans/143-demo-chapter-insertion-boundaries.md) locally adds named
Chapter-end rows and explicit Demo-end entry in the desktop rail/narrow picker,
including empty Chapters. Clicked canonical gaps remain independent of selection;
existing Screenshot/upload/card reviews and server guards remain authoritative.
Peer changes require explicit fresh position review with retained local content.
Native desktop/390/320 focus/gap checks, real peer insertion and author Undo,
thumbnail/card regressions and required workspace check pass. Full design/device
and release acceptance remain; no deployment is claimed.

Add Screen options: capture a new browser step; select an existing Project asset; upload a new screenshot; duplicate the selected Screen; create an optional welcome/finish card from ordinary editor controls. Show the target Chapter and insertion position before confirming. Each saved upload enters the Media Library. A selected Screen supports rename/caption, replace screenshot, crop/fit, duplicate, move, and delete. Replace prompts whether existing overlays should be kept and previews coordinate impact; an overlay that no longer fits needs correction before Publish. Delete names the Screen and warns about inbound destinations from other Screens and whether a Publication still references its media; it does not delete the Media Asset automatically.

Reordering Screens updates displayed step numbering and **validates** explicit destinations. A destination by durable Screen ID must keep pointing to its intended Screen; a “next Screen” destination follows the new sequence. Moving between Chapters updates the Contents rail and chapter entry point. Keep an empty Chapter in the Draft until explicitly deleted; block Publish when navigation would be invalid. Session Undo/Redo covers 100 grouped local editing actions, actor-scoped in collaboration, and remains separate from persisted history.

The [Demo ordering flow](demo-ordering-flow.md) defines the cross-Chapter move chooser, destination consequences, save recovery, audit meaning, and keyboard path. Live co-editing and presence are accepted; its older unresolved undo/concurrency notes are superseded by the [2026-10-01 decisions](accepted-decisions-2026-10-01.md).

**Accepted Crop clarification (2026-10-08):** a crop that excludes a Guide's target
point preserves that source-relative point in the repairable Draft. Require its
correction before Publish; do not move it to a crop edge or remove the Guide.
This supersedes the older general crop-clamping statement for Guide points.
Original pixels and existing Publications remain unchanged. See the
[accepted decision](accepted-decisions-2026-10-08.md) and
[plan070](../plans/070-demo-screen-crop.md); local server Save/Clear and guarded
inverses now preserve all source geometry with real PostgreSQL/live-room checks.
Shared Publish readiness now names excluded Guides at their exact point repair location; the private review selects that Guide and focuses its position field. Crop controls/player and full editor acceptance remain required.

**Accepted rectangular-Overlay Crop clarification (2026-10-09):** clip CTA buttons,
Highlights and Text notes at the crop boundary, showing only their intersecting
portion and hiding those entirely outside it. Preserve original source-relative
geometry so expanding or clearing the crop restores them. Clipping or hiding these
rectangles alone does not block Publish. This supersedes general crop-clamping
language for those Overlays; the excluded-Guide correction rule above remains.
See the [accepted decision](accepted-decisions-2026-10-09.md). This is a product
target; coherent App Save, stage/player and Publish acceptance remain required.

## Overlay types and inspector

**Accepted crop interaction (2026-11-09):** edit the crop directly on the full
screenshot in the Demo stage, with drag/corner handles, keyboard adjustment,
local Undo/Redo, Cancel and one explicit Save. Before saving a crop that excludes
a Guide point or cuts off any part of a CTA, Highlight or Text note rectangle,
list those items and ask whether to remove them. No cancels the crop and leaves
the saved Screen unchanged. Yes saves the crop and removes exactly the reviewed
items in one guarded action; actor Undo restores both together. Keep the original
image and retained native Overlay content for Undo/history. This replaces the
older retention-only interaction for newly confirmed crop saves; existing saved
crops and Publications keep their existing presentation until explicitly edited.

| Type | Stage treatment | Inspector fields and validation |
| --- | --- | --- |
| Guide bubble/hotspot | Anchored bubble or marker near a screenshot target, with visible selected handles | Title/body, target, placement, pointer visibility, trigger, destination, accessible text |
| Highlight | Bounded outline/scrim around target | Target geometry, visual intensity/color token, optional screen-reader description; maintain screenshot legibility |
| Text note | Readable caption on stage | Rich text subset, placement, contrast, accessible text; no script/HTML injection |
| CTA button | Clear call-to-action within Demo frame | Button text, next/Screen/Chapter/URL/end destination, theme style, accessible name |
| Chapter jump | Navigation prompt or control | Existing Chapter destination and label; prevent deleted destination |
| URL jump | Explicit outbound action | Absolute HTTPS URL or allowed localhost test URL, target behavior, safe rel, readable destination copy |

An Overlay's target is drawn and resized on the stage with visible handles. Keyboard users can select it, move by arrow keys, resize with documented modifiers or numeric fields, and exit manipulation. “Precise position” is an advanced inspector fallback, not the primary edit path. The stage must show when an overlay is outside safe bounds or covers essential screenshot content. Inspector tabs/sections: Content, Action, Position, Appearance, Accessibility. Do not show unsupported timing, voiceover, or AI controls.

Destination selector is a mutually exclusive group: next Screen; specific Screen; Chapter; external URL; complete Demo. The conditional target field appears only for the chosen destination. In edit mode, the chosen destination and current resolved target must be shown together. Invalid or deleted destinations get an inline error and an item in Publish validation. CTA and hotspot preview use the same navigation logic as the public reader.

[Slice147](../plans/147-demo-overlay-stage-position.md) adds direct saved CTA,
Highlight and Text note position entry from screenshot targets: click selects,
double-click or F2 opens the existing move/resize proposal, and the selected
stage toolbar offers Edit position. Inspector edit controls remain available.
Cancel returns to the visible scoped invoker; active handles stay above saved
captions/buttons. Desktop/narrow native entry, pointer/keyboard handles, cancellation
and one real Text note Save/guarded Undo were verified. Full design, themes,
touch/zoom and mixed Crop acceptance remain required.

## Toolbar and autosave

The default toolbar focuses on Add Screen, Guide, Highlight, Text, CTA, Zoom, and Preview; specialized tools appear only when the selected asset/overlay supports them. Icon-only tools need labels/tooltips and a persistent selected state. One stage interaction mode is active at a time: select, place target, or adjust crop. Escape cancels placement without deleting existing overlays. Selected screenshot/overlay is visible in rail, stage, and inspector with a matching label.

Autosave after an editing pause and on navigation. Show **Saving…**, **Saved**, **Unsaved changes**, and **Save failed** as distinct states. On failure, keep edits on screen, offer Retry, and warn before leaving. Live co-editing and presence use authenticated Project rooms, ephemeral cursor state, and PostgreSQL-persisted edits; never silently overwrite another editor's work. Record a truthful Audit Event for each persisted operation, including actor, object, time, and concise change summary. Edit locking is deferred.

## Preview, publication, and viewing

[Slice064](../plans/064-demo-history-inspection.md) implements private saved-history inspection for Admins, Owners and Members: searchable events, actor/type filters, pagination and retained before/after Chapter/Screen/Guide fields, identity/order, media identity and destination consequences. Saved-Draft and guarded editor entry share current authorization; leaving the editor ends its browser-memory Undo session. Desktop list/detail and narrow separate details, keyboard pagination/Back, full historical Unicode text, Retry/stale-read disposal and session-loss clearing were verified. Strict read-only proofs preserve all retained native/history/audit/receipt/media state. Whole-Demo Restore and historical playback remain targets; the plan records accessibility, zoom and theme limits.

[Slice063](../plans/063-demo-private-preview.md) implements private saved-Draft Preview for supported point Guides, with explicit Finish/restart, actual-path Previous, sequential browsing, named Chapter/Guide navigation and protected media. Desktop/narrow acceptance verifies missing start, browsing/Finish, peer snapshot refresh, retained editor selection/Undo/Redo, portrait geometry, outbound/broken destinations, loading/Retry, private reload, disconnected Back and access clearing. Independently declared synthetic edits and read-response simulations preserve original history, receipts and media; the plan records exact evidence and native zoom/all-theme coverage limits. Public playback and publishing remain targets.

Preview plays the current Draft in a clearly labelled non-public route and does not create public analytics events. It tests start, next/back, Chapter jump, CTA, exit, and completion with keyboard and touch. The author can return to the same selected Screen. Publishing validates title, start Screen, all referenced media, hotspot accessibility text, outbound URL format, every destination, and a reachable completion path. The list of failures links to exact Screens/Overlays. Only Organization Admin or Project Owner may Publish under the current role matrix.

A Publication captures ordered Chapters, Screens, Overlays, and media references. Guided public playback uses the Organization's current **publication** theme and font, with a welcome state when it is the first Screen of the first Chapter, a visible progress/step label, previous/next control, Chapter navigation where enabled, a clear external-link indication, and a defined Finish/completion state. There is no timed auto-advance initially. In an embed, the viewer has an obvious close/exit path and keyboard focus does not become trapped in the iframe. Narrow playback adapts bubble placement and button size instead of scaling the desktop bubble until unreadable.

## States and failure handling

| Situation | Show | Recovery |
| --- | --- | --- |
| Empty Demo | No screenshot stage, useful empty illustration, Add first Screen | Upload, select media, or capture |
| Screen loading | Stage-shaped skeleton and current Screen title | Wait; retry on fetch failure |
| Capture/upload failed | Reason and whether local source remains | Retry without duplicate Media Asset |
| Missing media | Broken asset warning attached to Screen, not a blank stage | Replace or restore referenced asset; block Publish |
| Project Member cannot publish | Keep Draft editing available; hide or disable Publish with the role explanation | Ask a Project Owner or Organization Admin to publish |
| Project access denied or lost during editing | Replace the private Draft, screenshot, title, Project/Organization names, and editor controls with a safe access screen; do not offer a read-only Draft or claim unsaved work reached the server | Browse available Projects, switch Organization, or ask a Project Owner/Admin for access |
| Placement cancelled | Existing Overlays untouched | Select another tool |
| Target out of bounds | Stage outline and inspector error | Drag/keyboard nudge or reset position |
| Broken destination | Specific Overlay/Screen named in error and Publish checklist | Choose valid destination |
| Save failed/offline | Local edits remain visibly unsaved | Retry; leave confirmation |
| Delete Screen | Named confirmation with inbound links and media usage note | Cancel or confirm and repair routes |
| Publish pending/failed | Explicit pending state, no phantom Publication | Retry after resolving cause |
| Public Link unavailable | Generic viewer-safe state without private Demo details | Ask sharer for current Link |

An access-denied Demo library uses the same safe context rule: no previously selected Organization/Project name in its header, breadcrumb, or project-scoped navigation. A denied route may explain that access changed, but must not show a cached capture, Screen title, Draft data, member list, or counts. The original octopus stays as application branding; the lock art is a separate theme-swappable SVG.

## Accepted boundaries and proof

Timed auto-advance and per-Demo theme override are deferred. Project Members cannot delete a Demo; only a Project Owner or Organization Admin can. Undo starts with 100 grouped in-memory actions. Keep restorable Draft history until Project purge. Demo video, audio/video, and GIF export are deferred, with no core Remotion dependency. The current editor must not imply those capabilities are included.

Before implementation is accepted, use synthetic Screens at two source aspect ratios and test drag/resize, keyboard movement, stage zoom, replacement/crop, Chapter reorder, broken destination validation, offline save, permission loss, Draft preview, Publish, desktop/narrow playback, and media reference protection. Compare browser behavior to the indexed Doop frames. A static screenshot is composition evidence only.


## Implemented empty Chapter creation

[Slice052](../plans/052-demo-chapter-creation.md) adds a named empty Chapter after the selected Chapter or at Demo end when Draft details is selected. Required title and human adjacent-gap review precede creation; stale names/order require explicit fresh review. Confirmed creation selects/focuses the native Chapter title. Chapters begin without Screens or new assets; existing Library Screen insertion can populate them. Actor title/Chapter/Screen history composes safely, retains hidden units and refuses foreign target effects even after peer Undo. Exact unknown recovery, offline retention and access clearing are verified. Chapter moves and ordinary deletion ship in slices054/056; broader Overlay/Preview/Publish behavior remains a target.


## Retained Screen moves — slice053

[Slice053](../plans/053-demo-screen-moves.md) implements explicit within- and cross-Chapter moves for captured and Library Screens. Fresh named source/destination gaps exclude the moving Screen; confirmation retains its selection, native containers, original image and every captured Guide. The chooser shows changed Next targets and Demo start. An empty leading Chapter and terminal Next remain repairable Draft navigation issues naming the Chapter/Screen/Guide; no destination is silently rewritten. Preview, playback, explicit-ID destinations and Publications remain future.

Move, insertion and native labels compose in actor100 browser-memory history. Immutable full Screen/from/to/actor/source/anchor guards refuse foreign target effects even after round trips; harmless sibling changes do not become target moves. Pending/unknown freezes the reviewed proposal and uses exact actor UUID Check without resend, including generation retirement. Peer changes require explicit fresh review; access loss clears private context. The plan records actual two-account desktop/narrow proof and shared scrolling-sheet/presence-header deviations from static Doop.


## Implemented Chapter ordering — slice054

Visible populated/captured and empty Chapters move through explicit named position review with Next/start consequences. Confirmation retains current editor selection/focus. Source-linked actor100 ordering Undo/Redo preserves current peer titles/children; foreign target Chapter position/lifecycle round trips block older inverses. Empty-first and terminal-Next issues remain repairable. Exact GET-only unknown recovery and fresh stale review share existing serialization/authority/generation boundaries. See [plan054](../plans/054-demo-chapter-moves.md) for runtime evidence and limitations. Ordinary Screen/Chapter deletion ships in slices055/056; overlay authoring, playback/Preview, Restore and publishing remain targets.


## Ordinary Demo Screen deletion — slice055

[Plan055](../plans/055-demo-screen-deletion.md) implements reviewed deletion of captured and Library Screens for Project editors, retaining their complete native Guide payloads and originals for actor Undo/history. Empty Chapters survive. Full snapshot/revision/gap review, fresh peer review and GET-only unknown recovery share existing collaboration boundaries. Undo/Redo retain native identity and refuse foreign effects after immutable original anchors. Required check and shared187/client436/affected server192 tests pass; actual two-account desktop/narrow and read-only revision60 proof verify60 atomic History/Audit points,122 exact claims and unchanged original media. The plan records evidence and coverage limits. Chapter deletion ships in slice056 below; broader Overlay/destination authoring, Preview/playback, whole-Demo history/Restore and publishing remain future.


## Ordinary Demo Chapter deletion — slice056

[Plan056](../plans/056-demo-chapter-deletion.md) implements named populated/empty Chapter deletion for authorized Project editors, retaining the complete ordered visible Screen/Guide unit and originals. At least one active Chapter remains; independently hidden Screens are excluded. Full reviewed snapshot/revision/gap, explicit stale re-review and GET-only unknown recovery use existing collaboration boundaries. Actor100 Undo/Redo retains native containers and permanent captured parent/child adoption, with immutable source/ownership barriers; Next/Finish destinations remain unchanged and broken Draft navigation stays repairable. Whole-Demo Delete/Restore, broader Overlay/destination authoring, Preview/playback and publishing remain future.


## Captured Guide position editing — slice057

[Plan057](../plans/057-demo-guide-position.md) implements normalized point movement for existing visible captured Guides using drag, Arrow/Shift+Arrow and explicit percentage Apply. Native actor100 Undo preserves peer coordinates; stale numeric proposals require fresh review, and offline applied edits use existing autosave recovery. Point containers, labels, destinations, Screen/Chapter order and protected originals remain intact. Required checks and two-account desktop/narrow tests pass; the final generation1/revision95 proof verifies95 atomic History/Audit entries and192 media claims with all test coordinates restored. New Overlays, body/style/destination authoring, Preview/playback and publishing remain targets. The plan records precise coverage and limitations.


## Guide destinations and navigation repair — slice058

[Plan058](../plans/058-demo-guide-destinations.md) implements Next, specific Screen, Chapter, external URL and Finish for existing visible Guides. Named current resolution remains separate from local proposals; missing targets are retained for explicit repair and Undo. Serialized actor operations preserve native containers/media/peer point edits, reject raw ownership rewrites, and support fresh stale/offline review and exact GET-only unknown recovery. Required checks, actual two-account desktop/narrow acceptance and read-only revision117 History/Audit/media proof pass. New Overlays/body/style editing, Preview/playback/history/Restore and publication remain future.


## Optional Guide body editing — slice059

[Plan059](../plans/059-demo-guide-bodies.md) implements plain optional multiline bodies on existing visible Guides with native autosave and actor Undo/Redo. Trusted initial room preparation preserves old empty canonical payloads and immutable history; raw container adoption/replacement and hidden ownership edits reject. Peer body text survives own native Undo and destination Undo. Required checks and actual two-account desktop/narrow acceptance pass, including local validation, offline recovery and private access clearing. Read-only revision130 proof verifies130 atomic History/Audit points,262 retained media claims, restored bodies/routes and unchanged earlier receipts, native containers and protected originals. New Guide creation/style, Preview/playback/history/Restore and publishing remain targets.


## Point Guide creation — slice060

[Plan060](../plans/060-demo-guide-creation.md) implements local pointer/keyboard placement on a loaded visible Screen and explicit required title/accessibility review with named initial Next/Finish destination. Managed Guides retain owner/lifecycle metadata and full native containers when creation Undo hides them; Redo restores the same identity. Atomic actor receipts, peer causality, stale/offline fresh review and GET-only uncertain recovery are verified. Required checks, two-account desktop/narrow QA and read-only revision150 proof pass:150 History/Audit entries,302 image claims, two new Guides hidden, earlier sources and protected originals preserved. Ordinary Guide deletion controls, appearance/other Overlay kinds, Preview/playback/history/Restore and publication remain future; the full application goal continues.


## Ordinary Guide deletion — slice061

[Plan061](../plans/061-demo-guide-deletion.md) implements full captured/managed Guide review and retained deletion for Project editors. Undo restores the same Guide, including padded labels, body, point and destination; native edits and creation/deletion retain independent actor chronology. Frozen stale/offline review requires explicit refresh, and unknown outcomes use exact GET without resending Delete. Foreign delete/restore round trips fence older history. Required checks, two-account desktop/narrow QA and scoped accessibility audits pass. Independent read-only revision196 proof verifies196 atomic History/Audit entries,394 retained media claims, preserved native containers, earlier receipts and protected originals. Appearance, Preview/playback, readable history/Restore and distribution remain targets; the complete application goal continues.


## Guide bubble appearance — slice062

[Plan062](../plans/062-demo-guide-appearance.md) implements preferred Automatic/Above/Right/Below/Left placement and pointer visibility on existing visible point Guides. Optional nondefault scalars preserve legacy canonical bytes and retained containers. Copied per-field review preserves independent peer edits; overlap and offline reconnect require explicit review. Native actor history composes with full Guide creation/deletion, while whole-unit source guards include appearance tombstones. Desktop/narrow browser acceptance, keyboard reading, private access clearing and required checks pass. Independent read-only revision238 proof verifies42 declared actions,238 atomic History/Audit entries,478 exact media claims and unchanged original history, receipts and media. The private editor preview adapts and scrolls long instructions without moving the selected target. Preview/playback, readable history/Restore, other Overlay kinds and distribution remain targets; the full application goal continues.


## Whole-Demo Working Draft Restore — slice065

[Plan065](../plans/065-demo-draft-restore.md) accepts Owner/Admin whole-Demo Restore with exact retained Yjs bytes, fully verified hidden-inclusive originals, atomic generation/history/audit/receipt replacement and Member read-only history. Fresh revision guards reject unreviewed peer edits. Actual desktop/narrow checks verify confirmation, generation retirement, two discarded successful-response recoveries, GET-only reload before editor entry, older receipt versus newer Draft, cancelled/invalid review handling and real authentication clearing. Required and focused checks pass. Independent read-only proof verifies the disposable generation5/revision7 Demo, seven History/Audit entries, four receipts and16 exact claims; the prior revision254 fixture remains unchanged. Media-blocker UI uses an explicitly simulated delivery response; server rejection is tested. Accessibility, zoom/theme and push limits are recorded in the plan. Historical playback, other Overlay kinds and distribution remain subsequent work.


## Private historical Demo playback — slice066

[Plan066](../plans/066-demo-historical-playback.md) accepts read-only playback of an exact selected saved Demo for Admins, Owners and Members. Recorded title, Summary, actor/time and generation/revision remain separate from the current Draft; Restore stays a separate authorized review. Real desktop/narrow checks cover older peer-edited state, Guide/Finish navigation, URL reload/Back/Forward and return focus, real empty creation history, delayed-response disposal and authentication clearing. Exact local metadata/image delivery failures retain context; Retry restores the original, and Media Library preserves the historical return route. Current Preview regression, required code checks and focused HTTP/controller tests pass. Full before/after proof preserves current generation5/revision7, all seven History/Audit records, four receipts,16 claims and original bytes. Settled selected/recovery/empty accessibility audits report zero violations; one transient Button contrast finding after Retry and zoom/theme/touch/live multi-event limits are recorded in the plan. Broader Overlay/Screen authoring and distribution remain required; the full goal continues. Commits remain local pending GitHub push approval.


## Retained Demo Screen duplication — slice067

[Plan067](../plans/067-demo-screen-duplication.md) accepts independent copies of visible Screens and their complete visible Guide payloads into explicitly reviewed Chapter gaps. Fresh native IDs/containers preserve exact titles and shared immutable originals; self-Screen links remap to the copy. Actor Undo/Redo retains the full copied unit. Required checks and actual two-editor desktop/narrow acceptance cover stale source/gap, independent edits, GET-only uncertain recovery, media failure/Retry, disconnect, generation retirement and authentication clearing. Final scoped proof verifies12 linked History/Audit points,6 Screen receipts,1 Restore receipt and26 media claims. The plan records GC normalization and accessibility/zoom/theme limits. Other Overlay kinds, crop/fit, screenshot replacement, capture into existing Drafts and distribution remain targets.


## Demo editor stage zoom — slice068

[Plan068](../plans/068-demo-editor-stage-zoom.md) accepts browser-local Fit and50/75/100/150/200% source-image zoom in the private editor, with a keyboard-scrollable viewport and readable44px Guide targets/bubbles. Actual landscape/portrait desktop/narrow checks verify source-relative drag/keyboard movement, unapplied proposal preservation, drag cancellation on zoom/resize, placement Escape, image Retry, real disconnect and authentication clearing. Required and focused checks pass; scoped stage axe reports zero violations/incomplete checks. Independent final generation2/revision18 proof preserves all earlier History/Audit/receipts/media and restores exact baseline payload after six declared point actions/inverses. Preview remains fitted. Generation, native browser zoom, theme/touch and capture limits are recorded in the plan. Other Overlay/Screen authoring and distribution remain required; commits are local pending push authorization.


## Demo screenshot replacement — slice069

[Plan069](../plans/069-demo-screenshot-replacement.md) accepts reviewed replacement of a visible Screen image with a verified existing same-Project original. Keep visible Guides is the default; explicit removal retains their full native content for actor Undo/history and preserves independently hidden Guides. Full source/destination dimensions, alt text, Guide payloads and coordinate comparisons precede confirmation. Exact GET-only recovery, sequential Undo/Redo, stale peer review, real offline reconnect, failed-image repair/Retry and private access clearing pass desktop/narrow acceptance. Required checks and focused client40/server14 tests pass. Independent final generation2/revision32 proof verifies32 History/Audit rows,12 replacement receipts,60 exact media claims, unchanged earlier evidence/originals and restored visible content. The plan records browser/retirement/theme limits. Other Overlay kinds, crop/fit, existing-Draft capture and distribution remain required; the complete goal continues. Commits remain local pending push approval.

## Focused details and compact stage actions — slices140/141

[Plan140](../plans/140-demo-narrow-inspector.md) locally implements the700px
focused details sheet, preserving desktop composition, scoped destination
proposals, borrowed rich-body history and local Link interactions across width
changes. Actual creation/drag, Publication repair and Preview return pass native
checks; genuine OS IME acceptance remains separate.
[Plan141](../plans/141-demo-stage-secondary-actions.md) keeps creation tools direct
and groups selected Screen/Chapter replacement, duplication, move and delete
in the shared labelled Menu. Cards omit screenshot replacement; Chapter selection
has only its own actions, and Draft selection has no stage-operation menu. Native
keyboard Menu/Escape and real reviewed Cancel preserve saved state at1280/390/320;
fallback selection focus is scrolled into view. A fresh Publish image failure
against an already loaded image focuses the persistent Screen actions trigger
so replacement remains reachable. Existing permission, semantic save, recovery,
confirmed-close, publication and media rules are unchanged. These local editor
increments do not establish complete design/themes/devices/zoom/touch, mixed Crop,
installed capture/restart or supported release acceptance.

## Screen-first Demo presentation review (2026-11-06)

The Storylane recording and live editor informed presentation changes to existing
Demo interactions, not a new feature set. Chapter browsing reuses protected
numbered thumbnails; the full Contents picker retains insertion/order controls.
Guide fields have one mounted owner, either in the bubble or the settings sheet,
so native autosave, validation and actor Undo keep their existing behavior.
Routine geometry/Undo explanations remain available to assistive technology;
errors, unavailable media and uncertain saves remain visible.

Current saved Demo reading, private Preview, publication review and shared Link/
Embed playback use the same focused screenshot composition. Clicking a Demo in
the library starts its read-only walkthrough instead of displaying raw overlay
coordinates and a configuration rail. The workspace header retains management
actions; the player does not repeat its title. The clickable Guide target stays
primary, with a keyboard-equivalent action and compact Previous/Skip icons and
Chapter navigation. Narrow playback retains visible Markdown instructions and
an action fallback. Historical records keep their existing explanatory context.
Publication and public/history navigation rules, capture storage, analytics and
media permissions are unchanged.
Voice, video avatars, AI and new capture capabilities are outside this UI change.

The screenshot toolbar shares the displayed screenshot's width and centered
alignment. Add CTA uses a button-and-pointer icon. Replace screenshot, Crop and
Duplicate Screen are directly available as labeled icon controls; ordering,
deletion and clearing an existing crop remain in Screen actions. Existing review
and cancellation flows still apply. On narrow screens, Replace, Crop and Duplicate move into Screen actions;
the creation tools remain together above the screenshot without overflow.

Verification for this presentation pass: manually followed the populated
15-Screen, three-Chapter private sample through its explicit Finish action;
changed a Guide title and dragged a target, then restored both with actor Undo.
Chapter switching, thumbnail keyboard selection, settings open/close, Guide
body source editing, empty state at320px, and editor/preview at390px were checked
in the running application. Seventy focused tests and the isolated mounted
Contents regression pass. The required workspace typecheck/build passes with
the existing bundle-size advisory. This pass does not repeat extension recording,
public publication, six-theme or touch-device acceptance.


The instruction-focused refinement keeps Chapter thumbnails collapsed initially,
puts Undo/Redo in the header, and edits a selected Guide beside its target.
The settings sheet starts with “On click”; accessibility and position/appearance
are expandable. New instructions use their title as the default accessible name.
Pristine settings do not show inactive Save/Cancel actions. Existing uncertain-save
checks and reviewed mutations still apply.

Follow-up verification (6 November 2026): compared the live Storylane editor and
Preview with Ossie, then exercised the saved Demo, private Preview and actual
shared Link. The fictional sample’s 15 Screens across three Chapters reached
Finish and restarted. Narrow saved/shared/private playback and editor menus were
checked at 390px. Creating a temporary instruction, saving a destination and
Undo were checked in the live editor. An independent source/screenshot review
found and prompted fixes for raw Markdown bubbles, navigation focus, and stage
fit; the child reviewer had no live browser surface. This is a presentation
comparison, not a claim of Storylane feature parity or complete theme/device QA.


Guide targets use unnumbered circular beacons. Playback pulses the outer ring
without moving or resizing the hit target; reduced motion keeps a static ring.
Editor targets retain the same circle with a steady selection treatment.
Highlights keep their authored descriptions available to screen readers without
showing a separate popup on hover or focus.

Focused Demo viewers place Chapter selection above the current Screen. The saved
Demo page keeps its authored summary beneath the title and places updated-by
metadata at the far right of the Previous/Skip row. At narrow widths, attribution
wraps below those controls, without a separate divider.

Screen/selection settings share the stage toolbar with Add, Duplicate and More;
Welcome/Finish cards do not reserve a blank title/settings row. On-demand Demo
details use the same viewport-bounded inspector sheet as Document settings, with
scrolling fields and a reachable heading, close control and footer.

Welcome/Finish titles and Markdown bodies edit directly in the card, using the
existing single autosave/Undo binding. The title shows a field edge on hover or
focus; clicking the rendered Markdown body opens its source. These cards do not
open a separate Screen details sheet. Their action buttons retain destination
settings on demand; screenshot/overlay settings retain viewport-bounded sheets.
