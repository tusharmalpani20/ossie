# Ossie HTTP server

The Bun server applies the entry schema on startup when `DATABASE_URL` is configured. To apply it explicitly:

```sh
bun --env-file=.env.local scripts/migrate.ts
```

Use PostgreSQL with the installed `ulid` extension (`gen_ulid()`). The database URL stays in ignored `.env.local`. Production deployments set `PUBLIC_BASE_URL` to their canonical HTTPS origin, especially behind a reverse proxy. Same-origin POST requests require an exact Origin header and JSON content type; configure the reverse proxy to preserve that browser origin. HTTP credentials are permitted only for local development on localhost/127.0.0.1/::1. HTTPS receives Secure cookies; cookies always use HttpOnly and SameSite=Lax. Portal pages reject embedding and suppress referrers to protect invitation URLs.

Passwords currently require 12–128 characters and use Bun Argon2id. Sessions expire after 30 days and sign-out deletes the current session. Session and invitation credentials contain 256 random bits; only SHA-256 digests persist. Invitation credentials expire in seven days and are shown only upon creation. Explicit acceptance consumes the credential, including when an existing member accepts; their role stays unchanged. Meaningful account, session, Organization, membership, and invitation mutations commit with durable audit records. Selecting an Organization changes session context only.

Run the focused real HTTP/PostgreSQL tests:

```sh
bun --env-file=.env.local test apps/portal/server
```

Each suite creates a randomly named schema in the configured database, uses four database connections for races, and drops only that schema. It uses synthetic accounts and verifies credential/session lifecycle, tenant isolation, Admin checks, expiry/revoke/accept races, and audit rollback. The configured database user requires permission to create schemas for this suite. `bun run check` remains the repository-wide code/build check.

Password reset and email delivery remain deferred. This runtime reference is not a production deployment guide.

## Projects

Projects use native ULID IDs and one authoritative Owner, enforced against Organization membership and a matching direct owner row by deferred PostgreSQL constraints. Name uniqueness ignores case within an Organization; slugs are unique in that Organization. Ordinary Organization members see their direct Projects; Admins inherit all Project access. Only Owner/Admin may update identity. Revision conflicts return HTTP 409 plus the current authorized Project; name changes preserve the slug, and slug changes require explicit confirmation.

Collection GET supports literal case-insensitive name/description search, owner/member filters, deterministic updated/name sorting, and page sizes 25/50/100. Exact `total` and `totalAll` count only authorized rows. Description has no product length policy; the current JSON transport body bound is 16 KiB including all fields.

Creation may include a client UUID/ULID `operationId`. Its actor-scoped durable record commits with the Project, owner row, and audit. Replaying the same normalized proposal returns the same Project; reusing its identity for a different proposal fails. `GET /api/organizations/:id/project-operations/:operationId` reconciles uncertain creation, serializing with session mutations before reporting absence. Settings/slug uncertainty is reconciled through the authorized Project GET and current revision.

Migration files run in filename order exactly once using `schema_migrations` under the startup advisory lock. The idempotent entry baseline supports databases created before tracking existed. Migration 002 also converts previously serialized JSON audit summaries into JSON objects. Migration 004 adds Project deletion/recovery deadlines and stripped creation-operation tombstones.

## Project membership

Authorized Project Members can read the direct roster. Owner/Admin may query eligible candidates, add/remove direct Members and transfer ownership. Admins retain inherited access; add candidates exclude them. Ownership transfer accepts an expected current Owner, rejects stale proposals, keeps the former Owner as a direct Member and advances Project revision. Membership mutations and their audit commit together. Target membership status and Project Owner reads serialize with writes for uncertain-result checks.

After locking the actor session, Project management locks Organization, Organization memberships, then Project/direct memberships. Invitations and Organization selection use the same Organization-first order to avoid cross-route deadlocks. Permission is rechecked after lock waits; expired sessions or removed candidates cannot use a stale proposal.

## Organization member administration

Organization roster/detail and owned-Project dependency reads require current Admin membership. Roster search covers all names/emails, with role filter, deterministic name/recently-joined sort, and 25/50/100 pagination. Role changes require the expected current role. Organization-first serialization prevents concurrent last-Admin demotion/removal. Removal checks every owned Project, returns a bounded initial dependency list, and offers full paginated name/slug search; replacement ownership must be assigned explicitly.

Demotion retains direct Project membership and ownership. Removal deletes direct memberships, advances affected Project revisions, and commits its audit atomically with the Organization membership deletion. Content remains. Sessions are global account identities: removal does not revoke other Organizations or lock another user's sessions. Every tenant request checks fresh membership; `/api/session` waits on the actor session lock, refreshes active context after the wait, and filters unavailable Organization context. Recovery reads run within that transaction to avoid nested connection acquisition under pool contention.

