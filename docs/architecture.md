# Architecture

[Plan146](../plans/146-portal-build-readiness.md) adds the once-owned portal
artifact probe to the existing SQL→collaboration→media readiness deadline.
Bounded Vite metadata is bound to actual index module/style URLs, and every
declared dependency must be readable, regular and nonempty. Observed directory
replacement/symlinks refuse readiness; pathname checks are explicitly non-atomic.
Expired native work retains its slot until actual settlement. Actual build-file
loss/restoration and focused deadline/validation tests pass. Copied public files,
integrity/atomic deployment, real OS stalls/capacity and supported release remain.

Current service readiness additionally verifies the existing collaboration
owner's reserved backend/advisory lease after ordinary SQL reachability, under
one three-second deadline. A lost, missing or closed owner returns generic503
instead of becoming ready through a reconnected SQL pool. A fresh Bun restart
reacquires ownership; no automatic lease/room revival occurs. Real owned-cluster
shutdown/restart, second-process exclusion and fresh socket persistence are
verified in [plan117](../plans/117-database-outage-readiness.md). This does not
claim media capacity, complete asset health or supported release readiness.

[Plan120](../plans/120-live-media-readiness.md) additionally verifies current
private media-root directory/access/identity under that same dependency deadline.
The read-only single-flight probe changes no files/SQL and rejects missing,
non-directory, symlink, insecure or inaccessible roots with generic503. Expired
native filesystem work owns its slot until actual settlement; restored access may
recover. Real non-root filesystem and production-entry permissions/liveness
checks pass. Capacity, retained-file availability after root replacement and
portal-index filesystem stalls remain separate; existing maintenance can recreate
missing roots independently.

[Plan148](../plans/148-explicit-server-binding.md) validates the operator's
`SERVER_BIND_ADDRESS` IP literal before SQL construction, defaults to127.0.0.1,
and passes it explicitly to Bun. Canonical public origin and proxy trust remain
independent. Actual Linux-owned socket and HTTPS/wss proxy evidence establish
local loopback operation, not a firewall or supported container/platform recipe.

Startup configuration in [slice089](../plans/089-startup-configuration.md) validates production database/public-origin requirements and existing media configuration before connecting/migrating. Canonical root origin is shared by API/collaboration; development retains optional database and explicit loopback HTTP. Database-dependent media verification remains after migration. Synthetic actual-entry tests prove invalid configuration fails before SQL construction and no-database development stays unready. Actual isolated PostgreSQL entry acceptance now verifies all71 migrations, private media write/remove probes and health/readiness responses, and refuses a non-directory media root before listening. Ongoing disk health, deployed proxy/TLS and supported release readiness remain separate.

Ossie is one Git repository and one Bun workspace. The portal, browser extension and separate landing page are React applications built with Vite. The portal's production assets and its secure HTTP routes are served by `Bun.serve`, without a separate Fastify service. The landing page builds to independent static assets for ossie.io and links to the portal at app.ossie.io; it does not depend on the portal server or database.

| Folder | Responsibility |
| --- | --- |
| `apps/portal` | Portal UI and Bun HTTP server |
| `apps/extension` | Browser extension UI, broker and bounded capture runtime |
| `apps/landing` | Static marketing page, responsive product illustrations and shared brand motion |
| `packages/ui` | Shared themed components and semantic style tokens |
| `packages/brand` | Supplied 2D A1 kit, theme-aware mascot/icon assets and shared brand rendering |
| `packages/shared` | Types and validation shared across app boundaries |
| `docs` | Product and technical documentation |
| `plans` | Delivery plans |

PostgreSQL is the durable database. The local development database is `ossie_rebuild`, kept separate from the old Ossie database. It has the installed `pgx_ulid` implementation enabled as the `ulid` extension. Database-issued IDs can use its native type and generator; the JavaScript `ulid` package is available when a capture needs an ID before persistence.

`DATABASE_URL` belongs in the ignored `.env.local` file, never in Git. Only database credentials needed by this new app were carried from the old local environment. Old cookie and JWT secrets were not copied into a system that does not use them.

Turborepo is intentionally absent. Bun workspaces manage the applications and shared packages.

Brand artwork is owned by the local `@ossie/brand` workspace package, alongside `@ossie/ui`. Portal and extension use the same A1 geometry and curated six-theme brand palettes. Application semantic tokens remain owned by UI. The complete original kit remains packaged; current integration changes existing brand/icon placements without introducing mascot states or animations into product flows. See [brand-kit.md](brand-kit.md).

The entry schema and route boundaries are now implemented; see [server documentation](../apps/portal/server/README.md) and [implementation status](implementation-status.md). PostgreSQL transactions atomically persist entry mutations and audit records. Session and invitation credentials are independent random values with only digests stored. Slices 013–017 add bounded label/body collaboration, Document carets, guarded block moves and stable Text insertion history below.

## Transactional email

Optional Resend delivery uses a PostgreSQL outbox committed with invitation/recovery state. A server-owned worker leases deliveries, retries transient failures within the provider idempotency window, and never logs provider bodies or token-bearing links. Queued credentials are encrypted with an independent stable deployment key; acceptance uses credential digests. Password recovery serializes with existing password/session mutations and revokes portal/extension sessions and pending extension approvals atomically. Emailed Organization invitations require the recipient account; existing manually copied invitations retain their rules. See [email operations](email.md).

## Capture persistence boundary

The [slice 010 server boundary](../plans/010-immediate-capture-persistence.md) freezes Capture Session scope and serializes actor-scoped creation/action identities across extension logins. Multipart body reading and shared Sharp validation run before tenant locks while holding session/operation serialization; final Organization→Project→Capture Session locks and fresh database-clock checks authorize the commit. Screenshot file reservations are committed before the long transaction, held during exclusive writes/fsync, then removed atomically with the asset/event/reference/audit commit. Rollback or crash leaves durable cleanup jobs.

Project-local SHA reuse preserves existing metadata/source type; persistent `has_capture` supports screenshot filtering separately from temporary capture references. Discard releases protection without erasing confirmed Library assets. Thirty-day expiry cleanup scrubs private action metadata before bounded asset removal, preserves manual reuse and other references, records retention audit atomically and keeps stripped operation tombstones. Project dependency review/purge includes capture rows. Browser capture and bounded durable local recovery are supplied by slice 012 below; slice 013 adds label collaboration below. Discovery reports `capture: true` for the bounded new-Draft capture flow.

## Typed initial Drafts and new-content Finish

[Slice 011](../plans/011-draft-bootstrap-and-capture-finish.md) installs actual Yjs in `packages/shared`. Durable-ID keyed Y.Maps and ordered ID Y.Arrays hold typed nodes; Y.Text holds labels, and Document Step bodies use an empty-paragraph Y.XmlFragment. Encoded state is authoritative. Strict fresh-document materialization derives the persisted canonical projection; no separate JSON editing or Yjs update route exists.

PostgreSQL stores content metadata, current full encoded Draft/projection and one retained initial full-state history snapshot linked to a content-targeted Audit Event. Blank creation and extension new-content Finish use actor-scoped immutable proposals and operation receipts. Session/request gates span bounded body consumption before UUID parsing, followed by operation→Organization→Project→Capture Session locks. Finish commits typed content/state/history/audit/references/receipt/finished capture atomically and releases temporary protection afterward.

Finished receipts remain after staging deadline cleanup while content lives. Draft/history references protect selected assets; Project lifecycle counts and FK-safe purge include content/history and stripped operation tombstones. Portal libraries and saved Draft views provide authorized committed-state inspection. Slices 013–014 add labels, rooms, presence, grouped provider saves and nested Tiptap Document bodies/Text insertion below. Capture insertion into existing Drafts, broader structural controls, Demo playback and Publications remain unimplemented; discovery reports the slice 012 capture capability.

## Bounded browser runtime

[Slice 012](../plans/012-browser-capture-runtime.md) separates the background controller's immediate local recording gate from serialized server work. An isolated collector is injected after native `activeTab` authorization; sender extension/tab/window/frame/document/nonce checks and pre/post screenshot identity checks reject ambiguous pixels. Workflow navigation closes the old document gate and can reopen it for a freshly proven main document on the same active tab and origin. Failed pixel proof never submits an action. Navigation during a retake still interrupts it. Restart remains paused without restoring numeric tab authority. The broker retains credentials and fixed exact-origin routes; content scripts receive neither secrets nor an arbitrary fetch proxy.

Protected `storage.local` holds at most one immutable unconfirmed PNG (6 MiB decoded; 9 MiB complete recovery record), its operation and frozen scope. Persistence precedes submission, exact status precedes replay, and confirmation removes local pixels. Unknown Finish retains the immutable reviewed proposal; confirmed absence plus definite validation/conflict rejection permits an explicit corrected proposal. New typed Draft Finish reuses the atomic server boundary above. Capture insertion into existing Drafts and Publication remain deferred; slices 013–014 supply label rooms and Document body bindings below.

The Bearer-only action thumbnail route reads a bounded private WebP under fresh original actor/instance/origin, Project, Capture Session and action authorization. No cookie fallback, public file mount or arbitrary media proxy is added. Actual native popup, configured Pause/Resume shortcut and side-panel opening are verified; discovery reports the bounded capture capability.

## Authenticated label collaboration

[Slice 013](../plans/013-authenticated-draft-collaboration.md) uses pinned Hocuspocus 4.7.0/Yjs on Bun's existing server. Exact-origin portal-cookie upgrades bind one content/generation room; extension sessions cannot connect. A reserved PostgreSQL advisory-lock backend permits one room owner. Loss closes gates, and final transactional owner/session checks roll back queued edits. At the slice 013 checkpoint, fresh canonical validation permitted only labels. Slice 014 extends the allowed changes below; unsupported structure, pending Yjs dependencies and foreign media still reject.

The published async beforeSync hook awaits PostgreSQL bytes/projection/metadata/audit/history/reference commit before room apply/ACK. Room messages serialize through application; revision/generation fences reject stale writers. No delayed Hocuspocus writer replaces database state. Every private outgoing frame sends while recipient permission locks remain held. Awareness is bounded and server-stamped, with one client identity per connection. Connections, rooms, incoming/outgoing queues and Bun native backpressure are bounded.

The shared Portal hook uses LocalAwarenessProvider to send only its local document
client's presence. Remote awareness stays available for rendering; its local
expiry never becomes an outgoing claim about another client. Local heartbeat/null,
batching and disposal still use the pinned provider. The server's owned-client
validation is unchanged. [Slice176](../plans/176-document-editor-browser-zoom.md)
records the real expiration failure, focused wire checks and six-theme native proof.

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

Forward commands guard the refreshed revision and exact source/destination neighbors, with the moved block excluded from the destination gap. Inverse commands guard the latest successful actor move receipt for that block/generation and exact placements. [Slice 019](../plans/019-repeated-block-move-history.md) requires its saved destination to match the current source, with a separately validated destination gap, allowing earlier own Undo after a newer inverse; peer away/back cannot be silently undone. Migration 009 receipts, encoded state/projection, revision, audit, history and media protection commit atomically before the server delta applies and broadcasts. Recovery returns the original receipt and current authoritative state. Purge retains only actor/UUID tombstones.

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

[Slice 019](../plans/019-repeated-block-move-history.md) applies that chronological inverse contract to block moves as well. The client keeps latest own move UUIDs separate from latest Text structural UUIDs so insertion remove/restore cannot become a move guard. Each map is pruned with its retained 100-group actions and cleared on disposal. Native prose and semantic lifecycle history retain their original order/identity. Verification passes affected server 38 / 480, client/shared 58 / 515 and the required build, with actual desktop/narrow repeated moves, lifecycle/native interleaving and peer-conflict checks. No new schema, endpoint or permissions are introduced.

## Guarded Document Section insertion

[Slice 020](../plans/020-document-section-creation.md) extends schema version 1 with optional Section-only `deleted`, retaining the original Section map/title/order while its own insertion is hidden or restored. Hidden Sections must be empty and titled, remain fully validated, count toward the 200-record and encoded/canonical limits, and never enter the visible projection. Legacy unflagged Sections remain active; at least one active Section is required.

