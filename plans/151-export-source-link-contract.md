# Export source-link contract

Purpose: correct the same source/body validator mismatch found by slice150 in
Document HTML, Markdown and PDF exports. Read accepted source scalar grammar,
authoring, immutable distribution/export and architecture boundaries. Existing
HTML167 and Markdown117 gate captured sources with rich-body URL rules, omitting
valid literal padded/path-space URLs. PDF renders shared export HTML. Reuse shared
validateDraftSourceUrl for source links without loosening rich-body validation.
No schema, authorization, immutable snapshot, option, privacy or dependency change.

HTML retains escaped literal source href; browser URL parsing supplies its actual
destination. Markdown must serialize an equivalent valid CommonMark destination:
validate original source, then use normal URL parsing/escaping for URL whitespace
without changing the Draft. Verify actual parsed anchor destination, not merely a
substring in Markdown. Preserve entity escaping, body-query URLs, media bytes and
snapshot. Refuse unexpected sources outside existing source grammar. Correct the
old fabricated query-source test to distinguish valid body URLs from invalid
sources; don't turn that fixture into a new product rule.

Focused RED before serializers change, then affected HTML/Markdown/PDF tests and
required bun run check. Inspect actual generated archive HTML at desktop/narrow,
actual CommonMark rendering and generated PDF link destinations. One runtime/
browser/build owner, local synthetic artifacts, no external URL navigation or
secret-bearing files. Compare existing export/reader design references where
browser visible; no product chooser changes or new primitive. Keep files bounded
and small local commits. Record actual output evidence and cleanup precisely.

Retain all broader goal requirements: Demo caption readability, mixed Crop,
installed capture/recovery, complete design/device/accessibility and release
capacity checks remain. No push/deployment or user browser takeover; preserve the
unrelated capture-choice test. Full application goal stays active.
