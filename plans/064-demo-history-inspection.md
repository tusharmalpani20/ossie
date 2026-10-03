# Slice064: private Demo saved-history inspection

Status: implemented locally; browser acceptance in progress.

## Purpose and boundaries

Organization Admins, Project Owners and Project Members inspect one Demo's persisted changes through searchable, paginated saved events, an actor picker and immutable before/after details. Reuse existing History/Audit snapshots and current Project permission checks. No whole-Demo Restore, historical player, Publication, public access, analytics, mutation, schema migration or dependency is introduced here. These remain required later parts of the complete application goal.

Read governing product/permission, authoring, distribution and architecture contracts plus the Document history analogy. Retention, actor attribution and Member inspection are already accepted; no new consequential policy decision is needed. Unsaved browser work is absent from durable history. History navigation uses the existing editor leave guard; unlike in-place private Preview, leaving the editor ends its browser-memory Undo session and must say so.

## Actual Doop inspection

Root inspected all twelve current Demo history renders: populated4YR40UYOXa/pjh4ItqHoQ, selected reorderW-XY1ylWNW/ql9CZnaE85, true emptyqgyhMGZ28x/C9jRh8Q2Dy, no matches1APiye09io/reHbG9Sxzu, loadingCprbbVbvrS/cPL7dTcvBs and failed read4OipmQKnYT/GnXKJGQoF4. Desktop uses list/detail columns; narrow opens separate readable detail with Back. Keep original octopus, shared themed controls and separate SVG empty art. Current frames show read-only detail without Restore/replay. Supporting denied-state references use the existing generic Project-private clearing rule. Static zero-history references describe a valid empty state, although ordinary content creation already creates an event.

## Implementation

- Extend the existing authorized history route by the actual content kind, preserving Document response contracts and the internal Document Restore source reader. Demo-specific shared types, filter/operation mappings and positive readable summaries must agree with full-history SQL search. Include native Chapter/Screen/Guide labels/bodies/point/appearance, lifecycle/inverses, ordering and destinations without rewriting stored audits.
- List/actors/detail remain GET-only, no-store, current-session and Project/Organization-authorized. Exact immediate predecessor must retain linkage/kind/schema validation; malformed predecessor fails rather than skipping to an older state. Return decoded canonical Demo snapshots only, never encoded Yjs bytes. Detail IDs cannot cross contents/Projects. Reuse current index and pagination bounds.
- Reuse existing history collection controls/styles and actor collection where practical without inheriting Document Restore state. Preserve query/type/actor/page/selected-event in URL and browser Back. Ignore superseded reads; distinguish unknown loading totals, true empty, no matches, read failure/Retry and detail failure. Periodic/focus authority refresh clears events, actors, snapshots and private context on denial.
- Diff by durable Chapter/Screen/Guide identity. Explain title/summary/order/membership, Screen labels/asset identity/dimensions, full Guide text/accessibility/point/destination/appearance and derived start/Next/Chapter resolution consequences. Added/removed units retain full meaningful child values. Canonical-equal native events remain inspectable with truthful no-visible-differences copy. This slice identifies recorded media in text without fetching or substituting images.
- Add saved-Draft and guarded editor History entry; narrow details are stacked, keyboard reachable and focus-managed. Reuse packages/ui; no new general-purpose primitive.

## Verification and acceptance

Test-first meaningful shared summary/filter and independently known diff cases. Real HTTP/PostgreSQL checks cover Member/Admin/Owner access, session/extension/foreign/deleted boundaries, expiry after lock wait, full search/filter/actor combinations, tie ordering/page clamp, exact predecessor linkage/corrupt bytes, old retained kinds/generations and unchanged Draft/history/audit/receipts/media on reads. Preserve Document history/Restore regression coverage.

Root owns DB/service lease and browser execution. Run focused tests and required bun run check; compare real desktop1280×800/narrow390×844 to inspected Doop. Verify URL Back, keyboard virtualized list with multiple pages, detail focus, saved-current versus old detail, loading/failure/Retry, access clearing, actor picker and editor leave guards. Scope axe and record native zoom/theme limitations honestly. Independently pin full synthetic retained state before read-only QA and compare after. Use small local commits; external pushes await the pending direct authorization requested after automatic review rejection.

## Verification checkpoint

Four focused local implementation commits: 016d56a shared readable events, c3b0003 authorized server reads, 27369fd identity-based snapshot comparison, and 138d45f portal history integration. Real HTTP Demo/Document history and Document Restore regression checks passed 57 tests/658 assertions; pure shared/comparison checks passed 49 tests/250 assertions. Required `bun run check` passed after the final keyed UI identity change (`/tmp/ossie-demo-history-final-check-064.log`). Independent UI source review reported no concrete authority, stale-response or navigation-guard findings.

Root exercised the real synthetic Member UI: 254 events over 11 pages; search found the original captured creation beyond the first page; actor picker correctly showed 47 Author and 207 Member events; combining creation search with the other actor produced the filtered-empty state. Inspected latest Guide insertion Undo, initial creation, and revision245 external-URL destination details, including complete authored/resolved target text without navigation or media loading. Keyboard End reached the final creation difference while rendering only five rows; narrow390px document width remained390px. Desktop list/detail columns and narrow separate detail/Back match the inspected Doop anatomy. Private captures: `/tmp/ossie-demo-history-desktop-064.png`, `/tmp/ossie-demo-history-detail-narrow-064.png`.

A reviewed browser-only GET delivery gate exercised initial unknown-count loading, last-confirmed results during changed-filter loading, transport failure/Retry, and late response after leaving history; the late response did not reopen the discarded view. One-shot synthetic403 results were followed by successful real authority reads and therefore do not prove sustained permission removal. Removing cookies only from the isolated Member browser and triggering focus produced real401 responses and cleared private history to authentication. Real membership removal and expiry boundaries also have HTTP coverage.

Narrow detail axe reported zero violations, 43 passes and one incomplete contrast rule on partially clipped virtualized rows; this is not a claim of complete accessibility acceptance. Native zoom, all six themes, long-body detail, desktop detail audit, pagination keyboard/URL Back, and live editor leave guards still need browser checks. No whole-Demo Restore or historical player is shipped by this slice.

Before/after read-only repeatable-read proof passed strict equality for the pinned synthetic generation1/revision254: all254 History/Audit records, native encoded/canonical current and retained states including hidden records,38 receipt/watermark families,50 asset metadata rows,510 media claims, and both fully decoded/hash-checked originals. Private baseline/final: `/tmp/ossie-demo-history-baseline-064.json`, `/tmp/ossie-demo-history-final-064.json`. No fixture mutation was performed.