Migration 012 actor-scoped UUID receipts guard create/remove/restore through the existing admission, room-tail-before-SQL, lifecycle pin, fresh authority/generation and owner lease. State/projection, revision, audit/history/media and receipt commit before live apply/fan-out. Creation requires a reviewed title, fresh revision and exact gap. Inverses require immutable creation ownership/title digest, unchanged original title, an empty Section, latest structural actor/UUID across lifecycle and Section moves, exact current placement and retained restore gap. Purge strips private fields into replay-resistant tombstones. Client latest Section structural guards remain distinct from latest Section move guards in the shared 100-action chronology.

Creation reuses shared Input/Dialog/Button and the existing focused editor. A stale gap requires explicit review; unknown results freeze the human proposal until exact status recovery. Confirmed selection/title focus waits for DOM mounting. First Text insertion uses the selected empty Section. Actual desktop/narrow mixed-history, exact lost-response and peer-conflict evidence is recorded in slice 020; general deletion and browser-process recovery remain deferred.

Raw collaboration also compares stable integrated Yjs client/clock identities for existing Section map/title/order and common Document Text/Step map/body across decoded scratch states. Canonically identical replacement cannot silently detach retained native history or become an unaudited byte-only save. Nested prose and label edits, scratch cloning and legacy Text addition/removal remain allowed. Verification passes final affected server 71 / 932, client/shared 68 / 598 and the required build; full server 177 / 3,107 preceded this focused final guard.

## Authorized Document history reads

[Slice 021](../plans/021-document-history-inspection.md) exposes existing retained full-state history through portal-only, no-store list/actors/detail routes. Migration 013 indexes scoped saved chronology. Reads share fresh session → Organization → Project authorization locks and expiry recheck; they do not acquire a collaboration room/lease or write revision/audit/media records. List search covers readable operation, actor, saved title and positive recorded change fields across the whole authorized collection. Actor choices are independently server-paginated.

Detail resolves the exact saved history/audit/content/Project/actor linkage, selects the immediately preceding retained row with PostgreSQL chronology, validates that linkage and decodes both bounded typed snapshots. Corrupt predecessors fail unavailable instead of silently substituting older Before values. No encoded Yjs or raw audit JSON reaches the UI. Historical preview uses original saved asset IDs through current Project-authorized media routes; current context refresh and private-access clearing remain separate from immutable snapshots. Whole-Document restoration follows in slice 022; full reader composition remains a target.

## Whole-Document generation replacement

[Slice 022](../plans/022-document-draft-restore.md) uses dedicated Restore persistence rather than ordinary canonical-no-op collaboration writes. Owner/Admin review/commit validates the selected bounded schema-1 snapshot and every distinct retained original by Project/history protection, durable byte size and SHA-256. Exact current generation/revision guards precede a new commit. State/projection/metadata, incremented generation/revision, source-naming audit/full history, exact Draft media references, retained new-history references, Project revision and actor/UUID receipt commit atomically with final lease/session checks.

Actor/content admission starts before streamed body consumption; old-generation room serialization precedes SQL locks. Public loading/unloading lifecycle promises settle before a loaded Document is pinned. After durable success, obsolete gates close; restored bytes never merge into the old Y.Doc, queued old writes reject, and fresh editors load the new generation. Cold rooms work from SQL. Receipt lookup precedes the old-generation fence, preserving exact confirmed recovery after newer edits/restorations while fresh management permission remains required. Migration 014 receipts become private-field-free actor/UUID tombstones on purge.

Only the seven scoped operation identity/guard fields persist in sessionStorage before POST. Pending/unknown guards block repeat/leaving, and reload recovery resolves before editor mount. Immutable receipt state is described separately from newer current state. Native label/body proposals stay in the old in-page Y.Doc until explicit discard; settled semantic controllers retire on rollover while supported pending/unknown operation outcomes remain available for exact recovery. Dialog focus and narrow generation-recovery reflow were verified after browser-discovered fixes. Full server 217/3,631, client/shared 76/629 and required check pass; exact evidence and remaining cases are in slice 022.


## Guarded screenshot Highlight saves

[Slice 023](../plans/023-document-highlights.md) extends schema-version-1 Step annotations with strict ordered plain JSON Highlights: stable mark ULID, finite source-relative in-bounds rectangle and accessible label. Oriented dimensions come from immutable media metadata. Optional `decorative:true` permits blank alt text; false is represented by attribute absence, retaining legacy projections. Existing array/canonical/state bounds apply. Shared serializers emit fixed-key baseline and proposal JSON without trimming or rounding; UTF-8 SHA-256 guards bind the target and exact proposal.

Migration 015 stores actor-scoped UUID receipts. New Saves serialize admitted streamed requests through the existing actor/content gate, settle public room loading/unloading, pin the loaded Document, then enter tenant/Project/Draft SQL locks. The target asset/generation and annotation/alt/role digest reject competing proposals while unrelated peer body/title/order edits remain intact. Review and commit verify same-Project current protection, durable original byte size and SHA using bounded reads independent of today's upload cap. Fresh ordinary edit authority, final owner lease and session checks remain inside the transaction.

State/projection, revision, readable Step audit, history/media protection, Project revision and receipt commit before remote-origin apply/fanout. Canonical no-op Saves retain changed-false receipts without another revision/audit/history. Exact status/replay is authorized before old-generation/Step fences and works cold, returning the original outcome receipt plus current Draft/state; response generations must never be merged into an old editor. Receipt `stateDigest` hashes the saved target baseline, not the entire encoded Draft. Purge removes private linkage into actor/UUID tombstones.

Semantic Save retains the Step map, title/alt Y.Text, body XML and annotations array. Raw validation freezes annotation/role values and screenshot containers, and public relative-position Item IDs reject canonically identical annotation reinsertion. Native alt changes remain permitted, including blank text only on an explicitly saved Decorative Step. Separate in-memory workbench Undo does not reset native editor history; saved annotation actions joining the main chronology remain deferred. Focused server/shared evidence is recorded in implementation status; the slice plan records final browser/build evidence and the broad-suite invitation timing failure with its passing isolated rerun.

[Slice 024](../plans/024-document-box-annotations.md) adds the strict Highlight/Box discriminated union without a route or migration change. Existing Highlight canonical bytes remain exact, and mixed marks share the same limits, target guards, protected references and receipts. New audit changes use annotation counts; retained Highlight count fields remain readable. Historical comparisons name actual mark kinds, including a same-ID type change.

[Slice 025](../plans/025-document-arrow-annotations.md) adds strict directed Arrow endpoints to the annotation union, retaining old rectangle canonical bytes and the same guarded Save/receipt/Restore boundaries. Shared SVG rendering measures only the display viewport for legible arrowheads; persisted normalized geometry never depends on display size. Horizontal, vertical and reverse lines are valid; coincident endpoints are rejected. Readable history names start/end coordinates.

[Slice 026](../plans/026-document-visual-blur.md) adds strict visual Blur rectangles through the existing annotation Save path. Shared current/history/workbench overlays render a duplicate protected image through an expanded Gaussian filter and then clip its output; instance-unique IDs prevent simultaneous preview collisions. Display-only deviation scales with viewport width. Original bytes, metadata and Step asset reference remain unchanged; visible copy distinguishes presentation from subsequent derivative True Redaction.


[Slice 027](../plans/027-document-source-relative-crop.md) adds an optional strict plain JSON Step Crop viewport. Legacy canonical baseline/proposal bytes remain exact when absent. Proposal omission preserves an existing crop, null removes it, and geometry applies it; receipts hash the validated resulting Step. Semantic Save patches only the crop attribute and raw collaboration rejects crop changes. Original asset bytes/reference and annotation coordinates remain unchanged. Shared image rendering transforms and clips the full source image and overlay together after intrinsic dimensions load, bounding unpreviewable arithmetic without changing stored geometry. A separate candidate Dialog reserves preview space and footer scroll clearance; Apply creates one parent staged action. Readable history describes crop bounds and removal.

[Slice 028](../plans/028-document-true-redaction.md) adds a separate reviewed True Redaction operation. Its rectangle is transient input, not a reversible annotation. The server verifies the protected original's durable size/hash, decodes every composited frame into sRGB RGBA, applies exact per-frame EXIF orientation, and overwrites outward-rounded selected pixels with opaque black. Static output is PNG; animation is lossless WebP with visible timing and loop retained. Identical frames may merge. Metadata is stripped and the thumbnail uses only derivative bytes. Decoded/expanded frames, generated bytes, codec time and per-process concurrency are bounded; runtime settings are recorded in [self-hosting-spec.md](self-hosting-spec.md).

The actor/UUID receipt binds generation, source asset, Step baseline, region and reviewed alt/role. Room admission, lifecycle pins, serialized room work and final authorization/lease guards surround the atomic asset creation, Step switch, annotation clearing, history/audit, media protection and receipt. Crop and unrelated Yjs containers/peer edits remain intact. Exact current Draft references are synchronized while retained history protection remains. Migration 016 permits separate derivative identities even for identical bytes; upload/capture deduplication still uses its partial hash index. Nullable same-Project source provenance does not itself retain an original. A separate client candidate history, explicit confirmation, source-change guards and exact status checks prevent silent retries; recovery remains page memory only. This does not establish global erasure, public-reader propagation or self-hosted release readiness.

## Guarded Document screenshot replacement

[Slice 029](../plans/029-document-screenshot-replacement.md) uses migration 017 actor/UUID receipts to switch one existing Step to a different existing same-Project Media Asset. Review/commit guard the saved old asset, annotation/Crop/alt-role baseline and generation without reading the old original, allowing missing-image repair. The destination may be unused; its locked row, retained byte size, SHA-256, complete accepted-format decode and oriented dimensions are verified independently of today's upload cap. No file or provenance row is created.

Admitted requests serialize before body consumption, settle room lifecycle and pin the loaded Document before tenant SQL locks. New mutations require its current room revision; exact authorized receipt recovery precedes generation/room/destination checks and works cold or after Restore. The existing Step map, label Y.Text, body and order containers remain intact; annotation array contents are cleared and Crop removed. State/projection, revision, targeted audit/readable retained history, exact current Draft references, retained media protection, Project revision and receipt commit atomically with final lease/session checks before fanout. Purge strips receipt linkage into actor/UUID tombstones. The client validates the resulting target digest and reset at the receipt revision, distinguishes earlier receipts from newer state, and never merges old-generation bytes. Slice 030 below adds guarded removal and screenshot-less editor states; saved screenshot editor Undo and public propagation remain deferred.

## Screenshot-less Document Steps

[Slice 030](../plans/030-document-screenshot-removal.md) keeps schema version 1 and the required Document Step `assetId` key, allowing null only for a screenshot-less Step with no annotations, Crop or Decorative. Its existing alt Y.Text remains bounded and editable but is hidden; native text history cannot reattach media. Demo asset IDs remain required strings. Raw collaboration still freezes screenshot references/geometry and integrated containers. Current media collection and both Restore verification/reference loops skip null asset IDs; restoring a screenshot-less snapshot makes no null media lookup.

Migration 018 actor/UUID receipts guard removal against the current generation, source asset and annotation/Crop/alt-role digest without reading the old original. The semantic patch changes only the screenshot attributes/mark contents, preserving prose, order and nested identities. Existing admission, room lifecycle pin/serialization, tenant authorization and final lease/session guards surround atomic state/projection/revision, targeted audit/history, exact current references, retained protection, Project revision and receipt. Exact receipt recovery precedes generation/room fences; no-receipt status validates an existing Step independently of whether it still has an image. This distinction also applies to annotation/redaction/replacement status. Purge retains scrubbed actor/UUID tombstones. No file deletion or Library attachment is added. The removal Dialog shares guarded native preparation, exact status recovery and current/earlier receipt distinctions; screenshot-less editor and retained previews skip image URLs and hide image controls. Observed acceptance and limits are recorded in slice 030.


## Guarded Library screenshot attachment

[Slice 031](../plans/031-document-screenshot-attachment.md) and migration 019 attach one existing same-Project Library asset to an existing null-asset Document Step. A separate strict proposal requires `assetId:null`; its baseline binds the exact hidden alt and screenshot-less state, including blank text. Destination verification shares replacement's locked same-Project retained-size/SHA/all-frame decode/oriented-dimension checks and permits unused assets. Raw collaboration cannot reattach; only the guarded command switches the asset and reviews alt/Decorative through the existing Y.Text. Step/body/order/annotation containers and native text history remain intact.

