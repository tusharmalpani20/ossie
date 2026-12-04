# Capture, media, Document, and Demo specification

Status: target behavior and screen contract, not shipped functionality. All content belongs to exactly one Project. Do not include AI controls, generated text, generated voice, or AI assistance.

## Capture and extension

The [extension contract](extension-spec.md) specifies the single connected instance, destination binding, validation, recovery, and popup/side-panel screen states in more detail.

Current subset: slices 010–012 implement immediate Project Media Asset persistence, bounded browser recording and exact local recovery, reviewed instruction/alt-text selection and ordering, and Finish into a new typed Document or Demo with retained initial history. Immutable media metadata keeps real screenshot intrinsic dimensions; saved portal inspection shows committed content. Slice 013 adds authenticated live labels, presence, actor Undo and in-page recovery. [Slice 014](../plans/014-document-bodies-and-text-blocks.md) adds rich Document bodies, anchored Text insertion and fixed 500ms provider save batches. Later authoring checkpoints below supersede this early subset. [Plan088](../plans/088-existing-draft-capture.md) now connects checked existing Document/Demo Start/Finish with guarded actor batch Undo and exact recovery; real server/socket and mounted component checks pass, while installed extension recording-to-existing-Finish acceptance continues. True Redaction and broader remaining acceptance are still required. The guarded annotation implementation is described below; verification evidence is recorded in its slice plan. Actual native side-panel opening and the configured Pause/Resume shortcut are verified; discovery reports `capture: true` for this subset; see the [extension runtime evidence](../apps/extension/README.md).

### Connection to a chosen Ossie instance

[Slice 015](../plans/015-document-collaborator-carets.md) adds named live carets and selections within Document bodies. Identity and colors are server-stamped; awareness is ephemeral and creates no authoring history. Demo stage pointers and broader structural editing remain subsequent work.

The extension connects to one Ossie deployment at a time, identified by normalized origin and an editable local label. The user enters an instance URL, verifies its compatible well-known endpoint over HTTPS (localhost development is an exception), then signs in through an instance-bound one-time code. To use another instance, sign out and connect to the new origin; do not show a simultaneously connected instance switcher. Display the connected instance and Organization/Project before recording. Any pending capture stays tied to its original instance until confirmed or explicitly discarded. An unreachable instance has retry and reconnect guidance. Host permission is requested for the active tab at capture time, with clear restricted-page handling.

The popup offers Start capture, dedicated Pause/Resume, Finish, Cancel, and a count of confirmed saved steps plus any pending action. A persistent side panel offers Organization/Project selection within the connected instance, recent Documents/Demos, capture progress, and a visible path to the portal. While recording, show a compact in-page recording affordance without obscuring the target. Pause/Resume also has a discoverable, conflict-aware keyboard shortcut. Cancel explains the difference between discarding pending local recovery and already confirmed server captures. Each accepted action saves immediately to the connected instance; Finish opens step review and finalizes into the destination chosen before Start: a new Document, new Demo, or existing editable draft of the same type.

Each click capture stores a screenshot, page title, sanitized source URL, viewport dimensions, click coordinate relative to screenshot, target descriptor when available, timestamp, and candidate action label on the selected instance when confirmed. Never capture typed passwords, form values, cookies, auth headers, or hidden DOM content as structured data. Because screenshot pixels upload immediately, review-time redaction cannot erase an original screenshot already stored on the instance; warn before capture and keep derived/redacted assets separate. Capture must handle tab navigation, scroll changes, unsupported pages, permission revoked, offline server, quota/full disk, popup close, and interrupted recording. Show confirmed versus pending status, preserve unconfirmed actions across browser restart, and retry without duplicate assets.

### Media ownership

Every screenshot or media item saved from capture is a Project Media Asset. Drafts reference asset IDs; they do not own private duplicate files. The Media Library shows all Project captures and uploads with thumbnail, type, dimensions, size, creator, created time, source type, and usage. Filters: all, screenshots, images/GIFs, unused; audio waits for an audio feature. Search by filename and title. Detail view shows original, variants, usage references, download, rename/alt text, and delete if permitted. Upload supports PNG, JPEG, WebP, and GIF only, with multi-select, progress, per-file retry, invalid type/size, duplicate detection, and cancellation. The server enforces a deployment-configurable 25 MB default per file.

An original capture remains immutable. Blur is a visual obscuring edit. True Redaction permanently removes selected pixels from a newly rendered derivative and switches only the edited Step to that derivative; it does not overwrite the original, another Draft reference, or an existing Publication. The original can still remain in the authorized Media Library or protected history, so do not promise global erasure. Crops and annotations are separate edits or derivatives. Referenced assets cannot be physically deleted until no Draft, audit-restorable state, or Publication needs them. A server Capture Session unfinished for 30 days may then be cleaned only if its media is unreferenced. Project boundary applies to direct asset URLs and export jobs.

These file types, size limit, and abandoned-session retention are accepted initial defaults in the [2026-10-01 decisions](accepted-decisions-2026-10-01.md); deployment configuration controls the file-size limit.

## Document

Current ordering subset: [slice 016](../plans/016-document-block-ordering.md) ships guarded Step/Text moves within a Section or into another existing Section, including empty destinations, using named Move up/down and exact-position controls. IDs, bodies, source URLs, annotations and assets remain attached; Step numbers derive from order. Exact source/destination neighbors, revision or latest-move inverse guards and durable actor UUID receipts protect concurrent moves and uncertain recovery. Raw array moves remain disabled. Status returns the original receipt with current durable state.

One chronological actor history combines native label/body edits with semantic Text insertion and move Undo/Redo within 100 grouped in-memory actions. [Slice 017](../plans/017-text-insertion-history.md) preserves the same Text map/body fragment while Undo hides an own new insertion and Redo restores it at the exact retained gap. Original creation ownership/body digest and latest structural receipt guards refuse peer prose or peer move-away/back; unrelated peer work survives. This is insertion history, not a general Delete-block control. Hidden Texts remain validated and count toward existing record/byte limits. Legacy native insertion entries in an existing session can still require explicit Skip after a semantic move; scratch preflight prevents corrupt order. Section creation, drag handles, duplication/deletion and broader block types remain targets. Client history/proposals have in-page recovery only; browser-process restart recovery is not implemented. Runtime checks and remaining browser limits are recorded in [implementation status](implementation-status.md).

[Slice 018](../plans/018-document-section-ordering.md) adds existing Section moves as units with their attached blocks, including empty Sections. Selected Sections expose named moves and an exact-position Dialog; a single-Section Document explains why moving is unavailable. Stable selection, confirmed position announcements, exact receipt recovery and guarded chronological Undo/Redo preserve peer work. Raw Section order writes remain denied. Section creation/deletion and drag remain targets.

[Slice 019](../plans/019-repeated-block-move-history.md) corrects repeated own block-move Undo/Redo: each historical action keeps its original direction while the client references the latest confirmed own move. Text lifecycle and move guards remain distinct. Exact current gaps and peer move-away/back refusal still apply; conflicts retain one persistent message and explicit Skip.

