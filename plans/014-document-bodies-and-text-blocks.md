# Collaborative Document bodies and first Text blocks

Status: planned, 2026-10-02. Builds on verified label rooms (013).

## Small useful path

An authorized editor writes rich explanatory text in an existing captured Step and adds a Text block at an explicit section position, including a blank Document's first block. Both use authenticated shared state, presence, in-page recovery and actor-only 100-group Undo. Saved private inspection renders committed bodies safely. Demo labels retain their behavior; broader structural controls, Tip/Alert/GIF, annotations/redaction, history/Restore and Publication remain subsequent work.

Include paragraphs, headings 2/3, hard breaks, bold/italic, bullet/ordered lists and deliberate http/https links. No raw HTML, remote media nodes, arbitrary attributes, tables or imported documents.

## Shared state and server boundary

Extend schema-version-1 materialization backward compatibly: existing empty paragraph bodies stay valid; Document blocks become Step or Text. Text has a stable ULID, type=text and body Y.XmlFragment, placed in its section's blockOrder. Bind existing XML directly; never replace it with editable JSON/HTML. Match the exact published Tiptap XML grammar/default attributes, with strict nesting/marks and safe links. Reject unsupported elements/attributes, embedded data, NUL/unpaired UTF-16 and excess depth/nodes/text. Bound each body to 100,000 characters, 2,000 nodes and depth 12 within existing aggregate 2 MiB encoded / 1 MiB canonical limits. Paragraphs may be empty; a body contains at least one valid block.

Helpers retrieve body fragments and insert an empty Text at an explicitly supplied section/adjacent-block anchor. Missing/stale anchors reject rather than silently relocating insertion. Own Undo removes/recreates its Text. Preserve unique IDs, exact order and record reachability.

Reuse 013 commit-before-apply/ACK, scratch validation, permission/content locks, generation/revision fences, final session/owner checks and atomic audit/history/media protection. Deliberately allow Document bodies and Text insertion/removal; captured Step identities, relative order, sources/assets/annotations and section identity/order stay frozen. Demo structure stays frozen. Validate assets only for Steps/Screens. Audit summaries count changed bodies and added/removed Text IDs/positions without private prose; history retains full state. Replay and failures keep existing guarantees.

## Grouped saves and binding

Pinned provider 4.7.0 already offers flushDelay:500 fixed-window batching and public flushPendingUpdates for discrete/focus/navigation boundaries. Each merged message carries this connection's local proposals, commits under its actor and receives one saved ACK after commit. Buffered changes remain unsaved; continuous typing uses bounded 500ms batches, not an inactivity-only debounce. Reconnect can group accumulated proposals in its handshake with fresh validation. Never attribute mixed actors through a last-context delayed server writer; no mutable audit/history group row is needed.

Official registry reports Tiptap 3.31.4 and y-tiptap 3.0.9. Pin only packages actually used: core, React, pm, Collaboration and minimal node/mark packages (or deliberately configured StarterKit). Preserve Yjs13.6.33/Hocuspocus4.7.0. Review exact published binding/Undo source before installation/use.

Mount after authorized room initialization, bind the existing nested fragment, and disable independent UndoRedo. Share root ActorDraftUndo through a reviewed non-owning adapter: rich local origin tracked, provider/bootstrap excluded, switching/unmount cannot destroy shared label/body history, final room disposal releases it. Verify lifecycle against actual published code and tests. Formatting/focus/discrete actions stop grouping.

## UI, verification and closeout

Read governing themes/control/screen/design docs and screenshot-inspect actual populated/blank/narrow/failure/coedit Doop frames. Reuse packages/ui. Focused Document canvas shows outline, selected block, body and protected screenshot where applicable; new Text gets focus. Narrow canvas/outline stay reachable. Label contenteditable, pressed formatting, keyboard commands and safe link dialog; keep 44px targets and visible focus. Show only implemented actions. Invalid merged bodies remain visibly correctable; authority loss clears private data.

Shared tests cover real binding XML roundtrip, marks/lists/links, empty/mixed blocks, stale anchors, malformed/unsafe/bounded input and own insertion Undo. Service tests cover body/Text saves, media preservation, frozen Step data/order, rollback/replay and actor attribution. Real-provider tests prove quick local edits create one batch/audit/history, pending before flush, independent actors, explicit flush, replay and reconnect. Editor tests cover bootstrap, remote merge, shared Undo across labels/body/switches and paste safety.

Run affected checks and bun run check. Two-account Chromium desktop/390px verifies first Text, captured Step bodies, formatting/link/keyboard, coedit/grouping, switching/Undo, reconnect, access loss and axe. Record exact frames, deviations and limitations before origin/main.

Reference: [Collaboration fragment and Undo](https://tiptap.dev/docs/editor/extensions/functionality/collaboration), official pinned package source. No unresolved product security/privacy decision is settled by this slice.
