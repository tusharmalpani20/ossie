# Whole Document and Demo Delete/Restore — slice087

## Local database authorization — 2026-10-07

The user explicitly authorizes local database creation, schema migrations and
synthetic test records, including future local database tests needed for Ossie.
This supersedes the earlier pending local database authorization recorded below.
Preserve unrelated data and keep connection credentials outside Git. This is
standing authorization for this scope; it does not disable automatic approval
review or authorize remote push or external publication. Verify retained fixture
ownership/existence before rerunning setup, and record actual integration results
separately from permission. No new database test has run at this checkpoint.

## Authorized PostgreSQL schema acceptance — 2026-10-07

Read-only preflight confirmed the previously proposed fixed schema was absent.
The authorized test then reached actual PostgreSQL and reproduced migration067
failure (SQLSTATE42704): migrations049/053 create unnamed multi-column checks,
whose generated names differ from the guessed media-count constraint names.
Migration067 now resolves the single media-count CHECK through catalog column
dependencies, fails on missing/ambiguous matches, and installs named broader
cover bounds. Independent read-only review accepts that scoped replacement.

The failed fixture is retained. Test invocations now allocate unique owned schemas
so subsequent checks cannot overwrite retained evidence. Final actual test run
passes4 tests/110 assertions in
`/tmp/ossie-lifecycle-schema-087-authorized-final.log`: production migration from
056 through current files, unchanged private Document/Demo source/history/Audit
pins, legacy deletion-marker conservation, exact managed lifecycle constraints,
sealed receipt constraints/rollback, and both-kind cover-count upper/lower bounds.
Publication inserts in these checks are rolled back; this is not real Publish or
populated pre-migration Publication conservation evidence. The final schema is
`ossie_lifecycle_test_087_35993aa788014f3483a32ecacc2adef0`; its0600 ownership
locator and owned media root are retained. Test listeners and SQL handles close.

Required `bun run check` exits0 in
`/tmp/ossie-database-migration-067-workspace.log`, with existing bundle advisories.
No main/public-schema migration, public Link, purge, remote push or deployment ran.
This clears schema/constraint acceptance only. Actual lifecycle HTTP/store/room
transitions, authority/races and public recovery/purge acceptance remain required.

## Actual HTTP and collaboration acceptance plan — 2026-10-07

Use a fresh independently named schema through the existing HTTP fixture, current
production migrations and the actual collaboration service/API. Create only
private synthetic blank Document/Demo Drafts and test identities. Verify both-kind
Delete/Restore and exact historical recovery, title/version/UUID conflicts,
outsider denial, deleted ordinary-read denial, recovery collection, atomic Audit/
receipt/Project revision counts and unchanged Draft/history bytes. Exercise loaded
room retirement with real authenticated providers where the owned collaboration
lease is available. Close providers/service/listeners before dropping only the
owned schema through fixture teardown. No public Links, Publish or unrelated
cleanup. This bounded suite does not replace media/public/purge/race/browser or
full release acceptance. Run focused integration and required workspace checks.

## Actual HTTP/socket/rollback checkpoint — 2026-10-07

`content-lifecycle.integration.test.ts` now uses the production API, collaboration
service, real authenticated Hocuspocus providers and current PostgreSQL migrations
in fresh owned schemas. Actual Document and Demo Delete each close a synced loaded
provider with4004; ordinary reads fail while deleted. Restore retains the original
Draft/history/metadata, admits a new provider and increments only lifecycle and
Project fences. Exact GET and identical POST return the original historical
Delete receipt separately from the latest restored review without another write.
The recovery collection returns the deleted item. Audits and sealed receipts have
the expected exact counts/actions. Member/outsider management and deleted reads,
title/version/dependency conflicts and changed actor-UUID intent are refused.

The production store's second owner-check callback is injected to fail after
Content/Audit/receipt/Project writes; actual SQL pins prove the transaction rolls
all of them back. This controlled failure does not prove a real lease-loss race.
Final runtime suite passes4 tests/90 assertions in
`/tmp/ossie-lifecycle-http-087-expanded.log`. Independent read-only review found no
blocking issue. Initial workspace check found a circular test-helper type; an
explicit connection type fixes it without changing runtime behavior.
Final required `bun run check` exits0 in
`/tmp/ossie-lifecycle-http-087-workspace-final.log`, with existing bundle advisories.

Both runs exit0 after closing owned providers/service/listeners and dropping only
their independently named schemas. Independent PostgreSQL catalog query confirms
both schemas absent. No public Link/Publish, user data purge, main-schema migration
or remote push occurs. These are blank private Drafts: populated media, immutable
Publications/public recovery, expiry, purge/stripped receipts and actual queued
edit/Delete or concurrent session/lease races remain required acceptance.

## Populated media acceptance plan — 2026-10-07

Extend the real lifecycle HTTP/socket fixture with an owned temporary media root.
Use real extension authorization, PNG capture and new-content Finish for both
kinds. Pin native Draft/history/metadata, Media Asset rows, original/thumbnail hashes
and Draft/history references. Delete must retire the loaded room, deny ordinary
Content reads and retain every pin; the retained asset must refuse Library removal.
Restore and historical Delete recovery must preserve the same pins and allow a
new provider. Close all owned listeners/providers/schema/media. No Publication,
public Link, purge, external write or unrelated fixture cleanup. This closes a
private populated-media gap, not public recovery, expiry or concurrent-edit races.

The final combined runtime suite passes6 tests/136 assertions in
`/tmp/ossie-lifecycle-media-087-runtime-final.log`. Both populated cases create actual
capture images/typed Drafts, then preserve full Draft/history rows, author metadata,
Media Asset/reference rows and original/thumbnail hashes through Delete, Restore
and historical recovery. Fresh asset revision1 is asserted before reference-
protected Library removal returns409, distinguishing it from a stale revision.
Actual loaded providers close4004 and restored providers sync. Independent read-only
review finds no blocking fixture or assertion issue; its protection observation is
addressed by the revision assertion. Publication/Link/capture-row conservation,
expiry/purge and queued-edit/authority races are outside this evidence.
Required `bun run check` exits0 in `/tmp/ossie-lifecycle-media-087-workspace.log`;
the final affected portal typecheck also exits0. Both runs close owned resources.
Final media root `/tmp/ossie-lifecycle-media-087-T22Ce3` and schema
`ossie_lifecycle_http_087_be5f4ee14cae40098dbe36a2530dd60c` are independently confirmed
absent after teardown. No main-schema/public/external action or unrelated cleanup.

Status: partial local implementation with bounded real HTTP/socket/database and
client evidence. Public distribution, purge and broader race acceptance remain.

## Purpose and settled rules

