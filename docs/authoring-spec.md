# Capture, media, Document, and Demo specification

Status: target behavior and screen contract, not shipped functionality. All content belongs to exactly one Project. Do not include AI controls, generated text, generated voice, or AI assistance.

## Capture and extension

The [extension contract](extension-spec.md) specifies the multi-instance state machine, destination binding, validation, recovery, and popup/side-panel screen states in more detail.

### Connection to multiple Ossie instances

The extension maintains a list of explicitly added Ossie deployments, each identified by normalized origin and a user-chosen label. The user can add an instance URL, verify that it is an Ossie server over HTTPS (localhost development is an explicit exception), sign in to that instance, switch active instance, and remove it. Credentials and Project lists are isolated by instance. Display the active instance and Organization/Project before recording; never silently upload a capture to another instance. Removing an instance clears its local credentials and unsaved capture state only after a consequence warning. An unreachable instance has retry and switch-instance paths. Host permission is requested for the active tab at capture time, with clear restricted-page handling.

The popup offers Start capture, Pause/Resume, Finish, Cancel, and a count of confirmed saved steps plus any pending action. A persistent side panel offers instance/Organization/Project switcher, recent Documents/Demos, capture progress, and a visible path to the portal. While recording, show a compact in-page recording affordance without obscuring the target. Keyboard shortcuts are optional and must be discoverable and conflict-aware. Cancel explains the difference between discarding pending local recovery and already confirmed server captures. Each accepted action saves immediately to the selected instance; Finish opens step review and finalizes into the destination chosen before Start: a new Document, new Demo, or existing editable draft of the same type.

Each click capture stores a screenshot, page title, sanitized source URL, viewport dimensions, click coordinate relative to screenshot, target descriptor when available, timestamp, and candidate action label on the selected instance when confirmed. Never capture typed passwords, form values, cookies, auth headers, or hidden DOM content as structured data. Because screenshot pixels upload immediately, review-time redaction cannot erase an original screenshot already stored on the instance; warn before capture and keep derived/redacted assets separate. Capture must handle tab navigation, scroll changes, unsupported pages, permission revoked, offline server, quota/full disk, popup close, and interrupted recording. Show confirmed versus pending status, preserve unconfirmed actions across browser restart, and retry without duplicate assets.

### Media ownership

Every screenshot or media item saved from capture is a Project Media Asset. Drafts reference asset IDs; they do not own private duplicate files. The Media Library shows all Project captures and uploads with thumbnail, type, dimensions, size, creator, created time, source type, and usage. Filters: all, screenshots, images/GIFs, audio, unused. Search by filename and title. Detail view shows original, variants, usage references, download, rename/alt text, and delete if permitted. Upload supports multi-select, progress, per-file retry, invalid type/size, duplicate detection, and cancellation.

An original capture remains immutable. Annotations, blur/redaction overlays, and crops are stored as separate non-destructive edits or derived assets, so another Document/Demo using the original remains stable. Referenced assets cannot be physically deleted until no draft, audit-restorable revision, or Publication needs them. Project boundary applies to direct asset URLs and export jobs.

**Open:** allowed file types, size quotas, and retention for discarded sessions. Design defaults should be configurable rather than hard-coded across self-hosted deployments.

## Document

### Structure and navigation

A Document has title, summary, cover/icon, optional tags, ordered sections, ordered blocks, locale, draft status, latest Publication, creator/editor timestamps, and audit history. Sections drive the Contents rail. Blocks: heading, explanatory text, numbered step, tip, warning/alert, screenshot/capture, GIF, and divider. A Step may include instruction title, body, source URL, screenshot asset, ordered annotations, and alt text. Reader step numbering is computed from order, never handwritten into titles.

Library: list/grid toggle if useful, search, status Draft/Published, sort newest/name, create blank, open/edit, preview, share, duplicate, and delete where allowed. True empty state leads to Capture or New Document. Filtered empty state clears filters. Show owner/editor and modified time; do not show opaque IDs as user-facing labels.

The initial Document-library request shows bounded result-shaped skeletons and withholds counts and pagination until the authorized response arrives. A Project with no Documents shows first-action Capture and New blank Document choices, plus a note that captures become Project Media Assets; it does not show a search no-match message. A failed list request shows a persistent Retry and no invented zero count, stale range, or false empty state. If Project access is removed, replace the list and Project context with a generic restricted screen, omit Document titles and Project identity, and route to available Projects. The same distinctions and reachable actions apply at narrow widths.

### Editor

The editor uses a focused document canvas, Contents/outline rail on desktop, contextual inspector for a selected block, and compact outline sheet on narrow screens. Header shows title, draft/publication status, saving/saved/error indicator, preview, publish/share, and overflow for rename, duplicate, history, and delete. Title and summary edit inline. Between every block, an Add control opens Step, Tip, Alert, Capture, Header, GIF, and relevant text choices. Insertion happens at that exact position. Blocks support reorder, duplicate, delete, and accessible keyboard alternatives to drag. Empty draft shows a real first-action state.

