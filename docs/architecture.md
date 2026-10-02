# Architecture

Ossie is one Git repository and one Bun workspace. The portal and browser extension are React applications built with Vite. The portal's production assets and its secure HTTP routes are served by `Bun.serve`, without a separate Fastify service.

| Folder | Responsibility |
| --- | --- |
| `apps/portal` | Portal UI and Bun HTTP server |
| `apps/extension` | Browser extension UI, broker and bounded capture runtime |
| `packages/ui` | Shared themed components and semantic style tokens |
| `packages/shared` | Types and validation shared across app boundaries |
| `docs` | Product and technical documentation |
| `plans` | Delivery plans |

PostgreSQL is the durable database. The local development database is `ossie_rebuild`, kept separate from the old Ossie database. It has the installed `pgx_ulid` implementation enabled as the `ulid` extension. Database-issued IDs can use its native type and generator; the JavaScript `ulid` package is available when a capture needs an ID before persistence.

`DATABASE_URL` belongs in the ignored `.env.local` file, never in Git. Only database credentials needed by this new app were carried from the old local environment. Old cookie and JWT secrets were not copied into a system that does not use them.

Turborepo is intentionally absent. Bun workspaces are sufficient for this two-app starting point.

The entry schema and route boundaries are now implemented; see [server documentation](../apps/portal/server/README.md) and [implementation status](implementation-status.md). PostgreSQL transactions atomically persist entry mutations and audit records. Session and invitation credentials are independent random values with only digests stored. Slices 013–017 add bounded label/body collaboration, Document carets, guarded block moves and stable Text insertion history below.

## Capture persistence boundary

The [slice 010 server boundary](../plans/010-immediate-capture-persistence.md) freezes Capture Session scope and serializes actor-scoped creation/action identities across extension logins. Multipart body reading and shared Sharp validation run before tenant locks while holding session/operation serialization; final Organization→Project→Capture Session locks and fresh database-clock checks authorize the commit. Screenshot file reservations are committed before the long transaction, held during exclusive writes/fsync, then removed atomically with the asset/event/reference/audit commit. Rollback or crash leaves durable cleanup jobs.

Project-local SHA reuse preserves existing metadata/source type; persistent `has_capture` supports screenshot filtering separately from temporary capture references. Discard releases protection without erasing confirmed Library assets. Thirty-day expiry cleanup scrubs private action metadata before bounded asset removal, preserves manual reuse and other references, records retention audit atomically and keeps stripped operation tombstones. Project dependency review/purge includes capture rows. Browser capture and bounded durable local recovery are supplied by slice 012 below; slice 013 adds label collaboration below. Discovery reports `capture: true` for the bounded new-Draft capture flow.

## Typed initial Drafts and new-content Finish

[Slice 011](../plans/011-draft-bootstrap-and-capture-finish.md) installs actual Yjs in `packages/shared`. Durable-ID keyed Y.Maps and ordered ID Y.Arrays hold typed nodes; Y.Text holds labels, and Document Step bodies use an empty-paragraph Y.XmlFragment. Encoded state is authoritative. Strict fresh-document materialization derives the persisted canonical projection; no separate JSON editing or Yjs update route exists.

PostgreSQL stores content metadata, current full encoded Draft/projection and one retained initial full-state history snapshot linked to a content-targeted Audit Event. Blank creation and extension new-content Finish use actor-scoped immutable proposals and operation receipts. Session/request gates span bounded body consumption before UUID parsing, followed by operation→Organization→Project→Capture Session locks. Finish commits typed content/state/history/audit/references/receipt/finished capture atomically and releases temporary protection afterward.

Finished receipts remain after staging deadline cleanup while content lives. Draft/history references protect selected assets; Project lifecycle counts and FK-safe purge include content/history and stripped operation tombstones. Portal libraries and saved Draft views provide authorized committed-state inspection. Slices 013–014 add labels, rooms, presence, grouped provider saves and nested Tiptap Document bodies/Text insertion below. Capture insertion into existing Drafts, broader structural controls, Demo playback and Publications remain unimplemented; discovery reports the slice 012 capture capability.

