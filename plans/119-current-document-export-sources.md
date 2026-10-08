# Current Document export sources — slice119

Status: bounded server/native acceptance verified locally2026-10-08. Full application goal remains active.

Purpose: close the saved-source integration gap after Document cover, icon and
language authoring. Existing export route acceptance passes against current schema
72 (11 tests/213 assertions); its simple Step/GIF fixture does not exercise these
later additions through saved Draft → immutable Publication → reviewed export.

Use one owned isolated schema/private media fixture. Create a Document with a
separate cover original, compound emoji and authored language. Publish through
production HTTP, then commit a real native collaboration update clearing cover,
changing title/icon/language. Prepare PDF, packaged HTML and packaged Markdown
from both exact sources as an authorized Member. Assert independent expected
content, source labels and packaged media; old Publication must retain its cover
and metadata while Draft uses the current saved values. Missing old cover must
fail the complete Publication export without attachment and leave Draft export
working. Restore fixture bytes in finally. No new application/schema/dependency
or UI behavior is planned. Pin complete synthetic application-table rows and
media hashes around preparation; exports must write nothing.

Reuse existing role/tenant/origin/source/theme/limit/cancellation/final-session
coverage, adding only the distinct current metadata/source-selection regression.
Use actual sandboxed Chromium and Poppler inspection for PDF, not mocked output.
Retain generated synthetic outputs outside Git for visual inspection. Existing
Doop chooser/progress/failure references are TXk4udItu7/u3RqlEl_ex,
vC0ZSZ5nsE/XwLsG9PVLY and8MeiQ8AaSi/b3cO-YvQTA; no UI alteration in this slice.
This server/native acceptance cannot prove current full App Share/download,
installed extension, full theme/zoom/touch or deployed platform acceptance.

Run the new focused integration, affected export regressions and bun run check.
Verify fixture schema/media/pools retired and main ledger72/lease0 unchanged.
Use small local commits; earlier rejected remote push remains outside authority.

## Verified result and limits

Local test checkpoint `c1b41c9` adds one opt-in regression; production behavior,
UI, schema and dependencies are unchanged. Run with
`OSSIE_EXPORT_SOURCE_ACCEPTANCE=1 bun --env-file=.env.local test apps/portal/server/document-export-current-sources.test.ts`.
Final actual root run passes1 test/125 assertions (2.97 seconds), log
`/tmp/ossie-export-sources-119-final.log`. Earlier current route suite independently
passes11 tests/213 assertions, log `/tmp/ossie-export-current-119.log`. Required
final `bun run check` exits0, log `/tmp/ossie-export-sources-119-check-final.log`,
with the existing Vite chunk-size warning. The initial non-escalated route run
could not open the sandboxed database socket; the authorized local run succeeds.
Two early new-fixture failures were incorrect test inputs/assertions (a capture
URL with query and checking Markdown language in guide.md rather than README),
corrected without changing application code. No new product defect was found.

Real cookie/member HTTP → exact review → all-format prepare succeeds for both
sources. Publication retains original title, compound icon, hi-IN language and
pink cover; a real admitted native collaboration save changes Draft title/icon,
sets fr language and clears cover at revision2. HTML/Markdown package exactly two
versus one media entries, retaining exact cover bytes only in the Publication.
Native PDFs retain searchable correct icons/titles, tagged catalog language and
independently inspected original image dimensions (cover120×60, Step96×48).
Both PDFs have three pages; root inspects all six final rendered PNGs: correct
cover/title/icon/source labels, separate Contents, readable Step/image/source
and page numbers, no clipping/overlap. This simple source does not prove long
mixed-block pagination or every script/font/theme combination.

Complete before/after hashes across94 owned fixture tables (including the
migration ledger) and four original/thumbnail files are identical around exports
and restored failed-media checks. Temporarily missing historical cover causes
safe422/no attachment in all three formats, while current Draft HTML still
prepares. Finally restoring bytes retains the exact baseline. Removing the
Member's Project membership then denies all three formats404/no attachment.
This is sequential fresh authority denial, not concurrent revocation-during-render.
Current implementation pins authority rows while rendering.

Final owned schema `ossie_export_sources_119_3bd6076e7e3f40c18a7b2e4b0f9f8e89`
and private media `/tmp/ossie-export-sources-media-119-i1qyr3` are removed; test
handle is terminal0. Independent read-only observer proves no119 schemas remain,
main ledger72/latest072 and collaboration leases0:
`/tmp/ossie-export-sources-119-main-final.log`. Synthetic ZIP/PDF/PNG/hash evidence
is retained privately in `/tmp/ossie-export-sources-evidence-119-BTKpi0` outside
Git. Earlier fixture roots are also absent.

No new Share UI or Doop rendering is changed/reviewed in119; prior chooser state
acceptance remains separately recorded in074–076. Current full App Share/explicit
download, complete mixed-feature/theme/zoom/touch and release/platform acceptance
remain required. Crop rectangle policy, Crop editor/player integration and
installed capture acceptance remain separate. No push or deployment is claimed.