Actor/content admission, loaded-room pins, room serialization, tenant authorization and final lease/session guards surround atomic Draft/projection/revision, `content.draft.screenshot-attached` audit/readable history, exact current and retained references, Project revision and actor/UUID receipt. Prior exact receipt lookup precedes source/generation/room/destination checks; no-receipt status validates Step identity independently of its current image. Purge scrubs private receipt fields into tombstones. The client preserves exact unknown proposals, accepts only matching destination/result state at the receipt revision, and never merges old-generation bytes. Native Undo preflight blocks invalid blank informative alt after attachment without dropping the action; explicit skip or valid Undo/Redo preserves the image. This original slice uses page-memory attachment recovery. Later slices add managed Step insertion and saved screenshot/annotation Undo. Slice093 also integrates shared inline Project upload controls; its original composed client checks use modeled transport. Slice097 separately verifies real PNG/JPEG/WebP/GIF upload bytes and SQL receipts, Cancel conservation, explicit Step attachment/Screen insertion and actor Undo/Redo through the portal/API/collaboration runtime. Duplicate reuse and pre-dispatch abort/status/same-UUID Retry are verified; lost-after-commit, real permission-change and deployed acceptance remain limited as recorded in its plan.

## Saved annotation actor history

[Slice 032](../plans/032-saved-annotation-history.md) adds annotation Saves to the existing 100-group actor chronology. Migration020 retains immutable validated before/after baselines and a server-side causal anchor for changed new Saves; no-op and legacy receipts remain recoverable but are ineligible for new history registration. Dedicated strict inverse proposals name the original actor-owned Save, direction and latest expected screenshot UUID. Current canonical side/asset/generation, latest successful semantic operation and immutable foreign-causality guards prevent overwriting later peer work. Repeated own inverses advance the expected UUID while retaining original orientation.

Compact content/generation/Step/actor watermarks use a SQL BIGINT sequence allocated under existing locks. Common persistence advances them for effective screenshot changes or changed visible alt character ownership, including canonical-equal raw rewrites without a fabricated revision/audit. Merged pinned-Yjs visible ID runs distinguish ownership changes from harmless Item splits and temporary insert/delete churn. Every inverse checks foreign sequences newer than its original anchor; later own operations never reset that anchor. Watermarks remain until content/Project purge.

The loaded-room lifecycle pin, request admission/tail-before-SQL ordering, fresh ordinary authority and final session/lease checks surround atomic inverse Draft/projection/revision, targeted audit/history/references, Project revision and receipt. Prior exact recovery precedes generation/room/original fences. Purge scrubs both receipt families and removes watermarks. Server deltas preserve nested containers. Main native history checks surviving alt IDs through redone chains before scratch preflight; lost boundaries retain an explicitly unavailable group instead of producing malformed text. Empty deletion-only boundaries may restore own deleted text alongside peer insertions. The client registers confirmed eligible receipts before workbench completion, bounds dedupe metadata, validates original result digests independently of newer state, freezes unknown inverses and recovers with exact GET only. Older-generation receipts confirm outcomes without merging old bytes. At this checkpoint screenshot-asset Undo remained separate future work; browser-process recovery is not implemented.

## Screenshot replacement actor history

[Slice 033](../plans/033-screenshot-replacement-history.md) extends actor history to confirmed replacement of one non-null screenshot with a different existing Library asset. Migration021 retains full immutable before/after replacement states and the original causal anchor; legacy receipts remain recoverable without new Undo eligibility. The inverse derives its destination from the actor-owned original receipt, checks exact current screenshot state and latest semantic UUID, and applies the existing immutable foreign-watermark barrier. The latest-operation query includes annotation and replacement inverses alongside all five forward screenshot commands.

Only the inverse destination original is verified under the same-Project media lock using retained size, SHA, complete decode and oriented dimensions. Missing current bytes can therefore be repaired; unavailable destination bytes reject without mutation. Asset, ordered marks, Crop, alt and Decorative restore together through the existing nested containers. Atomic state, audit/history, references, Project revision and exact inverse receipt retain the existing room, session and authority boundaries; purge scrubs the added snapshots and receipts.

The client uses one per-Step latest-own screenshot UUID and bounded receipt dedupe across annotation/replacement history. At this checkpoint both inverse families share a fixed two-family recovery controller with explicit asset and immutable destination checks. Mixed Undo/Redo preserves each original operation's orientation; unchanged alt retains native history while rewritten native character boundaries can require explicit Skip. Unknown outcomes lock editing and recover by exact GET without resending or merging an older generation. Slice034 below adds removal history. Final verification evidence is recorded in the slice plan.

## Screenshot removal actor history

[Slice 034](../plans/034-screenshot-removal-history.md) adds confirmed removal to the existing chronological actor history. Migration022 retains immutable full screenshot before state, strict null after state and the original causal anchor. The null state has empty marks, absent Crop/Decorative and retained hidden alt text. Legacy receipts remain recoverable without new history eligibility. Inverse proposals require the current asset explicitly: null for Undo and the original asset for Redo. Receipts bind nullable source and destination assets; live content linkage distinguishes null results from scrubbed purge tombstones.

Undo derives and verifies only the original destination under the same-Project retained size/SHA, full decode and oriented-dimension checks. Redo to null reads no original file. Both retain existing nested containers and native alt identities, preserve unrelated prose/order/source changes, and keep originals immutable. The shared latest-operation query now includes annotation, replacement and removal inverses. Exact current state and the immutable foreign-watermark barrier reject peer screenshot or hidden-alt round trips, including canonical-equal character rewrites; later own operations cannot reset that barrier.

The existing admission, room pin/tail, fresh authority and final session/lease boundaries surround atomic Draft, audit/history, exact references, Project revision and receipt persistence. Protected history references remain; purge scrubs private snapshots/linkage and deletes causal watermarks. Authorized exact receipt recovery precedes generation, room and destination-file fences, including cold or older-generation recovery without merging old state. The client shares one latest-own screenshot UUID across three explicit inverse families and preserves native history interleaving with explicit Skip for unavailable boundaries. History/recovery remains in-page memory. Attachment and redaction history follow in slices035–036 below. Automated and actual desktop/narrow verification is recorded in the slice plan.


## Screenshot attachment actor history

[Slice 035](../plans/035-screenshot-attachment-history.md) adds confirmed Library attachment to the same chronological actor history. Migration023 retains immutable strict null before state, reviewed non-null after state and the original causal anchor. Hidden before alt may be blank or differ from the reviewed after alt; after has empty marks and no Crop. Legacy receipts remain recoverable without new history eligibility. Inverse proposals require the current asset explicitly: the attached image for Undo, null for Redo. Nullable source/destination receipts remain distinct from purge tombstones through content linkage.

Undo returns the exact prior null state without reading the current original. Redo verifies only the derived retained destination under same-Project locking, durable size/SHA, full decode and oriented-dimension checks independent of the upload cap. Existing nested containers, unchanged native character identities and unrelated bodies/source/order survive. All four inverse families share the latest screenshot UUID guard and immutable foreign-watermark barrier, including hidden-alt round trips and canonical-equal rewrites. Changed native boundaries retain the existing explicit Skip behavior.

Admission, room pins/tail ordering and fresh ordinary authority with final session/lease checks surround atomic state, targeted audit/history, exact references, Project revision and receipt. Originals stay immutable; history protection remains. Exact authorized recovery precedes generation/room/destination fences, including cold and older-generation outcomes without merging old state. Purge scrubs snapshots/linkage and causal metadata. Final verification reached generation3/revision182 with nine attachment inverses: nullable orientation, matching atomic audit/history, exact references, unrelated content preservation and two unchanged retained originals were independently checked. Full evidence and browser limits are recorded in the slice plan. Recovery remains in-page memory; slice036 below adds redaction history.


## Confirmed True Redaction actor history

[Slice 036](../plans/036-redaction-history.md) adds confirmed True Redaction to the same 100-group actor chronology. Migration024 retains immutable non-null source and derivative snapshots and the original causal anchor. The derivative snapshot has empty marks, reviewed alt/Decorative and exactly the source's retained Crop. Legacy originals recover without new history eligibility. Strict inverse proposals name the expected current image; destinations come only from the actor-owned original receipt. All five screenshot inverse families share the latest successful UUID and immutable foreign-watermark barrier, including semantic round trips and equal-value native character rewrites.

Undo verifies only the retained source destination; Redo verifies only the already-created derivative destination, using same-Project locking, retained size/SHA, complete decode and oriented dimensions independently of today's upload cap. Missing current bytes do not prevent restoring an available destination. Neither inverse renders, creates or deletes an asset/file. Existing nested containers and unchanged native alt identities survive; unavailable native boundaries retain explicit Skip. Original pixels remain accessible through authorized source/history, so Undo is not global erasure and Redo does not erase other references.

Admission, loaded-room pins/tail ordering, fresh ordinary authority and final session/lease checks surround atomic Draft, targeted audit/history, exact references, Project revision and receipt. Exact authorized recovery precedes generation/room/destination fences; purge scrubs snapshots/linkage and causal metadata. Final acceptance at generation 3/revision 215 independently checked eleven inverses, matching atomic audit/history, exact references, unchanged unrelated content and four immutable images. Only two explicit forward redactions created two derivatives; pixel checks confirmed opaque selected regions with unchanged outside pixels. Detailed automated/browser evidence and limits are in the slice plan. History/recovery remains in-page memory; broader authoring and distribution remain unfinished.

## Guarded named Document Step insertion

[Slice 037](../plans/037-document-step-creation.md) adds a server-owned named screenshot-less Step lifecycle. Schema1 permits optional managed `deleted` flags while preserving legacy absence. Hidden Steps have no order/projection membership, remain fully validated and bounded, and retain their original map/title/body/alt/annotations identities. Hidden presentation is strictly null image, empty marks, absent Crop/Decorative. Raw collaboration freezes membership, flags, hidden payload and surviving native ownership; active title/body edits remain native.

Migration025 stores immutable actor/UUID create/remove/restore receipts and a dedicated managed-Step causal watermark. Exact original initial payload, actor, latest block structural operation and placement guard insertion inverses. The original causal anchor rejects later foreign payload or surviving title/alt/body ownership changes, including equal-value rewrites; later own actions cannot reset it. Foreign block moves since creation remain a separate barrier even after newer own moves. This broader insertion protection does not change the narrower screenshot-history causal boundary.

The dedicated Step endpoint uses the existing admission, loaded-room pin/tail, fresh ordinary authority and final lease/session checks. Draft bytes/projection/revision, targeted readable history/audit, exact references, Project revision, causal metadata and receipt commit before live application. Exact authorized recovery precedes old-generation/cold-room fences and returns current state without implying old-byte merging. Purge removes private causal metadata and scrubs receipts. No hidden media or new retention category is needed. General deletion and capture insertion remain outside this slice; final build/browser evidence belongs to the slice plan.

## Tip and Alert Document blocks

[Slice 038](../plans/038-document-callout-blocks.md) adds fixed-kind Tip and Alert blocks with rich bodies and no editable title or screenshot fields. They share existing body grammar, aggregate record/byte bounds and anchored block moves. Server-owned creation and guarded insertion Undo/Redo retain the original map and body fragment; hidden records remain fully validated outside section order and projection. Raw collaboration freezes callout membership, kind, lifecycle flags and containers, and denies hidden payload or surviving native ownership changes while allowing active native body edits.

Migration026 stores exact actor/UUID lifecycle receipts and dedicated callout body-effect watermarks. Inverses require the original type/static initial payload digest, exact current initial payload, latest structural UUID and placement. The immutable creation anchor rejects foreign body changes, including canonical-equal ownership rewrites. Foreign block moves after creation remain a separate barrier even after later own moves. Existing admission, loaded-room pins/tail, fresh authority and final lease/session checks protect atomic state, audit/history, references, Project revision, causal metadata and receipt before fanout. Authorized cold/old-generation receipt recovery returns current state; purge scrubs private receipts and watermarks. No media retention changes or general block deletion are introduced. Final application/browser evidence is recorded separately in the slice plan.

## Standalone Document Headers

[Slice 039](../plans/039-document-header-blocks.md) adds title-only Header blocks with fixed heading2 presentation inside existing Sections. A Header neither creates a Section nor changes neighboring memberships or Step numbering. Its strict schema has no rich body, media or configurable level. Native title editing retains the original Y.Text; insertion Undo/Redo hides/restores the same map/title with fully validated hidden state counted independently toward existing record/byte limits.