[Slice 020](../plans/020-document-section-creation.md) adds named empty Section creation after a selected Section or at Draft end, with title validation and explicit review of stale positions. Confirmed creation selects and focuses the new title; first Text insertion prefers the selected empty Section. Own insertion Undo/Redo retains the Section map/title/order and combines with native labels, Text insertion/bodies and Section moves in the same 100-action history. Original creation ownership/title digest, latest structural receipt, empty state and exact gaps refuse peer changes. Hidden Sections count toward existing record/byte limits and stay outside the visible projection. General Section deletion, duplication and drag remain targets. Exact uncertain recovery is in-page only; runtime evidence and limits are recorded in the slice plan.

### Structure and navigation

A Document has title, summary, cover/icon, optional tags, ordered sections, ordered blocks, locale, draft status, latest Publication, creator/editor timestamps, and audit history. Sections drive the Contents rail. Blocks: heading, explanatory text, numbered step, tip, warning/alert, screenshot/capture, GIF, and divider. A Step may include instruction title, body, source URL, screenshot asset, ordered annotations, and alt text. Reader step numbering is computed from order, never handwritten into titles.

Accepted cover/icon formats: a cover references an image in the same Project Media
Library; a Document icon is optional authored emoji metadata. One exact fully
qualified sequence from pinned Unicode17.0 is retained literally, without trimming
or normalization. Apply, Clear and Discard are explicit; typing remains local.
The icon appears decoratively beside the title and does not replace product icons
or Ossie branding. [Plan108](../plans/108-content-metadata.md) records implementation,
authenticated editor/SQL verification and remaining release acceptance.

Library: list/grid toggle if useful, search, status Draft/Published, sort newest/name, create blank, open/edit, preview, share, duplicate, and delete where allowed. True empty state leads to Capture or New Document. Filtered empty state clears filters. Show owner/editor and modified time; do not show opaque IDs as user-facing labels.

The initial Document-library request shows bounded result-shaped skeletons and withholds counts and pagination until the authorized response arrives. A Project with no Documents shows first-action Capture and New blank Document choices, plus a note that captures become Project Media Assets; it does not show a search no-match message. A failed list request shows a persistent Retry and no invented zero count, stale range, or false empty state. If Project access is removed, replace the list and Project context with a generic restricted screen, omit Document titles and Project identity, and route to available Projects. The same distinctions and reachable actions apply at narrow widths.

### Editor

[Plan124](../plans/124-mounted-document-block-duplication.md) now verifies the
successful all-seven block duplication path through the actual production
editor, authenticated HTTP/collaboration and current PostgreSQL. Native
Duplicate/Done/Undo/Redo, independent copied Text editing, literal payloads,
fresh marks and retained originals/history/media pass119 assertions and required
checks. Desktop/narrow review and visible keyboard actions were inspected
against Doop. This closes slice094's successful full-editor wiring gap; real
failed-image Retry/access clearing and broader failure/design/device acceptance
remain. The isolated mount excludes the App shell.

**Accepted Section deletion (2026-10-03):** ordinary Delete removes the selected Section and its ordered contained blocks from the Working Draft, retaining the complete Section for guarded Undo/history. It does not reparent blocks or release retained media. Preserve the current requirement for at least one active Section. The whole-unit control is implemented and verified in [slice049](../plans/049-document-section-deletion.md); see [the explicit clarification](accepted-decisions-2026-10-03.md).

The editor uses a focused document canvas, Contents/outline rail on desktop, contextual inspector for a selected block, and compact outline sheet on narrow screens. Header shows title, draft/publication status, saving/saved/error indicator, preview, publish/share, and overflow for rename, duplicate, history, and delete. Title and summary edit inline. Between every block, an Add control opens Step, Tip, Alert, Capture, Header, GIF, and relevant text choices. Insertion happens at that exact position. Blocks support reorder, duplicate, delete, and accessible keyboard alternatives to drag. Empty draft shows a real first-action state.

The [Document ordering flow](document-ordering-flow.md) defines block and section moves, direct and keyboard paths, derived Step numbers, save recovery, and audit meaning. Live co-editing and presence are accepted; older concurrency notes in that flow must be read through the [2026-10-01 decisions](accepted-decisions-2026-10-01.md).

A selected Step exposes title/body, screenshot replacement/removal, source URL, annotation entry, image alt text, and a contextual preview. Screenshots are edited directly on the image: choose highlight, arrow, box, Blur, True Redaction, or crop; drag and resize handles, keyboard nudge, zoom, Undo/Redo, clear, and save. True Redaction creates a pixel-removing derivative and changes only that Step's asset reference. Coordinates are relative to the source dimensions and transform through crop; numeric precision can be available as an advanced inspector but must not be the only path. Replacing a screenshot removes that Step's marks after a consequence warning. Do not reproduce the old editor's large raw x/y/width/height form as the primary interaction. Empty screenshot area offers upload/select from Project Library/capture. Require alt text for informative screenshots; allow an explicit Decorative choice only when appropriate. Validate source URL; annotate on both desktop and narrow touch layouts.

Current block duplication: [slice094](../plans/094-document-block-duplication.md) locally implements reviewed copies of Step, Text, Header, Divider, Tip, Alert and GIF into an exact existing Section gap, including empty Sections. Literal accepted content, Crop and immutable same-Project assets are preserved; block/mark identities and native content containers are independent. Frozen source/revision/gap checks, GET-only unknown recovery and retained actor Undo/Redo reuse the existing lifecycle barriers. Bounded PostgreSQL and composed native browser checks pass; failed preview keeps annotation text and blocks copying. The plan records incomplete Retry/media-authority, full-editor/browser, zoom/touch and purge coverage. Direct drag remains a target; earlier block-duplication target statements are superseded by this local increment. [Slice096](../plans/096-whole-content-duplication.md) now locally implements same-Project whole Document/Demo copies of the current saved Draft for authorized editors, including Members. Fresh content/authoring identities preserve accepted visible payloads and protected original assets; Demo destinations remap within the copy. Publications, Links, analytics and earlier history stay with the source. Scoped PostgreSQL and real portal/collaboration browser paths verify creation, independent edits, stale review and exact GET-only recovery. Its plan records default-theme, touch/zoom and broader failure coverage limits; no deployment or push is claimed. Slice095 locally implements Step source-link command, admission, history and selected-Step control. Native/store suites and actual two-account full-editor socket acceptance verify local-only proposals, Apply/Clear/actor Undo/Redo, explicit peer review and reconnect readiness against durable History/Audit. Desktop/390/320 inspection and scoped accessibility pass; screenshot pixels, native touch/zoom and deployed acceptance remain unverified. See its plan for retained fixture failures and completed owned-resource cleanup.

