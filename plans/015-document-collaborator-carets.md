# Document collaborator carets

Status: planned, 2026-10-02. Builds on verified rich bodies (014).

## Purpose and scope

Authorized Document editors see another editor's named caret and selection in the same nested body, while text changes retain existing actor Undo and durable save behavior. The accepted initial collaboration scope includes live cursors. Field presence already ships; this slice completes the rich-body path without introducing unsafe structural moves. Demo stage pointers remain part of later Demo editing.

Ordering preparation inspected the actual ordering/saved/failure frames and reproduced a native Y.Array problem: concurrent scalar-ID moves duplicate membership, and native Undo can duplicate even after serialized peer moves. General ordering needs semantic placement guards and guarded Undo before it ships; it is not enabled here. No schema migration or product permission decision is made by this slice.

## Ephemeral transport boundary

Reuse exact-origin cookie rooms, single awareness identity per connection, fresh permission checks and bounded awareness frames. Add only a cursor object with anchor/head relative positions. Normalize the exact published nested-body relative-position JSON: known keys only, non-null type identity, optional/null item identity, null/absent tname, assoc -1/0/1; identifiers have uint32 client and nonnegative safe clock. Reject extra attributes, malformed values, arrays and excessive JSON rather than passing untrusted objects into the binding.

Do not persist awareness or emit authoring history/audit for it. Unresolved positions are permitted because local typing can precede its fixed-window save; the published binding resolves only descendants of the currently mounted body and otherwise renders no caret. Positions carry no private prose, HTML, media URL, credential or arbitrary resource access. The server stamps authorized name/id and a deterministic fixed six-digit RGB color, ignoring client user/style claims. Null cursor/awareness clears ephemeral presence. Existing authority loss and recipient-send locks protect these frames too.

## Client binding and UI

Use the already installed published yCursorPlugin from y-tiptap 3.0.9, added alongside the existing official Collaboration extension; no new dependency is necessary. Pass only the current room Awareness after initialized binding. Exclude own identity and states whose focus field names another body. The existing published relative-position converter independently refuses positions outside this fragment.

Build the caret label using textContent and fixed classes, never HTML interpolation. Fixed validated colors may style caret/selection; readable text labels and the existing accessible presence list identify editors without color alone. The caret label is decorative to screen readers to avoid repeated announcements. Preserve body keyboard selection, scroll/wrapping, Undo and narrow dimensions. Hide stale carets when disconnected or generation changes; clear local cursor when the view unmounts/loses focus. Named listeners must be removed, including repeated switches.

Read themes/component atlas/screen/design guidance and screenshot-inspect actual coedit XWrd0eJBqx / AXakZPZbik and generic failure acToprI-fy / VBzrUZgPYU before UI implementation. Record any static-frame caret gap explicitly; do not modify frames unasked.

## Acceptance and verification

Unit tests cover normalized real nested-body positions, exact bounds, null clearing, malformed/oversized/unknown attributes and server-stamped color/name. Native plugin tests prove same-body versus another-body resolution and safe rendering/filtering. Real-provider tests verify stamped selection forwarding, forged identity/style stripping, malformed cursor rejection, no added audit/history/revision for awareness and removal on disconnect; existing single-client impersonation and authority tests remain required.

Run affected tests and bun run check. Two actual synthetic-account Chromium editors verify named caret and range selection, typing/remote merge, switching bodies/blur, disconnect/reconnect, safe label rendering, own Undo and desktop/narrow layout. Axe and inspected screenshots supplement functional behavior. Close out with exact verification/deviations/limits, focused commits and a verified origin/main checkpoint before continuing structural editing.
