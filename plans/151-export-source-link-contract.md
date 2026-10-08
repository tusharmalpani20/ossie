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

## Implemented and verified locally

`3a38c87` applies the existing source scalar validator to HTML source links;
PDF uses the same HTML. Literal escaped source spelling is retained. `c579acf`
validates Markdown sources separately and serializes their equivalent URL for
CommonMark. Rich-body links retain their existing validation and entity escaping.
No stored source, media, schema, permissions or chooser changes were made.

Focused regression RED was36pass/12fail: accepted padded/path-space omissions,
invalid query/fragment source anchors, and old tests conflating body/source URLs.
Final HTML/Markdown48tests/249assertions pass. The required `bun run check`
session96705 exits0 (`/tmp/ossie-source-export-151-final-check.log`), after fixing
two test-only typed-array comparisons; existing bundle-size advisories remain.
Affected native PDF16tests/85assertions pass, session44466,
`/tmp/ossie-source-export-151-pdf-regression.log`.

Final actual output run32231 exits0; evidence is private at
`/tmp/ossie-source-export151-evidence-9914sP`. Its fixture uses buildCaptureDraft,
createId and native Yjs encode/decode, with two exact accepted source spellings.
Archive HTML and actual CommonMark rendering expose both equivalent destinations
at1280/390/320; native keyboard focus is visible within each viewport. Literal
HTML href spelling, serialized Markdown URLs, exact decoded canonical/input and
original media bytes are conserved. Markdown uses a neutral reader wrapper;
it is not a claim of app-theme parity. Actual PDF has4pages and2Source page URI
annotations with the expected destinations. Root personally inspected all4PDF
page PNGs, HTML1280/320 and Markdown1280/390; figures, text and links fit.

Root inspected actual export chooser TXk4udItu7/u3RqlEl_ex and reader
2OCpXeiz13/1iBO46gPnG Doop desktop/narrow frames. No product UI was changed.
The output fixture is synthetic canonical content, not a saved Publication or
HTTP authorization test. Existing authorization integration coverage remains
separate. No database or external destination was used.

Harness setup corrections included portal-local dependency resolution, waiting
for native smooth-scroll focus visibility, counting standalone PDF captions,
and replacing initial noncanonical IDs with the actual capture bootstrap.
The final generator reported a duplicate-Yjs-import warning from mixed harness
module loading; canonical decode and conservation assertions passed. No product
failure is inferred from that warning. Final named browser closed, owned server
stopped and serving root removed; private evidence remains outside Git.
Unrelated user capture-choice test changes are preserved. Commits are local;
full goal remains active, with caption readability, mixed Crop, installed capture,
complete design/device/theme/accessibility and storage/release acceptance pending.