Current Highlight subset: [slice 023](../plans/023-document-highlights.md) implements staged labeled source-relative Highlights and explicit Informative/Decorative alt text on existing screenshot Steps. Saved marks retain stable IDs and belong only to their Step; the original asset is unchanged. Save compares the current target annotation/alt/role baseline, asset and generation, preserving unrelated peer prose, title and order. Conflicting proposals require a fresh review rather than an automatic overwrite. Exact actor/UUID status distinguishes the confirmed receipt from newer current state, including after Restore. Pending/unknown proposals remain in page memory; no reload recovery is promised.

Workbench Undo/Redo is a separate 100-group staged history and ends after confirmed Save or discard. [Slice 032](../plans/032-saved-annotation-history.md) adds changed annotation Saves to the main editor’s 100-group actor history, including marks, Crop and reviewed alt/Decorative. Guarded Undo/Redo preserves unrelated peer work and refuses later peer target effects, even an edit away and back to the same text. Unavailable actions remain until explicit Skip. Semantic alt rewrites can make an affected native alt group unavailable; unrelated native history remains usable. Pending/unknown inverses retain exact in-page status recovery and do not resend automatically. Required accessible labels, normalized in-bounds rectangles and informative alt text are validated before Save. Screenshot-bearing Steps permit blank alt only after explicit saved Decorative choice; a screenshot-less Step retains bounded hidden alt text, including blank text. Slice 024 adds outlined Box marks to the same ordered array and guarded workbench. Slice 025 adds directed Arrow marks with distinct normalized start/end points, display-pixel arrowheads, independent endpoint controls and staged Undo. Slice 026 adds labeled visual Blur rectangles, rendered as clipped presentation effects with an explicit original-pixel statement. Slice 027 adds source-relative Crop through a separate source/result candidate dialog: Cancel discards, Apply stages one parent action, and Save persists. Crop removal returns to the full screenshot while retaining all marks and original pixels; current and retained previews clip the image and marks together. Slice 028 adds explicit True Redaction confirmation, a separate candidate history, all-frame pixel-removing derivatives and exact operation recovery. It clears saved annotations, retains Crop, and preserves originals and retained references. [Slice 029](../plans/029-document-screenshot-replacement.md) adds explicit replacement with a different existing Project Library image. It clears saved marks and Crop after warning, preserves Step text/source URL and original files, and can repair a missing old image after independently verifying the destination. [Slice 030](../plans/030-document-screenshot-removal.md) implements guarded removal and screenshot-less editor states: a Document Step retains its required `assetId` key as null, with marks/Crop/Decorative cleared and hidden alt Y.Text retained for native Undo. [Slice 031](../plans/031-document-screenshot-attachment.md) adds reviewed attachment from the same Project Library to an existing screenshot-less Step, preserving its prose, order and native alt container/history. Informative alt or explicit Decorative is reviewed before attachment. [Slice 033](../plans/033-screenshot-replacement-history.md) adds confirmed screenshot replacement to the main actor history, sharing its latest-operation guard with saved annotations. Undo restores the prior image, ordered marks, Crop and reviewed alt/Decorative; Redo restores the replacement result. Only the destination original must remain available and verified. Peer target changes make an older action unavailable until explicit Skip, while unrelated text history remains usable. [Slice 034](../plans/034-screenshot-removal-history.md) adds confirmed removal to the same chronology. Undo restores its prior image, ordered marks, Crop and alt/Decorative; Redo restores the strict screenshot-less result, retaining hidden alt including blank text. Undo verifies the restored original; Redo to null needs no file read. Original causal anchors and latest screenshot UUIDs span annotation, replacement and removal inverses. [Slice 035](../plans/035-screenshot-attachment-history.md) adds own confirmed Library attachment Undo/Redo to the same chronology. Undo restores the exact screenshot-less state and prior hidden alt, including blank text; Redo restores the reviewed image and alt/Decorative. Undo reads no original file; Redo verifies its derived destination. Original anchors and latest UUID guards now span all four implemented screenshot inverse families. [Slice 036](../plans/036-redaction-history.md) adds confirmed True Redaction to the same main actor history. Undo restores the prior source image, ordered marks, retained Crop and alt/Decorative, making original pixels available again on this Step. Redo reuses the saved derivative without rendering or creating media. Only the destination image is verified; originals and other references remain unchanged. All five screenshot inverse families share latest UUID and original causal guards. Nested clean-workbench redaction and replacement retain their typed receipts before Done. Reader/export/Publications propagation remain targets. Observed browser acceptance and coverage limits are recorded in the slice plans.

The [Document screenshot annotation flow](document-annotation-flow.md) defines the mark/asset relationship, workbench controls, save and recovery states, accessibility, and reader effect in detail.

Autosave after an editing pause and on explicit navigation. A failed save keeps local edits visible, marks them unsaved, and offers retry. Leaving with unresolved changes asks for confirmation. Audit history shows actor, action, object, time, and concise before/after summary; selecting a record previews the historical state. Restoring creates a new audit event rather than erasing history. Preview uses the reader composition but clearly marks draft and suppresses public analytics.

The [Document history flow](document-history-flow.md) specifies searchable Audit Events, read-only historical preview, whole-Draft restore confirmation and recovery, and protected media references. Project Members can view content audit history; only Organization Admins and Project Owners restore a whole Draft. Retain history until Project purge.

[Slice 021](../plans/021-document-history-inspection.md) implements the Document inspection subset: authorized full-history search, change-family/actor filters, paginated/windowed saved events, meaningful before/after values and read-only historical snapshots with exact protected media. Historical reads create no revision/audit and current access loss clears open private views. [Slice 022](../plans/022-document-draft-restore.md) adds supported whole-Document Restore after Owner/Admin comparison, current revision/generation recheck and verification of every retained original. It creates a new audited generation and retained history, with exact actor/UUID outcome recovery before another restore/editor entry. Old native proposals remain in-page until explicit discard; semantic controllers/history are disposed on generation replacement. Entry still requires saved edits rather than adding the target ordinary Save/Discard/Cancel shortcut. Demo history/Restore and full reader composition remain targets. Slice 023 adds retained Highlight state to supported Document Drafts. Runtime evidence and coverage limits are in the slice plans.

[Slice 037](../plans/037-document-step-creation.md) adds named screenshot-less manual Steps at reviewed exact Section gaps, including the first action of a blank Document and selected empty Sections. Confirmed insertion focuses its title and supports existing body/move/Library attachment. Own creation joins actor Undo/Redo with retained nested identities; immutable original creation linkage and dedicated full-Step foreign-effect/native-ownership guards refuse peer target round trips while preserving unrelated work. Unknown creation uses exact status GET without reposting. General Delete, duplication, drag, broader block types and existing-Draft capture insertion remain targets. Runtime evidence and limits are recorded in the slice plan.

