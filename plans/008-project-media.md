# Project Media Library

Status: implemented and verified on 2026-10-02. This slice adds manual uploads; extension capture, derivatives, and content authoring follow in the ordered build.

## Useful path and boundaries

An authorized Project user uploads PNG/JPEG/WebP/GIF, finds the saved asset, opens its image and metadata, edits title/alt text, and downloads the original. Owner/Admin may delete an unused asset after reviewing it. Project Members may upload/edit/read but cannot delete. Organization outsiders, public visitors, removed users, and deleted Projects cannot retrieve metadata, thumbnails, originals, or upload operation results. No public file directory is mounted.

The deployment exposes only the effective file limit (25 MiB default). Server validates bytes, actual decoded format and dimensions using Sharp, keeps its decoder safety defaults, generates a static bounded preview, and retains the exact original bytes including GIF animation. Invalid/truncated data is rejected. Filenames are display metadata, never filesystem paths. Capture and True Redaction controls are not enabled before their implementation.

## Database, storage, and audit

Migration 005 adds Project-owned Media Assets (native ULID, creator, filename/title/alt text, actual MIME/dimensions/bytes, source, SHA-256, immutable random storage keys, row revision), actor-scoped upload operations, an internal protected-reference ledger, and a durable file-cleanup queue. SHA-256 duplicate detection is Project-scoped: identical bytes reuse the existing asset without changing its metadata or emitting another upload Audit Event. Operation UUID replay returns the same outcome; deleted asset operations retain a minimal tombstone and cannot recreate it. References are server-owned, never client claims; future Draft/history/Publication writers must maintain them atomically. This slice has no fabricated content references or derivative records.

Before writing any file, register random original/preview keys in a committed cleanup queue. Hold those rows locked through file creation and final database transaction; cleanup skips locked rows. Write private files exclusively, sync bytes and directory before committing. Media Asset, upload operation, Audit Event, and removal of staging cleanup rows commit together. A failed transaction/crash leaves cleanup rows; maintenance retries filesystem removal. Cleanup cannot remove a registered live asset. Delete/purge atomically enqueue keys and remove asset/reference/operation content before any physical deletion. Failed unlink remains retryable and does not expose files. Never scan arbitrary operator files or reuse queued keys.

Reads/writes follow session→Organization→memberships→Project locks and fresh session checks after waits. Decode outside tenant locks, then reauthorize before saving. Extend lifecycle dependency counts and Project purge in this slice. Soft deletion immediately blocks byte retrieval; restoration restores authorized access; expiry purge durably schedules all owned blobs for cleanup. Local root and maximum bytes are validated runtime configuration, documented after implementation, with private paths excluded from tenant errors.

## HTTP contract

`GET /api/projects/:id/media` accepts `q`, `filter=all|screenshots|images|unused`, `sort=newest|name`, `page`, and `pageSize=25|50|100`. Returns `{items,total,totalAll,page,pageSize,maxFileBytes}`. Each item has `{id,projectId,filename,title,altText,mimeType,width,height,byteSize,sourceType,creator:{id,name},createdAt,revision,usageCount}`. All current assets have sourceType `upload`; screenshot filter truthfully has no matches.

`POST /api/projects/:id/media/uploads/:operationUUID?filename=...` sends one raw image body and declared image Content-Type; stream bound the body and require the same portal Origin policy. Returns `{asset,duplicate}` (201 new/200 replay or duplicate). `GET` at the same operation path returns `{asset:null}` for an authoritative absence, `{asset,duplicate}` for a committed accessible result, or generic 410 for a deleted result. Check operation state before retrying unknown acknowledgements with the same identity.

`GET /api/projects/:id/media/:assetId` returns `{asset,canDelete}`. `GET .../:assetId/original` and `/thumbnail` authorize every response, use no-store/nosniff, and safe download disposition where requested. `POST .../:assetId/metadata` submits `{revision,title,altText}`; stale 409 returns `{asset}` and retains the UI proposal. `POST .../:assetId/delete` submits `{revision}`; referenced asset or stale state is rejected, success `{deleted:true}`. A follow-up detail read resolves uncertain deletion only after current Project authority is confirmed; unavailable authority never implies success.

## Client and shared UI