## Invitation administration

Admin-only invitation GET supports literal full-ID and creator name/email search, role/status filters, deterministic newest/oldest order and page sizes 25/50/100. Counts and rows share one statement timestamp after the Organization lock. Authorized target GET returns the current row or null independently of pagination.

Creation accepts an optional actor-scoped UUID/ULID `operationId`. Its durable record commits with the invitation and audit. A matching replay returns the existing invitation with no URL; conflicting role or Organization proposals fail. Operation GET waits for current authority and reports the invitation or confirmed absence. Raw credentials are returned only by the original creation and never persist in operation or audit records. Recovered ready links must be explicitly revoked before replacement in the portal.

Actor-session expiry is rechecked after Organization lock acquisition in invitation, selection, acceptance, membership and Project routes. This prevents a request queued behind another transaction from acting after its session expires. Focused tests cover these waits separately from collection and operation recovery.

## Project lifecycle and maintenance

`GET /api/projects/:id/lifecycle` is Owner/Admin-only and returns the current Project, active/deleted state, exact current dependency counts and restore eligibility. Delete requires the current revision, exact confirmation name and the full reviewed dependency object; stale reviews fail atomically. Delete/restore advance revision and commit audit in the same transaction. Restore checks the actual database clock after locks and again in its update; at or after the deadline it fails.

Active detail, collections, membership management and creation replay exclude deleted Projects. Collection `status=deleted` exposes only Projects the current actor owns or administers, using the existing authorized search/pagination contract. Deleted Projects still block removing their Owner from the Organization. Lifecycle status checks serialize with writes; management loss never returns private lifecycle data to Members.

The accepted recovery policy is centrally defined as 30 days; each deletion persists its deadline. Startup and one-minute maintenance scan at most 25 expired Projects per pass. Per-Project Organization-first transactions recheck the deadline, delete memberships/audit, strip the creation operation Project ID/proposal and delete the Project. The actor/operation identity remains: late replay returns generic 410 instead of recreating content. Unhandled foreign keys abort that cleanup transaction, leaving data for retry; logged errors exclude SQL, parameters and Project identity.

Media counts, upload-operation dependencies, Capture Sessions and capture operations are now included. Typed content/history models now contribute real lifecycle counts; public-Link models do not exist yet and their counts remain zero. Every future owned/reference domain must extend lifecycle counts, access gating and protected purge handling before shipping. Independent Link expiry/revocation must survive restoration. This is not a production deployment or public-distribution verification claim.

## Project Media Library

Migration 005 adds manual image assets, actor-scoped upload receipts, protected references and durable file-cleanup jobs. Set `MEDIA_ROOT` to an absolute private directory in production; development defaults to ignored `storage/media` under the process working directory. The server user must own the directory with mode 0700. Startup validates configuration and awaits an exclusive write/sync/remove probe before listening. `MEDIA_MAX_FILE_BYTES` is a positive integer, default 26214400 (25 MiB); Bun's request bound and the streamed upload reader use that configuration. Tenant responses expose the effective limit, never the storage path.

Media POST uploads require the same exact portal Origin policy as JSON writes, but carry one raw PNG/JPEG/WebP/GIF body and filename query metadata. Signature and full decoding validate the actual format; Sharp retains its untrusted-input safety defaults. All animation frames are checked, thumbnails are static bounded WebP, and downloads retain exact original bytes. Filename/title search, filters, stable sorting and 25/50/100 pagination operate on the authorized Project collection. Members can upload/edit metadata/read; only Owner/Admin can delete unused media. Every original/thumbnail request freshly authorizes the Project and reads bytes before releasing its locks; there is no mounted public storage directory.

Upload UUIDs are actor-scoped and serialize across that actor's sessions while bytes are received/decoded and committed. Exact-byte SHA-256 deduplication reuses an existing asset only within the same Project, without rewriting metadata or adding a second upload audit. Metadata updates reject stale revisions. Asset changes and audit records commit together. Operations become stripped tombstones on asset deletion or Project purge, preventing delayed retries from recreating the deleted asset.

File cleanup keys are registered before writes, locked during exclusive private file creation and removed with the successful asset transaction. Rollback/crash leaves retryable jobs. Asset deletion and Project purge enqueue originals/previews in their database transaction before unlinking; cleanup skips locked staging rows, protects live keys and rotates failed jobs. The one-minute maintenance pass handles at most 25 files. Soft-deleted Project assets stay stored but unavailable until restore or expiry purge.