[Slice 038](../plans/038-document-callout-blocks.md) implements body-only Tip and Alert blocks with fixed semantic labels, explicit insertion at a reviewed Section gap, native rich-body editing and existing block moves. Confirmed own insertion joins the same actor chronology; hiding/restoring retains the map/body fragment and exact initial payload. Immutable original causal guards reject peer body or move round trips even after later own actions, while unrelated peer prose remains intact. Hidden records stay validated and count toward existing shared limits. Exact unknown-result recovery uses GET without reposting and remains in page memory. No editable callout title, type conversion, media or new retention category is added. Ordinary Tip/Alert Delete is implemented by slice046 below. Verified desktop/narrow two-account evidence and coverage limits are recorded in the slice plan. Duplication, drag and existing-Draft capture insertion remain targets. Header, Divider and fixed GIF insertion are implemented by slices039–041 below.

[Slice 039](../plans/039-document-header-blocks.md) implements standalone title-only Header blocks inside existing Sections, with required trimmed initial title, native title editing, existing block moves and fixed H2 saved/historical rendering. Headers do not consume Step numbers or expose a body/media editor. Own insertion joins chronological actor Undo/Redo with retained map/title identity; immutable original title/digest, foreign title ownership/effects and independent peer-move guards prevent hiding peer work. Exact unknown recovery uses one explicit GET without reposting. Invalid local input proposals remain private and can be corrected through native input Undo; raw/merged-invalid native state has separate actor-history tests. Actual desktop/narrow two-account acceptance, integrity checks and limits are recorded in the slice plan. Ordinary Header Delete is implemented by slice045 below; duplication, drag and existing-Draft capture insertion remain targets. Divider and fixed GIF insertion are implemented by slices040–041 below.

[Slice 040](../plans/040-document-divider-blocks.md) implements standalone payload-free Divider blocks at reviewed Section gaps, including a blank Document's first action. Fixed labels and semantic horizontal rules appear in selected, saved and historical views without title/body/media fields or Step numbering. Own insertion joins chronological actor Undo/Redo with retained map identity and immutable original creation linkage; peer moves remain a conflict even after later own moves. Unknown outcomes use explicit status GET without reposting, and stale/unavailable positions require review or cancellation. Hidden records stay validated and bounded. Actual two-account desktop/narrow acceptance and integrity evidence are recorded in the plan. General deletion/duplication, drag and existing-Draft capture insertion remain targets.

[Slice 041](../plans/041-document-gif-blocks.md) implements standalone fixed GIF blocks from existing same-Project `image/gif` Library assets at reviewed exact Section gaps, including a blank Document's first action. Informative alt text or explicit Decorative purpose is reviewed before creation and stays fixed. Selected, saved and historical views start with a static thumbnail; explicit Play loads the protected original, Pause restores the still, and replay restarts. Original bytes, timing and loop remain unchanged. GIFs have no title/body editor and consume no Step number. Own insertion joins actor Undo/Redo with immutable original payload, latest structural identity and independent peer-move guards; uncertain results use explicit GET-only recovery. All active and hidden GIF assets retain exact Draft/history references, and whole-Draft Restore verifies hidden originals. Actual two-account desktop/narrow acceptance and integrity evidence are recorded in the plan. Payload editing, replacement, general Delete, upload in the insertion dialog and capture conversion remain future work.

[Slice 042](../plans/042-document-body-input-acceptance.md) constrains editor field tracks and wraps saved rich bodies, preserving accepted long text at desktop and narrow widths. Observed native rich/plain paste, online character-limit correction, keyboard Undo/Redo and saved reload preserve unrelated peer prose. Existing safe grammar and limits remain unchanged; hostile mounted-handler and automated boundary coverage are distinguished in the plan.

### Reader

Published reader has compact brand/title/action header, title and summary, metadata, sticky Contents rail on desktop and an accessible Contents drawer on narrow, large screenshot cards, numbered steps, tips and alerts, progress indicator, previous/next section navigation, and share/print where allowed. Scroll is the initial viewing mode and Slides is the other supported mode; Movie is deferred. Source links open safely in a new tab. Reader never exposes edit controls to public viewers. Alt text, captions, keyboard navigation, and reduced motion are first-class.

The [Document reader navigation contract](document-reader-flow.md) defines Contents selection, Scroll/Slides behavior, unavailable states, responsive composition, and the per-link analytics boundary.


[Slice 093](../plans/093-inline-project-image-upload.md) adds direct Project image uploads inside empty-Step attachment and Demo Screen insertion. The shared uploader uses the checked instance limit and fresh Project access, retaining per-file and exact unknown-operation recovery. Successful images remain independent Project Media Assets; completion refreshes the Library without choosing, attaching or inserting. Selection and existing current target/position review remain explicit, and authoring Cancel keeps uploaded assets. Both parents lock navigation and dismissal during nested upload review. Slice093 records desktop/narrow modeled-transport evidence, focus/keyboard checks and the required build. [Slice097](../plans/097-inline-upload-live-acceptance.md) adds actual four-format upload persistence, duplicate reuse, rejection, Cancel retention, explicit attachment/insertion and actor Undo/Redo acceptance. Its plan records original-byte/receipt/history reconciliation and live recovery/accessibility limits. GIF insertion and screenshot replacement retain their existing paths; broader authoring/capture remain required.

## Demo

The [Demo authoring contract](demo-authoring-spec.md) specifies Chapter/Screen/Overlay operations, stage/inspector and narrow editing, stage-to-inspector synchronization, destinations, failure recovery, and playback in greater detail.

### Structure

A Demo has title, summary, cover, ordered chapters and screens, Draft/Publication status, and audit history. There is no per-Demo theme override or timed auto-advance initially. A Screenshot Screen references a Project Media Asset and stores intrinsic capture dimensions and ordered overlays. Authored Welcome/Finish Screens are media-free cards with a title, safe rich body and one accessible CTA in normal flow. Screenshot Overlay types: hotspot/guide bubble, highlighted target, text annotation, CTA/button, chapter jump, and optional form-free URL jump. Each interaction defines target coordinates relative to its screenshot, click trigger, destination (next Screen, Chapter, external URL, or Finish), and accessible text. Report orphaned destinations after reordering/deleting Screens; retain a repairable Draft and block a new Publication until its navigation is valid.

Overlay creation uses placement first for Guide, Highlight, Text note and CTA. Choose a tool, then click a Guide point or draw a rectangle on the screenshot; the details side panel opens only after placement. A rectangle can also use its default size at a clicked position. Before placement, clicking the active tool again cancels, choosing another tool switches modes, and Escape cancels. Picking and switching keep proposals local; Add saves the new Overlay.


New Guides default to **Stay on this screen**: an informational instruction with no navigation. Authors may keep that action or choose Next Screen, Specific Screen, Chapter, External URL or Finish. Existing saved actions are preserved. Staying in place does not add a navigation edge, a visit or a Finish event; publication still requires a real reachable Finish through another authored action. CTA buttons and Welcome/Finish card actions retain their existing destination choices.

### Editor and playback

