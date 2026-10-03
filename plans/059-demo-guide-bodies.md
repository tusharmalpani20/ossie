# Guide body editing

Status: implementation plan after verified destination checkpoint `6d1b5e3`; not shipped. The full application goal continues.

Project editors can add and edit an optional plain multiline body on an existing visible Guide. Reuse the shared Textarea and native actor100 autosave/Undo rather than add a command per keystroke. Preserve labels, point, destination, ordering and originals. New Guide creation, rich Guide formatting, appearance/rectangles, Preview/playback and publishing remain subsequent work.

## Storage and collaboration

Canonical `DemoGuide.body` becomes a bounded string; empty remains exactly `""` so existing immutable Screen/Chapter snapshots and digests remain compatible. New captures create an empty retained Y.Text. Historical states continue accepting only the legacy scalar empty string or a valid plain Y.Text; nonempty scalar bodies, formatting, embeds, nulls and malformed Unicode reject. Reuse the existing body character ceiling and global Draft byte limits.

Upgrade legacy empty body storage only when loading a new room, inside the existing authenticated content transaction and exclusive room-loading/owner boundary. Convert all retained Guide empty scalars, including hidden Guides, to empty Y.Text once. Assert identical canonical projection; update only current encoded Draft state. Do not alter revision, Audit/History, media claims, prior receipts, watermarks or immutable historical bytes for this storage-only upgrade. Never upgrade independently against an already loaded room. Final session and lease checks roll back a failed upgrade. Exact receipts recover unchanged.

Raw/native writes can edit active body characters but cannot adopt, replace or remove their containers. Hidden payload and ownership remain frozen. Screen/Chapter foreign-effect detection includes body container and surviving text Item runs, including canonical-equal peer rewrites; later body edits must block older full-unit inverses. Destination Undo remains independent and preserves peer bodies. Own native Undo to empty keeps the container and original canonical digest compatibility.

## Client and UI

Add a typed Guide body path to existing native field editing, limits, focus/presence and actor history. Body is optional, supports multiline text and safe Unicode character diffs. Show a loading body field until the trusted room state provides its text container; no initializer races or implementation-specific setup action. Once ready, existing offline autosave retains local text and truthful recovery. Retain invalid proposals and inline errors; navigation guards, structural overlaps and access/generation clearing use existing workbench rules. Saved and retained views render escaped multiline content, with no HTML/script interpretation or external fetch.

Root personally inspected actual selected Guide desktop `w-6mmqzx3Q` and narrow `RCUXPbjq_w`: their Instruction textarea supplies the content anatomy. Create current-scope populated, empty, invalid and offline desktop/narrow references and inspect every render before acceptance. Keep existing title/accessibility controls and position/destination sections; desktop inspector may scroll and narrow remains stacked. Use semantic tokens and existing shared primitives.

## Verification and ownership

Meaningful tests cover old/new canonical compatibility, plain text bounds/Unicode/format rejection, idempotent container upgrade, native container/hidden guards, convergence and actor Undo retaining peer characters. Real server tests prove no revision/audit/history/media changes during upgrade; failed final session/lease leaves bytes unchanged; native body autosave persists atomic truthful body Audit/History. Old Screen/Chapter sources remain usable after preparation, then become unavailable after real foreign body edits/round trips. Destination Undo preserves peer body edits.

Run focused checks and required `bun run check`. Actual two-account desktop/narrow browser verifies empty/body typing, multiline/Unicode/keyboard, native Undo/Redo preserving peer body text, mixed destination history, validation, real offline recovery and private access clearing. Read-only proof pins baseline117, prior receipts/history/native identities/media; permit only known body adoption/character ownership and independently expected body edits, with synthetic text restored.

Root owns plan, UI integration, browser acceptance, docs and Git. Backend owns shared schema/editor paths, trusted room-load preparation, server boundaries/causality/audit and tests. Client review owns native history boundary/tests only, without hook/UI edits. Frames owner creates bounded current-scope references. Exclusive DB/service lease752063402 is available; backend must explicitly acquire it before DB tests and return it before root browser QA. Commit small focused changes and push only the coherent verified checkpoint.
