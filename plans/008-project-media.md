# Project Media Library

Status: implementation in progress. This slice adds manual uploads; extension capture, derivatives, and content authoring follow in the ordered build.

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