Give an Organization Admin or Project Owner a reviewed whole-Content Delete and a 30-day Restore path. Project Members retain ordinary editing/history/analytics access to active Content, but cannot delete or restore it. This is separate from deleting a block/Section/Screen/Chapter and from restoring a historical Working Draft.

Deleting a Document or Demo immediately blocks its private editor, collaboration, Publications, exports, public Links and embeds. Restore preserves the exact Content identity, Draft bytes/native containers, history, Publications, media references, Link targets/slugs and analytics. Previously active, unexpired Links resume; independently revoked or expired Links remain unavailable. Deleting/restoring a Project does not erase or reset a child's independent deletion deadline.

Accepted decisions12/19 and authoring-spec retain restorable Draft history/Audit until Project purge; the Content recovery window does not authorize a new per-Content physical purge or deletion of shared media. This slice retains those protected records and implements the 30-day eligibility boundary. Project purge remains the existing hard-deletion owner. No Archive, republish, Link repointing, global pixel-erasure claim or general Trash grant.

Governing documents read: product/product-spec, authoring-spec, distribution-spec, accepted decisions/traceability, architecture and current Content/Project lifecycle/collaboration kernels. UI uses themes/component-atlas/screen-inventory/design-reference. Root personally inspected new actual confirmation frames `yOw2r680tH` (1280×800) and `eTkR_NDDMV` (390×844), adapted from actual Project lifecycle anatomy. Named title confirmation, illustrative dependency counts, immediate private/public blocking, 30-day restoration, independent expiry/revocation and protected-source copy fit both widths. Fit, spacing, hierarchy, contrast, alignment, realistic named data and original octopus pass visual review; this is not numeric contrast or runtime accessibility proof. The pair shows Document with a documented shared Demo pattern, not a complete both-kind lifecycle matrix. Complete matching Demo, Delete/Restore/recovery/denial state references before implementing each UI path.

## Existing boundaries and implementation path

Migration050 anticipates deletion with `contents.deleted_at`. Public Link/Publication/export/analytics kernels already exclude that marker; ordinary Content collections, `readContent`/`contentAccess`, and independent historical Restore authority currently do not. Merely setting the marker would leave private editing available. Audit every direct Content authority path, including exact operation recovery and old-generation queries; preserve the existing generic unavailable boundary.

A bounded audit of all34 non-test Content SQL users identifies the central private `contentAccess`/`readContent` and library counts, `lockedDraft` and seven Demo authority adapters, plus independent `document-restore.authority`. Capture Finish prior-outcome recovery also uses bare `readContent`. Eighteen distribution/reporting kernels already enforce active Content; preliminary public scope and kind dispatch delegate their real authority, and Project lifecycle dependency counts intentionally include retained deleted records. Existing socket `connectionId`/closed-gate identity must be rechecked after asynchronous authorization and in final persistence guards. Current pre-message closure check precedes an await, while beforeSync's callback only checks the room lease. New lifecycle retirement must not revive an old queued socket after rapid Restore; a fresh HTTP proposal arriving after Restore remains subject to ordinary source/current-authority validation, not an invented promise that its creation time can be inferred.

Use one strict shared lifecycle kernel with fixed Document/Demo adapters. Add a separate lifecycle revision and recovery deadline, rather than incrementing authoring revision/generation without a Draft/history transition. Review binds kind/Content/Project/Organization, lifecycle revision, current Draft generation/revision/title and fresh dependency counts. Delete requires exact current title confirmation. Restore checks the deadline in the final SQL update as well as review; no request or lock wait extends it.

Migration057 will preserve existing revision1 Content and any unrecorded `deleted_at` marker without inventing a deadline or Audit. Managed lifecycle revisions require a targeted state Audit pointer and coherent active/null or deleted/exact720-hour deadline pair. Only managed, verified state can grant Restore; legacy unknown markers stay inaccessible. Generate managed timestamps at database millisecond precision, using elapsed720 hours rather than calendar-day arithmetic. Actor/UUID sealed lifecycle receipts retain exact historical review metadata; they do not prove the latest state or authorize a deleted read. Project purge strips those private receipt fields before Contents, preserving existing actor/UUID tombstones and the established Project-owned erasure boundary.

Bounded portal-only reads and mutations use fresh session/Organization/Project management authority, exact field/proposal validation, no-store/private responses and final current session/cancellation/room-lease checks. New mutations commit lifecycle state, a targeted Audit Event, Project revision and exact actor/UUID operation receipt atomically. Preserve sealed historical outcomes independently of current lifecycle state. Unknown operations retain one proposal/UUID and use exact GET without reposting. Only current management authority may read deleted metadata or lifecycle recovery; ordinary `contentAccess` stays active-only.

Serialize Content lifecycle with the existing collaboration room tail before tenant SQL locks; pin loaded room lifecycle through durable commit, retire every affected connection after Delete and clear private editor state. SQL active-Content gates must independently deny queued/cold writes while deleted. Keep Draft/native/history bytes and authoring fences unchanged. Verify old pending sockets/proposals, deletion/restore races and reconnect behavior before accepting this approach; do not introduce a new transport epoch without evidence that existing denial/connection retirement is insufficient.

Extend the existing Document/Demo library with an Owner/Admin-only deleted recovery view, retaining literal search, typed query, pagination and windowed keyboard navigation. Active totals exclude deleted Content for every role. Use existing shared Dialog/Button/Field/Select/illustration/pagination primitives, and the same fixed-kind lifecycle presentation for both editors/libraries. Lifecycle reads expose only needed metadata/counts, never an ordinary deleted Draft. Scope/authority loss clears private review and disables actions. Pending/unknown operations fence closure/navigation; stale review retains the proposal with explicit fresh review. Distinguish loading, unavailable, offline, true empty, no matches, deleted/restorable and expired recovery.

## Verification and completion boundary

Meaningful shared/controller checks cover exact identity, state/deadline/revision/count invariants, ambiguous fields, stale responses, bounded transport and unknown-operation recovery. Actual isolated HTTP and collaboration checks must cover both kinds, Admin/Owner/Member/outsider/cross-tenant, active list/detail/history/Restore/export/publication/Link/analytics/private media denial, current-session/abort/lease loss, queued edits and deletion/deadline races. Test parent deletion/restoration independently of child state, protected references and existing Project purge.

Pin all prior Draft/native/history/Publication/Link/operation/Audit/analytics/media rows and original/thumbnail bytes. Attribute only declared lifecycle/Audit/receipt/Project changes; deletion/restoration must not manufacture authoring history, rewrite source or erase shared assets. Qualify direct SQL deadline setup separately from UI evidence. Run focused tests and `bun run check`, then actual desktop/narrow Delete, unknown recovery, member denial, deleted list, Restore, expiry and exact public/embedded pause/reactivation with owned synthetic data. Match browser states to inspected Doop renders, including keyboard/focus/long titles and broader shell limitations. Obtain any explicit authorization required by automatic review; do not retry rejected public writes or cleanup.