The [Document ordering flow](document-ordering-flow.md) defines block and section moves, direct and keyboard paths, derived Step numbers, save recovery, audit meaning, and the concurrency decision still Open.

A selected Step exposes title/body, screenshot replacement/removal, source URL, annotation entry, image alt text, and a contextual preview. Screenshots are edited directly on the image: choose highlight, arrow, box, blur, or crop; drag and resize handles, keyboard nudge, zoom, undo/redo, clear, and save. Coordinates are relative to the source dimensions; numeric precision can be available as an advanced inspector but must not be the only path. Do not reproduce the old editor's large raw x/y/width/height form as the primary interaction. Empty screenshot area offers upload/select from Project Library/capture. Validate source URL and alt text; annotate on both desktop and narrow touch layouts.

The [Document screenshot annotation flow](document-annotation-flow.md) defines the mark/asset relationship, workbench controls, save and recovery states, accessibility, and reader effect in detail.

Autosave after an editing pause and on explicit navigation. A failed save keeps local edits visible, marks them unsaved, and offers retry. Leaving with unresolved changes asks for confirmation. Audit history shows actor, action, object, time, and concise before/after summary; selecting a record previews the historical state. Restoring creates a new audit event rather than erasing history. Preview uses the reader composition but clearly marks draft and suppresses public analytics.

The [Document history flow](document-history-flow.md) specifies searchable Audit Events, read-only historical preview, whole-Draft restore confirmation and recovery, protected media references, and the retention/permission/concurrency decisions still Open.

### Reader

Published reader has compact brand/title/action header, title and summary, metadata, sticky Contents rail on desktop and an accessible Contents drawer on narrow, large screenshot cards, numbered steps, tips and alerts, progress indicator, previous/next section navigation, and share/print where allowed. Viewing modes may include Scroll and Slides; Movie requires a defined export/playback path. Source links open safely in a new tab. Reader never exposes edit controls to public viewers. Alt text, captions, keyboard navigation, zoomed images, and reduced motion are first-class.

The [Document reader navigation contract](document-reader-flow.md) defines Contents selection, Scroll/Slides behavior, unavailable states, responsive composition, and the per-link analytics boundary.

## Demo

The [Demo authoring contract](demo-authoring-spec.md) specifies Chapter/Screen/Overlay operations, three-pane and narrow editing, stage-to-inspector synchronization, destinations, failure recovery, and playback in greater detail.

### Structure

A Demo has title, summary, cover, ordered chapters and screens, draft/publication status, theme override if allowed, and audit history. Each screen references a Project Media Asset and stores intrinsic capture dimensions, duration if timed, and ordered overlays. Overlay types: hotspot/guide bubble, highlighted target, text annotation, CTA/button, chapter jump, and optional form-free URL jump. Each interaction defines target coordinates relative to the screen, trigger (click or timed where supported), destination (next screen, chapter, external URL, or end), and accessible text. Prevent orphaned destinations when reordering/deleting screens.

### Editor and playback

Three-pane desktop composition: chapter/screen thumbnail rail, screenshot stage, contextual right inspector. Stage shows the exact screen bounds and overlay handles; drag to position/resize, with keyboard alternatives and coordinate clamping. Thumbnail rail offers add, reorder, duplicate, delete, chapter grouping, and selected state. Right inspector changes with selection: content, action, position, appearance, accessibility text, and apply-to-all where meaningful. Do not display controls that have no effect for the selected overlay. A narrow editor uses a full-width stage with bottom screen strip and inspector sheet.

Start screen may be a welcome card with title, summary, and Start button. Guided progression supports next/back, chapter jump, restart, completion state, CTA, and a visible close/exit path in embeds. External links state destination. A hotspot can go to next screen, a specific screen/chapter, or a URL; action names in editor match playback. Preview plays the current draft in an isolated non-public route and does not contaminate public analytics. Publishing snapshots the playable content.

### Manual capture alternatives

Demo creation can start empty, upload/select screenshots from the Media Library, or use extension capture. A manually uploaded screenshot still becomes a Project Media Asset. Explain capture permission failures, missing screen assets, disconnected instance, invalid destinations, and unsupported viewport dimensions with corrective actions.

## Shared edit and publication invariants

- Published snapshots are immutable. Changing a draft never mutates a Publication. Links target Publications, not mutable draft IDs.
- Audit all persisted changes to Document and Demo content, metadata, order, annotations, and media references. Retain actor and timestamp.
- New Publications validate missing media, broken demo navigation, inaccessible CTAs, empty titles, and required reader content. Show a review list with direct links to fix each error.
- Public renders can only read Publication assets and link-authorized data. Draft preview and unpublished asset URLs require Project authorization.
- Concurrent edit locking is deferred. Until implemented, warn when a save detects a stale edit and preserve both users' work rather than silently overwriting it.

**Accepted:** repointing existing Shared Links to a new Publication is deferred. Project/Document/Demo deletion uses a 30-day soft-delete window, and a restored Project needs new links. Whether Publication creates a user-visible numbered revision and how draft-history restore interacts with retention remain open.