Add Media Library navigation to the Project screen. URL stores search/filter/sort/page/pageSize and selected asset, with Back restoring the collection. Reuse shared fields, Select, Dialog, Button, illustrations, pagination and virtual list. Cards have real protected previews, useful type/source/usage metadata, and narrow list composition. Initial skeletons withhold counts; distinguish true empty, filtered empty, load error, missing image, and permission loss. Refresh authority on focus/30 seconds and clear private data after access loss; late responses cannot restore it.

Multi-file picker queues one request per file, shows upload byte progress versus server processing, per-file errors/retry/check status, duplicate result and cancellation scope. Aborting an in-flight request does not prove server cancellation; check status before retry/discard. Files remain in memory, unresolved operation identities may be retained without bytes/private filenames. Unknown/pending operations guard navigation and duplicate submission. Detail edits preserve proposals on stale/rejected/unknown responses and guard navigation; deletion uses a named confirmation with fresh authority/reference checks and explicit outcome recovery. Keyboard focus, reduced motion, viewport reflow, and dialogs use shared behavior.

## Doop and verification

Root inspected actual populated desktop/narrow `Vvi9axpJ_n`/`ym0ZAUOSYW` and true-empty `ZBv_P1wJ7h`/`cUWBgCLlpG`. Before corresponding UI, inspect detail `GBsFEu3Nd9`/`KBWDIkeRyp`, upload `5s9oIIHRS2`/`aNghAFxKX3`, oversized `-UCai9rwtK`/`Tbx35mL0nU`, collection paging/loading/restricted/filtered/error frames in design-reference.md. Used/derivative examples remain design targets until those domains ship.

Meaningful real HTTP/PostgreSQL/filesystem tests cover valid formats, exact original/download and preview, invalid/truncated/oversized/streamed bytes, Origin, cross-Project/Organization and role isolation, removal/session expiry/lock waits, atomic audit rollback and file cleanup, duplicate concurrent uploads and operation recovery/tombstones, stale metadata, protected deletion, deleted/restore/purge and failed cleanup. Test synthetic reference protection internally without pretending content authoring exists. Run focused tests and `bun run check`; inspect real desktop/narrow empty/upload/list/detail/search/page two/unknown/permissions/destructive states and keyboard/reflow. Commit focused changes and push a verified checkpoint; update implementation documentation with evidence and remaining work.

## Verification and remaining work

All five real HTTP/PostgreSQL suites pass: 69 tests / 1,246 assertions, including 14 Media tests / 200 assertions. Runtime tests include real filesystem writes, exact originals, static previews, malformed/truncated formats, concurrency, expiry during lock waits, atomic audit rollback, durable cleanup and Project deletion/restoration/purge. `bun run check` passes; Vite reports the existing portal bundle-size warning.

Actual browser verification used two synthetic accounts and 34 assets: four formats, invalid/oversized files, exact duplicate reuse, full search and page two, narrow windowing (seven mounted rows at End/item 34), metadata conflicts, committed-but-lost upload/save/delete responses, upload recovery after reload, Member editing without deletion, removal clearing private details/counts, failed authority refresh disabling mutations, and collection error/Retry without a false empty count. Desktop, 390×844 narrow and 640×400 reflow were inspected. The final empty action icon is 16 pixels and the page has no horizontal overflow at the reflow width. Populated/empty accessibility checks had zero violations; dialog inert/offscreen categories received manual focus/keyboard review. Browser-only request faults were restored; fixtures remain local synthetic data.

Actual additional Doop inspection covered detail, upload, oversize, paged/page-two, loading, failure, permission and filtered-empty desktop/narrow pairs listed above and in design-reference.md. The implementation uses individually windowed horizontal cards on desktop instead of the reference's three-column gallery; this preserves the established collection keyboard/windowing pattern. Narrow cards and detail controls follow the reference anatomy. The inherited stacked Organization shell is taller than Doop's compact narrow shell; no shell parity claim is made. Detail uses a static protected preview and offers the immutable original download, including GIF animation.

Extension capture, derivative True Redaction, genuine Draft/history/Publication reference writers, and six-theme appearance verification remain later slices. Uploaded assets truthfully do not match the Screenshots filter. The storage implementation is local only; the complete self-host recipe remains unverified.

## Compact Media Library presentation, 2026-10-20

