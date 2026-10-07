# Project overview

Purpose: replace the navigation-only Project home with four linked totals
(Documents, Demos, Media Assets, active sharing Links), six recent active Documents/
Demos, existing resources and a clear Capture workflow/blank Document entry.
Admin, Owner and Member can read/edit/create under existing Project authority.
No migration, new privilege, capture state write or distribution mutation.

Fixed cookie GET /api/projects/:id/overview, no caller query/body. Existing locked
projectAccess plus current-session/abort gates. One statement snapshot scopes active
Content, media and active nonrevoked/unexpired Links to the authorized Project/
Organization; content-deleted Links excluded. Minimal copied DTO projectId,
totals:{documents,demos,mediaAssets,activeLinks},recent:existing RecentContent rows
(id/projectId/kind/title/updatedAt/hasPublication/stepCount or screenCount). Existing
recent validator reused with coherent totals/length/kind checks. Publication
existence is labeled Has Publication, not a claim that current Draft is published.

UI separate ProjectOverview component mounted only after ProjectScreen authority.
Mask prior Project/role/actor results before effects; bounded20s read, late-response
retirement, truthful loading/no false zeros, Retry and generic denial. Linked totals
open existing collections, recent rows private editors, resources retain settings/
members/links/media/analytics. New blank Document reuses ContentCreate with identical
actor+Project+kind recovery key and normal created-editor route, never a parallel
mutation. Keep pending/unknown dialog through refresh; retire old actor/context.
Capture workflow uses existing shared Dialog explaining the required extension
origin/sign-in/Organization/Project and Document/Demo Start steps; no fabricated
portal extension-launch API, automatic capture or destination change.

Read governing product/authoring/distribution/architecture and UI docs. Inspect all
matching Doop Project overview populated/empty/loading/failure/denied desktop/narrow
frames before corresponding UI. Reuse shared primitives and semantic tokens, original
brand and theme-swappable illustrations. Correct obsolete existing creation/library
copy within this feature. No new dependency or primitive.

Meaningful failing-first DTO/server boundary tests; required bun run check. Real
browser actual mounted component at1280x800/390x844: populated/empty/loading/error/
denied/retired contexts, navigation/search if applicable, actual existing creation
form validation/cancel and Capture dialog keyboard/focus. Synthetic transport refuses
writes; database authorization/real creation/native extension are distinct. Local
schema is missing contents.deleted_at (recorded106 EXPLAIN42703). Do not retry denied
migration/database mutation or weaken filters; actual SQL acceptance remains limited.
Small focused local server and UI commits; push remains restricted.


## Implementation and verification

Read checkpoint `b4b9305`: exact copied Project overview DTO, existing Project
locks and final session/abort gates. One statement scopes active content/media and
both Link kinds; exact Publication/content/Project joins and a single materialized
database-clock value exclude revoked/expired/deleted targets. Coherent receipts
require min(6,total Content) recents, valid kind totals and no active Links without
active Content. Existing canonical Step/Screen counts and Has Publication boolean
are reused, with UTC millisecond ordering/normalization. No SQL mutation/migration.
Meaningful failing-first contracts and review followups passed; root combined106/
107 checks:14tests/142assertions in /tmp/ossie-project107-root-focused.log.

UI mounts after existing ProjectScreen authority. App now keys ProjectScreen by
actor+Project, retiring old actor parent context. Overview masks/retires Project/
Organization/role/actor results before effects. Linked cards and recent private
content use existing routes; resource navigation remains. New blank Document uses
the original actor/Project/kind operation storage key and ContentCreate recovery.
Pending/unknown navigation and unload guards remain; role refresh preserves the
same creation attempt, actor/Project changes retire old callbacks. Actual creation
writes and recovery remain separately unverified by this read-only fixture.

All ten matching Doop Project overview populated/empty/loading/failure/denied
1280x800/390x844 frames were actually inspected, along with shared Dialog atlas.
Browser composition reuses existing controls/tokens. Six recent rows and explicit
linked-card/resources controls are denser than static three-row references; full
App shell, all themes/zoom/touch are not accepted by component screenshots.

The first owned fixture43311/browser ossie-project107 exposed a missing component
stylesheet dependency and a real invalid-title focus issue (error appeared while
focus stayed on submit). It was closed normally before the next build. Reused
ContentCreate now imports its existing form stylesheet and focuses its first invalid
owned input after local or known field errors, guarded by lifecycle/epoch/connected/
enabled checks. ProjectOverview explicitly imports existing collection-heading CSS.
Intermediate fixture43312/browser ossie-project107-final also closed normally.

Final actual component fixture107-complete on43313 imports production components
with browser-only finite synthetic GET responses, refuses all writes and unknown
APIs, and records navigation intent without mounting editors. Observed8Documents/
3Demos/18Media/2activeLinks, six recents, private Document navigation via keyboard
Enter and linked Documents intent. Narrow document/viewport both390px. Actual blank
submit focuses content-title, aria-invalidtrue/error description, form18px/field8px
gaps, and zero POST requests. Cancel works. True empty gives four zeros/no recents/
first-guide illustration. Loading gives blank counts and keeps creation/Capture
entry; Capture dialog persisted through read settlement and Escape returned focus
to Capture workflow. Its copy names current instance/Project and explicit extension
sign-in/destination selection; no automatic extension activation is implemented.
Error Retry performs a second GET and shows no totals/rows while failure persists.
Same-Project role change during delayed response immediately cleared counts/rows,
then Member-only labels replaced them. Project switch likewise cleared old data
and displayed the new Project context immediately. This is response retirement,
not database authorization proof.

Final narrow populated axe:30passes/zero violations/incomplete; Capture Dialog:
30passes/zero violations/two incomplete categories (aria-hidden-focus and contrast),
which are not a full manual accessibility acceptance. Retained screenshots under
/tmp/ossie-project107-complete-{wide,narrow,empty,invalid,capture}.png and audit JSON
with the same prefix. Required final bun run check exits0 in
/tmp/ossie-project107-complete-workspace.log (typechecks/builds, not full tests).
Actual configured PostgreSQL execution remains limited by recorded106 missing
contents.deleted_at; no migration/filter workaround or database retry occurred.
No actual creation/recovery/native extension, full ProjectScreen or release/push
acceptance is claimed.

The final delayed Project switch settled with six Studio-only recent titles and
no retained Website Redesign rows, with zero refused write attempts. All three
owned browser sessions and finite static listeners were closed normally; no SQL
resources were started for this slice.

Actual PostgreSQL/HTTP follow-on in [plan113](113-overview-recents-database-acceptance.md)
now verifies empty/mixed active totals, canonical counts/publication truth, six-row
ordering, retained media, eligible Link counts and lifecycle/member/session/tenant
denials. Local `a73bd98`, root combined10/231 and required workspace checks pass.
Owned schemas/media are removed; main071. The historical missing-column/SQL gate
above is superseded. Full ProjectScreen creation/recovery, installed extension,
lock-wait authority races and wider design/release acceptance remain separate.