The Demo editor uses a screenshot stage and contextual right inspector. Chapters & Screens opens from the header Contents icon instead of occupying a permanent left rail. Header actions and Undo/Redo use labeled icon controls; settled save status and session-history guidance remain available to assistive technology without repetitive visible copy. Connection, pending-change and recovery warnings remain visible. Stage shows the exact screen bounds and overlay handles; drag to position/resize, with keyboard alternatives and coordinate clamping. Position and size are adjusted on the screenshot; numeric coordinate forms are not shown in overlay settings, creation, or crop controls. Add Guide keeps its optional screen-reader label behind the three-dot options menu. Its On click choices match Guide settings, defaulting to Stay on this screen; CTA action choices use the same bordered option layout. Thumbnail rail offers add, reorder, duplicate, delete, chapter grouping, and selected state. Right inspector changes with selection: content, action, position, appearance, accessibility text, and apply-to-all where meaningful. Do not display controls that have no effect for the selected overlay. A narrow editor uses a full-width stage with bottom screen strip and inspector sheet.

The first Screen of the first Chapter starts the Demo; a welcome card may occupy that position. Keep empty Chapters in the Draft and block Publish if navigation would be invalid. Guided progression supports next/back, Chapter jump, restart, Finish state, CTA, and a visible close/exit path in embeds. External links state destination. A hotspot can go to next Screen, a specific Screen/Chapter, or a URL; action names in editor match playback. Preview loads a verified saved Draft snapshot in an isolated non-public route and does not contaminate public analytics. Peer edits require an explicit Preview reload. Publishing snapshots the playable content.

[Slice109](../plans/109-demo-authored-cards.md) locally adds Screenshot/Welcome/Finish choices to Add Screen, with a private rich-body proposal and explicit named-gap/action review before guarded creation. Saved card bodies use the original shared XML and actor Undo; native ownership and retained bodies stay frozen. Actual authenticated editor/API/collaboration/PostgreSQL acceptance covers creation, exact uncertain recovery, body/action/history, peer-preserving inverses, copy/delete and media-free immutable Publish/public reading/Restore. Explicit public Finish analytics and narrow keyboard Cancel return pass. Card action settings reuse guarded CTA Save: Welcome destination/style and Finish style-only with fixed Finish. Private saved-card Preview and Welcome destination/style settings also pass authenticated native checks, including retained editor selection/Undo and zero public requests/events. Broader App-shell/theme/zoom/touch and release acceptance remain; the plan records exact evidence and limits.


Implemented [slice053](../plans/053-demo-screen-moves.md) adds reviewed within/cross-Chapter moves of visible captured and Library Screens. It preserves IDs, native labels/containers, original media and captured Guides, and composes source-linked moves with insertion/native actor100 history. The chooser names exact positions, changed Next targets and start; broken Draft navigation remains representable with named issues. Pending/unknown uses exact Check without resend, stale peer changes require fresh review, and access loss clears private context. Screen/Chapter deletion ships in slices055/056; new Overlays, Preview/playback and publishing remain future. Chapter moves ship in slice054 below.

### Manual capture alternatives

Demo creation can start empty, upload/select screenshots from the Media Library, or use extension capture. A manually uploaded screenshot still becomes a Project Media Asset. Explain capture permission failures, missing screen assets, disconnected instance, invalid destinations, and unsupported viewport dimensions with corrective actions.

## Shared edit and publication invariants

- Published snapshots are immutable. Changing a draft never mutates a Publication. Links target Publications, not mutable draft IDs.
- Audit all persisted changes to Document and Demo content, metadata, order, annotations, and media references. Retain actor and timestamp.
- New Publications validate missing media, broken demo navigation, inaccessible CTAs, empty titles, and required reader content. Show a review list with direct links to fix each error.
- Public renders can only read Publication assets and link-authorized data. Draft preview and unpublished asset URLs require Project authorization.
- Live co-editing and presence/cursors are accepted for Document and Demo editors, using authenticated rooms and PostgreSQL durability. Settings and other non-collaborative writes still reject stale row revisions and preserve the user's proposal. Editor Undo/Redo starts with 100 grouped in-memory actions scoped to the actor, separate from durable audit/restoration history. Edit locking remains deferred.

**Accepted:** repointing existing Shared Links to a new Publication is deferred. Project/Document/Demo deletion uses a 30-day soft-delete window. Links to deleted content are inaccessible during that window; after restoration, previously active and unexpired Links resume while independently revoked or expired Links remain unavailable. Publications are identified in the UI by time and immutable target, without a visible sequence number. Retain restorable Draft history until Project purge.


[Slice 043](../plans/043-document-divider-deletion.md) implements ordinary selected Divider Delete for every currently authorized editor, irrespective of creator. Reviewed named position, retained-history/unchanged-Publications copy, pending/unknown dismissal locking, exact status recovery and explicit stale rereview are shipped. Confirmed own deletion joins the existing actor chronology; inverses preserve peer edits and reject changed gaps or foreign lifecycle effects. Saved/history presentation retains the existing semantic rule behavior. General Delete for other block kinds, duplication and conversion remain targets.


[Slice 044](../plans/044-document-gif-deletion.md) implements ordinary selected fixed GIF Delete for every authorized editor, irrespective of creator. Reviewed description/purpose and exact position remain frozen; opening review stops playback and shows a static preview. Hiding retains the Project Media Asset and all history claims without reading original bytes. Actor-owned deletion Undo/Redo restores the same fixed map/payload, verifies the original before restoration and protects foreign moves/lifecycle and changed gaps. Unknown results require explicit GET-only confirmation; stale review requires explicit refresh. GIF payload editing/replacement and Delete for other block kinds remain targets.


[Slice 045](../plans/045-document-header-deletion.md) implements ordinary selected Header Delete for every authorized editor, irrespective of creator. Confirmation freezes the authoritative current native title, exact revision and position; native surrounding whitespace is retained rather than applying initial creation trimming. A changed title or gap requires explicit fresh review. Pending/unknown attempts lock dismissal and duplicates until exact GET-only recovery. Actor-owned deletion Undo/Redo retains the same map and title Y.Text, with immutable original causal guards protecting later peer title/ownership, lifecycle and movement effects. Confirmed deletion focuses a surviving item. Delete for Text, Step and Sections, duplication/conversion and existing-Draft capture insertion remain targets. Tip/Alert Delete follows in slice046.


[Slice 046](../plans/046-document-callout-deletion.md) implements ordinary selected Tip/Alert Delete for every authorized editor, irrespective of creator. Confirmation freezes fixed kind, exact authoritative rich body (including valid empty body), revision and adjacent gap. Original and changed current bodies remain separate until explicit fresh review. Pending/unknown prevents dismissal and duplicate submission; exact recovery uses GET only. Own deletion Undo/Redo retains the same map/body XML fragment and native history, with immutable original body/ownership/lifecycle/movement guards preserving peer work. Confirmed deletion focuses a surviving item. Text/Section Delete, duplication/conversion and existing-Draft capture insertion remain targets; Step Delete is implemented by slice048 below.