## Bounded browser runtime

[Slice 012](../plans/012-browser-capture-runtime.md) separates the background controller's immediate local recording gate from serialized server work. An isolated collector is injected after native `activeTab` authorization; sender extension/tab/window/frame/document/nonce checks and pre/post screenshot identity checks reject ambiguous pixels. Navigation interrupts capture. Restart remains paused without restoring numeric tab authority. The broker retains credentials and fixed exact-origin routes; content scripts receive neither secrets nor an arbitrary fetch proxy.

Protected `storage.local` holds at most one immutable unconfirmed PNG (6 MiB decoded; 9 MiB complete recovery record), its operation and frozen scope. Persistence precedes submission, exact status precedes replay, and confirmation removes local pixels. Unknown Finish retains the immutable reviewed proposal; confirmed absence plus definite validation/conflict rejection permits an explicit corrected proposal. New typed Draft Finish reuses the atomic server boundary above. Capture insertion into existing Drafts and Publication remain deferred; slices 013–014 supply label rooms and Document body bindings below.

The Bearer-only action thumbnail route reads a bounded private WebP under fresh original actor/instance/origin, Project, Capture Session and action authorization. No cookie fallback, public file mount or arbitrary media proxy is added. Actual native popup, configured Pause/Resume shortcut and side-panel opening are verified; discovery reports the bounded capture capability.

## Authenticated label collaboration

[Slice 013](../plans/013-authenticated-draft-collaboration.md) uses pinned Hocuspocus 4.7.0/Yjs on Bun's existing server. Exact-origin portal-cookie upgrades bind one content/generation room; extension sessions cannot connect. A reserved PostgreSQL advisory-lock backend permits one room owner. Loss closes gates, and final transactional owner/session checks roll back queued edits. At the slice 013 checkpoint, fresh canonical validation permitted only labels. Slice 014 extends the allowed changes below; unsupported structure, pending Yjs dependencies and foreign media still reject.

The published async beforeSync hook awaits PostgreSQL bytes/projection/metadata/audit/history/reference commit before room apply/ACK. Room messages serialize through application; revision/generation fences reject stale writers. No delayed Hocuspocus writer replaces database state. Every private outgoing frame sends while recipient permission locks remain held. Awareness is bounded and server-stamped, with one client identity per connection. Connections, rooms, incoming/outgoing queues and Bun native backpressure are bounded.

At the slice 013 checkpoint, portal fields bound narrow Y.Text edits and one actor Undo manager. Saved status requires connection, fresh sync and no unconfirmed changes; invalid merged text stays correctable in-page. Slice 014 extends this same transport to the Document bodies and Text insertion below. Broader structural edits and whole-Draft Restore/Publish remain subsequent boundaries.

## Collaborative Document bodies and grouped saves

[Slice 014](../plans/014-document-bodies-and-text-blocks.md) binds pinned Tiptap 3.31.4/y-tiptap 3.0.9 directly to existing nested Y.XmlFragments. Schema-version-1 materialization remains compatible with empty captured Step bodies and adds stable-ID Text records placed in an explicit section order. The strict published XML grammar permits paragraphs, headings 2/3, hard breaks, bold/italic, bullet/decimal ordered lists and safe absolute HTTP/HTTPS links without credentials. Per-body bounds are 100,000 UTF-16 characters, 2,000 nodes and depth 12 within existing aggregate encoded/canonical limits.

Raw-update scratch validation permits body changes and Text addition/removal while freezing captured Step identity/order/source/media/annotations, section identity/order and common Text moves. Slice 016 adds a separate guarded semantic block move boundary below. Demo structure remains frozen. Missing/stale insertion anchors reject instead of relocating. Committed bytes, projection, metadata, audit, full-state history and media protection retain the same authenticated transaction and final owner/session guards. Audit summaries describe changed body counts and Text identities/positions without private prose.