The reference ledger is internal preparation for atomic Draft/history/Publication references; no client can declare an asset unused. Initial Draft/history protection now exists; Publications remain unimplemented. The capture boundary below supplies real screenshot assets and temporary protection. Future writers must maintain references and extend access/purge together; existing captured originals and derivatives are not fabricated by this manual-upload slice.

## Independent extension connection

Migration 006 adds a durable deployment ULID, actor-scoped approval operations and explicitly separate extension sessions. `/.well-known/ossie` reports protocol major 1, extension sign-in and `capture: true`. Production identity uses the canonical `PUBLIC_BASE_URL`; local loopback HTTP is supported for development. Extension requests reject redirects and omit cookies.

Portal-only `/api/extension/authorizations` creates a five-minute approval under the authenticated account. Exact operation GET recovers a lost acknowledgement; operation revoke returns its current receipt. The client generates the raw code in memory and displays it only after matching the receipt. Server code/candidate digests are SHA-256 of their canonical base64url text; the proof challenge is SHA-256 of the verifier text, encoded base64url. Only digests persist or appear in audit records.

`/api/extension/session/exchange` binds the code to the deployment, account, verifier and independent candidate bearer. Consumption, 30-day session creation and audit commit together. Exact replay recovers only that session's metadata; expiry/revocation cannot recreate it. `/api/extension/session`, `/session/signout` and authorized Organization/active Project reads use extension Bearer credentials exclusively. Portal cookie routes never accept extension credentials. Extension CORS does not grant arbitrary websites access to portal cookies.

Destination reads use fresh membership/session checks after lock waits, authorized search, accurate counts and 25/50/100 pagination. The extension namespace now supplies the bounded capture persistence routes below, with no arbitrary portal mutation routes. Sign-out revokes only the extension session, leaving portal sign-in unchanged.

Slice 009 verification: 81 real HTTP/PostgreSQL tests / 1,415 assertions, including 12 extension-auth tests covering proof/origin binding, concurrent consumption/revocation, exact recovery, expiry after waits, audit rollback, credential separation and destination isolation. See [slice 009](../../../plans/009-extension-connection.md) for runtime evidence and remaining browser checks.

## Immediate capture persistence

Migration 007 adds Capture Sessions, ordered actions, capture references and actor-scoped creation/action operations. Routes under `/api/extension/projects/:projectId/capture-sessions`, `/api/extension/projects/:projectId/capture-operations/:operationId` and `/api/extension/capture-sessions/:id` provide start/status, exact action save/status, paged actions and revision-checked pause/resume/discard. Only the initiating actor with current Project access may control/read the frozen deployment/origin/Organization/Project/kind scope; an independent extension login for the same account may recover it.

Action POST uses one screenshot plus strict JSON metadata in multipart. Default image limit is 25 MiB, aggregate transport adds 24 KiB, metadata is at most 16 KiB, and body consumption times out after 60 seconds or abort. Unexpected/nested fields and NUL metadata reject. Shared decoding validates actual image format/all frames. Sanitized source URLs strip userinfo/query/fragment; audit never includes source metadata or bytes. Actor operation locks span body consumption; tenant authorization and database-clock deadlines are checked after decode, lock waits and writes. Exact proposal replay returns the original identity without another event or asset.

`has_capture` is persistent screenshot provenance separate from source type and reference protection. Resumable capture references block Library deletion. Discard preserves Library assets and releases those references; later explicit deletion detaches discarded action links and strips their receipts. Thirty-day maintenance immediately scrubs private action metadata on first expiry processing, removes at most 25 eligible assets per session/pass, preserves manual duplicate reuse and every remaining protection kind, and commits retention audit atomically. Project purge strips operations and deletes capture references/actions/sessions before assets; durable file cleanup handles unlink separately.

Slice 010 verification: eight real server files passed 95 tests / 1,932 assertions, including capture 10 / 186 and retention four / 332; affected suites pass 39 / 989. Strict server TypeScript and `bun run check` pass. Real installed extension-origin HTTP and portal Library/lifecycle evidence are recorded in [slice 010](../../../plans/010-immediate-capture-persistence.md). Discovery reports `capture: true` for the bounded new-Draft capture flow. Slice 012 supplies the bounded browser recording/local recovery runtime; server Finish and typed Draft bootstrap are described below.

## Typed Draft bootstrap and capture Finish

Migration 008 adds `contents`, authoritative encoded-Yjs `content_drafts`, retained full-state `content_history`, blank-create operations, Finish operations and finished Capture Session receipts. Shared Yjs materialization validates schema/IDs/order/geometry with bounds of 200 capture actions, 2 MiB state and 1 MiB canonical projection. Slice 013 adds narrowly validated label updates through authenticated collaboration below.

