# Document collaborator carets

Status: implemented and verified, 2026-10-02. Builds on verified rich bodies (014).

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

## Verification and closeout

The actual y-tiptap 3.0.9 cursor plugin is reused without new dependencies. Server normalization permits bounded nested relative-position pointers, stamps identity and a fixed hex color, and strips untrusted user/style claims. Ephemeral frames create no authoring revision/audit/history. The native converter independently excludes other fragments and unknown future positions. Safe text-node labels and theme foreground/surface are used; selected text uses semantic foreground so links retain sufficient contrast over the tint. Name chips clamp within body edges with cleaned animation-frame/resize handlers.

Regression checks caught two lifecycle defects and verified their fixes. y-protocols reports known clients returning after null awareness as updated, while Hocuspocus connection tracking remembers only added clients; validated gate ownership now clears returning presence on disconnect, including already queued hooks, without clearing a newly claimed live client's state. Delayed old view teardown is scoped by body ID and a local per-view WeakMap ownership token, so switching or returning to the same body cannot clear a newer cursor. No ownership token enters awareness or durable state.

Final affected server tests pass: 15 / 177 assertions. Native caret plus body binding tests pass: 8 / 66 assertions. Final bun run check and diff checks pass. Logs are /tmp/ossie-tests-015.log, /tmp/ossie-caret-client-015.log and /tmp/ossie-check-015.log. The preceding full server checkpoint is 014's 143 / 2,636; this slice reruns every transport regression and the new presence cases.

Actual two-account Chromium152 at desktop1440×1000 and narrow390×844 verifies named carets/ranges in the same body, typing convergence, actor Undo preserving peer characters, body-switch removal/sibling exclusion, real server interruption hiding both views' stale carets, and restarted-room recovery. An HTML-shaped synthetic name renders literally with no child/image element; native model text excludes decoration labels. Actual Project membership removal returns200, clears the removed editor's private body/Project context and removes its peer caret. Fixture membership and original name were restored.

The first narrow axe audit caught insufficient contrast on linked text under a gold selection tint. Semantic foreground fixes it. Final desktop/narrow audits report zero violations and zero incomplete checks. Narrow viewport and scroll width are390. Screenshots were inspected at /tmp/ossie-carets-desktop-015.png and /tmp/ossie-carets-narrow-015.png; audit artifacts remain /tmp/ossie-carets-*-axe-015.json. Awareness is asynchronous; checks wait for rendered decorations rather than immediate post-keypress snapshots.

Fresh actual Doop screenshots: coedit XWrd0eJBqx / AXakZPZbik, Document failure VBzrUZgPYU (acToprI-fy also inspected in preceding prep), Demo disconnected uUuVcDK2MF used only for shared recovery layout. Coedit frames show named presence and actor Undo but no inline caret/range anatomy. The small safe caret chip and translucent range are an explicit bounded composition addition. No frames were modified.

Remaining limits: Demo stage pointers, general ordering/structural editing, annotations/redaction, retained history UI/Restore and distribution remain subsequent work. No browser zoom/reduced-motion/six-theme or multi-worker claim is made. Proposals and Undo remain browser memory. Ordering research is retained in /tmp/ossie-ordering-015.ts; scalar-ID array moves and native move Undo must not be enabled without explicit semantic placement/reconciliation guards.