Hocuspocus provider updates batch each connection's local proposals in fixed 500 ms windows, with explicit flushing at discrete/focus/navigation boundaries. Pending batches remain unsaved; the commit-before-apply/ACK boundary persists actor attribution. One root actor Undo manager covers labels, nested bodies and own Text insertion. A non-owning binding adapter retains that shared history across editor switches and excludes binding initialization; room disposal releases it. Local proposals remain in memory, and the single-owner lease does not imply multi-worker state fan-out.

Affected verification passes 46 tests / 487 assertions and `bun run check`. Two-account desktop/narrow Chromium checks verify first Text/body editing, safe links, keyboard formatting, shared Undo across switches, convergence and explicit Retry after server interruption. A captured Step body saved alongside its complete 1920×1080 screenshot, and Text between two Steps retained displayed numbers 1/2. At this checkpoint body-limit overflow, body authority-loss and paste browser checks were outstanding. Slice 015 verifies actual membership loss below; see [implementation status](implementation-status.md).

## Ephemeral Document carets

[Slice 015](../plans/015-document-collaborator-carets.md) reuses room Awareness and the installed y-tiptap yCursorPlugin for named Document body carets and selections. The server accepts only exact bounded anchor/head relative-position JSON: nested type identity, optional/null item identity, absent/null tname and assoc -1/0/1, with uint32 clients and nonnegative safe clocks. Unknown or malformed position attributes reject the connection. Authorized user identity/name and deterministic fixed six-digit hex colors replace client identity/style claims. Positions may be unresolved while typing precedes a grouped save; awareness creates no durable revision, audit or history.

The native converter resolves only descendants of the mounted fragment; sibling focus is filtered. Named listeners and per-view WeakMap ownership prevent stale body-switch cleanup from owning another view. Text-only labels, fixed classes and clamped DOM placement keep names safe and visible. Null cursor/awareness and disconnect remove carets. Raw-validated gate ownership supplements public awareness removal APIs when a known client reappears after null; cleanup after the room tail skips IDs now claimed by another live gate. Fresh room authority and recipient-send locks continue to protect ephemeral frames.

Verification: transport/presence 15 tests / 177 assertions, native caret/body eight / 66 and final `bun run check`. Actual two-account Chromium 152 desktop/narrow checks cover selection, coedit, peer-preserving actor Undo, body switches, server stop/restart/reconnect, safe literal names and private-editor clearing after actual membership removal. Final desktop/narrow axe checks have zero violations/incomplete checks after correcting narrow linked-selection contrast. Actual coedit Doop frames were inspected; missing inline-caret detail is a static-reference gap. Demo stage pointers, six-theme and browser zoom verification remain outside this evidence; see [implementation status](implementation-status.md).

## Guarded semantic Document ordering

[Slice 016](../plans/016-document-block-ordering.md) preserves schema-version-1 arrays while moving Step/Text membership only through server-generated commands. Raw client structural updates remain rejected. Actor/content request admission precedes bounded body parsing and is shared by exact UUID status checks; room-tail serialization precedes database session/tenant locks. A public Document lifecycle pin keeps a queued commit alive through disconnect. Cold/unloading move targets authorize before returning reconnect guidance; only the lease owner may report operation absence.

Forward commands guard the refreshed revision and exact source/destination neighbors, with the moved block excluded from the destination gap. Inverse commands instead guard the latest successful actor move receipt for that block/generation and the reversed placements; peer away/back cannot be silently undone. Migration 009 receipts, encoded state/projection, revision, audit, history and media protection commit atomically before the server delta applies and broadcasts. Recovery returns the original receipt and current authoritative state. Purge retains only actor/UUID tombstones.

A 100-group chronological actor controller coordinates native label/body/Text-insertion history with semantic move receipts. Server updates use a remote origin and never enter native array Undo. Scratch preflight prevents a native inverse from corrupting membership after a semantic move; an unavailable insertion Undo remains explicit and can be skipped. History eviction releases retained native payloads. History and pending proposal recovery remain in memory; Section moves/creation, drag, duplication/deletion and browser-process recovery remain deferred.