Portal GET/POST `/api/projects/:id/contents` supports kind-specific title search, newest/name sorting, exact counts and 25/50/100 pages; POST creates a blank typed Draft. GET `/api/projects/:id/content-operations/:uuid` reconciles the actor's operation. GET `/api/contents/:id` returns authorized metadata and decoded canonical Draft, never raw Yjs bytes. Blank bodies allow only operationId/kind/title/summary and are bounded to 16 KiB with 60-second timeout/abort handling. Same-origin cookie policy remains required.

Bearer-only POST `/api/extension/capture-sessions/:id/finish` accepts a new destination, current revision, title/summary and 1–200 selected/reordered reviewed actions. JSON is bounded to 512 KiB with 60-second body timeout/abort. Exact status is GET `/finish-operations/:uuid` under that session. Per-actor/Project blank and per-actor/Capture-Session Finish gates precede body reading; status shares the gate, then operation locks and fresh Organization→Project→Capture Session authorization. Leading-overflow ULIDs, foreign/deleted assets, stale/wrong-kind/expired/discarded requests reject before mutation.

Finish atomically stores encoded Yjs, its derived projection, an initial snapshot linked to a content-targeted Audit Event, Draft/history asset references, operation receipt and finished session. Temporary capture references release only after durable protection exists. Exact replay returns the same destination; another Finish operation returns an authorized conflict. Finished receipts survive capture deadline cleanup while content lives; staging actions/metadata are scrubbed. Project purge strips operation proposals and removes capture/content/history references and rows before media/audit.

Slice 011 verification: all nine real server files passed 111 tests / 2,241 assertions, including 16 content tests / 309 assertions; shared tests pass seven / 64. Strict server TypeScript and latest `bun run check` pass. [Slice 011](../../../plans/011-draft-bootstrap-and-capture-finish.md) records actual extension-origin HTTP Finish and portal inspection. Slice 012 supplies bounded browser recording and new-Draft review controls. Capture insertion into existing Drafts, broader structural controls, playback and Publications remain unimplemented. Slices 013–014 add label collaboration, grouped provider saves and Document bodies/Text insertion below; capture capability is enabled for the bounded new-Draft runtime.

## Capture action previews and runtime boundary

Slice 012 adds GET `/api/extension/capture-sessions/:sessionId/actions/:actionId/thumbnail`. It accepts only an extension Bearer session and freshly checks the initiating actor, frozen deployment/origin, current Project access, Capture Session deadline and exact action membership. Discarded actions remain reviewable before the deadline while their asset exists; finished/expired sessions are unavailable. Private static WebP bytes are read under authorization locks, limited to 512 KiB, then session/deadline are checked again. Responses use `no-store`, `nosniff`, denied framing and suppressed referrers. Missing or invalid local bytes return a generic 503 without storage paths. There is no cookie fallback or arbitrary media proxy and no new migration.

The extension now consumes the existing immediate-save and typed-Finish boundaries with bounded local exact-operation recovery. Current coordinating verification: 117 real server tests / 2,346 assertions, 36 extension tests / 149 Bun assertions and `bun run check` passed. Actual native capture/recovery evidence is recorded in the [extension README](../../extension/README.md). Actual native side-panel opening and configured Pause/Resume are verified; capture discovery is enabled for the bounded new-Draft flow.

## Authenticated label collaboration

GET upgrade `/api/collaboration/:contentId/:generation` requires the exact portal Origin, no query parameters and an independent live portal cookie. One connection is bound to its exact room name; no token, Bearer fallback or arbitrary content creation exists. At the slice 013 checkpoint, Hocuspocus 4.7.0 awaited label-only full-state PostgreSQL persistence before apply/saved ACK. Slice 014 extends that boundary below. Audit/history/media references commit atomically per meaningful update; canonical no-ops do not create fake edits.

A reserved advisory-lock backend allows one collaboration process for this database. Lease loss closes connections; final in-transaction owner/session checks protect lock waits. Every outgoing private frame sends under fresh permission locks, including idle recipients. Presence identity comes from the authorized actor, never client-provided names. Limits: 64 rooms, 128 connections, 2 MiB plus framing per message, 4 MiB queues/native backpressure, bounded message counts and one awareness client per connection. Backpressured sends close without retrying private frames.

Verification and deployment limits for the label checkpoint are in [slice 013](../../../plans/013-authenticated-draft-collaboration.md). Slice 014 extends the same boundary below; multi-worker state fan-out remains unimplemented.