User-approved library alignment keeps a single Upload files action in the header with supported PNG/JPEG/WebP/GIF helper text. The subtitle now says “Images and GIFs used in this Project.” Confirmed true-empty results omit the redundant zero-asset heading and use a centered96px illustration,20px heading and short copy instead of the large split-color card. The empty heading retains the existing result ID/ref for page-change focus. Main-page pagination now remains visible at zero confirmed results; loading/stale/access disabling and nonempty/filtered/failure branches remain in place. No shared upload dialog or storage behavior changed.

Native frontend verification against the running backend inspected desktop and390×844 empty states: exactly one Upload action and one main pager, supported-type helper beside the action, and no zero-asset heading. Upload opened the existing dialog; Done returned focus to Upload without selecting or uploading files. Changing page size to50 focused “No media yet.” Narrow document width375px fit390px without horizontal scrolling. No console errors were recorded. Populated/failure branches were source-reviewed; no media/content mutations occurred. Live Doop required sign-in, so indexed Media empty/populated/narrow/failure guidance was reviewed without a fresh frame screenshot. Temporary frontend/tab were closed; the existing server and user tab were preserved. A server restart is needed for rebuilt asset filenames.

Final required `bun run check` and `git diff --check` pass for these changes; existing bundle-size warnings remain.

## Upload dialog clarity and themed chooser, 2026-10-20

The upload dialog now says “Upload images” with a short named Project destination. The drop area uses the existing shared Button as Choose files, backed by the same hidden native multi-file input and PNG/JPEG/WebP/GIF accept list. Supported formats and the instance limit remain visible. Initial focus moves to Choose files; baseline zero-selected counters are omitted. Saved-image retention stays clear, and stopping/unknown recovery guidance appears when uploads are unresolved. Queue, drop handling, validation, progress, retry/check/abort operations and authority guards are unchanged; no new primitive or dependency is added.

Native desktop/390px inspection verified compact copy, hidden native input, initial chooser-button focus, supported types/25MiB limit, no baseline counter/abort warning, and no horizontal overflow. Clicking Choose files emitted the file chooser and reported multiple-file support; no files were selected or uploaded. The chooser API rejected an empty file array before selection; Done closed the unchanged upload dialog and returned focus to Upload files. Queue/recovery and drop paths were source-reviewed, not exercised with new media. Temporary frontend/tab were closed; the original server/tab were preserved. Required `bun run check` and `git diff --check` pass, with existing bundle-size warnings. Rebuilt port4000 assets require restarting its server as previously documented.

## Single Media collection card, 2026-10-20

Media search/filter/sort, result states, result range/page controls and the original-upload helper now share one workspace-card container, matching Documents/Demos. The inner media state loses its redundant border/shadow within that container; permission screens outside the collection retain their own presentation. Search controls remain visible for a verified empty Project, and applied queries/filters keep Clear search and filters available even when no underlying media exists. Loading/failure/read-authority guards, VirtualList, media operations and pagination callbacks are unchanged.

Native preview checks at1100×954 and390×844 confirmed search, helper and pager are descendants of the same card, with no nested state border. The empty heading remains20px. Search/Enter updated mediaQ, Clear removed the filter summary, and page size50 focused “No media yet.” Narrow width375px fits390px with pager and helper inside the card. No browser errors were recorded. Populated/failure branches were source-reviewed; no assets were uploaded or changed. Temporary preview/tab were closed and the user's server/tab preserved. Required `bun run check` and `git diff --check` pass, with existing bundle-size warnings. A restart of the built server is needed for changed asset filenames.

## Right-aligned upload completion action, 2026-10-20

The upload dialog's Done action now uses shared DialogFooter with an explicit horizontal, end-aligned row. It sits on the right at desktop and narrow widths without inheriting the media-action row's distributed/mobile-stretch treatment. Its blocked state, close callback, shared Button and upload processing are unchanged.

Native checks at1100×954 and390×844 confirmed the Done button's right edge matches its footer's right edge and computed alignment is flex-end. Done closes the dialog and returns focus to Upload files; no browser errors or uploads occurred. Temporary preview/tab were closed and the user's server/tab were preserved.

Required `bun run check` and `git diff --check` pass; existing bundle-size warnings remain.
