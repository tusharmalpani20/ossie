# Project Shared Links collection — slice086

Status: implementation plan; no collection API or UI is shipped by this document. Slice085's code/browser checks pass, but its stopped synthetic fixture awaits explicit cleanup authorization. This slice can proceed independently. All checkpoints are local; deployment and push remain unverified.

## Smallest useful path

Expose one Project-scoped collection of existing Document and Demo Links. Admins/Owners manage through the existing Share operations; Project Members read details, copy/open public addresses and inspect analytics. Other actors receive a generic unavailable state. Collection metadata never grants write authority or verifies Publication media.

Governing contracts: product/product-spec role and identity rules, authoring-spec deletion rules, distribution-spec/flows, architecture, collection-navigation, themes/component-atlas and screen/design references. Reuse existing active-Content private authority: deleted Content is excluded until restored, without a new Trash grant or status. Restoration preserves each Link's original expiry and independent revocation. No new migration, audience, repointing, visitor collection, write protocol or Audit operation.

Root inspected corrected populated/page-two desktop/narrow frames `edK6-33soR`, `eIsCNyNvHW`, `xYHBotvSHL`, `4ORoHV0cxe`. An independent agent inspected all fourteen collection variants, including no-match `5hXXdxv3QC`/`J1gQ8AMYnh`, loading `0or4ArK3D9`/`JUKVq6W84y`, failure `r3TcLgifEO`/`j4MJDlU2O7`, denied `e20BdbwzeF`/`3rfFYcicq3` and empty `swsGbbNszy`/`XuR7z40fbq`. Root separately inspected corrected denied renders. Current Content titles, Publication UTC times and Link creation times remain distinct. These are static targets; runtime keyboard, virtualization and accessibility still require verification.

## Read contract and server

- Dedicated GET `/api/projects/:id/shared-links`, portal session only, fresh session/Organization/Project authorization locks, bounded admission, abort checks and no-store/no-referrer/nosniff responses. Recheck current session and cancellation after the query.
- Exact query: `q`, `kind` (`all/document/demo`), `status` (`all/active/expired/revoked`), `sort` (`newest/oldest`), positive bounded `page`, and `pageSize` (`25/50/100`, default25 in navigation). Literal case-insensitive search covers internal Link name and current Content title across the entire authorized collection; `%` and `_` have no wildcard meaning. New search/filter/sort starts at page one.
- Strict receipt: Project identity, `canManage`, validated configured public base URL, database-clock `asOf`, echoed query, matching `total`, whole-collection `counts` (total/active/expired/revoked), and bounded `items` with the existing strict fixed-kind Link DTO, `contentTitle`, `publishedAt` and all-time `views`. Counts describe all available Project Links before query/type/status filtering; label that scope. Revocation takes precedence over expiry. Views count retained qualifying visits through `asOf`, are estimates, and are separate per Link; no unique-person claim.
- Reuse exact-kind Content/Publication joins and existing creation/current/immediate-previous/revocation Audit validators from Project analytics. Use explicit mixed columns, canonical millisecond creation-time ordering plus durable ID/kind ties, matching JSON/page order, set-based counts and page-only visit aggregation. Count visits without joining progress events; bind kind/Link/Publication/Content/Project exactly. Do not load Publication snapshots, Drafts or media to list rows. Corrupt identity/Audit fails unavailable.

## Client, navigation and shared controls

Implement a bounded, stale-fenced read controller and strict DTO parser. Scope switches and fresh401/403/404 clear private results. Initial loading never implies zero or grants Create; failed reads retain the query with Retry, and offline recovery is explicit. Safe previous results may remain only with an updating label and disabled stale actions. Distinguish true-empty, no-match and out-of-range pages; navigate to the last available page when needed.

Add `view=links` to Project navigation, with namespaced Links query/filter/sort/page/size. Preserve typed Links return context through per-Link analytics; do not reuse generic analytics parameters or arbitrary return URLs. Browser Back restores the collection. Reuse shared Input, Select, Button, EmptyStateIllustration, VirtualList and CollectionPagination; no custom general-purpose control is planned.

Rows show internal name, readable frozen slug, explicitly current Content title, immutable Publication UTC time, Link creator/time, status/absolute expiry and all-time Views. Use compact cards at narrow widths, reachable filter/sort/page-size controls, labeled actions and sufficient target sizes. Window only the current server page with keyboard-accessible stable row identity and positions.

Details enters existing fixed-kind Share with the exact reviewed Link selected after a fresh read; it must not silently select a different Link. Reuse Rename/Revoke/Duplicate/Embed/Export machinery, pending/unknown navigation fences and focus restoration. Create chooses a retained same-Project Publication via the existing picker, verifies that exact immutable copy and fresh management authority, then enters the existing fixed-kind Create form. Cancellation returns to the collection; confirmed operations refresh counts/results without replacing another Link's identity. Provide both Documents and Demos paths in true-empty recovery.