## Document bodies and grouped provider saves

Final slice 014 server regression: 143 tests / 2,636 assertions across 13 files pass. Focused shared/native-binding verification and the repository check also pass.

Slice 014 extends the existing authenticated rooms to nested Document Step/Text bodies and explicit Text insertion/removal. Shared schema-version-1 validation remains compatible with empty captured bodies. Tiptap 3.31.4/y-tiptap 3.0.9 binds the existing XML directly, with no editable HTML/JSON replacement. The permitted grammar is paragraphs, headings 2/3, hard breaks, bold/italic, bullet/decimal ordered lists and absolute HTTP/HTTPS links without credentials. Unknown nodes/attributes/marks, embeds, NUL and unpaired UTF-16 reject. Bodies are bounded to 100,000 UTF-16 characters, 2,000 nodes and depth 12 inside the existing 2 MiB state/1 MiB projection limits.

Fresh scratch validation freezes captured Step identity, relative order, source/media/annotations, section identity/order and common Text moves. Text insertion requires an explicit section/adjacent-block anchor; stale anchors fail. Asset checks inspect only Steps/Screens. Each meaningful accepted update still commits encoded state/projection/metadata, actor audit, full-state history and protected media references together before room apply/ACK. Body audit summaries contain counts and added/removed Text IDs/positions, never private prose. Exact replay does not invent another revision or history record.

The pinned provider groups each connection's local proposals in fixed 500 ms windows; explicit flush handles discrete/focus/navigation boundaries. Buffered proposals remain unsaved. No delayed mixed-actor database writer is used. One root 100-group actor Undo manager covers labels, nested rich bodies and own Text insertion through a non-owning binding adapter. Switching/unmounting an editor retains shared history; binding initialization is excluded, and final room disposal releases it.

Affected verification passes 46 tests / 487 assertions and `bun run check`. Two-account Chromium at 1440×1000 and 390×844 verifies first Text/body edits, safe-link validation/error, keyboard heading/Bold, Undo surviving editor switches, convergence and a real server stop with retained proposal and explicit Retry. A captured Step body saved beside its complete 1920×1080 screenshot, and anchored Text between two Steps preserved displayed numbers 1/2. Document widths measured 1425≤1440 at desktop and 390=390 at narrow. Desktop/narrow axe reports zero violations and zero incomplete checks. At this checkpoint body-limit overflow, access loss during body editing and paste safety were not yet claimed; slice 015 verifies actual membership removal below. See [slice 014](../../../plans/014-document-bodies-and-text-blocks.md). Broader structural editing, capture insertion into existing Drafts, history inspection/Restore and Publication remain later work.

## Ephemeral Document caret awareness

Slice 015 extends the existing awareness boundary with exact anchor/head nested Yjs relative positions. Type identities are required; item identities are optional/null; tname is absent/null; assoc is -1/0/1. Clients are uint32 and clocks nonnegative safe integers. Unknown attributes, malformed positions and arrays close the writer before forwarding. Unresolved pointers remain valid because typing can precede grouped persistence. The server replaces client user/style claims with authenticated id/name and deterministic fixed six-digit hex color. Awareness-only frames never create content revisions, audit events or history.

Null cursor/awareness clears presence. Disconnect explicitly removes raw-validated gate client IDs through public awareness APIs, including known clients that reappeared after null. A second cleanup after the room tail covers an accepted async hook finishing during close, while skipping IDs claimed by another live gate. Existing authorization and outgoing recipient locks apply. The portal uses the installed yCursorPlugin with named listeners, per-view WeakMap ownership, sibling-body exclusion and clamped text-only caret labels.

Verification: `bun --env-file=.env.local test apps/portal/server/collaboration.test.ts apps/portal/server/collaboration-presence.test.ts` passes 15 tests / 177 assertions using real providers and isolated PostgreSQL. Tests cover actual nested-position resolution, identity/style stamping, null/disconnect clearing, 11 malformed forms rejected without forwarding, and unchanged revision/audit/history counts. Native caret/body tests pass eight / 66; final `bun run check` passes. Actual two-account Chromium 152 at 1440×1000 and 390×844 verifies named carets/ranges, coedit and peer-preserving Undo, body switches, real stop/restart/reconnect and actual membership-removal clearing. Literal HTML-shaped names remain text, outside saved body text. Final desktop/narrow axe reports zero violations/incomplete checks after fixing narrow linked-selection contrast. Inspected Doop coedit frames lack inline-caret detail; no frame changes, Demo stage-pointer, all-theme or browser zoom claim is made. See [slice 015](../../../plans/015-document-collaborator-carets.md).