Use small focused local commits throughout. Acceptance requires verified boundaries, source conservation and explicit owned fixture closeout; no deployment/push or complete application claim follows from this plan.

## First local contract checkpoint

The shared review and separate Delete/Restore proposal validators now enforce exact bounded metadata, canonical scope/date grammar, independent authoring/lifecycle versions, raw title preservation, safe Link count partitions, retained History presence, cloned data and the exact30-day UTC/deadline eligibility rule. Metadata does not grant authority or verify Draft/source bytes. Root reviewed the implementation and independently ran13 focused/adjacent tests with194 assertions; the required workspace check passes in `/tmp/ossie-content-lifecycle-contract-workspace-087.log`. The initial test-first failure was absent new exports, not evidence of an existing production behavior regression. No lifecycle database migration, server route or UI is implemented at this checkpoint.

## Active private-authority prerequisite

Ordinary `readContent`, both library queries and independent historical whole-Draft Restore authority now require `deleted_at IS NULL`. This closes private access through detail/history, retained creation recovery/replay and collaboration store loads without granting a deleted metadata view or changing retained source. Actual isolated HTTP/store regression tests first failed against the prior implementation (0/4), then pass with the four query fences (4 tests/101 assertions). Both kinds, Admin/Member libraries and reads, active controls and exact source recovery after clearing declared fixture-only SQL markers are covered. The suite pins Draft/native/history/creation receipts, other operation/publication/media tables, Audit and Project rows; only those temporary markers change. It does not exercise a live collaboration room, real Delete/Restore, expiry races or public distribution. `bun run check` passes in `/tmp/ossie-content-active-authority-workspace-087.log`; RED/GREEN logs are `/tmp/ossie-content-active-authority-red-087.log` and `/tmp/ossie-content-active-authority-green-087.log`.

The GREEN listener38867 is stopped and database handles closed. Schema `ossie_content_gate_087_1ad7bcc094b64d628d639dff9ab53a54`, media `/tmp/ossie-content-gate-087-sAuq9L` and its0600 ownership locator remain retained pending cleanup authorization. RED fixture resources are likewise retained. No lifecycle mutation API/UI or live socket retirement is claimed by this prerequisite.

## Expanded design checkpoint