[Slice 047](../plans/047-document-text-deletion.md) implements ordinary selected Text Delete for every authorized editor, irrespective of creator. Both managed and legacy unflagged Text can be reviewed; semantic deletion adopts legacy Text while retaining its map/body XML fragment. Confirmation freezes the exact rich or valid empty body, revision and adjacent gap. Current changed body remains separate until explicit fresh review. Pending/unknown locks dismissal and duplicates; recovery uses exact GET without resending. Own creation/deletion Undo/Redo preserves original orientation, native history and immutable source causality, rejecting later foreign body/ownership/lifecycle/movement effects. Hidden equal-value ownership rewrites are denied. Existing legacy insertion receipt compatibility remains separate from modern source-linked actions. Section Delete, duplication/conversion and existing-Draft capture insertion remain targets; Step Delete is implemented by slice048 below.


[Slice 048](../plans/048-document-step-deletion.md) implements ordinary selected Step Delete for every authorized editor, irrespective of creator, including captured legacy Steps and modern screenshot-less Steps. Confirmation freezes the full authoritative Step, exact revision and adjacent gap; title/body/source URL, screenshot, alt role, Crop and annotations remain part of the reviewed snapshot. Changed current payload stays separate until explicit fresh review. Pending/unknown locks dismissal and duplicate submission; exact recovery uses GET without resending. Own deletion Undo/Redo retains the same map/title/alt/body/annotation containers and immutable source causality, protecting later foreign payload/ownership/lifecycle/movement effects. Hiding needs no original file; restoring a screenshot-bearing Step verifies its same-Project original before committing. Active and hidden Steps keep their original media protected in Draft/history. Saved and historical views retain rich prose and annotated screenshots. Section deletion is implemented in049 below; duplication/conversion, GIF payload editing, existing-Draft capture insertion and broader authoring/distribution remain unfinished. Verified desktop/narrow evidence and limits are recorded in the slice plan.


[Slice049](../plans/049-document-section-deletion.md) implements selected Section Delete for populated or empty Sections, retaining the complete ordered unit for actor Undo and durable history. Confirmation reviews every contained block and exact placement; at least one active Section must remain. Independently hidden blocks are excluded, and children owned by a hidden Section cannot restore separately. Whole-unit Undo verifies retained destination media and protects later peer work. Pending/unknown outcome recovery remains reachable across a whole-Draft generation restore and resolves the original GET before explicit reopen. Actual desktop/narrow verification and bounded block-move chronology are recorded in the plan.


Implemented [slice054](../plans/054-demo-chapter-moves.md) adds reviewed populated/empty Chapter ordering with explicit positions, Next/start consequences, retained current selection and exact Check/fresh-review recovery. Ordering Undo/Redo preserves current peer Chapter titles and child Screens while foreign target moves/lifecycle remain barriers to older inverses. Atomic persistence/native identity/media protection and mixed actor history were verified at both widths. Broader Demo deletion, Overlay authoring, playback/Preview, Restore and publishing remain future.


## Ordinary Demo Screen deletion — slice055

[Plan055](../plans/055-demo-screen-deletion.md) implements reviewed deletion of captured and Library Screens for Project editors, retaining their complete native Guide payloads and originals for actor Undo/history. Empty Chapters survive. Full snapshot/revision/gap review, fresh peer review and GET-only unknown recovery share existing collaboration boundaries. Undo/Redo retain native identity and refuse foreign effects after immutable original anchors. Required check and shared187/client436/affected server192 tests pass; actual two-account desktop/narrow and read-only revision60 proof verify60 atomic History/Audit points,122 exact claims and unchanged original media. The plan records evidence and coverage limits. Chapter deletion ships in slice056 below; broader Overlay/destination authoring, Preview/playback, whole-Demo history/Restore and publishing remain future.


## Ordinary Demo Chapter deletion — slice056

[Plan056](../plans/056-demo-chapter-deletion.md) implements named populated/empty Chapter deletion for authorized Project editors, retaining the complete ordered visible Screen/Guide unit and originals. At least one active Chapter remains; independently hidden Screens are excluded. Full reviewed snapshot/revision/gap, explicit stale re-review and GET-only unknown recovery use existing collaboration boundaries. Actor100 Undo/Redo retains native containers and permanent captured parent/child adoption, with immutable source/ownership barriers; Next/Finish destinations remain unchanged and broken Draft navigation stays repairable. Whole-Demo Delete/Restore, broader Overlay/destination authoring, Preview/playback and publishing remain future.


## Captured Guide position editing — slice057

[Plan057](../plans/057-demo-guide-position.md) implements normalized point movement for existing visible captured Guides using drag, Arrow/Shift+Arrow and explicit percentage Apply. Native actor100 Undo preserves peer coordinates; stale numeric proposals require fresh review, and offline applied edits use existing autosave recovery. Point containers, labels, destinations, Screen/Chapter order and protected originals remain intact. Required checks and two-account desktop/narrow tests pass; the final generation1/revision95 proof verifies95 atomic History/Audit entries and192 media claims with all test coordinates restored. New Overlays, body/style/destination authoring, Preview/playback and publishing remain targets. The plan records precise coverage and limitations.

## Guide destinations and navigation repair — slice058

[Plan058](../plans/058-demo-guide-destinations.md) implements Next, specific Screen, Chapter, external URL and Finish for existing visible Guides, with named current resolution, explicit local proposals and repairable missing targets. Serialized actor operations retain native containers, original media and peer point edits; source-linked Undo/Redo, fresh stale/offline review and exact GET-only unknown recovery are verified. Required checks and actual two-account desktop/narrow acceptance pass. Read-only revision117 proof verifies117 atomic History/Audit rows,236 retained media claims, restored routes/points/order and unchanged protected originals. New Overlays/body/style editing, Preview/playback/history/Restore and publication remain future; the full application goal continues.


## Optional Guide body editing — slice059

[Plan059](../plans/059-demo-guide-bodies.md) implements plain optional multiline bodies on existing visible Guides with native autosave and actor Undo/Redo. Trusted initial room preparation preserves old empty canonical payloads and immutable history; raw container adoption/replacement and hidden ownership edits reject. Peer body text survives own native Undo and destination Undo. Required checks and actual two-account desktop/narrow acceptance pass, including local validation, offline recovery and private access clearing. Read-only revision130 proof verifies130 atomic History/Audit points,262 retained media claims, restored bodies/routes and unchanged earlier receipts, native containers and protected originals. New Guide creation/style, Preview/playback/history/Restore and publishing remain targets.


## Point Guide creation — slice060

