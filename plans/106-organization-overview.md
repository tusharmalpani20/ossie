# Organization overview

Close the Organization home gap: member count, authorized active Project/Document/
Demo totals and six recent active Documents/Demos, alongside the existing searchable,
paginated, virtualized Project collection and its New Project flow. No migration,
write, capture destination change or additional permissions. Members see Project/
Content totals and recent labels only for Projects they can read; Admins see all
active Projects in this Organization. Member total is Organization-scoped as the
product overview requires. Deleted Projects/Content never contribute. Retained
Publications/public Links are not modified or opened from recent Draft rows.

Fixed cookie-authenticated GET /api/organizations/:id/overview, no query/body.
Reuse/export existing organizationAccess and projectSelect from projects.ts for
fresh locked Organization/membership authority and identical authorized Project
selection. One authenticated transaction reads total counts and bounded recent
Content ordered by transmitted UTC millisecond precision then descending ID,
checks current session and abort before disclosure. Minimal result:
{organizationId,totals:{projects,documents,demos,members},recent:[{id,projectId,
projectName,kind,title,updatedAt}]}. No people, Draft bytes, media URLs, prose,
publication/link IDs. Shared validateOrganizationOverview(raw,organizationId)
strictly bounds and copies safe fields, IDs/kinds/timestamps/counts/duplicate/order.

UI OrganizationOverview mounts on Organization home; keep Projects tab as existing
full ProjectsLibrary. Reuse that collection in overview (embedded h2), rather than
duplicating search/filter/pagination/creation. Clear totals/recents on failure/scope
change, no zero claim while loading; Retry and generic denied state. Recents open
private editors via normal Project route. Refresh after return/focus and new Project
creation. Shared controls, semantic themes, true-empty illustration. Actual Doop
populated desktop/narrow6yIcr8TuPO/UnJ0eVLQtm inspected; empty/loading/failure/access
variants must be inspected before UI final verification. No new primitive/dependency.

Verify focused failing-first shared and authenticated route/fake-SQL boundaries,
authority denial/late expiry/abort/minimal output/zero counts and member scope.
Then real component browser desktop/narrow states/keyboard and bun run check.
Actual database/native application acceptance is distinct and remains required;
no denied lifecycle/migration/capture acceptance or old fixtures are reused.


## Implementation and verification

Shared/server checkpoint `1ee3920`: exact copied minimal receipt, coherent totals/
recent bounds and canonical UTC timestamps; existing Organization locks and Project
read predicate reused. Focused combined106/105 tests pass13tests/136assertions in
/tmp/ossie-overview106-final-focused.log. Required workspace check exits0 in
/tmp/ossie-overview106-final-workspace.log; it runs typechecks/builds, not every test.
Independent source review found and corrected inconsistent-count receipts and UI
role/actor scope retirement before acceptance.

Mounted Overview is the default Organization home; explicit Projects remains the
full existing Library. Overview reuses that Library with active-only embedded h2
and preserves `tab=home` during search/pages. Header New Project reuses the existing
creation/recovery dialog outside loading/failure branches. Actor+Organization own
creation recovery; role refresh preserves it. Overview reads/rendering and embedded
collection include Organization+role+actor authority, immediately masking previous
counts/labels and rejecting old replies/access-loss callbacks. Focus refresh skips
open dialogs. No new primitive, dependency or SQL mutation.

All ten matching Doop populated/empty/loading/failure/denied desktop/narrow frames
were actually inspected. Root re-compared populated1280x800/390x844 screenshots;
two section-heading/alignment issues were corrected. The existing shared Project
collection has denser search/role/sort/pagination controls than static Doop rows;
this is bounded composition evidence, not pixel identity or full App-shell proof.

First owned static fixture on43309 and browser ossie-overview106 were closed
normally. Actual component browser observed Admin totals2/8/4/12 with six recents,
private editor navigation intent, same-Organization Admin→Member immediately blank
counts/zero old recents during delayed reads, then Studio-only four recent entries.
Loading had no zero-count claim and retained New Project; existing dialog input/
slug/cancel worked without submission. Error Retry retained truthful failure and
recovery controls; denied component hid names/counts/rows. First populated narrow
axe scan:44passes, zero violations/incomplete. Fixture intercepts only synthetic
GET reads and refuses all writes; no real account, database authorization, native
application or Project creation acceptance is claimed.

Actual PostgreSQL read-only EXPLAIN (without ANALYZE) connected, then failed with
SQLSTATE42703: column c.deleted_at does not exist. The configured local schema is
missing the lifecycle column required by both105and106. Retained result:
/tmp/ossie-overview106-explain-result.json. No application SQL writes, migrations,
weakened deleted-content filter or replacement database were performed. Previously
recorded migration restrictions remain; database acceptance is unfinished.


Final CSS checkpoint re-built in fresh fixture106-final, with original icon copied
only from repository public assets. Final1280x800/390x844 screenshots retained at
/tmp/ossie-overview106-final-{wide,narrow}.png. Section headings observed20px/800,
recent Button grid stretch/left text. Narrow document/viewport both390px. Ordinary
Project search returned filtered empty while totals stayed2/8/4/12 and URL retained
`tab=home`; keyboard Enter on a recent row recorded private-content navigation.
Final narrow filtered-empty axe:41passes, zero violations/incomplete, saved in
/tmp/ossie-overview106-final-a11y.json. Ordinary actor change during a delayed read
immediately showed busy/blank counts/zero old recent rows. This bounded fixture
uses identical synthetic receipts across actors and does not prove server actor
permissions. Final required bun run check exits0 in
/tmp/ossie-overview106-polish-workspace.log. Fresh listener43310 and named browser
ossie-overview106-final closed normally; no live fixture or SQL resource remains.

Project overview activity/create-capture, richer capture review, existing-content
capture, Demo crop/cards and metadata remain in the feature audit. No push or full
release acceptance is claimed.

Actual PostgreSQL/HTTP follow-on in [plan113](113-overview-recents-database-acceptance.md)
now passes inherited Admin/direct Member/Organization-only/foreign/deleted scopes
and exact active totals/minimal recent labels. Local `a73bd98`, root combined10/231
and required workspace checks pass; owned schema/media are removed, main071.
This supersedes the historical missing-column/SQL acceptance restriction above.
Full App-shell creation/recovery and broader design/release checks remain separate.
