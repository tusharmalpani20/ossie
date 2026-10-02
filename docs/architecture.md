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

The entry schema and route boundaries are now implemented; see [server documentation](../apps/portal/server/README.md) and [implementation status](implementation-status.md). PostgreSQL transactions atomically persist entry mutations and audit records. Session and invitation credentials are independent random values with only digests stored. Slice 013 adds the bounded label collaboration boundary below.

## Capture persistence boundary

The [slice 010 server boundary](../plans/010-immediate-capture-persistence.md) freezes Capture Session scope and serializes actor-scoped creation/action identities across extension logins. Multipart body reading and shared Sharp validation run before tenant locks while holding session/operation serialization; final Organization→Project→Capture Session locks and fresh database-clock checks authorize the commit. Screenshot file reservations are committed before the long transaction, held during exclusive writes/fsync, then removed atomically with the asset/event/reference/audit commit. Rollback or crash leaves durable cleanup jobs.

Project-local SHA reuse preserves existing metadata/source type; persistent `has_capture` supports screenshot filtering separately from temporary capture references. Discard releases protection without erasing confirmed Library assets. Thirty-day expiry cleanup scrubs private action metadata before bounded asset removal, preserves manual reuse and other references, records retention audit atomically and keeps stripped operation tombstones. Project dependency review/purge includes capture rows. Browser capture and bounded durable local recovery are supplied by slice 012 below; slice 013 adds label collaboration below. Discovery reports `capture: true` for the bounded new-Draft capture flow.

## Typed initial Drafts and new-content Finish

[Slice 011](../plans/011-draft-bootstrap-and-capture-finish.md) installs actual Yjs in `packages/shared`. Durable-ID keyed Y.Maps and ordered ID Y.Arrays hold typed nodes; Y.Text holds labels, and Document Step bodies use an empty-paragraph Y.XmlFragment. Encoded state is authoritative. Strict fresh-document materialization derives the persisted canonical projection; no separate JSON editing or Yjs update route exists.

PostgreSQL stores content metadata, current full encoded Draft/projection and one retained initial full-state history snapshot linked to a content-targeted Audit Event. Blank creation and extension new-content Finish use actor-scoped immutable proposals and operation receipts. Session/request gates span bounded body consumption before UUID parsing, followed by operation→Organization→Project→Capture Session locks. Finish commits typed content/state/history/audit/references/receipt/finished capture atomically and releases temporary protection afterward.

Finished receipts remain after staging deadline cleanup while content lives. Draft/history references protect selected assets; Project lifecycle counts and FK-safe purge include content/history and stripped operation tombstones. Portal libraries and saved Draft views provide authorized, read-only inspection. Slice 013 adds label editing, rooms and presence below; grouped editor autosaves, rich bodies, existing-Draft insertion, Demo playback and Publications remain unimplemented. Tiptap waits for its actual body binding; discovery reports the slice 012 capture capability.

## Bounded browser runtime

[Slice 012](../plans/012-browser-capture-runtime.md) separates the background controller's immediate local recording gate from serialized server work. An isolated collector is injected after native `activeTab` authorization; sender extension/tab/window/frame/document/nonce checks and pre/post screenshot identity checks reject ambiguous pixels. Navigation interrupts capture. Restart remains paused without restoring numeric tab authority. The broker retains credentials and fixed exact-origin routes; content scripts receive neither secrets nor an arbitrary fetch proxy.

Protected `storage.local` holds at most one immutable unconfirmed PNG (6 MiB decoded; 9 MiB complete recovery record), its operation and frozen scope. Persistence precedes submission, exact status precedes replay, and confirmation removes local pixels. Unknown Finish retains the immutable reviewed proposal; confirmed absence plus definite validation/conflict rejection permits an explicit corrected proposal. New typed Draft Finish reuses the atomic server boundary above. Existing-Draft insertion, rich editor bindings and Publication remain deferred; slice 013 supplies label rooms below.

The Bearer-only action thumbnail route reads a bounded private WebP under fresh original actor/instance/origin, Project, Capture Session and action authorization. No cookie fallback, public file mount or arbitrary media proxy is added. Actual native popup, configured Pause/Resume shortcut and side-panel opening are verified; discovery reports the bounded capture capability.

## Authenticated label collaboration

[Slice 013](../plans/013-authenticated-draft-collaboration.md) uses pinned Hocuspocus 4.7.0/Yjs on Bun's existing server. Exact-origin portal-cookie upgrades bind one content/generation room; extension sessions cannot connect. A reserved PostgreSQL advisory-lock backend permits one room owner. Loss closes gates, and final transactional owner/session checks roll back queued edits. Fresh canonical validation permits only labels; unsupported structure, pending Yjs dependencies and foreign media reject.

The published async beforeSync hook awaits PostgreSQL bytes/projection/metadata/audit/history/reference commit before room apply/ACK. Room messages serialize through application; revision/generation fences reject stale writers. No delayed Hocuspocus writer replaces database state. Every private outgoing frame sends while recipient permission locks remain held. Awareness is bounded and server-stamped, with one client identity per connection. Connections, rooms, incoming/outgoing queues and Bun native backpressure are bounded.

Portal fields bind narrow Y.Text edits and one actor Undo manager; saved status requires connection, fresh sync and no unconfirmed changes. Invalid merged text stays correctable in-page. Rich bodies, grouped autosave receipts, structural edits and whole-Draft Restore/Publish are subsequent boundaries, not shipped by this transport slice.