[Plan060](../plans/060-demo-guide-creation.md) implements local pointer/keyboard placement on a loaded visible Screen and explicit required title/accessibility review with named initial Next/Finish destination. Managed Guides retain owner/lifecycle metadata and full native containers when creation Undo hides them; Redo restores the same identity. Atomic actor receipts, peer causality, stale/offline fresh review and GET-only uncertain recovery are verified. Required checks, two-account desktop/narrow QA and read-only revision150 proof pass:150 History/Audit entries,302 image claims, two new Guides hidden, earlier sources and protected originals preserved. Ordinary Guide deletion controls, appearance/other Overlay kinds, Preview/playback/history/Restore and publication remain future; the full application goal continues.


## Ordinary Guide deletion — slice061

[Plan061](../plans/061-demo-guide-deletion.md) implements full captured/managed Guide review and retained deletion for Project editors. Undo restores the same Guide, including padded labels, body, point and destination; native edits and creation/deletion retain independent actor chronology. Frozen stale/offline review requires explicit refresh, and unknown outcomes use exact GET without resending Delete. Foreign delete/restore round trips fence older history. Required checks, two-account desktop/narrow QA and scoped accessibility audits pass. Independent read-only revision196 proof verifies196 atomic History/Audit entries,394 retained media claims, preserved native containers, earlier receipts and protected originals. Appearance, Preview/playback, readable history/Restore and distribution remain targets; the complete application goal continues.


## Guide bubble appearance — slice062

[Plan062](../plans/062-demo-guide-appearance.md) implements preferred Automatic/Above/Right/Below/Left placement and pointer visibility on existing visible point Guides. Optional nondefault scalars preserve legacy canonical bytes and retained containers. Copied per-field review preserves independent peer edits; overlap and offline reconnect require explicit review. Native actor history composes with full Guide creation/deletion, while whole-unit source guards include appearance tombstones. Desktop/narrow browser acceptance, keyboard reading, private access clearing and required checks pass. Independent read-only revision238 proof verifies42 declared actions,238 atomic History/Audit entries,478 exact media claims and unchanged original history, receipts and media. The private editor preview adapts and scrolls long instructions without moving the selected target. Preview/playback, readable history/Restore, other Overlay kinds and distribution remain targets; the full application goal continues.


## Private historical Demo playback — slice066

[Plan066](../plans/066-demo-historical-playback.md) accepts read-only playback of an exact selected saved Demo for Admins, Owners and Members. Recorded title, Summary, actor/time and generation/revision remain separate from the current Draft; Restore stays a separate authorized review. Real desktop/narrow checks cover older peer-edited state, Guide/Finish navigation, URL reload/Back/Forward and return focus, real empty creation history, delayed-response disposal and authentication clearing. Exact local metadata/image delivery failures retain context; Retry restores the original, and Media Library preserves the historical return route. Current Preview regression, required code checks and focused HTTP/controller tests pass. Full before/after proof preserves current generation5/revision7, all seven History/Audit records, four receipts,16 claims and original bytes. Settled selected/recovery/empty accessibility audits report zero violations; one transient Button contrast finding after Retry and zoom/theme/touch/live multi-event limits are recorded in the plan. Broader Overlay/Screen authoring and distribution remain required; the full goal continues. Commits remain local pending GitHub push approval.


## Demo screenshot replacement — slice069

[Plan069](../plans/069-demo-screenshot-replacement.md) accepts reviewed replacement of a visible Screen image with a verified existing same-Project original. Keep visible Guides is the default; explicit removal retains their full native content for actor Undo/history and preserves independently hidden Guides. Full source/destination dimensions, alt text, Guide payloads and coordinate comparisons precede confirmation. Exact GET-only recovery, sequential Undo/Redo, stale peer review, real offline reconnect, failed-image repair/Retry and private access clearing pass desktop/narrow acceptance. Required checks and focused client40/server14 tests pass. Independent final generation2/revision32 proof verifies32 History/Audit rows,12 replacement receipts,60 exact media claims, unchanged earlier evidence/originals and restored visible content. The plan records browser/retirement/theme limits. Other Overlay kinds, crop/fit, existing-Draft capture and distribution remain required; the complete goal continues. Commits remain local pending push approval.


## Demo Crop editor checkpoint — slice183

[Plan183](../plans/183-demo-crop-editor-playback.md) locally connects protected original
review and local Apply proposals to explicit Save/Clear and guarded actor Undo/Redo.
The accepted Guide and rectangle decisions govern source-relative presentation:
excluded Guide points remain repairable and block Publish; rectangle clipping or
hiding preserves stored geometry. Actual App checks at1280×800 and390×844 verify
Cancel/Apply/Discard conservation, contained source/candidate images, visible return
focus, and six Save/Clear/Undo/Redo transitions with exact History/Audit/receipt
lineage, native child identity, media claims and original/earlier immutable rows.
Required workspace checks pass. Further landscape actual-App checks verify
stale-peer explicit review, real failed-original Retry, and same-UUID committed
or absent response recovery with qualified injected transport failures. Actual
Cancel/late original delivery and guarded proposal Discard→Overview→Back pass
without saved changes; actor/generation replacement and wider theme/zoom/touch
coverage remain qualified. Private source-plane
stage/player presentation, valid cropped immutable publication and private/public
reading are implemented and verified locally. Shared readiness rejects only crops
that cannot produce the bounded display projection, while preserving exact Guide
and navigation repair requirements. Mounted public iframe acceptance verifies
literal clipping and keyboard Finish; the narrow240px iframe needs normal scroll.
Actual-App Guide Fix/correction/Undo/Redo→Publish/private reading now passes with
exact source/receipt/Audit/media claims and earlier immutable rows preserved.
That case uses an API Crop setup; native Crop Save is covered separately. Broader
native integration and final release gates remain. No deployed or remote-pushed
behavior is claimed.

### Contextual Document canvas controls

Document blocks expose screenshot, Delete and a Duplicate/Move menu on their
own cards; Sections expose Move/Delete beside directly editable headings.
Reading clicks select the single inline body editor without opening an inspector.
Empty default Sections retain these controls; the last Section remains protected.
Existing delete/duplicate reviews, metadata proposals and screenshot workflows
remain the authority for those operations.

The canvas six-dot handle submits exact-gap moves through the existing semantic
move controller on drop. It retains a frozen source snapshot, cancels stale
order/scope gestures, supports Escape, and keeps keyboard Move controls and actor
Undo. Pending/unknown operations use existing blocking and status checks; a drag
never writes raw shared arrays. Formatting icons preserve selected-word ranges
on pointer use; paragraph/list actions continue to change their containing nodes.
Isolated native browser coverage establishes these local interactions at desktop
and narrow widths; live persistence and two-account acceptance remain separate.

Document Contents navigation is available through a labeled header icon and a
responsive dialog, rather than a permanent outline rail. Selecting an entry
retains the existing selection/details behavior and scrolls to that Section or
block. Empty Sections retain the insertion plus without a separate empty note;
their headings align with populated cards. Section Move is represented by paired
vertical arrows; its operation and protected final Section are unchanged.