Migration027 stores actor/UUID lifecycle receipts and dedicated Header title-effect watermarks. Exact initial payload/digest, original creator, current orientation, latest block structural UUID and adjacent gap guard insertion inverses. The immutable original causal anchor rejects foreign title changes or surviving-character ownership rewrites, including canonical-equal proposals; separate foreign-move history cannot be masked by later own moves. Raw boundaries freeze membership, lifecycle, fixed kind, title container and hidden payload/ownership. Existing atomic persistence, admission, room pins/tail, final authority/session/lease and exact old-generation/cold recovery boundaries apply. Purge scrubs private receipt fields and causal rows. Header operations introduce no media or retention changes; final application/browser evidence belongs to the slice plan.

## Standalone Document Dividers

[Slice 040](../plans/040-document-divider-blocks.md) adds payload-free Divider blocks inside existing Sections. Their strict projection is `{id,type:'divider'}`: no title, body, media or native editable field. Creation and guarded insertion Undo/Redo retain the same map. Hidden records have no order membership, remain globally validated and count independently toward shared record/byte limits. Raw collaboration freezes membership, kind, lifecycle and integrated map identity while preserving supported legacy Text edits.

Migration028 stores actor/UUID receipts binding the original creation, static Divider digest, action and exact placement. Inverses require current orientation and latest own structural UUID; foreign block moves since original creation remain a separate barrier even after later own moves. With no editable payload, Dividers need no causal watermark. Existing admission, loaded-room pins/tail, fresh authority, final session/lease and atomic state/audit/history/reference/Project revision guards apply. Authorized exact cold/old-generation recovery returns current state; purge scrubs private receipt fields. No media retention or general deletion is introduced. Final build/browser evidence belongs to the slice plan.

## Standalone Document GIFs

[Slice 041](../plans/041-document-gif-blocks.md) adds strict primitive `{id,type:'gif',assetId,altText,decorative?:true}` records with fixed payload and retained map identity. Informative descriptions require nonblank bounded strings; Decorative is explicitly true. Raw/native boundaries freeze membership, kind, lifecycle, primitive fields and map identity. Hidden records remain validated, bounded and absent from public order/projection. Only Steps consume numbers.

Migration029 stores immutable original GIF snapshots/digests and actor/UUID lifecycle receipts. Exact payload, original creator, current orientation/gap, latest own structural UUID and independent foreign movement guard inverses. Existing authorization, admission, loaded-room pin/tail, final session/lease and atomic Draft/history/Audit/reference/Project revision boundaries apply; purge scrubs private receipt fields. Authorized exact recovery precedes generation, cold-room and file checks. Creation/restore verifies same-Project GIF MIME, bounded original bytes/SHA, full decode and dimensions. A shared source-snapshot collector retains every active/hidden GIF asset alongside visible Step assets, and Restore verifies hidden originals rather than reconstructing from projection. GIF insertion creates no file, derivative, duplicate asset or retention class. Shared presentation uses a static protected thumbnail, explicit local Play/Pause and selection/generation resets; playback creates no authoring writes.


## Document body acceptance checkpoint

[Slice 042](../plans/042-document-body-input-acceptance.md) closes the earlier014/016 browser acceptance gap for native supported rich/plain paste and online100,000/100,001-character correction. Typed grammar, raw/native validation, persistence and actor history remain unchanged. Two reproduced presentation regressions were fixed by a bounded nested grid track and saved-body wrapping. Final durable revision12 preserves the peer Summary, body fragment identity, valid contiguous history and atomic audits. Hostile HTML uses a synthetic ClipboardEvent through the mounted handler; remote-fetch and browser node/depth/byte-boundary experiments are not claimed. The plan records actual responsive, accessibility and required-check evidence.


## Ordinary Divider deletion

[Slice 043](../plans/043-document-divider-deletion.md) extends the existing Divider lifecycle through migration030 with original actor-owned `delete` receipts. Fresh deletion is ordinary authorized block editing, bound to reviewed revision/gap, without creator ownership. Source-linked inverse orientation follows original creation or deletion, preserving original action in the shared chronological actor history. Immutable foreign moves and lifecycle effects remain barriers even after later own movement; latest structural UUID, fixed digest/map, exact gap and current orientation also apply. Existing authorization, room pins/tail, final session/lease and atomic Draft/history/Audit/reference/Project revision boundaries are reused. Exact authorized unknown recovery uses GET and never reposts. UI reviews authoritative state after flushing native persistence, retains the frozen target while uncertain, requires explicit stale review and focuses a surviving item only after confirmed deletion. No general native membership relaxation or new retention behavior is introduced.


## Ordinary fixed GIF deletion

[Slice 044](../plans/044-document-gif-deletion.md) extends the existing strict GIF receipt constraint through migration031 with authoritative original `delete` snapshots and reversed actor-owned inverse orientation. Fresh delete binds current revision/gap and requires no file read; restore verifies the same-Project immutable original MIME/size/hash/decode/dimensions. Retained managed maps and fixed primitive identity continue claiming media in current and historical Drafts even while hidden. Immutable foreign move/lifecycle receipts, exact current orientation/gap, latest own structure and frozen digest protect peer work. Existing room/session/lease authorization, streamed operation admission, atomic persistence and GET-only exact recovery remain. Client review flushes native persistence and freezes current snapshot before confirmation; caller GIF input is copied before async preparation. Shared GIF static preview, reviewed Dialog and surviving-item focus compose with the chronological actor history. No new retention policy or native payload relaxation is introduced.


## Ordinary Header deletion

[Slice 045](../plans/045-document-header-deletion.md) extends Header lifecycle receipts through migration032 with authoritative original `delete` snapshots and immutable post-persistence causal anchors. Native titles retain exact materialized whitespace in snapshots/digests; creation normalization is not applied to deletion or inverses. Source-linked actor-owned Undo/Redo checks deep target equality, latest structural UUID, current orientation and exact restoration gap. Foreign surviving-title ownership, lifecycle and movement remain barriers after the original action even when followed by later own edits/moves. The same managed map/title Y.Text survives hiding/restoration, with hidden native edits still denied. Existing fresh authority, operation admission, room pins/tail, final session/lease and atomic Draft/history/Audit/reference/Project revision persistence apply. Exact authorized receipts recover before cold/old-generation fences; the client suspends a known stale room before asynchronous hashing and never merges/registers earlier-generation outcomes. Purge scrubs snapshots/anchors into strict tombstones. No media or retention-policy change is introduced.


## Ordinary Tip and Alert deletion

[Slice 046](../plans/046-document-callout-deletion.md) extends existing callout receipts through migration033 with original `delete` snapshots and immutable post-persistence causal anchors. Fresh delete binds current fixed kind/revision/gap and hashes the authoritative exact `{id,type,body}`; callers submit no body. Inverses deep-compare the retained original rich payload and digest, latest structural UUID, current orientation and exact restoration gap. Foreign body-value/surviving-ownership, lifecycle and movement effects remain barriers after the original create/delete even when followed by later own actions. Hiding/restoration retains the same map/body XML fragment and denies hidden native edits. Existing authority, operation admission, room pins/tail, atomic state/history/Audit/reference/Project revision and final session/lease boundaries remain. Exact authorized cold/old-generation recovery precedes mutation fences; client digest checks suspend a known stale room before awaiting hashing and never register older outcomes. Purge scrubs private snapshots/anchors into strict tombstones. No file read, media or retention-policy change is introduced. Pure selected fixed/body editor extraction preserves existing DOM and bindings; final editor/collaboration source sizes are981/997 lines.


## Ordinary Text deletion and modern lifecycle

[Slice 047](../plans/047-document-text-deletion.md) adds a modern source-linked Text lifecycle alongside the preserved legacy insertion protocol. Migration034 distinguishes strict modern original snapshots/anchors and inverse linkage from legacy rows without inventing historical causal metadata; purge clears both protocols into strict tombstones. Legacy seven-key proposal digests/receipts remain recoverable and cannot inverse a modern creation through the legacy path. Modern seven-key proposals yield eight-key receipts; exact current body-only JSON digests bind original create/delete and deep retained-body equality. Ordinary deletion adopts unflagged Text without replacing its map/body XML fragment. Original post-persistence anchors, latest structural UUID, current orientation, exact restoration gap and independent foreign body/ownership/lifecycle/move barriers protect inverses. Hidden XML ownership is frozen through raw and native boundaries, while oversized active prose remains native Undo-correctable and unmanaged legacy insertion/removal remains supported. Fresh authority, operation admission, room pin/tail and final session/lease guards surround atomic Draft/history/Audit/reference/Project revision/receipt/causal persistence. Exact authorized recovery precedes cold/old-generation mutation fences. Client frozen-body confirmation, early generation invalidation and GET-only unknown recovery prevent stale merges or history registration. No media, file access or retention-policy change is introduced.


## Ordinary Step deletion and retained screenshot-bearing Steps

[Slice 048](../plans/048-document-step-deletion.md) extends the existing eight-key Step proposal/receipt protocol with ordinary `delete`, preserving creation compatibility. Migration035 stores strict original full-Step snapshots/digests and immutable post-persistence causal anchors; actor/UUID tombstones clear private linkage on purge. Deletion adopts legacy unflagged Steps while preserving map/title/alt/body/annotation-array identities. Actor-owned inverses deep-compare the retained source snapshot, original orientation, latest structural UUID and exact gap; independent foreign lifecycle/movement and full-Step native ownership/effects remain barriers after the immutable original action, including peer round trips masked by later own work. Hidden Steps retain strictly validated full payloads and surviving native identities; equal-value annotation reinsertion remains raw-denied through integrated item identity checks. Active invalid labels/bodies remain native Undo-correctable.

Hiding requires no old file. Ordinary Step Undo restoration uses the existing same-Project Library screenshot verifier, including complete decode, oriented dimensions, durable size and SHA checks. All active and hidden Step/GIF originals retain exact current and historical claims. Whole-Draft Restore includes hidden Step originals under its existing source-history-claim plus durable-size/SHA verification contract; this slice does not broaden the existing visible-Step Restore decoder requirements. Status-only lookup admits retained hidden Steps for absent screenshot-operation receipts, while screenshot review/mutation remains visible-only. Narrow screenshot causality records deleted transitions without treating title/body edits as screenshot effects.

Operation admission, room pin/tail, fresh authority and final session/lease guards surround atomic Draft bytes/projection/revision, targeted history/Audit, references, Project revision, receipt and causal persistence. Exact authorized recovery precedes cold/old-generation mutation fences. The client copies the complete reviewed Step before asynchronous work, validates static receipt digests for current/newer/older outcomes and same-revision actual retained payload plus visible placement, and synchronously invalidates a known stale room before hashing. Unknown recovery uses GET only; old-generation state never merges or registers in actor history. No original media deletion or new retention policy is introduced.


## Retained whole-Section lifecycle

[Slice049](../plans/049-document-section-deletion.md) adds strict modern eight-key Section proposals/receipts beside legacy compatibility through migration036. Original create/delete persist immutable full ordered snapshots and post-persistence causal anchors; source-linked inverses retain original orientation and latest own structural UUID. Hiding preserves Section map/title/blockOrder and every ordered child's map/native containers. Hidden ownership prevents individual child escape; raw/native guards protect hidden state. Restoration verifies each distinct destination Step/GIF original in the same Project before atomic Draft/history/Audit/references/Project revision/receipt/causal persistence. Purge scrubs private metadata. Original-source child inverses honor foreign parent lifecycle barriers; existing block moves retain their latest-receipt limitation.

The Section facade preserves a pending/unknown controller and copied outcome view when its Draft generation retires. Global Check resolves the exact old actor UUID without merging old returned bytes into the current generation or registering old actor history. Only explicit discard/reopen mounts the new Draft after that outcome settles. The plan records the actual two-account rollover regression and verification.


[Slice050](../plans/050-document-text-generation-recovery.md) applies the same pending/unknown outcome retirement contract to Text. Text stale publication copies the retained controller view instead of resetting it. The shared generation outcome-view helper serves Text and Sections; settled controllers still close normally. Actual lost-success/peer-Restore/browser keyboard recovery resolves the old GET without state merge or history registration, then explicitly reopens current content.

## Managed Demo Library Screen insertion

