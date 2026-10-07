# Home overview and extension recents database acceptance

Status: bounded PostgreSQL/HTTP acceptance verified; no new UI or permission rule.

## Purpose

Plans105/106/107 mount extension recents and Organization/Project home. Their
route tests model SQL, and initial EXPLAIN failed because the old local schema
lacked lifecycle columns. Main is now071 under explicit local migration/test
authorization. Verify actual queries and HTTP authority with synthetic isolated
data, preserving main rows. Governing product roles/Project flows are in
docs/product.md and docs/product-spec.md; capture scope, publication/Link rules
and atomic PostgreSQL authorization are in authoring-spec.md, distribution-spec.md,
extension-spec.md and architecture.md. No new model or deferred security decision.

## Bounded path

Reuse the established disposable-schema complete HTTP fixture and exact loopback
ossie_rebuild preflight. Create two Organizations and multiple Projects through
actual APIs, with an inherited Admin, direct Project Member and Organization-only
member. Read fresh empty and populated overviews. Use actual both-kind Content,
media, Publication/active-revoked-expired Links and managed Content/Project deletion
as needed to verify active-only counts and no foreign/private label disclosure.

Exercise bearer-authenticated extension recents with actual authorization/exchange,
not the cookie route alone. Verify six-row bound, canonical kind-specific counts,
publication-existence truth and exact minimal fields; cookie-only/foreign/removed
membership/session denial. Compare expected totals against independently declared
fixture records, not copies of the production SQL. If a microsecond tie is needed,
explicitly change only owned synthetic timestamps and state that qualification.
Read endpoints must leave stored application rows unchanged.

## Implementation and verification

Add the smallest meaningful actual PostgreSQL/API acceptance test; reuse existing
helpers, avoid generic frameworks or mirrored tests. Existing fake-transaction
tests continue to cover late abort/session callbacks that this bounded cohort
cannot prove. Report a reproduced product defect before a focused fix, with a
regression and appropriate checks. No UI change, dependency, migration or design
adaptation is planned, so previously inspected Doop remains separate UI evidence.

Retire all services/providers/pools and delete only owned schema/media fixtures
on every path. Root reruns affected tests and bun run check, independently verifies
cleanup/main ledger and reviews results before small local commits. Do not claim
full App shell, installed extension, native browser permission/restart, all themes/
zoom/touch, concurrent authority races or release readiness from this SQL slice.

## Verified result — 8 October 2026

Local `a73bd98` adds the actual-route cohort, passing1 test/111 assertions; root independently runs
it plus the three existing modeled boundary files, passing10 tests/231 assertions.
Required bun run check and portal typecheck pass. No product defect, production
edit, dependency or migration is needed.

Two Organizations and four declared access roles verify inherited Admin access
without a direct Project row, direct Member access, Organization-only empty scope,
foreign tenant/Project generic denial and post-removal denial. All three actual
queries return correct minimal DTOs, including both published kinds and blank
counts. Seven active target rows produce exactly six; explicitly owned reversed
microsecond timestamps verify wire-millisecond ordering with descending-ID ties.
Declared target totals are4 Documents/3 Demos/2 retained assets/2 active Links;
Admin Organization totals are2 Projects/5 Documents/4 Demos/4 members. Managed
deleted Content/Project and revoked/actually expired Links are excluded. Real
extension authorization/exchange admits Bearer reads and refuses cookie-only
access; explicit owned session expiry denies both portal and extension reads.

Read-only checks preserve exact rows across19 selected application tables,
including native Draft/History/Audit, media, Publications/Links and capture state/
operations. Session last-seen and collaboration lease are outside these pins.
Root independently confirms all owned schemas/media directories absent and main
ledger71 unchanged. Logs: `/tmp/ossie-overview-recents-root-113.log`,
`/tmp/ossie-overview-recents-workspace-113.log` and
`/tmp/ossie-overview-recents-cleanup-113.log`. Agent final evidence is
`/tmp/ossie-overview-recents-settled.log`.

This supersedes the missing actual query/schema acceptance in plans105–107.
Full App-shell creation/recovery, installed extension, native permission/restart,
lock-wait authority races and broader design/accessibility/release gates remain
separate. All checkpoints are local; the complete goal continues.
