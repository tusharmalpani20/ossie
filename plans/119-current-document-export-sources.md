# Current Document export sources — slice119

Status: implementation/acceptance in progress. Full application goal remains active.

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