[Slice051](../plans/051-demo-screen-library-insertion.md) introduces a strict eight-key Demo Screen proposal/receipt protocol and migration037. A create binds fresh reviewed revision and adjacent Chapter gap, verifies the same-Project original's durable size/SHA and completely decoded oriented dimensions, then assigns a durable Screen with contain fit and no Overlays. Source-linked remove/restore inverses retain the immutable original full Screen/digest/gap/post-persistence anchor while advancing the latest own receipt. Raw/native guards freeze membership, lifecycle, media, geometry and native containers, including hidden Guide ownership. Foreign target effects remain barriers after value round trips; own native chronology composes with insertion Undo/Redo.

Hidden managed Screens retain nested maps/text/order and active/restorable-history media claims. Restoring verifies destination originals independently of the current upload limit; hiding requires no file read. Admission, fresh authority, room pin/tail and final session/lease guards surround atomic Draft/projection/revision, History/Audit, references, Project revision, receipt and causality. Purge scrubs private receipt/watermark metadata. Exact authorized actor lookup precedes cold/old-generation mutation fences. The client copies caller inputs/gap/dimensions, validates immutable receipt digests and retains pending/unknown controllers after generation retirement without old-state merge/history registration. No whole-Demo Restore endpoint is enabled by this slice.


## Retained empty Demo Chapters

[Slice052](../plans/052-demo-chapter-creation.md) adds strict eight-key Chapter proposals/receipts, managed retained empty maps/title/screenOrder and migration038. Creation binds named adjacent Chapter gap and reviewed revision. Inverses require the original full empty payload/digest/gap/actor/post-persistence anchor and latest own UUID; foreign native ownership or Screen membership effects remain barriers after round trips. Narrow parent lifecycle/container effects advance original child Screen watermarks, including hidden Screens, while harmless peer sibling-order round trips retain051 behavior. Common persistence keeps Draft/history/Audit/references/Project revision/receipt/causality atomic; raw/native lifecycle/container/hidden ownership writes are denied. Pending/unknown generation retirement and exact authorized cold/old-generation lookup follow051 without merging old bytes or adding old history. Later slices054/056 add Chapter moves and ordinary deletion; whole-Demo Restore remains future.


## Retained Demo Screen moves

[Slice053](../plans/053-demo-screen-moves.md) adds strict nine-key Screen move proposals/receipts and migration039. Original move binds reviewed revision, full materialized Screen SHA256 and exact source/destination gaps with the target excluded. Inverses retain the original full payload/from/to/actor/post-persistence anchor while advancing a separate latest-own move UUID. Only Chapter screenOrder membership changes; captured flag absence and Screen/Guide/native containers remain. Atomic persistence includes Draft/projection/revision, History/Audit, retained media references, Project revision, causality and actor receipt; purge keeps private scrubbed UUID tombstones. Current authority precedes exact cold/old-generation recovery, followed by final session/lease checks.

Screen watermarks now cover captured and managed units. Target position uses its surviving order Item ID and containing Chapter map/order identities, excluding sibling runs; foreign target/native/parent-lifecycle round trips remain barriers while harmless sibling edits remain allowed. Parent lifecycle propagation includes immutable051 insertion parents and053 original from/to parents, even for hidden Screens. Sources from051/052 remain unchanged. Structural decoding permits terminal Next; pure navigation validation names exact issues and before/after resolved targets. Existing051 removal/restore navigation guards deliberately remain. Future Publish must consume navigation validation; no playback/publication capability is added.

Shared 178 tests, client 404, affected server 180 and required build/type checks pass (gates overlap). Actual two-account moves/recovery/stale/native/offline/access checks and strict generation 1/revision 24 proof preserve full native IDs/flag absence, pinned original sources/anchors,24 History/Audit points,50 exact claims,50 asset metadata rows and two original files/decoded aspect ratios. Runtime captures were seeded through trusted server services and real protected uploads; this is not extension capture proof. Detailed layout closeout and limits are recorded in the plan.


## Retained Demo Chapter ordering

[Slice054](../plans/054-demo-chapter-moves.md) adds strict nine-key Chapter move proposals/receipts and migration040. Originals bind full reviewed Chapter SHA256, exact gaps with target excluded and revision. Inverses bind immutable source/from/to/digest/actor and separate latest-own ordering UUID while preserving the current complete Chapter title/children. Foreign target ordering/lifecycle receipts newer than the original committed revision remain barriers even after round trips or later own masking. No full052 Chapter watermark is used as an ordering inverse fence. Existing raw integrated map/title/screenOrder allowlists protect native container identity; Chapter moves write only chapterOrder.

Managed052 causality includes the target Chapter order Item identity, excluding sibling runs; foreign Chapter position round trips therefore fence creation Undo. Position-only changes do not propagate to051/053 Screen watermarks, whose parent Chapter identity/membership remains unchanged. Existing parent lifecycle/container propagation remains. Admission, current authority before exact replay, loaded-room revision and final session/lease checks surround atomic Draft/projection/revision, History/Audit, references, Project revision and receipt. Ordering reads no originals. Purge scrubs private receipt fields into actor/UUID tombstones. Client lifecycle keeps exact unknown outcomes through generation retirement without merging old bytes or registering old history. The view model and bounded Demo move receipt bookkeeping are split by responsibility to keep collaboration/history sources below1000 lines.

Required check and shared183/client418/affected server195 tests pass; actual two-account browser/Doop and independent read-only generation1/revision48 checks preserve native identities, original media, immutable sources and98 exact retained claims. See the plan for exact evidence and limits. No whole-Demo Restore, ordinary deletion or playback/publication capability is added.


## Ordinary Demo Screen deletion

[Slice055](../plans/055-demo-screen-deletion.md) extends the strict eight-key Screen operation family with original `delete`; migration041 binds full retained materialized Screen/digest, actor, reviewed gap/revision and immutable post-persistence anchor. Captured adoption adds a managed flag without replacing native maps/text/Guide containers. Delete-source Undo restores and Redo removes, retaining immutable source orientation and separate latest-own lifecycle UUID; creation-source inverses keep051 navigation guards. Foreign native, movement and lifecycle round trips remain barriers. Hide reads no file; restore verifies original size/SHA/full decode/geometry. Atomic persistence, authority before recovery, final session/lease checks and scrubbed purge tombstones remain shared. Verified runtime retains captured Guides, empty Chapters and repairable missing-start/terminal-Next issues.


## Ordinary complete Demo Chapter deletion

[Slice056](../plans/056-demo-chapter-deletion.md) extends the existing strict Chapter operation family through migration042 with authoritative original `delete` full-unit snapshots/digests and post-persistence causal anchors. Parent membership is hidden while its exact screenOrder/items and ordered Screen/Guide containers remain; visible captured children adopt managed deleted flags, and independently hidden children remain outside the unit. Validation enforces unique hidden ownership, strict payload/byte bounds and denies separately exposing an owned child. Raw/native hidden payload and surviving ownership edits remain prohibited.

Delete-source Undo restores and Redo hides the immutable full unit, actor, gap and anchor using separate latest-own lifecycle UUIDs. Creation-source inverses remain empty-only. Foreign parent/child payload, order, native ownership, lifecycle and movement effects remain barriers even after round trips or later own masking; parent lifecycle continues fencing existing Screen sources. Hide reads no original file; restoration verifies each distinct retained same-Project original's size/SHA/full decode/oriented geometry independently of current upload limits. Hidden-inclusive current/History references, authority-before-exact-recovery, final session/lease guards, atomic Draft/History/Audit/receipt/causality and scrubbed purge tombstones use the existing persistence boundary. Client copies full review before async work, hashes under pending serialization and never merges/registers old-generation outcomes.


## Captured Guide position editing — slice057

[Plan057](../plans/057-demo-guide-position.md) implements normalized point movement for existing visible captured Guides using drag, Arrow/Shift+Arrow and explicit percentage Apply. Native actor100 Undo preserves peer coordinates; stale numeric proposals require fresh review, and offline applied edits use existing autosave recovery. Point containers, labels, destinations, Screen/Chapter order and protected originals remain intact. Required checks and two-account desktop/narrow tests pass; the final generation1/revision95 proof verifies95 atomic History/Audit entries and192 media claims with all test coordinates restored. New Overlays, body/style/destination authoring, Preview/playback and publishing remain targets. The plan records precise coverage and limitations.

## Guide destination operations — slice058

[Plan058](../plans/058-demo-guide-destinations.md) extends schema1 with retained Screen/Chapter IDs and safe external URLs, a shared named resolver and reachable-Finish validation. Migration043 stores coupled before/after destination receipts and immutable actor sources. Serialized commands preserve destination map identity; raw scalar ownership changes reject even when canonical values match. Foreign destination effects block older inverses, while point/label edits survive. Existing Screen/Chapter barriers include destination ownership. Fresh authority and final session/lease guards surround atomic state/projection, Audit/History, media claims and receipts; purge scrubs private target/URL fields. The client validates exact outcomes, keeps unknown attempts GET-only and invalidates review across disconnect. Actual browser recovery/orphan repair and read-only revision117 proof pass; playback remains future.


## Native Guide bodies — slice059

[Plan059](../plans/059-demo-guide-bodies.md) adds bounded plain Y.Text Guide bodies while canonical empty remains the legacy empty string. Only exclusive initial room load prepares all retained legacy bodies, inside the authenticated locked transaction with final owner/session checks; only current encoded state changes. Cold semantic reads and loaded rooms never independently prepare. Historical encoded states, revision, Audit, receipts, watermarks and media claims are untouched. Native edits reuse existing body Audit counts; full Screen/Chapter foreign-effect signatures include body identity/surviving characters, while destination history stays independent. Raw adoption/container replacement and hidden rewrites reject. Server rollback/old-source compatibility tests and real room117 preparation/final130 browser proof pass.


## Managed point Guide insertion — slice060

[Plan060](../plans/060-demo-guide-creation.md) adds immutable internal Screen ownership and independent deleted flags only to newly managed Guides; captured maps stay unchanged. All retained Guides remain validated/budgeted and hidden native writes reject. Migration044 stores actor-bound immutable creation payload/digest/original gap/post-persistence causal anchor plus separate latest-own lifecycle identity. Full Guide/native/own-membership and parent lifecycle/image/container effects fence foreign edits; harmless parent prose, siblings and parent moves remain independent. Current authority and final owner/session checks precede atomic Draft/History/Audit/claim/receipt commit; exact cold/old-generation receipt recovery precedes current target fences. Purge scrubs private metadata into UUID tombstones. No media read/new asset is needed for lifecycle actions. Client actor100 chronology integrates native body/point and semantic destination history; current-generation receipt validation precedes merge/history, and uncertain creation uses exact GET without resend. Final browser/proof revision150 retains both new Guides hidden and pins earlier sources, native containers and original media.


## Retained captured and managed Guide deletion — slice061

[Plan061](../plans/061-demo-guide-deletion.md) extends the existing strict eight-field lifecycle with original delete and migration045. The server copies the full current materialized Guide at the reviewed revision/gap, retaining immutable snapshot/digest/post-persistence anchor. Captured adoption adds immutable Screen ownership and a hidden flag while preserving maps, text, geometry and destination containers; Undo keeps that managed identity. Source create/delete orientation and latest-own lifecycle UUID remain separate from destination history. Explicit foreign lifecycle receipt barriers prevent a later own operation from masking a peer round trip. Effective hide/restore also fences destination sources, while absent-to-false adoption and harmless text/point edits remain independent. Existing raw-write, generation, current authority, atomic persistence, cold exact recovery and purge boundaries remain enforced. Lifecycle actions read no screenshot file and create no asset. The client copies full review before async work, validates digest/owner/gap before merging and composes native/history preflight through a dedicated module. Read-only revision196 acceptance verifies every declared transition and retained native identity; reader/playback/history UI and distribution remain future.

## Retained Guide appearance — slice062