Document canvas titles edit directly in Step, Header and Section fields. The
Image descriptions are optional screenshot settings; the separate Step source-link editor is retired.
In Edit mode, screenshots show drawing, crop and redaction tools above the image.
Selecting a mark opens its label, appearance and removal controls beside it, and
onscreen handles support moving and resizing. Redaction previews the opaque area
in the Step and uses an inline Save to apply a new derivative. The screenshot
menu keeps image description, replacement and removal together. Empty Steps
offer attachment and capture. Canvas Tip/Alert labels occur once. Divider
creation is hidden from the insertion palette, while existing authored Dividers
remain supported by reading, movement, duplication, deletion and Undo. No saved
blocks are removed by this presentation cleanup.

### Direct Document editing and compact structural actions

Document Step, Header and Section titles are always inline native text fields in
edit mode. Their selection does not move the caret into the body. Tip, Alert, GIF
and Divider names are fixed labels; body content is selected directly, with Enter
or Space available on its keyboard focus target. The Edit pencils are removed.
Titles have stationary hover/focus outlines; tactile movement belongs to action
buttons. Character counts and routine autosave instructions remain visually hidden,
while invalid, pending and failed states stay visible. Only the selected body has
a native rich editor, and its formatting toolbar appears while editing it.

The six-dot block handle opens guarded Move up/down shortcuts with Enter or Space;
Block More keeps Duplicate and Move to Section. Section Move retains its shortcuts. Longer
moves use compact Section/position selectors, without a second draggable list or
repeated position summaries. Both paths retain exact source-excluded neighbors,
stale review, actor Undo and uncertain-result recovery. The Section actions appear
on heading hover or keyboard focus, with visible controls on narrow/no-hover and
coarse-pointer surfaces.

Deletion uses a short named confirmation and labeled icon buttons: Cancel first, then red Delete.
Section confirmations include the block count only when nonempty. Frozen reviewed
contents and position remain in optional Review contents details, expanded for
stale comparisons; last-Section, pending, conflict and unknown-result guards remain.
No deletion scope, media retention or Publication behavior changes.

Rich text keeps its native paragraph semantics: Bold, Italic and Link affect the
selected text; headings and lists affect paragraphs. Enter starts a new paragraph;
Shift+Enter creates a line break within the current paragraph. Existing authored
line breaks are not rewritten automatically.

### Inline Document insertion and readable formatting

Step and Header additions open a compact title form at the chosen plus,
with focus in the title and Escape/Cancel returning to the insertion control.
Sections are created immediately as “Untitled Section” with focus in the title;
there is no routine Add/Cancel form. Text, Tip and Alert enter inline editing directly. Media and Capture still use
their dedicated selection flows. Frozen placement, stale review and uncertain-save
recovery remain authoritative; an interrupted creation retains its proposal.
Routine placement explanations are visually hidden while errors remain visible.

The optional Image description entry appears inside the screenshot menu when an
image exists. It opens beside the Step; there is no separate source webpage control.

The contextual body toolbar uses a Text style dropdown for Paragraph and headings,
plus Bold, Italic, three-line bullet/numbered lists and a clear chain-link icon.
Selected-word formatting and paragraph-level styles retain their native semantics.
Insertion and block badges share theme-aware custom SVGs. Delete confirmations
keep optional reviewed contents in a spaced, bounded disclosure and show labeled
Cancel/Delete icons with hover and keyboard-focus tooltips.

### Retiring separate Document Step source links

Links in body text remain supported. The separate Step source-link editor and its
local proposal/write commands are removed. New Capture Finish/retake choices do
not attach source URLs to Document Steps, even for older inclusion flags. Captured
page provenance remains capture data; Demo navigation is unchanged.

Schema-v1 source fields, old reader/export support and exact operation receipt
hashes remain for compatibility. Do not drop `capture_actions.source_url` or
rewrite immutable Draft history/Publications: those are not disposable editor
settings. This retirement requires no destructive database migration.

Step screenshots use an explicit image description when supplied, otherwise the
Step title. Decorative screenshots retain empty alternative text. This rendering
fallback does not rewrite saved descriptions or immutable canonical content.

## Markdown body authoring — accepted 2026-11-04

Document Step, Text, Tip and Alert bodies, Demo welcome/finish card bodies, Text
notes and Guide instructions use Markdown source editing. Titles, Section and
Chapter names, summaries, tags, labels and URL fields remain plain short fields.
Click a body to edit literal Markdown; click outside to read its rendered result.
The contextual custom icon toolbar inserts Markdown into selected words or lines.
Enter inserts a source newline; headings/paragraphs, lists, emphasis, links, fenced
code and GitHub-style tables are supported. Raw source remains intact on reopening.

New rich-body edits persist as one bounded Markdown source node in the existing
body fragment. Guide instructions retain their existing shared plain-text container.
Existing development rich bodies convert when opened for editing; immutable old
copies remain readable. This supersedes the earlier Paragraph/H2/H3 dropdown UX
and rich-format body-writing guidance. Existing body limits, saving status and
permission gates still apply. Source HTML is not executed; external Markdown image
syntax displays its alt text, while screenshots and other media continue through
Ossie's Project media controls.

Published-version browsing: Document publication review lists all retained publications newest first with date, publisher and private preview. Sharing a new Link selects one published version (latest by default); previewing it does not change the working draft or existing Links. Download offers the same retained versions alongside the saved draft where permitted. Each new publication remains a separate immutable snapshot; existing Links retain their original publication target.

Saved Document inspection presents all sections and blocks in normal page flow, with section headings, content cards, original Markdown rendering and protected screenshots/GIFs. The top toolbar opens Contents for section and block jumps; there is no block-by-block pager or permanently visible outline. This private saved-Draft layout is separate from editor, historical preview and public-link reader modes.

Private Draft preview shows the entire Document as section headings and content cards in a single scrolling surface. Contents opens section/block navigation; no Step-only progress or separate reading-mode selection is shown. Preview does not publish or change existing Links.

Saved Document details expose Publish and Share directly beside the other header actions. Both reuse the existing reviewed-source and authorized sharing flows without starting an editing session. A review repair action opens the editor; uncertain writes keep navigation/edit actions blocked until reconciled. Return controls identify the saved Document rather than claiming to return to an editor.

### Demo overlay editing interaction

Existing screenshot Highlights, Text notes and CTAs can be dragged directly and save on release through the semantic change/history flow. Guide points retain their direct autosave behavior. Click selects; double-click opens the overlay settings drawer. Text-note names and Markdown bodies save as typed; CTA style/destination changes use the drawer’s Save action. Native text editing does not trigger structural review requests on each keystroke. Settings drawers share compact icon actions and preserve the existing unknown-save recovery checks.

Focused Demo playback uses a single canvas width and aspect ratio (from the first captured screen, or 16:10 for card-only Demos) for Welcome, screenshot and Finish screens. Progress retains the same row and alignment. Longer authored card content remains scrollable inside that canvas instead of shifting browsing controls.