## Verification and acceptance

Use meaningful contract/controller tests for query ambiguity, wrong scope/kind/Link/Publication, count/page/status invariants, stale reads and bounded transport. Actual isolated HTTP checks cover mixed >one-page data, old Publications/current renamed titles, literal queries, filters/sorts/sizes, stable ties, full versus matching counts, exact views without event multiplication, deleted markers/restoration, cross-tenant/read-only/denied/late-session/cancellation and unchanged source/Audit/media.

Run `bun run check` after code changes. Native desktop/narrow checks compare all collection states with Doop, exercise search/Enter/debounce, pager/size/sort/Back, virtualized keyboard, exact details/actions and analytics return, Create/Duplicate recovery, read-only management loss/full read loss, clipboard fallback and offline/Retry. Record actual viewport/accessibility/theme/zoom coverage and omissions. Use an owned synthetic fixture with guarded server/browser identity; obtain explicit cleanup authorization if automatic approval review requires it. Preserve the user's unrelated browser/work.

Commit each coherent contract, server, controller and UI change separately. Acceptance requires verified source conservation and exact owned cleanup, with design deviations and remaining broader application work recorded. This plan does not mark the full application complete.

## Implemented checkpoint, acceptance pending

Local commits `134c3ba`, `a7b60ad`, `32327bd` and `8bfdf8c` implement the shared receipt, bounded controller, typed navigation and actual authorized server read. `3c727f6`, `139d3ea`, `c4923f9` and `6770c89` add the collection presentation, exact fresh Share entry, immutable-copy Create chooser and Project route. Root's final required `bun run check` passes in `/tmp/ossie-shared-links-picker-recovery-check-086.log`; focused shared/controller/navigation/selected-copy tests pass33/381 in `/tmp/ossie-shared-links-root-integration-086.log`. These checks do not prove mounted browser acceptance.

Actual isolated server tests pass8/173 in `/tmp/ossie-project-shared-links-green-corrected-086.log`: mixed retained targets/current titles, literal search, full-versus-filtered counts,25/50/100 pages and canonical millisecond ordering, independent lifetime visits without progress-event multiplication, Member/tenant/deleted gates, current Rename Audit binding, observed lock-wait session expiry and cancellation. Before implementation, the existing saved/publication/Link path succeeded and the new collection route returned404 instead of200. Three setup mistakes in the first broad test run (visit-key grammar, required extension authorization and JSONB restoration) were corrected; no production defect was inferred from them. Direct Content deletion markers, current-title changes, microsecond/Audit timestamps and historical/future visit times are synthetic test setup, not content-lifecycle UI evidence. Exact source/native/history/Publication/Link/operation/Audit/Project/original-byte pins remain unchanged across declared reads.

Review corrected an accepted trailing-slash base producing doubled public-path separators, incomplete query-echo matching, pending-search actions and parent-query masking. A separate static review found that a failed Create target refreshed only the parent collection; the picker now also freshly reloads its own published-target discovery. That recovery still needs a mounted check. Existing pending/unknown Share operation guards and historical Publication binding are retained.

Presentation reuses the Doop hierarchy, purple-led semantic tokens and original brand, with explicit labeled row actions and all-time views required by the distribution contract. Desktop uses fuller rows instead of the reference's compact ellipsis table; narrow cards retain separate current Content/Publication/creation metadata. Shared illustrations and both Documents/Demos empty recovery paths are used. Runtime fit, keyboard, focus, virtualization, zoom, theme and accessibility evidence are pending; this is not an acceptance claim.

All three HTTP test servers are stopped and handles closed. Root independently verified each exact namespace/media remains and its listener does not respond in `/tmp/ossie-shared-links-root-retained-proof-086.json`. Retained resources:

- `ossie_shared_links_086_715b22fc06c040ad9bb9ab1d780c5ad5`, `/tmp/ossie-shared-links-086-fzvk0L` (RED, former port41735).
- `ossie_shared_links_086_4fb62e5fe04b419bac908d2bfbf54aef`, `/tmp/ossie-shared-links-086-cUdlXY` (fixture-error run, former port33265).
- `ossie_shared_links_086_d393e510d7104a7fa67df7f0ab5dce7c`, `/tmp/ossie-shared-links-086-A0o9Yg` (GREEN, former port42671).

Each has a safe `/tmp/<schema>-ownership.json` locator. Deletion has not been attempted: the earlier085 cleanup review requires explicit trusted authorization, and no approval has arrived. The final GREEN schema may be reused for the separately guarded native fixture, with fixed expiry and declared API-only additions; prior test resources must not be silently reseeded or removed. No production migration, deployment, push or full-application completion is claimed.
