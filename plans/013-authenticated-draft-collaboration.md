# Authenticated live Draft labels and durable edits

Status: planned, 2026-10-02. Builds on typed initial Drafts (011) and verified browser capture (012).

## Small useful path

Two authorized portal editors can open the same Document or Demo and edit its title, summary and existing section/Step or Chapter/Screen/guide labels concurrently. Presence identifies authenticated collaborators and their current field. Changes persist before the server acknowledges saving; reload reads committed Yjs state. Ordinary Project Members edit; Organization-only users, public users and extension credentials cannot enter rooms. Existing captured screenshots and guide destinations remain inspectable.

This slice establishes a shared authenticated transport/persistence boundary for both editors. Tiptap body editing, a first Text block in blank Documents, structural ordering/insertion, annotation/redaction, history browsing/whole-Draft Restore, preview/player and Publication are subsequent small slices. Do not enable controls for them or claim the complete editor ships here. Immediate per-network-update persistence is explicit here; grouped autosaves require an actor-bound group/receipt contract in the later editor binding slice and cannot be attributed to Hocuspocus's last context.

## Data model and persistence

Reuse authoritative schema-version-1 keyed Y.Maps and Y.Text labels, ordered Y.Arrays and the existing nested Step.body Y.XmlFragment. Never replace content with separately editable projection JSON. Freeze kind/schema/content identity and generation. Body stays the existing empty paragraph; annotations, cover/icon/tags and broader Demo types remain frozen until deliberately extended with their actual controls. Keep current required title/label limits; incomplete local proposals remain visibly unsaved until corrected.

For each incoming update-bearing sync message, serialize the room through protocol application. Load fresh PostgreSQL bytes under Session → Organization → Project → Content locks, apply the bounded update in a scratch Y.Doc, reject unresolved pending structures/delete sets, strictly materialize the whole result and validate every same-Project asset/reference. Encode within the existing 2 MiB state / 1 MiB canonical limits. Persist bytes, canonical projection, content metadata/revision, actor-attributed Audit Event, retained full-state history and media references atomically, with a final database-clock authority check. Fresh history protects all referenced assets; removing a Draft reference cannot release retained-history protection. Exact duplicate updates or unchanged canonical state must not duplicate meaningful audit/history; metadata-only CRDT updates remain durable without pretending a content edit occurred.

Only allow Hocuspocus room application/ack after the transaction commits. Failure closes the affected connection with a bounded safe reason and leaves the room unchanged; the client's in-memory proposal remains available for explicit reconnect/retry. Generation and revision fence stale in-memory writes. No independent Hocuspocus debounce writer may replace PostgreSQL state. Future Restore increments generation, closes old rooms and records a new audit/history state. Future Publish snapshots the latest committed, validated state under the same locks, never an unacknowledged in-memory room.

## Authenticated room and runtime boundary

Pin @hocuspocus/server and provider to inspected 4.7.0. Use its supported Bun integration on the existing Bun.serve process, with a narrowly routed WebSocket endpoint and no separate Node service. Choose the Bun adapter only if needed; do not install unused infrastructure. Exact canonical portal Origin is mandatory before upgrade; credentials never enter URLs. Authenticate the existing opaque portal cookie with the shared session helper, then bind one connection to an exact content/generation room. Hocuspocus onAuthenticate must authorize before loading or returning content. Never create missing rooms/content from arbitrary names. Bound pre-authentication buffers, messages, room/connection resources and outbound queues.

Recheck live session/Project/generation before incoming messages, room loads and every outbound frame, including idle recipients of another actor's edit. Close denied connections and clear their presence; a periodic bounded sweep handles idle expiry. Awareness is ephemeral, tightly bounded and stamped with server-authorized user identity; reject arbitrary names, hidden data, unknown clients and unbounded strings. No presence database/history or new analytics collection.

Enforce one collaboration owner per deployment with a reserved PostgreSQL advisory-lock connection. A second process serves its ordinary HTTP routes but refuses collaboration while another owns it. Pin the lease connection identity; loss disables collaboration and closes its rooms. Never advertise multi-worker collaboration based only on a shared database. Fresh revision/generation fences additionally protect commits. Multi-worker committed-state fan-out is later operational work.

## Client and UI

Use the Hocuspocus provider with Yjs shared structures and existing packages/ui fields, buttons and dialogs. Keep remote updates separate from the local actor origin. Apply text edits as narrow Y.Text operations, preserving unrelated concurrent content. Expose connecting, synced, saving, disconnected/unsaved, Retry and access-removed states. Saved means server acknowledgement after commit. Do not substitute a periodic HTTP overwrite. Preserve local proposals during transient network failure, and guard navigation with unresolved edits. Account/content/generation changes dispose the old room and clear private data.

Actor-scoped Undo/Redo starts with 100 grouped in-memory actions; exclude provider/remote/bootstrap origins and stop grouping on field/discrete-action boundaries. Verify bounds and retained-memory cleanup, without truncating another actor's edits. Tiptap later binds directly to existing Step XmlFragments, disables its independent UndoRedo and shares this actor-scoped manager; its exact rich-text grammar must be added to shared validation before installation/use.

Reuse current portal shell while introducing truthful inline label fields, authenticated presence and saving state. Desktop/narrow editing references must be inspected before UI implementation; populated, empty, disconnected, permission, validation and recovery views need accessible labels and focus. Retain read-only screenshot/guide inspection for this slice. No disabled pretend Publish or AI controls.

## Verification and acceptance

Test real Bun WebSocket + Hocuspocus providers and isolated PostgreSQL. Cover unauthenticated/cross-origin/foreign-tenant/wrong-room/extension denial before load; two-actor concurrent edits and own-only Undo; reload durability; exact replay without duplicate audit/history; invalid/full-state/pending-dependency/oversized updates; transaction/audit failure before apply/ack; session expiry during locks; revoked idle recipients; missing/purged/generation-changed content; protected media references; advisory lease contention/loss and bounded queues. Pin a regression proving the published asynchronous beforeSync hook blocks apply/ack until released. The 4.7.0 source awaits this hook despite stale documentation describing it as synchronous.

Run affected shared/server/client checks and bun run check. Exercise two synthetic accounts in real browsers, title/summary/existing-label co-editing, presence, loss/reconnect and reload, permission removal, keyboard/narrow/desktop layouts and axe. Record actual inspected Doop IDs, deviations and remaining work before a coherent origin/main checkpoint.

Primary integration references: [Bun support](https://tiptap.dev/docs/hocuspocus/server/examples), [hooks](https://tiptap.dev/docs/hocuspocus/server/hooks), [published 4.7.0 artifact](https://registry.npmjs.org/@hocuspocus/server/-/server-4.7.0.tgz), [Tiptap XmlFragment binding](https://tiptap.dev/docs/editor/extensions/functionality/collaboration), [Yjs Undo](https://docs.yjs.dev/api/undo-manager).

## Actual design inspection

The UI reviewer read the governing theme/control/screen/reference documents and screenshot-inspected populated Document HGF9FFFsKF / 7U4aSl2lFF, blank 5uM2q_lH5L / bm8FgbAFrB, save failure acToprI-fy / VBzrUZgPYU and coediting/actor Undo XWrd0eJBqx / AXakZPZbik. Demo disconnected VxKHhgcynD / uUuVcDK2MF was inspected only as shared reconnect composition; no Document-specific disconnected pair is indexed. This slice composes the existing outline/protected image shell with supported label fields and actual presence; body/structural controls stay absent. Rich Document canvas is a later deliberate schema/binding addition.
