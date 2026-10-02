# Capture, media, Document, and Demo specification

Status: target behavior and screen contract, not shipped functionality. All content belongs to exactly one Project. Do not include AI controls, generated text, generated voice, or AI assistance.

## Capture and extension

The [extension contract](extension-spec.md) specifies the single connected instance, destination binding, validation, recovery, and popup/side-panel screen states in more detail.

Current subset: slices 010–012 implement immediate Project Media Asset persistence, bounded browser recording and exact local recovery, reviewed instruction/alt-text selection and ordering, and Finish into a new typed Document or Demo with retained initial history. Document Steps and Demo Screens keep real screenshot intrinsic dimensions; saved portal inspection shows committed content. Slice 013 adds authenticated live labels, presence, actor Undo and in-page recovery. [Slice 014](../plans/014-document-bodies-and-text-blocks.md) adds rich Document bodies, anchored Text insertion and fixed 500ms provider save batches. General structural editing, existing-Draft capture insertion, annotations/redaction and Demo playback remain targets. Actual native side-panel opening and the configured Pause/Resume shortcut are verified; discovery reports `capture: true` for this subset; see the [extension runtime evidence](../apps/extension/README.md).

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

Library: list/grid toggle if useful, search, status Draft/Published, sort newest/name, create blank, open/edit, preview, share, duplicate, and delete where allowed. True empty state leads to Capture or New Document. Filtered empty state clears filters. Show owner/editor and modified time; do not show opaque IDs as user-facing labels.

The initial Document-library request shows bounded result-shaped skeletons and withholds counts and pagination until the authorized response arrives. A Project with no Documents shows first-action Capture and New blank Document choices, plus a note that captures become Project Media Assets; it does not show a search no-match message. A failed list request shows a persistent Retry and no invented zero count, stale range, or false empty state. If Project access is removed, replace the list and Project context with a generic restricted screen, omit Document titles and Project identity, and route to available Projects. The same distinctions and reachable actions apply at narrow widths.

### Editor

The editor uses a focused document canvas, Contents/outline rail on desktop, contextual inspector for a selected block, and compact outline sheet on narrow screens. Header shows title, draft/publication status, saving/saved/error indicator, preview, publish/share, and overflow for rename, duplicate, history, and delete. Title and summary edit inline. Between every block, an Add control opens Step, Tip, Alert, Capture, Header, GIF, and relevant text choices. Insertion happens at that exact position. Blocks support reorder, duplicate, delete, and accessible keyboard alternatives to drag. Empty draft shows a real first-action state.

The [Document ordering flow](document-ordering-flow.md) defines block and section moves, direct and keyboard paths, derived Step numbers, save recovery, and audit meaning. Live co-editing and presence are accepted; older concurrency notes in that flow must be read through the [2026-10-01 decisions](accepted-decisions-2026-10-01.md).

A selected Step exposes title/body, screenshot replacement/removal, source URL, annotation entry, image alt text, and a contextual preview. Screenshots are edited directly on the image: choose highlight, arrow, box, Blur, True Redaction, or crop; drag and resize handles, keyboard nudge, zoom, Undo/Redo, clear, and save. True Redaction creates a pixel-removing derivative and changes only that Step's asset reference. Coordinates are relative to the source dimensions and transform through crop; numeric precision can be available as an advanced inspector but must not be the only path. Replacing a screenshot removes that Step's marks after a consequence warning. Do not reproduce the old editor's large raw x/y/width/height form as the primary interaction. Empty screenshot area offers upload/select from Project Library/capture. Require alt text for informative screenshots; allow an explicit Decorative choice only when appropriate. Validate source URL; annotate on both desktop and narrow touch layouts.

The [Document screenshot annotation flow](document-annotation-flow.md) defines the mark/asset relationship, workbench controls, save and recovery states, accessibility, and reader effect in detail.

Autosave after an editing pause and on explicit navigation. A failed save keeps local edits visible, marks them unsaved, and offers retry. Leaving with unresolved changes asks for confirmation. Audit history shows actor, action, object, time, and concise before/after summary; selecting a record previews the historical state. Restoring creates a new audit event rather than erasing history. Preview uses the reader composition but clearly marks draft and suppresses public analytics.

The [Document history flow](document-history-flow.md) specifies searchable Audit Events, read-only historical preview, whole-Draft restore confirmation and recovery, and protected media references. Project Members can view content audit history; only Organization Admins and Project Owners restore a whole Draft. Retain history until Project purge.