[Plan062](../plans/062-demo-guide-appearance.md) adds only optional `bubblePlacement` and `pointerVisible` scalar keys on the existing retained Guide map. Automatic/shown defaults are represented by absent keys; only nondefault appearance is appended to materialized Guide JSON. Strict validation applies to visible and hidden retained records, with no preparation, migration or new dependency. Native persistence counts appearance changes only when nonzero, preserving old Audit summaries. Whole Guide/Screen/Chapter causality includes fixed-key Item identity even after set/delete defaults; destination-only causality remains independent. Client Apply validates copied generation/map identity and only touched field ownership, in one actor group. Actor preflight freezes hidden appearance tombstones and all unrelated containers. The browser preview computes bounded placement from immutable source coordinates, measures natural text separately from its scroll viewport, and reports fit outside the bubble. Revision238 read-only acceptance preserves the complete196-revision prefix, independently replays42 changes and verifies all retained originals and media claims.


## Immutable Document Publication — slice071

[Plan071](../plans/071-document-publication.md) adds immutable visible canonical copies, exact saved-source fences and actor/UUID receipts through migration049. Current Project management authority, scoped retained source History, strict canonical digest/readiness, verified original media and fresh final session checks surround atomic Publication/Audit/media claims/receipt writes. Publication does not mutate Draft, actor Undo or History. Private copies and exact recovery remain Project-authorized after later edits/Restore; purge scrubs receipts and removes copies before History/media. The shared reader supports both saved Draft preview and authorized immutable reading. Public Links and distribution remain separate subsequent work.

## Public Document Links — slice072

[Plan072](../plans/072-document-public-links.md) adds migration050 for Project/content/Publication-scoped Links, sealed historical actor/UUID receipts and permanent public-path reservations containing only public slug components. Current management authority surrounds atomic creation/revocation/Audit/receipt writes; current readers may reconcile committed operations after role loss. Frozen full paths survive parent slug edits, and reservations survive purge without private identities. Anonymous routes run before session lookup, materialize the strict retained Publication and gate deletion/revocation/expiry using fresh database time. Media requires an exact Publication claim and verified originals/previews, then repeats availability before delivery. Public routing precedes private App effects and reuses the reader with bounded rechecks, current publication theme and viewer-safe denial. Exact public shells allow framing; private portal shells remain denied. The nullable content deletion marker anticipates a future complete private/collaboration lifecycle integration and exposes no individual Content Delete/Restore API. Embed configuration and mandatory analytics remain separate required work.

## Document Embed configuration — slice073

[Plan073](../plans/073-document-embed.md) adds browser-local responsive/fixed configuration and escaped iframe code for an explicitly chosen Link. Shared Tabs preserve local proposals; pending/unknown writes retain navigation guards. Public snippets use the configured public base and presentation-only chrome flags. The isolated authenticated `/_preview/documents/:contentId/links/:linkId` viewer mounts before the portal and permits only same-origin framing. Existing portal/editor shells remain denied; malformed viewer paths receive no framing exception. Private preview API/media authorize fresh Project read access, materialize the recorded immutable Publication and repeat active-Link/current-session checks after media work. Public/private callers share verified media and lifecycle gates. Preview/Test use private endpoints without a public analytics opt-out. Compatible shared chrome affects control surfaces while content keeps the current publication theme and fonts. Local acceptance includes actual third-party public framing, private framing denial, Member removal, expiry/revocation, selected-Link refresh preservation and unchanged-source proofs. Analytics and exports remain required.

## Read-only packaged HTML export — slice074

[Plan074](../plans/074-document-html-export.md) adds authenticated export review and bounded read-only preparation with frozen Publication ID or saved Draft generation/revision/digest, current publication theme and exact options. Existing strict source materialization, exact media claims and verified originals surround generation; final Project/session/deletion checks precede delivery. Publication exports require current Project reading, independently of Link availability; Draft exports require edit authority. No export job, output file, database migration or authoring/Audit mutation is persisted. The complete ZIP includes local media/fonts/licenses, shared semantic themes and shared crop/annotation geometry. Operator asset/input/output/admission limits bound allocation, with an absolute 256 MiB response ceiling. Client response/request/proposal/ZIP digests and stream length must agree before Ready. Explicit Download rechecks private authority; preparation, retry and reconnect never deliver a file. Cancel/disposal suppress late results and release private bytes/short-lived object URLs. Downloaded files are independent retained copies; crop/Blur do not erase packaged original pixels. Local browser/source/access-loss/cleanup proofs pass; Markdown, PDF, analytics, Demo distribution and deployment remain required.

## Demo Screen image replacement — slice069

Migration047 stores original full before/after Screen snapshots with a post-persistence causal anchor and separate actor-linked inverse receipts. Strict full-source SHA/revision, Project image SHA/decode and authoritative dimensions guard original replacement; inverse guards preserve original orientation and latest family UUID with foreign-effect barriers. Native mutation preserves containers and only changes image/alt and reviewed visible membership. Source image Item ownership also fences numeric point reviews and Screen causal sources. Current access precedes exact actor/UUID replay; authoritative absent GET can resolve after retirement without merging obsolete state. Draft, History, Audit, media claims, Project revision, causality and receipt commit atomically with final lease/session checks; purge scrubs private receipt snapshots. The client validates frozen exact receipts/native state before same-room merge/history and supports GET-only unknown recovery. Actual browser and declared readonly proof acceptance is recorded in [plan069](../plans/069-demo-screenshot-replacement.md), with final generation2/revision32 preserving earlier evidence and protected originals. Distribution remains subsequent work.

## Packaged Markdown export — slice075

[Plan075](../plans/075-document-markdown-export.md) adds Markdown through the same reviewed source, authorization, immutable-media and integrity receipt boundaries as HTML. Strict format-specific filenames prevent accepting another format's receipt. The ZIP contains safe CommonMark, exact selected originals and separate source-coordinate crop/ordered annotation presentation files; animated presentations retain timeline/loop as lossless WebP. Native frame orientation and centralized theme tokens are shared. Markdown reader typography remains external to the package. Export-specific peak image working bytes are reserved before allocation (default256 MiB), with whole-archive rendered frame/time limits (1,000/30s); original input/output/admission limits remain64/96 MiB/2. A cancelled native Sharp stage completes or times out while admission stays held, then discards output without starting later stages. Browser acceptance covers format keyboard use, actual downloads, local parsed Markdown at desktop/narrow widths, failure/cancel/retry, Member loss and unchanged immutable records. PDF, analytics, Demo distribution and deployment remain required; no deployed behavior is claimed.

## Reviewed PDF export — slice076

[Plan076](../plans/076-document-pdf-export.md) extends the same read-only source and final authority boundary with required PDF-only print settings and exact application/pdf receipts. PDF and HTML reuse safe reader-file materialization. Each admitted PDF launches a fresh OS-sandboxed Chromium with a minimal environment and an exact generated-resource router; tenant credentials, author scripts and foreign requests are excluded. Required fonts/images load before native printing. Source-normalized screenshot fitting, first-frame animations and optional bounded compact copies preserve original media. Short Steps and feasible figures stay together; long content can flow. Paper mode clears dark backgrounds while preserving image/annotation colors. Tagged/outline output is requested without an accessibility-certification claim.