Verification: full server 155 tests / 2,802 assertions, shared/client 38 / 321, focused client 15 / 115 and `bun run check` pass. Two-account desktop/narrow Chromium covers moves, empty destinations, peer-preserving inverse/keyboard Redo, away/back conflict, exact lost-response recovery and local oversized-proposal Undo during real interruption followed by saved restart. Axe reports zero violations with two/one incomplete desktop/narrow manual categories; forward/reverse Tab stays within both Dialog layouts and narrow Escape restores trigger focus. Online overflow, paste and all-theme coverage are not claimed.

## Stable semantic Text insertion history

[Slice 017](../plans/017-text-insertion-history.md) retains schema version 1 and the original nested Text map/XML fragment through server-owned create/remove/restore commands. An optional Text-only `deleted` flag marks managed inactive records; legacy absence remains active. Inactive records have no order membership and are excluded from the public projection, but their bodies remain strictly validated and count toward the existing 200-record and encoded/canonical limits. Shared all-Text snapshots let raw-update validation freeze managed flag presence/state, prevent managed record removal/addition and reject inactive body changes while retaining legacy unflagged insertion/removal.

Migration 010 receipts provide actor-scoped UUID/proposal recovery. Creation requires a fresh revision and exact gap; inverse actions verify the immutable original creation actor/body digest plus the latest structural operation across move/lifecycle receipts, exact placement and expected active state. Restore checks the retained removal gap. A client cannot substitute a new hash to remove peer prose. Existing move inverses keep their latest-move guard. The two semantic families share only their request admission and loaded-room mutation boundary, retaining room-tail-before-SQL locks, public lifecycle pin, fresh authority/owner checks and atomic receipt/state/audit/history/media persistence before apply/fan-out. Purge strips private receipt fields into tombstones.

One 100-group actor chronology combines semantic Text insertion/moves with native label/body history. Remote server updates never become native array Undo. Remove/restore preserves body identity so native Redo can follow semantic restoration. Legacy in-session native insertion Undo can still require explicit Skip; browser-process recovery and general deletion remain deferred.

Native Undo also retains XML containers with visible peer descendants, preserving peer prose when the author undoes typing that created the container. Scratch preflight applies the same pinned-Yjs deletion filter.

Verification: full server 160 tests / 2,881 assertions before the final native Undo fix; all six affected server files pass 43 / 536 afterward. Shared/client 50 / 411 and required `bun run check` pass. Actual two-account desktop/narrow checks cover stable fragment Undo/Redo, peer-preserving native Undo and insertion refusal/Skip, one-POST/exact-GET lost-response recovery, and oversized local correction during a real interruption followed by saved reconnection. Axe reports zero violations on both layouts, with one incomplete desktop contrast category and none narrow. See [slice 017](../plans/017-text-insertion-history.md) for exact evidence and limits.

## Guarded Document Section ordering

[Slice 018](../plans/018-document-section-ordering.md) changes only schema-version-1 Section order, preserving child arrays, maps and body fragments. Migration 011 actor-scoped UUID receipts use the existing admission, room-tail-before-SQL, lifecycle pin, fresh authority/generation and single-owner lease boundary. State/projection, revision, audit, history, media protection and receipt commit before apply/fan-out. Raw client Section order mutations remain rejected; purge strips private receipt fields to replay-resistant tombstones.

Forward commands require a fresh revision and exact source/destination gaps. An inverse requires the latest Section receipt actor/UUID and its saved destination matching the current source, plus a valid exact requested destination. Requiring the latest receipt's old source as the inverse destination would incorrectly prevent Undo of an earlier own move after a newer inverse. The actor history therefore retains original action orientation and separately advances the latest own Section UUID after confirmed moves/inverses. Peer away/back still conflicts; child prose or block membership changes alone do not invalidate Section ordering. Existing block move inverse behavior is unchanged by this slice.

Verification: full server 169 tests / 2,987 assertions, client/shared 57 / 489 and required build pass. Actual two-account desktop/narrow checks verify chronological repeated Section moves, identity/peer preservation, conflict/Skip, empty/single boundaries and exact lost-response recovery. Browser-process recovery, Section creation/deletion and Demo ordering remain deferred; detailed evidence and accessibility limitations are in slice 018.