Root personally inspected all fourteen actual renders indexed in [design-reference](../docs/design-reference.md#whole-content-lifecycle--slice087): the initial Document pair plus explicit Demo Delete, Delete unknown, deleted/restorable library, retained-Content Restore confirmation, Restore unknown and deadline-ended desktop/narrow pairs. All fit, spacing, hierarchy, visual contrast, alignment, realistic named data and original-brand checks pass. Static dependency counts and UTC timeline are illustrative; this is not measured accessibility or runtime acceptance. Initial loading/read failure, empty/no-match, stale, permission, pending and confirmed-restored references remain incomplete, including additional Demo variants. Complete or inspect matching existing references before implementing each missing UI path.

Eight continuation renders complete initial loading, failed initial read/Retry, stale Delete with preserved proposal and confirmed same-Content Restore. Root personally inspected all eight actual screenshots; all seven visual criteria pass, including corrected narrow confirmation fit. The current twenty-two references are indexed in the same design documents. Empty/no-match, permission, pending and additional Demo/Restore-specific failure/stale variants remain incomplete. No runtime acceptance follows from this design checkpoint.

## Historical receipt contract checkpoint

The strict shared receipt validator accepts only actor/UUID/action plus a cloned historical review, binds Delete to a managed deleted/restorable snapshot and Restore to a managed active snapshot, and rejects ambiguous fields or invalid scope/deadline/state. It uses the saved `asOf`, not a fresh clock or current permission promise. Root reviewed the implementation and independently passes9 contract tests/120 assertions. The new-export RED was preparation only. The required workspace check passes in `/tmp/ossie-content-lifecycle-schema-check-087.log`; database assertions were not part of that check.

Migration057, its focused constraint tests and Project-purge receipt stripping are prepared but remain unverified against PostgreSQL. The first socket failure was test setup, not a qualified behavior RED; automatic approval review rejected the escalated test before execution. No fixture was created. Explicit authorization is pending for local `127.0.0.1:5432/ossie_rebuild`, fixed schema `ossie_lifecycle_test_087_6a2c7398745d4f519e0aa6ce79b9af24`, two private synthetic Drafts, a unique `/tmp/ossie-content-lifecycle-schema-087-*` media folder and0600 ownership locator, all retained. No public Link/Publish, production-schema migration, cleanup or purge execution is included. Do not retry or bypass the rejection; independent source/design work continues.

## Sealed records, current results and prepared server stores

Local9d228a5 binds retained receipt bytes/SHA, exact actor/UUID/kind/Content/Project/Organization, reconstructed canonical source proposal and targeted Audit summary. One predecessor validates alternating lifecycle state, chronology, independent authoring fences and Restore within the original recovery deadline, without recursively replaying history or using a fresh clock to reinterpret historical outcomes. Local66ebee6 strictly separates that historical outcome from freshly read current metadata, including later lifecycle transitions and allowed active authoring advances. Root independently reviewed and runs26 focused tests/477 assertions; `bun run check` passes in `/tmp/ossie-content-lifecycle-server-workspace-087.log`. Initial absent-export/module failures were preparation, not existing behavior regressions.

New metadata and mutation stores and their collaboration entry points are prepared in the working tree. Strict portal routes dispatch to the service when available, but the SQL and room integration are not accepted as runtime behavior. Metadata uses management-only active-Project authority, Content/Draft version locks, current sealed-state/one-predecessor verification, fixed-kind dependency counts and one database millisecond timestamp. Review caught and fixed active authoring rollback/title-substitution validation; the pure predecessor regression passes, but its SQL read path remains unexecuted. The mutation store uses actor/UUID serialization, exact historical recovery plus separate current authority, reviewed title/count/version fences, atomic lifecycle/Audit/Project/receipt writes and a final SQL Restore deadline check. It leaves Draft generation/revision/bytes/history and distribution targets unchanged. Session/request/owner checks can roll back the transaction. These are typechecked source claims only: migration/schema and actual both-kind mutation/access/conservation/race tests remain blocked by the pending database authorization. No SQL fixture run was retried.

Next verify reserved-room mutation/read entry and definitive all-Content connection retirement, then complete the shared lifecycle UI. Do not infer server socket safety or public pause/reactivation from pure records tests, client callback proof or the earlier direct marker regression. Keep the full slice/application goal active.


## Portal boundary and mounted client checkpoint

Local `75797b0` adds strict lifecycle review, exact actor/UUID operation GET and bounded proposal POST dispatch. Actual Request tests pass7/95 for grammar, Origin-before-admission, private cache headers, invalid/oversized bodies, interruption408, exact output scope and no automatic recovery repost. Services are stubbed at this boundary; these tests do not prove SQL authorization, mutations or atomicity. Root independently runs the route tests plus26 shared/record tests477 assertions. The required workspace check passes in `/tmp/ossie-content-lifecycle-integrated-workspace-087.log`.

Local `8eaebb6` makes the real mounted editor hook retire private state immediately on deletion close4004. An owned in-memory React/Bun/Hocuspocus4.7 WebSocket regression first retained private state and reconnected against a same-generation200 GET; after the fix it clears state, invokes access loss once, and makes no recovery GET/reconnect. Ordinary disconnect recovery still works. Evidence and limits are in `/tmp/ossie-content-delete-client-087/checkpoint.md`. This does not exercise actual server Delete/Restore or PostgreSQL. The owned browser, exact PID1730858 and listener42851 are terminal; files remain retained. Shutdown stopped the listener but the harness used an invalid core destroy helper and exited1, so no graceful-exit claim is made.

Independent source review identified one additional client race: an access GET already in flight could reach the direct newer-generation stale-state branch after denial. The original same-generation proof did not cover it; the later mounted race checkpoint below reproduces and fixes that separate failure. Prepared server code reserves the existing room tail before SQL locks, pins loaded rooms, rechecks closed connection identity after asynchronous authority checks and retires every Content generation after a current Delete. Its actual wire/race and SQL conservation tests remain required, including the pending private database authorization; no rejected action was retried.


## Client race, controller and standalone dialog checkpoint

Local `ca7ec3c` invalidates already-started access checks on denial and prevents new checks after denial. The fresh owned mounted-hook fixture `/tmp/ossie-content-delete-race-087/checkpoint.md` proves a held GET before actual4004, initial clearing, then newer-generation200 late delivery: RED repopulated stale/error state; GREEN stays cleared with one access-loss callback, and an explicit denied retry sends no GET. This is client race proof, not SQL/server lifecycle proof. The exact owned PID1736265/listener43977/browser are terminal with actual exit0; resources remain retained.

Local `1f4e97b` implements the management-only typed controller with one frozen UUID/proposal/review, bounded same-origin responses, explicit fresh review, GET-only unknown recovery, historical outcome/current-state separation and final actor/role/sequence fences. Root independently passes46 focused tests706 assertions (controller13/134 plus shared/records/routes); transport mocks exercise controller boundaries, not database authority. Initial missing-module RED was preparation. Required workspace checks pass in `/tmp/ossie-content-lifecycle-client-workspace-087.log`; final standalone presentation check passes in `/tmp/ossie-content-lifecycle-dialog-workspace-087.log`.

A standalone shared Dialog presentation is prepared, not yet mounted in the application libraries/editor. Root personally compared actual memory-only React renders at1280×800 and390×844 with inspected Doop confirmation/Restore/loading/failure/stale/pending/unknown/permission targets. Shared controls/tokens, actual local brand fonts and original octopus remain; layout, named title validation/input focus, withheld unverified/denied metadata, preserved confirmation and locked Escape/repeat behavior are checked. Frozen dependency counts and UTC deadline are retained. Exact Check invokes only its recorded callback in this fixture; no real operation HTTP/SQL or source conservation was exercised. Controller/library integration, navigation guards, both-kind native flows, focus return, long titles, zoom/touch and broader theme/a11y coverage remain required.

Evidence `/tmp/ossie-content-lifecycle-dialog-087/`: observed JSON assertions pass; desktop Restore scoped axe0violations/0incomplete, narrow Delete0violations/1incomplete because background overlap prevents automated contrast determination. No complete narrow a11y claim. Screenshot capture immediately after resizing initially caught transition geometry; settled screenshots and actual loaded Bricolage/DM Sans fonts are the final evidence. Fixture font URLs were corrected, then its deliberately stopped service was rebuilt within the original expiry (not extended). Final owned PID1743283/33247 and initial PID1741353/42181 are independently absent, owned browser closed, actual service exits0, all files retained. The last stale heading uses generic “Review deletion/restoration again” so an absent outcome does not falsely imply a peer change; earlier native stale screenshot reflects the prior headline.

Six new actual Doop pending/management frames are indexed in design documents; root reviewed all six and all seven visual criteria pass. Current total28. Empty/no-match and additional Demo/Restore failure/stale targets remain incomplete. Database authorization and server wire/conservation/race acceptance remain pending; no rejected action was retried.

Positive Demo controller coverage now checks exact `kind=demo` review and both operation namespaces, immutable submitted kind despite display mutation, declared version/title/dependency proposals and retained identity after Restore. Root reviewed the test and independently runs47 tests718 assertions across the six focused files (controller14/146); the final required workspace log is `/tmp/ossie-content-lifecycle-demo-workspace-087.log`. These are controller/request/shared boundaries, not actual Demo lifecycle or native UI acceptance.

## Deleted-library empty and search references

Four further root-inspected renders cover deleted-library true empty `ABMYKuNJAx`/`C7ziPaiSC5` and literal no-match `9mtgexx5Tz`/`1QpVjK-zyy`. The confirmed empty collection and zero matches among two retained deleted items stay distinct. Search characters are literal; clearing search only restores visibility, with no Restore grant. Truthful ranges, disabled pagination, separate SVG artwork and original branding fit both widths. All seven visual criteria pass; the current total is thirty-two static references. Deleted-library runtime, measured contrast and accessibility remain unverified.

The four new frames preserve the earlier populated references. Root reviewed the actual rendered screenshots, not only their descriptions. Manifest: `/tmp/ossie-content-lifecycle-library-empty-manifest.json`. These references prepare the management-only recovery collection; they do not establish a shipped recovery query or UI.

## Recovery collection contract refinement

Use a separate portal-only `GET /api/projects/:id/deleted-contents` with active-Project Owner/Admin authority; preserve the existing ordinary active collection. Exact literal query keys are kind, q, sort, page and pageSize. Preserve raw q, bound it at2000 characters without NUL, use case-insensitive substring SQL rather than wildcard matching. Newest means recently deleted, with stable Content-id tie breaking.

The shared response has Organization/Project scope, one database millisecond asOf, the requested query, an explicitly effective clamped page, total matches and totalAll managed-deletion records before search. Items contain only lifecycle Content metadata and canRestore at that asOf, not Draft/projection/people/dependency payloads. Counts describe managed markers, not a claim that every record's sealed receipt/source has been verified. Verify every returned row with the existing current-record plus bounded predecessor kernel; fail the whole response on corrupt returned state, without silently dropping items. Exclude unknown legacy markers, retain ended-window metadata, and never grant Restore from a count or row capability hint. Fresh locked management review remains required. Parent restoration does not reset child deadlines.

Shared contract checks precede SQL/UI integration and cover exact fields, requested/effective pages, collection counts, scope/kind uniqueness, malformed or active/legacy rows and exact deadline eligibility. SQL authority, count consistency, literal matching and runtime navigation remain separate acceptance requirements.

## Recovery descriptor checks

The new shared recovery query/page contract uses exact requested query echo with a separate effective page, canonical scope/asOf, safe counts and exact bounded page length. Literal raw query characters/whitespace are preserved. Descriptors reuse the existing lifecycle-state validation without fabricated dependency counts; active and legacy unknown markers reject, and ended deadlines cannot grant Restore. Returned IDs are unique and newest order is deletedAt/id descending. Name ordering remains a database collation responsibility.

Root ran52 focused tests763 assertions across recovery, lifecycle, receipt/current-result, sealed-record, route and controller boundaries. Initial absent-export failures were preparation, not a production regression. Separate meaningful extra-symbol nested metadata and inverted two-row ordering cases failed before their fixes, then passed. The first workspace check caught widened test fixture literals; those were corrected before rerunning. Final `bun run check` passes in `/tmp/ossie-content-recovery-contract-final-workspace-087.log`; the contract is local `b68a4c9`. Logs: `/tmp/ossie-content-recovery-contract-focused-087.log`, `/tmp/ossie-content-recovery-extra-key-red-087.log`, `/tmp/ossie-content-recovery-order-red-087.log`. This is shared contract evidence; the deleted collection SQL/HTTP and application recovery view remain to be implemented and verified.

## Mounted library integration evidence

Local `a44c2a8` mounts one scoped controller and shared Dialog, masks changed actor/scope/management immediately, refreshes Project authority, and blocks navigation/dismissal for pending or unknown operations. Local `452c585` provides management-only sibling Delete buttons and reloads the current active list after confirmed outcomes, without navigating from historical operation action. The peer-deleted presentation in `1f702a9` explains the state and omits redundant confirmation.

Actual memory-only mounted library/controller/Dialog evidence is retained in `/tmp/ossie-content-lifecycle-mounted-087/checkpoint.md`. Document unknown recovery uses the same UUID GET without repost; historical Delete/latest Active retains the active row. Demo latest Deleted removes the row. Modeled Member loss clears management facts while keeping ordinary library access. Peer-deleted review has no title input and disabled Delete. Three modeled POST UUIDs appear once each; two recoveries use exact matching GETs. These synthetic response models do not prove SQL authorization, real mutations, source conservation or server collaboration.

The owned exact PID1754936/listener33789/browser are terminal with actual exit0 and independently checked host absence; all artifacts remain. Initial missing CSS and resize/animation snapshots are setup/transient evidence, excluded from final layout claims. Settled narrow peer-deleted layout and computed opaque desktop geometry are checked; the original fixture lacked a final settled desktop screenshot. Scoped axe has0 violations/1 incomplete contrast determination in final states; an earlier transitional contrast finding was not accepted as a complete pass.

Browser testing exposed settled Cancel focus left on BODY. The working library now explicitly returns focus after conditional unmount/reload, guarded by current live authorization. The fresh memory-only fixture `/tmp/ossie-content-lifecycle-focus-087` reproduces old settled Cancel and retained-active Done focus on BODY. Corrected desktop1280 and narrow390 Cancel/Done return focus to H1Documents, with the active row retained. Root personally inspected the settled desktop/narrow confirmation PNGs against the existing Doop anatomy: opaque shared surface, named consequence, counts/policy/input/footer fit. This qualifies client/library integration only; narrow removed Demo Done also reaches H1Demos with its row absent. The focused verifier passes4 unique modeled POSTs and4 matching UUID GETs with no resend. Scoped axe reports0 violations/1 incomplete contrast check per width,26 passes; no complete accessibility claim. Checkpoint: `/tmp/ossie-content-lifecycle-focus-087/checkpoint.md`. The owned browser and exact PID1762499/listener39143 are terminal with actual exit0 and independent host ps/ss absence; files are retained. Required database/wire/native complete lifecycle checks remain pending at the existing authorization boundary.

Independent read-only source review of the prepared lifecycle review/mutation stores found no concrete new defect in current management/session isolation, sealed actor/UUID recovery, final-clock deadline fencing or source conservation. This is source inspection only; actual SQL constraints, rollback/lock waits, abort/session changes, source pins and postcommit room retirement remain unverified. No pending or rejected fixture action was retried.

## Recovery HTTP and bounded client read checkpoint

Local `8f52c55` adds the separate exact GET boundary and API dispatch. Six real Request tests63 assertions cover canonical Project/query grammar, session presence, exact requested/effective page binding, input-copy isolation, pre/late abort, private no-store projection and forwarded service denial. The injected service supplies state; this is not database permission proof. Local `2fa5d5e` adds the128KiB fatal-UTF8 streamed reader,30-second deadline/cancellation races, late-response disposal, same-origin/no-store/redirect-error GET, denial before body parsing and exact Organization/Project/query validation. Ten transport tests69 assertions pass.

Root independently runs68 focused tests895 assertions across nine boundary files; `/tmp/ossie-content-recovery-integrated-focused-087.log` passes, as does `bun run check` in `/tmp/ossie-content-recovery-integrated-workspace-087.log`. Later UI review fixes require the final reviewed check below.

Prepared `content-recovery-store.ts` uses portal/current-session/active-Project management authority and one collection timestamp. Project locks precede bounded returned Content/Draft locks, with no room await under SQL locks. Marker counts exclude unaudited legacy state and preserve ended deadlines; each returned descriptor is checked through current sealed state, Audit, retained authoring fences and one predecessor. Common-asOf eligibility is recomputed independently of per-row review timestamps. No source bytes or records are rewritten. Independent source review found no new defect; actual SQL authority/count/race/abort tests remain pending. Reusing full review computes dependency queries internally for up to100 items; latency/scans require measurement, so no bounded SQL-cost claim follows.

The working recovery UI uses shared search/Select/windowed rows/pagination/illustration/lifecycle Dialog, supports true empty versus literal no-match, current-role/query masks, ended-window reasons and unknown-operation navigation guards. Restored historical outcomes never open an ordinary Draft; collection reads resume after Done. Active return triggers a fresh ordinary collection read. Root reinspected actual populated/empty/no-match Doop frames before implementation and reviewed actual fixture desktop/narrow collection renders; final browser acceptance and closeout are recorded separately.

Source review found cold deleted URLs could hide an existing retained Content-create UUID. The patched branch preserves creation recovery precedence, and confirmed creation clears deletedStatus. Existing saved whole-Draft Restore detection retains raw contentId and precedes the recovery view; that history-specific precedence remains source-only until separately exercised. Search Enter commits literal q/page1 immediately and leaves IME composing Enter alone. Row heading weight now matches the bold inspected design anatomy.

## Full-page transport regression

A valid100-row page with maximally JSON-escaped raw255-character titles exceeded the original128KiB transport cap. Root reproduced that concrete failure, raised the bounded cap to256KiB, and strengthened oversize tests with otherwise-valid padded JSON/header receipts. Eleven client transport tests now pass; adjacent focused69 tests897 assertions pass in `/tmp/ossie-content-recovery-full-page-focused-087.log`. The earlier128KiB checkpoint remains historical; this is the final intended bound. This tests transport/metadata only, not PostgreSQL title storage or real search.

Actual no-match screenshot review found a nonexistent `.collection-empty` class produced an oversized illustration and plain heading. The new UI now reuses the existing `.collection-state` shared collection presentation. Final native empty/no-match screenshots and required check are recorded below after review.

## Recovery view mounted checkpoint

Local `c4aec0f` adds the management-only deleted view and reviewed Restore entry. The final required `bun run check` passes in `/tmp/ossie-content-recovery-final-copy-workspace-087.log`. HTTP boundary `8f52c55`, bounded reader `2fa5d5e` and full-page fix `7245b6d` remain separate focused commits. Prepared SQL/migration/room work is uncommitted and lacks runtime acceptance.

Root personally reviewed actual populated collection desktop/narrow and corrected no-match desktop/true-empty narrow screenshots against inspected Doop anatomy. Final corrected four collection states have scoped axe0 violations/0 incomplete/21 passes each. CurrentActive Restore dialog desktop0/0/23 passes; narrow0 violations/1 incomplete/23 passes. The fixture has a minimal memory shell, not full Portal/octopus/theme/zoom acceptance. Final copy-only singular agreement and removal of technical “managed” wording follow the screenshots; the two-row native helper retained128KiB while the256KiB full-page path is separately transport-tested.

Actual memory-only protocol proves three distinct Restore POST UUIDs once each and two matching Document operation GETs without repost. Historical Restore/latest Deleted retains its recovery row without ordinary Draft navigation; latest Active removes it. Demo Owner→Member during unknown clears recovery metadata and operation facts, sends no further GET, and permits Back to ordinary active access after generic management denial. Scoped lifecycle404 with locally unchanged Owner role immediately clears cached background rows. Cancel/Done reach the library heading at both widths. Literal search Enter, true empty/no-match counts and explicit ended-window reasons are checked.

The held-query test did not repaint stale scope, but Bun logged a10-second request timeout; a successfully delivered late200 is not proved. Cold deleted URL/retained creation precedence GREEN shows the existing Check creation status dialog, no Restore action and blocked navigation. The earlier faulty branch was observed, but an invalid JSON capture is excluded; initial navigation was still blocked, so no unlock claim is made. Saved whole-Draft Restore precedence and IME composing Enter remain source-only.

Per-page keyboard opens25/50/100 options, but selecting50 was not verified after the panel disappeared. Background refresh unmount is a source-based suspicion, not a causally reproduced bug. Successful page-size selection and multi-page data remain required; repeat in a fresh bounded fixture. Default two-row range/pager is truthful.

Evidence: `/tmp/ossie-content-recovery-browser-087/checkpoint.md`, final-stats/assertions and retained screenshots. Only the owned browser was closed; exact PID1774012/listener43423 verified live before SIGTERM, actual handle16883 exit0, independent host ps/ss absence, unrelated023 preserved. No SQL, real account authority, public action, source deletion or cleanup occurred. The fixture is terminal and must not be restarted merely for observation.

## Recovery pagination regression checkpoint

Local `7669284` fixes two reproduced mounted recovery-list failures. In a fresh 80-row memory fixture, an open Per page panel disappeared 12ms after a synthetic window-focus refresh, followed by the actual same-query GET. Keeping only the last confirmed exact-scope/query pagination numbers preserves the shared chooser while rows and Restore capabilities remain withheld. Errors, changed query/scope, lost management authority and lifecycle unavailability clear those numbers. Refresh copy identifies the retained range; the paging controls do not grant Restore authority.

The same controlled event path now keeps 25/50/100 options open through the refresh. Native 50 selection works. Before the patch, actual Next to page 2 left focus on BODY; after the patch, size 50/page 2 confirms Showing 51–80 of 80, focuses Documents H1 and scrolls its top into view. Background refresh does not request heading focus. An actual automatic refresh within a 32-second open-menu observation also preserves the panel and button focus; the next GET recorded after that observation is excluded. Independent source review found no new concrete regression. Required `bun run check` passes in `/tmp/ossie-content-recovery-pagination-workspace-087.log`.

Evidence under `/tmp/ossie-content-recovery-pagination-fixed-087`: `pager-event-red.json`, `pager-event-green.json`, `pager-timer-result-green.json`, `page-next-focus-red.json`, `page-next-focus-green.json`. Earlier focus samples with an already closed panel are excluded from causal proof. A successfully delivered held old-query 200 is also checked in `successful-late-query.json`: the newer query and row remain visible. These are mounted client/event-path checks, not SQL pagination, real account authorization or operating-system focus proof. Final native 25/50/100 selection and Next checks pass at desktop and 390px widths, with correct ranges and H1 focus. Root personally reviewed the actual desktop/narrow footer screenshots; narrow scrollWidth equals 390px. A held same-query refresh withholds rows and labels the remembered range. A settled controlled 503 exposes Retry with no rows/pager; modeled Member loss after a fresh Project authority read clears rows, titles, Restore actions and pager. Ordinary noncomposing Enter also passes. No new scoped axe, operating-system IME, SQL or full-shell/theme/zoom acceptance is claimed.

Local `0239f18` separately fixes a reproduced composing-search debounce. Synthetic browser Composition/Input events previously submitted intermediate text after 450ms. The patched component cancels/suppresses that debounce, guards already scheduled timers synchronously, ignores composing Enter and resumes one search using the final composition value. The same event path now sends no intermediate request and one final exact-query GET (`composition-red.json`, `composition-green.json`). This exercises mounted React browser events, not an operating-system IME. Independent source review found no new concrete regression; required `bun run check` passes in `/tmp/ossie-content-recovery-composition-workspace-087.log`.


The owned browser and exact corrected fixture PID1789508/listener39003 are terminal: authoritative host identity checked before SIGTERM, actual handle23456 exit0 and independent host absence afterward. Setup-only invalid-ULID fixture PID1788082/listener36623 is also terminal with handle31173 exit0. Original fixed expiry was preserved; all files and the unrelated023 session remain. No SQL, lifecycle POST, public Link write or cleanup deletion occurred. Root reran the retained offline capture assertions (`bun /tmp/ossie-content-recovery-pagination-fixed-087/verify.ts`), which pass; these assert captured browser facts rather than rerunning the stopped fixture. Full checkpoint: `/tmp/ossie-content-recovery-pagination-fixed-087/checkpoint.md`.

## Restore failure/stale design checkpoint

Local `4bb2fa1` indexes four further personally inspected Doop renders: Restore failed read `bZ_RbB8ZUi`/`TVQe3s0aOH`, stale Restore `KSeW6zTga9`/`LP_7Bsw6fR`. Failed reads withhold unverified metadata and offer Retry; stale facts are labeled as the frozen previous proposal and require explicit fresh review. Root corrected overly specific lifecycle-change wording, then reinspected both revised screenshots. All seven visual criteria pass; current total is thirty-six static references. Demo-specific variants and measured accessibility remain incomplete. Manifest: `/tmp/ossie-content-lifecycle-restore-failure-stale-manifest.json`. No runtime or mutation acceptance follows from these frames.

## Editor entry integration plan

Reuse the lifecycle runtime as a stable parent sibling of ContentDraft, keyed to actor/Organization/Project/Content/kind. Own deletion may clear/unmount the inner editor immediately, but must preserve the pending/unknown UUID until exact recovery. Latest review, independently of the historical receipt, determines the eventual library return or fresh active Content read; no old editor snapshot is revived. Existing retained creation and whole-Draft Restore recovery keep precedence.

Add an optional management-only Delete callback and review-open prop to the fixed Document/Demo editors. Each editor checks its existing native/semantic/save/publication/staged-dialog guards and synchronously flushes/rechecks collaboration before opening. Document screenshot preparation also needs an exposed guard before its dialog exists; Demo uses direct Guide hook dirty state. Keep staged proposals intact and disable competing authoring while lifecycle review is open. Reuse shared Button/Dialog controls and existing title/count review; no new dependencies, database writes or retention rule are part of this client step.

Root reinspected actual Document editor populated desktop/narrow `XWrd0eJBqx`/`AXakZPZbik` and Demo editor populated `Pdw8Vkcrth`/`T0YM1wpm7y`, alongside already inspected lifecycle confirmation/failure/unknown/denial anatomy. Verify management versus Member entry, staged/preparing/unsynced denial, Cancel focus, own deletion clearing during unknown, exact GET without repost, latest Active/Deleted outcomes and navigation guards in fresh bounded memory fixtures at both widths. Then run required workspace checks and record explicit gaps; these checks do not replace pending SQL/room/public/source acceptance.


## Editor entry browser checkpoint

Local `de41d52`, `ac8ebb6` and `a2732ad` add shared readiness guards, management-only Document/Demo Delete entries and a lifecycle parent that survives inner editor access loss. Review makes background authoring inert; the lifecycle controller owns its pending/unknown navigation guard. Closing a nonbusy review does not falsely trigger authoring's unsaved guard. Latest Active forces a fresh ordinary Content read independently of a historical Delete receipt; latest Deleted returns to the library. The generic unavailable heading reuses collection-state typography at desktop/narrow widths.

Root focused checks pass59 tests/561 assertions across Demo publication/Guide proposal and lifecycle controller boundaries. Final required `bun run check` exits0 in `/tmp/ossie-content-editor-lifecycle-heading-workspace-087.log` (actual handle80452); `git diff --check` passes. These checks do not establish unexecuted SQL behavior.

The fresh owned `/tmp/ossie-content-editor-lifecycle-087/checkpoint.md` fixture mounts the actual library, parent and both editors with real Hocuspocus4.7/Yjs WebSockets; Project/session/lifecycle HTTP facts are modeled in memory. Four distinct modeled Delete POST UUIDs produce four actual4004 closes. Three exact matching operation GETs recover without repost; management loss clears the fourth operation's private facts without GET. Historical Delete/latest Active triggers a fresh ordinary Content GET and returns to the editor; latest Deleted goes to the library. Member ordinary editing remains visible without a Delete entry. Cancel returns focus to the invoker, actual Tab stays inside review, a staged Demo Chapter disables Delete, and held real collaboration loading disables Delete until synced. This proves client handling of modeled outcomes, not real lifecycle server commits.

Root personally inspected settled Document review desktop/narrow and corrected Demo unknown desktop/narrow screenshots. Narrow dialogs fit390×844 with readable copy and44px actions; corrected unavailable headings are26px/22px. Scoped Document review axe reports0 violations/1 incomplete contrast check at each width, so accessibility is incomplete. Root reran the retained offline `python3 /tmp/ossie-content-editor-lifecycle-087/verify.py`; captured assertions pass (4 POSTs,3 exact GETs,4 actual4004 closes,0 memory authoring mutations). This verifies retained captures, not a restarted service.

Owned browser and exact PID1809562/listener43057 are terminal with actual handle79914 exit0 and independent host absence; original expiry remained2026-10-05T01:01:26.434Z. Evidence remains retained. Initial large unavailable heading and resize-transition snapshots are excluded from final layout claims. Active Document header narrow overflow/focus was not measured before shutdown. Actual semantic/screenshot preparation, dirty native buffers, browser Back/beforeunload prompts, all-theme/zoom/OS assistive technology checks remain required. Blank source resets between cases do not prove source conservation. No SQL, real account mutation, public Link write or cleanup was performed.

Local `8c41226` indexes four Demo Delete failure/stale references; `c812265` adds four Demo Restore failure/stale references. Root inspected all eight actual renders; all seven visual criteria pass. The current44 static lifecycle references complete these specified variant pairs without establishing runtime, numeric contrast or full design-matrix acceptance. Prepared SQL/store/room migration and server lifecycle/race/source/public acceptance remain pending under the existing authorization boundary.


## Prepared server source checkpoint (not runtime acceptance)

Bounded independent static review found no new blocking defect in lifecycle permission checks, source-preserving transitions, actor/UUID serialization, room ordering, deadline guard or retained tuple constraints. Root inspected the matching stores, source diff and provider boundary. Source is now saved in small local commits: `2a49981` migration057/retained constraint fixture, `37e8e18` management review store, `8491cea` atomic transitions/exact recovery, `40db50c` recovery collection, `e8e3ebe` stripped receipt integration with existing Project purge, and `9f10117` room-fenced service wiring. No migration, lifecycle mutation, purge or SQL fixture was executed by these commits.

Root required `bun run check` exits0 (actual handle11569; `/tmp/ossie-content-lifecycle-prepared-source-check-087.log`). Selected shared validation, record and stubbed Request boundaries pass34 tests/584 assertions in `/tmp/ossie-content-lifecycle-prepared-boundaries-087.log`. These compile/build and parser/Request checks do not exercise the new SQL stores, migration constraints, driver timestamps or actual transactions. Static review cannot establish socket retirement, lock-wait expiry, source/media conservation or public pause/reactivation. Recovery page latency and final authority/deadline behavior at100 rows also require actual measurement.

The explicit fixed-schema PostgreSQL request remains pending after automatic approval review rejection; it was not retried or replaced with another schema. The retained schema fixture must not be rerun blindly after successful setup: it intentionally creates one fixed owned schema and preserves it. Existing public-Link/cleanup/push approval boundaries remain unchanged. No deployment or pushed checkpoint is claimed.


## Populated editor readiness checkpoint

Fresh owned `/tmp/ossie-editor-guards-087/checkpoint.md` closes the prior active Document header/native-buffer/preparation guard gaps using the actual React editor and Hocuspocus4.7/Yjs with modeled HTTP facts. At390×844, active header scrollWidth is390 and the Delete entry is44px high; native Tab/Enter opens its review and Cancel returns focus. Native keyboard invalid title disables Delete with truthful incomplete status. Native summary writes held at the owned WebSocket show Saving/Delete disabled; release confirms one in-memory authoring group/revision2, so this is not zero-authoring or source-conservation proof.

Screenshot preparation begins before the review dialog and rejects a same-turn Delete attempt even while the DOM button still appears enabled. A one-use browser wrapper holds the actual200 preparation response independently of polling. Settled Delete is disabled. Root fixed the otherwise misleading saved status in `2b919c3`: Preparing screenshot review · Wait before deleting this Document. Root personally inspected settled desktop/narrow status screenshots and active narrow header. Release opens the existing replacement picker; Cancel restores saved status/Delete eligibility and focus to Replace screenshot. No replacement mutation was sent.

An actual Section controller POST held in memory disables Delete while pending; release503 retains the unknown form/Check path and blocks navigation, still disabling Delete. It does not apply a semantic operation to Yjs or prove successful exact Section recovery. Frozen final logs contain one modeled Section POST, one native authoring group and zero lifecycle POSTs. The only lifecycle GET precedes the preparation hold and comes from the intentional keyboard entry.

Root final required `bun run check` exits0 (actual handle8234; `/tmp/ossie-editor-preparing-status-check-087.log`), and reruns retained offline `python3 /tmp/ossie-editor-guards-087/verify.py` successfully. Owned browser/service are terminal: handle24366 actual exit0, exact PID1824401/listener38509 absent; root independently verifies escalated host absence. Original fixed expiry2026-10-05T01:24:09.800Z was not extended. All files retained; unrelated browser023 preserved. A first overwritten polling release callback is excluded as setup-only. Stale copied font URLs404 and the intentionally missing screenshot file exclude font/brand/media rendering acceptance; these do not invalidate observed readiness/geometry. No SQL, real account/public mutation, source cleanup or old fixture restart occurred.

Further acceptance still includes actual annotation/redaction/media preparation, remaining semantic families and native Guide variants, full shell/fonts/themes/zoom/OS accessibility and the pending real lifecycle migration/transaction/room/public/source-conservation proof. The complete application scope remains unchanged.

## Managed Content public-Link acceptance — 2026-10-08

The authorized local database boundary supersedes the old pending SQL restriction
above. Existing real lifecycle migration, HTTP/socket and populated-media checks
are recorded in the current implementation audit. A further distinct gap is now
verified: those populated checks had zero Publications/Links, while older public
tests used Project lifecycle or a raw Demo deletion marker.

`content-lifecycle-public.test.ts` uses actual complete-service HTTP/PostgreSQL to
capture a populated Document and Demo, Publish each and create active, revoked and
expiring Links in a disposable schema. Managed whole-Content Delete makes public
copy and default/original/thumbnail media return the same generic404 as an unknown
Link. A real Link deadline elapses during deletion. Restore returns exactly the
active immutable DTO and original/thumbnail bytes; revoked/expired Links stay
unavailable. Whole asset, native Draft, History, Publication, Link and media-claim
rows remain exact; referenced Library deletion refuses409. Exact lifecycle GET
and repeated POST retain original receipts with latest Active review, creating no
extra Audit or Project revision. Two lifecycle receipts/Audits remain per cohort.

The bounded plan was written before execution at
`/tmp/ossie-content-public-lifecycle-087-plan.md`. Agent evidence passes2 tests/188
assertions; independent root settled rerun passes the same2/188 in
`/tmp/ossie-content-public-lifecycle-root-final.log`. Root added the existing exact
authorized-local-database preflight before any fixture creation. Required
`bun run check` exits0 in `/tmp/ossie-content-public-lifecycle-workspace.log`;
settled portal typecheck also exits0 after the preflight change. Existing bundle
size advisories remain. Independent cleanup audit confirms owned schemas/media
absent and main ledger71 (`/tmp/ossie-content-public-lifecycle-cleanup.log`).

This proves actual server public delivery, not mounted lifecycle UI, native browser
capture, analytics collection or purge. Concurrent edit/authority/deadline races,
broader semantic/media families, full-shell accessibility/themes/zoom/touch and
release checks remain. No production data, deployment or remote writes occur.

## Mixed current-schema Project purge acceptance

The further `project-purge-mixed.test.ts` cohort uses real captured/redacted
Document and Demo Drafts, Publications/Links, six accepted analytics events and
sealed whole-Content Delete/Restore receipts. A second Project retains its own
full rows, private receipts, media hashes and public copy as an isolation oracle.
Real reviewed Project Delete precedes explicit SQL advancement of only the owned
deleted Project's timestamps; this models31 days, not a30-day wait.

An owned future foreign key forces final Project removal to fail: actual purge
reports failed1 and all mixed children, private receipt payloads, files and cleanup
queue roll back unchanged. Dropping that exact test table permits retry. The
retry removes18 child domains and scrubs private fields in10 receipt families
while preserving actor/UUID tombstones and two public slug reservations. Late
public/capture/redaction reads disclose no private outcome. Six exact file jobs
drain, target files are absent, the second Project remains unchanged and repeated
purge returns zero. Expected generic cleanup failure output belongs to the forced
rollback, not an unexplained production error.

Root independent run passes1 test/224 assertions in
`/tmp/ossie-mixed-project-purge-root.log`; agent settled evidence is
`/tmp/ossie-mixed-project-purge-final.log`. The bounded plan predates execution
(`/tmp/ossie-mixed-project-purge-087-plan.md`). Required workspace checks and portal
typecheck pass. Independent cleanup audit confirms owned schemas/media absent and
main ledger71 (`/tmp/ossie-mixed-project-purge-cleanup.log`). No production source
change was needed. This does not prove every semantic receipt family, loaded
socket purge behavior, operating-system resource failures or supported deployment.