The native PDF stream is byte-bounded; default whole preparation deadline is60 seconds. Cancellation/deadline await owned process and private-profile cleanup before releasing admission, with bounded graceful-close time. No durable export job, generated media write or database mutation is introduced. [Operator documentation](self-hosting-spec.md#implemented-document-export-runtime) records Chromium, fallback fonts and deployment-configurable limits. Actual native12/70, focused27/220, HTTP10/201, required workspace checks, browser control/download/access-loss and immutable/cleanup proofs pass; Poppler pages and six theme/font samples are inspected. Analytics, Demo distribution and verified deployment remain required.

## Per-Document analytics summary — slice079

[Plan079](../plans/079-document-analytics-summary.md) implements authenticated `GET /api/contents/:contentId/analytics` by scoping the existing set-based Project cohort aggregate to one active Document. Current Project/session authority and exact active Document identity precede disclosure, including for unpublished Documents with no Links; deleted Documents remain unavailable. The strict receipt adds current Document identity/title and binds every Link row to that content. No migration, new collection, retention change, Draft/media snapshot materialization or authoring/Audit/history/media write is introduced.

The shared Project/Document controller retains bounded parsing, deadlines and stale-response guards. Totals cover every matching Link, with stable 25-row pages and database-clock active/revoked/expired status. Completion divides summed completed visits by summed started visits; immutable Step funnels remain separate. Verified receipts supply Document titles; loading/failure/denial withhold unverified titles, counts and rows. Document details, Share and Project rows expose summary navigation without bypassing editor guards. Project→Document→Link and Back preserve their originating UTC dates/status/page. Readable immutable Publication times lead row presentation.

Required workspace checks, scoped contracts/controller and real HTTP tests pass. Native desktop/narrow entry, measured totals, pagination, zero/loading/error/retry, keyboard validation/status and Member-loss checks are recorded in the plan. The eight [reviewed summary frames](doop-screen-map.md#per-document-analytics-summary-references--slice079) are static targets; runtime permits Apply to supersede an older read and uses a generic heading until identity is verified. Demo summaries/analytics/distribution, remaining authoring/appearance and verified deployment remain required; local verification does not claim deployment or a GitHub push.

## Project Document analytics — slice078

[Plan078](../plans/078-project-document-analytics.md) adds an authenticated Document-only Project rollup without new collection or storage. Existing active-Project/current-session authority and active-Document scope precede a set-based exact Link/Publication cohort aggregate. A database-clock status snapshot filters active/revoked/expired Links; totals cover the entire filtered set while25-row pages use stable newest-first order. Visible Link receipts reuse typed Audit integrity validation in the same query. Current Document labels and immutable Publication IDs/times avoid materializing every Draft/media snapshot. Weighted completion uses total completed/started; daily counts and previous-period comparisons retain the slice077 UTC opening cohort.

Strict query/receipt contracts, bounded1MiB private parsing and30s deadlines bind Project/date/status/page. Loading/failure/denial withhold unverified counts and metadata; superseded reads abort, and focus/online/visibility refreshes recheck authority. Project entry, per-Link drilldown and Back/Forward preserve dates/page and reset keyboard focus. Shared Select sizing now respects constrained grid fields. Required workspace checks, real HTTP multi-Document/Publication/pagination/permission tests and desktop/narrow native/source/cleanup proofs pass. Demo summaries/analytics/distribution and verified deployment remain required; no deployed service is claimed.

## Minimal per-Link Document analytics — slice077

[Plan077](../plans/077-document-link-analytics.md) adds fixed30-minute anonymous visits and scoped reached/completed events in migration051. A browser-memory256-bit key is stored only as a Link-domain-separated digest; no cookie, user, IP, referrer, host identity or user-agent is retained. Public exact POST ingress runs before session lookup with bounded JSON/admission, same-origin provenance and bot/prefetch suppression. Organization→Project→Content→Link locks serialize duplicate writes; final database-clock expiry/status and abort checks roll back late events. Access events do not create authoring Audit records. Purge removes analytics before their exact composite Link/Publication dependencies.

Private Admin/Owner/Member reads recheck current Project/session scope, bind immutable Step order and return strict UTC opening-cohort aggregates. Started means any qualified Step, completed means final Step, and cumulative progress reflects furthest position without claiming earlier skipped Steps were read. The shared reader adds optional callbacks; private previews never activate a collector. Serialized omitted-credential collection has bounded retries/deadlines and recovers on confirmed public availability checks without replacing identity. The UI validates exact receipts/scopes and bounded8MiB streams, preserves cohort/Link on transient failure and clears metadata on denial. Required checks and actual HTTP/browser/source/cleanup evidence pass; scoped accessibility and automation limits are recorded. Document Project/summary/Link reporting is implemented; Demo summaries and analytics remain subsequent work. No deployed service is claimed.

## Organization appearance — slice080

[Plan080](../plans/080-organization-appearance.md) implements separate current internal/publication preset and approved whole-font-pair choices. Migration052 adds safe revisions, per-scope attribution and actor/UUID receipts. Current Organization authority and portal session checks surround atomic settings, Audit and receipt persistence; no-op and unchanged-scope metadata remain exact. Frozen reviewed proposals reject concurrency, unknown outcomes reconcile with GET, and fresh reads distinguish recovered historical outcomes from later current choices.

Shared registration supplies fonts and semantic tokens across portal, extension, public reader/private Embed and reviewed exports. Confirmed internal changes do not move capture destinations. Existing public Links restyle without changing immutable content; pair-only changes invalidate stale export preparation while prepared bytes retain their original pair. Local settings previews never apply globally or collect public activity. Font failures expose fallback and block Save; role loss retains candidates and complete access loss clears private context. Browser verification and its remaining integration/coverage limits are recorded in the plan; no production migration or deployment is claimed.

## Immutable Demo publication — slice081

[Plan081](../plans/081-demo-publication.md) implements local saved-Demo review, immutable copies and actor-scoped exact operation recovery in migration053. Generic private publication dispatch retains the Document endpoints while resolving content kind under independently checked Project/session scope. Organization→Project→Content locks, exact retained History/canonical digest, verified original dimensions/claims, final session/abort checks, atomic Audit/receipt persistence and Project purge accounting protect the copy. No theme/font snapshot is recorded. Hidden retained units are excluded; literal cropped Screens currently block publication until their required playback behavior is implemented. This is an explicit unfinished capability, not a changed crop policy. Client review/private playback and subsequent public Demo Links, Embed and analytics remain in progress.

The local mounted client separates saved-source preparation, actor-owned submission/recovery and private reading. Shared strict Demo response grammar and bounded abortable transport serve review and immutable detail reads; detail binds the selected receipt to exact metadata, canonical SHA, navigation/counts and distinct originals. Editor review and playback retain its collaboration/Undo runtime. Unknown modal dismissal retains the original operation for GET-only Check, including after Draft generation retirement; stale Discard/reopen is blocked until reconciliation. Reader snapshots and late callbacks are actor/Content/Project scoped. Current publication appearance is isolated inside the private viewer and its portalled menus, with withheld playback during refresh and explicit unsupported crop presentation. Workspace and focused boundary checks pass. Native acceptance additionally verifies exact Guide/media repair, saved-peer review invalidation, recovery after real Restore, immutable old-generation reading and wrapped narrow reopening controls with pinned source/Project invariants. The plan records remaining visibility/theme/crop coverage. Public distribution is not implemented by this private path.

## Demo public Link backend — slice082

Migration054 adds Demo-specific Link/operation tables with exact Publication composite foreign keys and shares migration050's permanent `public_document_paths` reservation namespace. Authorized private kind dispatch rechecks each handler's locked authority. Atomic Link/Audit/Project revision/receipt writes and strict stored recovery preserve immutable targets through management loss and Restore. Project counts/purge include the new domain while permanent public paths survive.

The additive `/api/public/links` boundary resolves the frozen path to one kind and returns a tagged, reduced immutable payload with current validated publication appearance. Existing `/api/public/documents` behavior remains available. Demo media verifies exact Publication scope/claims/originals and supplies only reduced image metadata for anonymous GIF/static selection; it never exposes private Library labels. Repeated lifecycle/expiry gates and request cancellation protect delivery. HTTP and required workspace checks pass; [plan082](../plans/082-demo-public-links.md) records scope. Public player routing, Share/Embed, mandatory analytics and native/full public acceptance remain in progress.

Migration055 adds exact Demo Link-scoped visit/event foreign keys, fixed30-minute visits and deduplicated Screen/completion rows. Demo public ingestion validates a Finish Guide in the immutable Screen and requires a prior reached event; reaching the last Screen cannot complete. Final visit/Link expiry and request-abort checks roll back late writes. Raw keys and visitor/request identity are not retained; crawler/prefetch admission is excluded. Purge removes these rows before Links/copies. HTTP and workspace checks pass. Client Screen-ready collection, mounted preview exclusion and reporting remain separate unfinished work.

Exact Demo Embed preview routes use current portal/Project authority and immutable Link/media gates without analytics. Only their exact private shell permits same-origin framing. The neutral client controller's explicit private policy sends same-origin credentials, requires a Demo payload and clears private context on known authority denial; public defaults remain anonymous. Public screenshot metadata has a bounded reduced grammar and explicit Link scope in the shared stage. The Demo collector serializes view/reach/Finish with one memory-only identity, bounded exact retries and abort/late-response fencing. These separately verified preparations are not yet wired into mounted Link playback/Share/Embed; plan082 records the remaining native and reporting work.

Mounted Link routing now resolves Document/Demo once through the neutral controller, preserves the established Document reader and isolates Demo/private preview playback before portal effects. The shared stage has disjoint Project/public/private-preview media scopes. Current approved font/image readiness and visible verified public playback qualify collection; only a valid explicit Finish callback completes. Completion survives removing its image without cancelling the queued event. Availability rechecks withhold playback while retaining the immutable journey; authoritative denial clears it. Scoped appearance crosses portalled menus, and private preview status retires prior readiness on authority changes. Native direct/iframe/source/privacy/expiry/session checks and required workspace checks pass within plan082's recorded limits. Share/Embed configuration, reporting and broader verification remain unfinished.

Mounted Share now uses concrete Document/Demo wrappers over common review, hook and presentation kernels. Fixed validators preserve receipt kind and immutable target identity. Controllers remain mounted through Dialog closure, retaining exact uncertain operations and navigation guards; fresh read-authority loss clears private review. The shared Embed panel fixes the private preview route and same-origin/current-frame four-key status handshake by kind. Stable candidate arrays preserve existing Document Export source effects. Demo editor/publication-review entry keeps collaboration/Undo mounted and exposes only Link/Embed until reporting is supplied. Required checks pass; new mounted Share/Embed native acceptance and Demo reporting are still in progress in plan082.

Private per-Link analytics now dispatches by fresh authorized Content kind, then independently locks/verifies Demo Content, Link and immutable Publication with final current session/request checks. Historical expiry/revocation does not invoke the public active-Link gate. Exact composite visit/event scope, UTC opening cohorts and immutable Screen positions produce daily/comparison/cumulative counts; completion requires the stored explicit Finish event and is independent of final-Screen reach. Demo receipts include exact Publication metadata bound to the Link. Fixed controller wrappers reuse the read lifecycle; the shared view scopes kind/Content/Project/Link and withholds unverified metrics. A Demo route hint selects a strict reader, never grants authority, and clears on Document drilldowns/exit. HTTP/client/workspace checks pass; reporting native acceptance and transport deadline hardening are in progress in plan082.

Document and Demo private Link clients now share one operation recovery kernel with concrete fixed-kind validators. Receipts never change kind; exact actor UUID/proposal/scope binding and GET-only uncertain recovery survive management loss while full read denial clears context. Existing Document constructor/types/wire behavior remain compatible. Focused and workspace checks pass; Demo Share review/hooks/controls still require integration.

The shared private analytics lifecycle now applies a30-second deadline across fetch and each streamed read, independently of transport abort compliance. Retired requests cancel their timers and late bodies; cancellation itself never blocks recovery. Current denied responses clear private data before body consumption. Root focused/workspace checks pass. Native Share/report evidence verifies strict Demo Finish/cumulative semantics and source preservation; native timeout/retry proof passes with a controlled stalled request; owned cleanup is recorded separately in plan082.

## Complete Project and Demo summary reporting — slice083

The additive private `/api/projects/:id/analytics` endpoint returns strict neutral kind-filtered totals over independent Document/Demo set-based branches and exact Link/Publication/Content/Project joins. Full filtered counts/daily/previous cohorts remain independent of25-row page presentation. Demo content summaries use freshly authorized kind dispatch through the existing four-field summary endpoint; legacy Document DTO/endpoint behavior remains intact. Only active content is visible; revoked/expired Link history stays authorized. Current Project/session locks, page Link/Audit validation and final session/abort checks surround reads. No media/Draft materialization, migration or analytics writes are introduced. Fixed client wrappers share bounded transport and one reporting view; routing preserves Project versus selected-content filters without rewriting receipt kinds. Root HTTP/focused/workspace checks and bounded native navigation/recovery/permission/Share/zero acceptance pass. Exact owned cleanup and verification limits are recorded in plan083; broader application acceptance remains required.


## Exact shared Link name transitions — slice084

Migration056 gives both fixed-kind Link rows a latest-state Audit pointer without rewriting original creation/revocation Audits or historical receipts. The overall revision fences Rename and Revoke; bounded latest/immediate-predecessor validation binds before/after names and retained revocation state. Atomic name/revision/pointer, Audit, exact actor operation and Project revision writes preserve immutable target/path/creator/expiry, media and visitor history. Historical GET outcomes validate their own sealed transition and remain distinct from current labels; POST always needs current management authority. Shared Share review retains panels while pending/unknown navigation is fenced. Inactive Export pauses requests and retains confirmed bytes, while Download still requires fresh authorized review. Required checks, bounded native both-kind recovery/permissions/source proofs and exact owned cleanup pass within plan084's limits. Duplicate and full application acceptance remain required.

## Whole Content lifecycle preparation and client boundaries

[Slice087](../plans/087-content-lifecycle.md) separates managed deletion metadata from ordinary active Draft authority. Checked shared/request/client boundaries preserve one exact operation UUID, separate saved outcomes from current state, and clear private editor/recovery facts on denial. Active-only SQL prerequisites have isolated regression evidence; management Delete/Restore libraries have bounded memory-only browser evidence.

Lifecycle migration and private Delete/Restore now have bounded actual PostgreSQL,
HTTP and collaboration acceptance in plan087. Blank and capture-populated
Document/Demo transitions retain native Draft/history and protected original/
thumbnail media, retire loaded rooms and permit reconnect after Restore. Exact
historical recovery separates the saved receipt from current state; injected late
owner failure rolls back state/Audit/receipt/Project writes. Recovery descriptors
use a common timestamp, literal query, requested/effective pagination and managed
marker counts; returned rows require sealed state and predecessor checks. Counts
never grant Restore. Public pause/reactivation, expiry/purge, queued edits and real
lease/session races remain unverified. This is not whole lifecycle or deployment
acceptance; the plan records exact fixture cleanup and bounded UI coverage.


## Existing-Draft capture choice preparation — slice088

Current transaction checkpoint: existing-target Finish now persists an entire
Document/Demo capture batch into the original saved Draft, reusing collaboration
state, History, Audit, causal watermarks and media protection. Migration068 retains
one actor/scope-bound batch source on the Finish receipt and strips it during
Project purge. Real PostgreSQL tests cover populated targets, exact recovery,
late rollback, source conservation and private receipt purge. The command requires
the caller to reserve the original room tail. Shared exact batch validation now
checks copied payloads, ordered identities/anchors and original capture grammar;
recovery binds saved scope and fences to the original Finish proposal. Original
room service methods now serialize Finish/inverses and fan out committed deltas.
Actor-owned source reads now serialize with Finish and require current portal
access and exact active generation. Fresh loaded Finish sends a five-field
stateless notification only to open authenticated connections for the inserting
actor, after enqueuing its durable native delta. Existing outgoing authorization
still governs delivery. Cold Finish, exact replay and inverses send no new event.
The notification grants no authority; editors must retrieve the private receipt.
Portal source and inverse HTTP routes now admit exact private reads/actions through
body/status serialization. One batch chronology entry can be reserved before its
private source arrives; it retains the original source and latest own inverse UUID,
deduplicates notices and preserves native action order and the100-action bound.
The two-kind inverse controller performs one frozen POST and exact GET-only unknown
recovery with strict receipt/saved-state checks. A private intake class now reserves
chronology before reading the actor-bound source, filters opening-revision baselines,
serializes bounded GET work and never merges its snapshot into the live Draft.
Retirement and chronology eviction clear observable receipt state. Both-kind actual
provider/HTTP/SQL composition verifies typing during a held read and exact recovery
of a committed inverse whose response is lost. These classes are not bound to the
mounted React editor hook or recovery controls yet. Existing capture Start/Finish HTTP/UI admission
remains gated pending that integration and native acceptance.
The shared batch inverse preparer now validates original contiguous gaps, full
retained payloads and managed Screen/Guide ownership, then hides/restores the whole
unit on scratch state while retaining every native container. Demo guards inspect
the final whole-batch navigation state. The production inverse transaction/status
reader now checks original actor/generation, latest inverse and immutable peer
causal anchors, verifies restore media and writes one atomic state/History/Audit/
receipt result. Migration069 strips private inverse fields on purge. Real SQL
checks include both-kind round trips, concurrent retry, final owner rollback and
production equal-value native peer barriers. Room delivery now uses the shared
tail, lifecycle pin and lease, with two-socket checks for both content kinds.
Mounted actor history intake and existing capture admission remain required; the
scratch preparer grants no authority.
See plan088 for current verification; historical preparation statements below
describe the earlier checkpoints.

[Plan088](../plans/088-existing-draft-capture.md) records fixed extension-authenticated discovery, exact-gap review and25-row parent/entry GET reads with protected broker response validation. They share current active Project/Content/Draft/session source checks and derive minimal labels/positions from authoritative encoded bytes. A page includes its preceding boundary; exact versions/parent/neighbors remain explicit, stale data never silently changes target and late protected-scope changes discard results. These reads write no authoring/capture state and prepare no legacy Guide bodies. The in-memory chooser consumes only these protected reads, copies exposed state/arguments, retires superseded work and requires explicit checked-row/gap review. Its returned descriptor grants no Start/Finish authority. Protected local recovery records prepare an optional exact destination binding with canonical equality, matching receipt/final Content checks and guarded legacy creation fallback. The prepared explicit Start grammar binds canonical scope/target/version/gap digests; mounted Start reuses the legacy parser and preserves prior operation hash bytes while still rejecting explicit destinations. The active source reader can now run inside an existing authenticated transaction; shared destination snapshot preparation also serves exact review, preserving copied labels, fences and gap/error rules. Neither function persists a frozen target. Prepared migration058 adds immutable destination type/exact bounded original JSON, with one-way expired unfinished erasure and finished Content identity checks; it has not run in PostgreSQL. Receipt decoding preserves legacy new responses, copies valid existing bindings and hides expired facts; cleanup prepares target erasure, and the new-only Finish rejects existing records. The reusable authenticated Start command now prepares exact source/gap freezing, parameterized session/create/Audit writes and scope/digest-bound original recovery in one transaction; mounted Start still admits only legacy new bodies. Demo parent/gap UI, existing public Start/Finish/atomic batch chronology and real SQL/native acceptance remain incomplete; these preparations do not enable that capture path.


Confirmed-action Finish preparation in plan088 now shares immutable original verification with the mounted new path. Copied reviewed labels/order combine only with same-Project original capture action/source/click/asset metadata and its capture media claim. Distinct originals are locked/verified in sorted order using retained size/SHA/full-image/oriented dimensions, independent of today's upload cap. Exact saved-result recovery precedes these reads. Final cancellation guards surround authoring work and transaction return. Real private-file and actual Request tests cover missing/corrupt originals, unchanged recovery and modeled late-cancellation rollback; PostgreSQL and native acceptance remain unverified.


Original-session Finish destination review in plan088 mounts a fixed Bearer GET with no caller destination override. Current capture/Project/source authority reads the saved active Draft and refreshes only generation/revision; the strict copied response retains original capture/Project/Content/kind/parent/neighbors. New/ended/unavailable captures and broken gaps cannot become an alternate target. Request/encoded-source and production-reader raw-row tests pass; actual SQL races and existing-Draft Finish remain incomplete. The protected broker now accepts only its fixed action, derives scope from the actual saved existing capture, requires matching confirmed revision/count and rejects pending/ended/replaced records. Its final single trusted device snapshot checks both original connection and capture before disclosure; it returns no server diagnostics and writes no state.


The Finish review client in plan088 consumes only the action-only protected broker read. Copied original scope/session/revision/count and current original author/instance bind results independently of the currently selected Project. A20-second deadline retires noncooperative runtime reads; context changes, supersession and disposal suppress late success/error. Strict receipt checks retain native labels/exact original gap while permitting refreshed authoring fences. Known denial/expiry clears private details; explicit retry remains read-only. Safe UI scope types now express the already-protected optional destination. Focused lifecycle checks cover reentrancy and expired sign-in. The mounted existing review now consumes this lifecycle; existing Finish delivery remains required.


The mounted `CaptureFinishDestination` card masks a prior context synchronously before effects, disposes replaced clients and shows only freshly checked original Content/parent/gap labels. It never replaces the immutable destination or grants submission authority. Existing review hides new-Draft fields and cannot call the legacy confirmation. Confirmation proposals additionally bind scope/session and current authentication context, with both render and callback guards. Native synthetic React/Chrome acceptance exercises actual components with modeled runtime messages; it proves neither production extension admission nor PostgreSQL insertion. See plan088 for evidence and remaining work.


The destination chooser now checks its original sign-in deadline on exposed view and public reads, before dispatch and after responses. Expiry without context replacement masks all checked Content/parent/gap facts. Obsolete success/denial and expiry during notification cannot restore facts or trigger access loss. Renewed context starts empty. Controlled-clock public-method checks cover both kinds; production extension and SQL acceptance remain separate.


Document Start review now mounts read-only existing destination selection: server-scoped literal search, shared windowed Content results, bounded Section and exact-gap pages and an explicit checked review. No parent/gap defaults are invented. Page boundaries retain the preceding block and show the end only on the final page. Original actor/connection context replacements mask previous labels; expiry withholds results. New/existing mode and the dialog's connection binding are checked synchronously before any legacy new Start call. Existing Start remains disabled pending atomic existing Finish; no checked DTO grants admission. IME composition waits until completion before search. Shared pagination supports optional distinct accessible labels while preserving its default. The dialog title/footer stay fixed around a scrollable body; capture controls wrap at narrow widths. Native synthetic component evidence and remaining production/SQL requirements are recorded in plan088.


## Document Step source-link editing

[Slice095](../plans/095-document-step-source-url.md) retains schema-version1
`sourceUrl` as a validated native scalar string/null. A scratch command validates
visible Step state and retained bytes before an isolated actor capture group.
Native admission permits source edits while preserving structural/media/hidden
ownership checks; source winning Item identity advances Step and parent Section
causality even for equal-value or away/back writes. URL-free change counts reuse
atomic Draft/revision/History/Audit persistence. The live-ready adapter rechecks
Content/generation/Step and native map/source identity before Apply/Clear.
Typing remains a local proposal; peer source changes require explicit review.
Current source state does not imply a durable ACK. Composed controls and bounded
PostgreSQL store acceptance are verified; later slice150 additionally verifies
the current full-App narrow inspector with actual peer and durable source saves,
three actor-linked History/Audit changes and old Publication preservation.
DocumentReader validates source links with this scalar grammar, preserving their
literal href/text independently of rich-body links. No endpoint, migration, URL
fetch, privacy or media-copy policy is added.

## Saved whole-content duplication

[Slice096](../plans/096-whole-content-duplication.md) reads the authoritative
saved Working Draft through source-room serialization/lifecycle pins before SQL
locking. A reviewed kind/generation/revision/title/canonical digest binds a
strict proposal to actor/UUID. Native cloning assigns independent content,
container and authoring identities, preserving visible payloads and immutable
same-Project media; Demo jumps remap only to copied targets of the right kind.
Original media are reverified before atomic Content/Draft, initial History/Audit,
claims, Project revision and migration060 receipt creation. Prior source history,
actor Undo, Publications, Links and analytics are not transplanted.

Exact GET recovery authorizes the copy and returns its immutable initial receipt
independently of later source/copy edits. The scoped client journals one frozen
attempt before POST, restores uncertainty without resubmission, retains cleared
title proposals and requires explicit fresh review after failure/absence. Saved
editor entry requires settled native changes and no local proposals; original
editing pauses during review. Local store and real portal/collaboration acceptance
are recorded in the plan with precise media, theme and browser coverage limits.

## Semantic Demo Crop server boundary

[Plan070](../plans/070-demo-screen-crop.md) locally implements Crop Save/Clear,
guarded inverses and exact actor/UUID recovery through the serialized screenshot
room boundary. Migration072 retains separate crop-only original snapshots and
immutable causal anchors, with strict optional geometry and complete Project-purge
tombstones. Image replacement receipts remain unchanged. Fresh authority precedes
replay; original bytes/dimensions and bounded display arithmetic are checked only
for new changes. Full reviewed Screen/current revision, latest Crop-family UUID
and the existing foreign whole-Screen watermark protect inverse ownership.

Encoded state/projection, causal metadata, History/Audit, retained media and receipt
commit atomically before room fanout, with final lease/session checks. All native
containers and Overlay geometry survive; unrelated Summary is preserved and
affected foreign round trips refuse older inverses. Actual SQL/live-room and
replacement/purge regressions pass14/483; required workspace checks pass. Main
stays071 until its separately verified upgrade. Browser actor chronology, controls,
Doop Crop adaptation, renderer/player and Guide Publish repair checks remain;
rectangle clipping is still pending. No complete Crop UI or release is claimed.


Crop client checkpoint `5f20eaa`/`6ac5a22` now implements strict controller/actions,
actor Undo/Redo receipts, exact recovery and collaboration lifecycle/common gates.
Root85/541 and required workspace checks pass. Six actual desktop/narrow Doop
candidate/failure/stale frames are reviewed. Controls, real client/server/browser
chronology, cropped rendering and Guide Publish repair remain unfinished; rectangle
policy stays pending and main stays071. Plan070 records evidence and limitations.


## Independent empty-Step screenshot media

[Slice160](../plans/160-empty-step-screenshot-capture.md) separates one screenshot
from workflow capture. Cookie/room preparation freezes the original saved empty
Step baseline and all-actor screenshot watermark. Independent Bearer PNG save and
status use actor/UUID receipts, fresh Project/session authority, actual PNG decode
and same-Project SHA reuse without changing Drafts or creating Capture Sessions.
Confirmed recovery precedes current target staleness. Migration073 stores complete
original scope/target/result or a stripped tombstone; explicit deletion and purge
scrub scope, while unrelated workflow expiry preserves independently confirmed
media. Receipts do not add media references or prevent unused-asset deletion.

The native adapter reads original main-document geometry and checks the active
window/tab/document around one explicit pixel call. Native ports are synthetic in
current verification. Capture-only031 review/Attach resolves the current actor's stored receipt under
portal tenant/Draft locks, binds trusted instance/origin/target/asset and checks the
all-actor causal fence. Prior exact031 recovery precedes those current-target checks.
Durable broker ownership/recovery and UI remain pending. Backend HTTP/SQL, bounded
attachment and lifecycle evidence is recorded in the plan.
Migration073 has been verified only in isolated schemas; main remains at072.

## Markdown body representation

The 2026-11-04 body editor stores authored Markdown literally as the sole
`markdown` element of the existing nested `Y.XmlFragment`, containing unmarked
`Y.XmlText` children (empty source may omit them). Concurrent first typing can
create adjacent text children; materialization concatenates their bounded source.
New bodies initialize directly as Markdown, avoiding competing first-focus
conversion of legacy paragraphs. Canonical projection uses
`{type:"doc",content:[{type:"markdown",text:source}]}` with the existing 100,000
character and canonical-size limits. Mixed Markdown/legacy nodes and attributed
source text are rejected. No database column or SQL migration is required because
body projection and collaborative state already persist together. Legacy rich
grammar is retained for old saved/history/Publication reading and converts to
source on editor entry. Native text transactions continue through current room
admission, save acknowledgment and actor Undo.

React Markdown plus remark-gfm render body source in the app and HTML/PDF export.
Rendering omits raw HTML and remote image loading and retains existing HTTP(S)
link validation. Markdown export carries the literal authored source. Source
formatting helpers operate on native selection offsets; they do not replace a
body on each keystroke or parse it back into rich-text marks.

## External agent connections

The portal Bun server mounts one Streamable HTTP MCP implementation when
configured. Each named Agent Connection has its own resource URL and scoped
OAuth or personal-token credentials. The internal `@ossie/mcp` package owns the
wire contracts and SDK adapter. The portal server owns delegated authority,
OAuth, the exact operation ledger, native service calls and private files.

MCP migrations run after portal migrations and before readiness. Runtime
authority combines the credential's latest explicit approval, subsequent
restrictions, and current Organization and Project roles. Portal approval
preserves the original issuance snapshot and updates all active
credentials in the same transaction as the connection policy. A bounded
notification stream compares each credential's current visible tool list
every two seconds and closes when that credential becomes unavailable.
Current clients can subscribe with `subscriptions/listen`. Legacy clients
receive the same event over GET SSE and can negotiate an in-memory session
ID. Legacy session traffic must reach the same Bun process when deployed
behind multiple replicas. Native writes
share the collaboration room turn and commit their operation receipts in the
same database transaction. Citations
open existing portal readers with ordinary portal authorization. Expiring exports
use a separate private directory and authenticated downloads.

See [Agent Connections](agent-connections.md) for configuration and the
[completion ledger](../plans/216-ossie-mcp-completion.md) for verification.
