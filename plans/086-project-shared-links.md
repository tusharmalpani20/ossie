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