[Slice 021](../plans/021-document-history-inspection.md) implements the Document inspection subset: authorized full-history search, change-family/actor filters, paginated/windowed saved events, meaningful before/after values and read-only historical snapshots with exact protected media. Historical reads create no revision/audit and current access loss clears open private views. Whole-Draft Restore, Demo history and the full reader composition remain targets. Runtime evidence and coverage limits are in the slice plan.

### Reader

Published reader has compact brand/title/action header, title and summary, metadata, sticky Contents rail on desktop and an accessible Contents drawer on narrow, large screenshot cards, numbered steps, tips and alerts, progress indicator, previous/next section navigation, and share/print where allowed. Scroll is the initial viewing mode and Slides is the other supported mode; Movie is deferred. Source links open safely in a new tab. Reader never exposes edit controls to public viewers. Alt text, captions, keyboard navigation, zoomed images, and reduced motion are first-class.

The [Document reader navigation contract](document-reader-flow.md) defines Contents selection, Scroll/Slides behavior, unavailable states, responsive composition, and the per-link analytics boundary.

## Demo

The [Demo authoring contract](demo-authoring-spec.md) specifies Chapter/Screen/Overlay operations, three-pane and narrow editing, stage-to-inspector synchronization, destinations, failure recovery, and playback in greater detail.

### Structure

A Demo has title, summary, cover, ordered chapters and screens, Draft/Publication status, and audit history. There is no per-Demo theme override or timed auto-advance initially. Each Screen references a Project Media Asset and stores intrinsic capture dimensions and ordered overlays. Overlay types: hotspot/guide bubble, highlighted target, text annotation, CTA/button, chapter jump, and optional form-free URL jump. Each interaction defines target coordinates relative to the Screen, click trigger, destination (next Screen, Chapter, external URL, or Finish), and accessible text. Prevent orphaned destinations when reordering/deleting Screens.

### Editor and playback

Three-pane desktop composition: chapter/screen thumbnail rail, screenshot stage, contextual right inspector. Stage shows the exact screen bounds and overlay handles; drag to position/resize, with keyboard alternatives and coordinate clamping. Thumbnail rail offers add, reorder, duplicate, delete, chapter grouping, and selected state. Right inspector changes with selection: content, action, position, appearance, accessibility text, and apply-to-all where meaningful. Do not display controls that have no effect for the selected overlay. A narrow editor uses a full-width stage with bottom screen strip and inspector sheet.

The first Screen of the first Chapter starts the Demo; a welcome card may occupy that position. Keep empty Chapters in the Draft and block Publish if navigation would be invalid. Guided progression supports next/back, Chapter jump, restart, Finish state, CTA, and a visible close/exit path in embeds. External links state destination. A hotspot can go to next Screen, a specific Screen/Chapter, or a URL; action names in editor match playback. Preview plays the current Draft in an isolated non-public route and does not contaminate public analytics. Publishing snapshots the playable content.

### Manual capture alternatives

Demo creation can start empty, upload/select screenshots from the Media Library, or use extension capture. A manually uploaded screenshot still becomes a Project Media Asset. Explain capture permission failures, missing screen assets, disconnected instance, invalid destinations, and unsupported viewport dimensions with corrective actions.

## Shared edit and publication invariants

- Published snapshots are immutable. Changing a draft never mutates a Publication. Links target Publications, not mutable draft IDs.
- Audit all persisted changes to Document and Demo content, metadata, order, annotations, and media references. Retain actor and timestamp.
- New Publications validate missing media, broken demo navigation, inaccessible CTAs, empty titles, and required reader content. Show a review list with direct links to fix each error.
- Public renders can only read Publication assets and link-authorized data. Draft preview and unpublished asset URLs require Project authorization.
- Live co-editing and presence/cursors are accepted for Document and Demo editors, using authenticated rooms and PostgreSQL durability. Settings and other non-collaborative writes still reject stale row revisions and preserve the user's proposal. Editor Undo/Redo starts with 100 grouped in-memory actions scoped to the actor, separate from durable audit/restoration history. Edit locking remains deferred.

**Accepted:** repointing existing Shared Links to a new Publication is deferred. Project/Document/Demo deletion uses a 30-day soft-delete window. Links to deleted content are inaccessible during that window; after restoration, previously active and unexpired Links resume while independently revoked or expired Links remain unavailable. Publications are identified in the UI by time and immutable target, without a visible sequence number. Retain restorable Draft history until Project purge.
