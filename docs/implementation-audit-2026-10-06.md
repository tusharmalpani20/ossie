# Current implementation audit — 2026-10-06

This replaces the informal 80% estimate. Requirements were checked against current
mounted code, models, routes, tests and retained verification artifacts on main
through commit `08eb870`, with Note acceptance updated through `5ecf6c5`. Plans were used to locate evidence, not to infer implementation.
Older “scaffold”, “source only” and “still required” paragraphs sometimes describe
historical checkpoints. No overall percentage is substantiated by this audit.

Current full-goal gate check after183 saved-crop stage/private playback GREEN:

| Gate | Verified progress | Still required |
| --- | --- | --- |
| Demo Crop | Server operations/inverses and client preparation exist; Guide-point retention and the [2026-10-09 rectangle clipping rule](accepted-decisions-2026-10-09.md) are settled.181 verifies real protected-image review/Retry/Cancel and controlled disposal.183 verifies actual saved-crop stage/private playback1/568, retained original media, two source ratios/widths/zoom and native hidden-link exclusion/restoration. | Mounted editor Save/Clear and public publication integration under the accepted rules;183 seeds saved crops and does not prove those mutation/distribution paths. |
| Installed capture | Server, worker and mounted-component capture/recovery/Finish paths have bounded evidence. | Actual installed browser permission/acquisition and restart-to-Finish composition. Controlled adapters do not establish it. |
| Design and accessibility | Recent176–180 verify bounded Document source, Demo Guide and rich-body Link editing across all six themes at actual200% zoom. | Remaining application states, contrast, keyboard/device and accessibility coverage against Doop. These journeys do not prove every surface. |
| Supported release | Fresh locked installation/local HTTPS invitation entry and bounded startup/restore checks pass. | Remaining supported operator/release and export-capacity checks. Main72 and the fresh isolated73-migration fixture are separate deployment evidence; neither is a failed migration claim. |

This gate summary supersedes older pending statements for those verified paths.
Small checkpoints remain local under the recorded remote-write boundary; no
deployment or whole-application completion is claimed.

182 fixes shared Project creation owner lifetime (`bfe48369`), reproducing old
late201 navigation before correction. Actual App1280/3901/302 verifies retained
route/focus/literals after old201/422, live no-write validation and original-UUID
Check recovery, including a retired Check. Four declared atomic Project/Owner/
Audit/receipt commits conserve prior rows; API1/20 and final required check67527
pass. Root/independent reviews inspect evidence and exact cleanup; main72/latest072,
leases0 and both isolated fixture schema families0. This is bounded native Back/
form-owner acceptance, not separate Organization-switch/auth-loss or all-theme/
device verification, and does not close the four full-goal gates above.

181 actual1/509, existing43/1,535 and required check30805 pass with unchanged
durable source/media/immutable rows, live peer and independent exact cleanup
(main72/latest072/leases0/schemas0). Root and independent review inspect receipts;
root checks actual renders. Default1280×577 failure/Retry and healthy1280×800/
390×844 are distinct; full narrow painted result, App auth routing/generation,
Save/player/Publish, touch/all-theme/200% remain outside this proof. See181 for
earlier qualified fixture failures and the unchanged full-goal limits.

180 adds a verified desktop rich-body Link focus correction (`0588dbee`): first
and repeated invalid Apply return focus to the retained address after the error
renders. Native correction/Tab and Cancel return do not steal focus or save changes.
Actual1/156, existing body-binding4/56, required workspace check and exact main72/
lease0 cleanup pass; root reviewed actual output. Six-theme actual200% rich-body
acceptance now passes1/2,874 with18 meaningful body Apply/Undo/Redo transitions,
peer/native ownership, exact History/Audit and immutable conservation. Final
required check and exact cleanup pass; root inspected six validation renders and
receipts. Preview anchors are DOM-verified; painted readability remains qualified.
Tests `a28e8146` close this bounded slice, not the principal Crop, installed capture,
full design/device or supported release gates.

179 supersedes178's pending title/Close correction: `96418cf3` reserves shared
immediate-title space only while Close is present, preserving caller padding and
nested/noClose behavior. Shared72 cases1/17,997 and actual six-theme200% Demo1/5,735
pass with retained178 full fields/alignment/focus and18 exact saved transitions.
Root reviews actual renders and receipts; original1491/504, required check and
exact main72/lease0 cleanup pass. This closes that concrete layout defect locally.
Full-App rich-body toolbar/nested Link zoom acceptance remains distinct, alongside
the principal Crop, installed capture, full design/device and supported release gates.

178 supersedes177's pending invalid-coordinate label correction: `31132a84` uses
natural label sizing and once-only post-commit whole-field reveal. Native1/3,904,
original1491/504, required workspace check and exact main72/lease0 cleanup pass.
Full field visibility/alignment and retained Y focus are verified for bounded
desktop/all-six200%/390/320 paths while conserving the18 saved transitions. Root
visual review finds a separate narrow title/Close overlap, still requiring a shared
correction. This closes one concrete defect; the full-goal gates remain unchanged.

177 follow-on verifies the bounded all-six200% Demo Guide-point journey with18
durable actor transitions, connected peer and conserved media/immutable copies.
Native1/1,988, original1491/504 and required workspace check pass; exact cleanup
retains main72/lease0. Root visual review nevertheless finds partially clipped
coordinate labels on invalid focus. This remains a product defect despite correct
accessible associations and must be corrected next. It does not establish full
design/device/accessibility or whole-application completion; see plan177.

2026-10-09 current delta through `e4787ed9`: the principal feature inventory below
remains qualified by its original evidence. Recent acceptance additionally proves
fresh locked installation/cold startup (166/167), composed current-artifact local
HTTPS invitation signup/acceptance and authenticated collaboration (174), and
Project/Media layout across six themes at desktop/phone widths (168–173). Actual
200% Chrome zoom is verified for the bounded Midnight/Pop Project/Media journey
(175). These records are linked in [implementation status](implementation-status.md);
they do not establish complete application or supported release acceptance.

The current main database ledger is72/latest072, with zero collaboration leases
after the176 diagnostic cleanup.176 is unfinished: its six-theme Document editing
journey exposed foreign-presence expiration being forwarded by the client and
rejected by the server's correct owned-client check. The trace confirms the cause
before teardown; the client correction and full rerun remain pending. See
[plan176](../plans/176-document-editor-browser-zoom.md).

The remaining full-goal gates are Demo Crop editor/playback/Publish integration
(rectangle clipping policy remains unresolved), installed-extension capture and
restart composition, complete Doop/state/theme/device/accessibility acceptance,
and supported release verification including the remaining export-capacity checks.
Previously rejected native/export/remote actions are not retried by this update.
Completed slice counts or assertion totals are not a project-completion denominator.

176 follow-on supersedes its pending correction above: `56fdc5f3` fixes the
shared client's outgoing foreign awareness. All-six200% Document source native
acceptance passes1/2,245 with18 durable actor transitions and connected peer;
original150/affected175/server guards and required check also pass. Exact cleanup
retains main72/lease0. This closes that bounded defect and source journey, while
the full-goal gates listed above remain. See176 for evidence and qualifications.

2026-10-07 authorization/evidence update: the user authorizes local database
creation, migrations and synthetic tests. That supersedes the earlier local
database restriction described below; remote/external actions remain separate.
Actual isolated PostgreSQL migration/constraint acceptance now passes4 tests/110
assertions after fixing migration067's guessed CHECK names; see plan087. This
does not establish lifecycle HTTP/socket/purge or release acceptance, and the
configured main/public schema has not yet been migrated.

Plan087 now additionally passes actual both-kind lifecycle HTTP/socket/SQL checks
(4 tests/90 assertions): Delete retires a loaded provider, Restore preserves the
same blank Draft/history and permits reconnect, exact recovery separates historical
receipt/current state, management fences refuse invalid writes, and an injected
late owner failure rolls back all transition writes. This supersedes earlier
source-only claims for those specific paths. Populated media now additionally has
actual both-kind capture→Delete→Restore acceptance: Draft/history, Media Asset/
reference rows and original/thumbnail hashes remain unchanged, referenced assets
refuse removal and restored rooms reconnect. The combined suite passes6 tests/136
assertions. Public/purge/expiry and concurrent edit/authority races remain outside
that bounded evidence.

2026-10-08 plan087 follow-on now verifies both-kind managed Content Delete/Restore
with actual Publish, active/revoked/expiring Links and protected public media
(independent root2 tests/188 assertions). A real Link expires during deletion;
Restore resumes only active unexpired delivery with exact immutable bytes/rows.
Generic denial and exact replay without additional writes are checked. This
supersedes public-recovery pending claims for that bounded path; analytics/purge,
concurrent edit/authority races and wider release acceptance remain separate.

Plan110 additionally mounts Document annotation tools in extension CaptureReview,
with explicit local Apply/Cancel, Undo/Redo, labels, checked resized-preview/source
geometry and copied Finish payload. Scoped synthetic mounted browser checks,
42 focused tests/306 assertions and workspace checks pass. Installed extension to
PostgreSQL annotation acceptance now also passes real authenticated HTTP capture,
ordered native Draft/history persistence, exact Finish recovery and original media
conservation (7 tests/156 assertions including existing Finish/preview regressions).
This closes the isolated server integration gap; a complete installed-extension
capture/restart flow, true redaction and retake remain unfinished.

Card authoring and lifecycle rows below were refreshed against slice109 code and
verification through `a10c9c7`. This is a bounded update; it does not refresh the
database or release evidence for other areas.

“Built” below means the principal path is implemented, with the stated bounded
checks. It does not mean all states, themes, integrations or deployment are accepted.
Missing historical artifacts reduce confidence in verification; they do not erase
code that is present and mounted. This audit starts no application/SQL/browser.

2026-10-08 capture update: plan088 now mounts both-kind existing Start/Finish and
one guarded inserting-actor batch Undo/Redo, with real SQL/live-room and mounted
editor evidence. Plan111 mounts capture True Redaction Create/Check/private
preview and explicit selection through protected recovery; actual-component
browser15/70, real server12/433 and existing-Draft live-service2/126 checks pass.
Composed modeled-transport acceptance remains distinct from installed Chrome
permission/recording/restart acceptance. Retake and broader image-review/release
checks remain. This supersedes the old disabled/new-only and missing-redaction
descriptions below for those bounded paths. The approved populated local database
is now071; validated private backup and unchanged original row hashes across90
application tables are recorded in plan111. No complete-project percentage follows.

## What is built

2026-10-08 operational follow-on: real configured entry startup now passes
plan0891/21 against a whole disposable PostgreSQL database. Plan112 additionally
passes an independent fresh stopped-source database/media restore1/153, exact
application-table/media hashes before restored writes, both-kind tenant access,
Draft/History/Publications/Links/analytics and retained extension server identity.
Required workspace checks pass; all owned databases/private env/archive/media
fixtures are removed. This supersedes the missing actual SQL startup and restore
checks for these bounded paths. Supported deployment/TLS/proxy/online backup and
installed browser/extension acceptance remain open; no project percentage follows.

The main ledger071 and prior unchanged original row hashes supersede the historical
missing lifecycle-column/migration restriction below. Local migration/test authority
is resolved; native acceptance and remote checkpoint boundaries remain separate.

Plan113 now closes the actual SQL/query acceptance gap for105–107: real cookie
Organization/Project overviews and bearer extension recents, declared role/tenant/
lifecycle totals, six-row millisecond/ID ordering, minimal DTOs and19-table read-only
pins pass. Root combined10/231, workspace checks and independent cleanup pass,
local `a73bd98`. Full App-shell creation/recovery and installed extension remain
separate; successful schema migration is no longer the only database evidence.

| Area | Current evidence | Remaining acceptance limits |
| --- | --- | --- |
| Accounts and Organizations | [API](../apps/portal/server/api.ts), [entry UI](../apps/portal/src/Entry.tsx), [app routing](../apps/portal/src/App.tsx): signup/signin/signout, random database sessions, Organization creation/switch, copied invitations | Historical entry/team browser/SQL records plus fresh121 signup/Organization setup; complete fresh cross-state regression remains separate. |
| Membership and Project management | Organization/Project member routes and mounted management; [Projects](../apps/portal/src/Projects.tsx), [Project settings](../apps/portal/src/ProjectSettings.tsx), [lifecycle routes](../apps/portal/server/project-lifecycle.ts): create/search/pages, role guards, transfer, settings, Project Delete/Restore; plan087 verifies mixed current-schema purge rollback/isolation1/224 | Broader semantic receipt families, loaded socket purge and resource-failure acceptance remain. Home overviews are mounted in106/107 with bounded component checks; actual query/browser acceptance remains separate. |
| Media and image editing | [Media Library](../apps/portal/src/MediaLibrary.tsx), [media routes](../apps/portal/server/project-media.ts), annotation/redaction/replacement/attachment services; immutable originals and protected references | Actual recent upload097 and Note121 media conservation complement earlier records; broad failure and release disk-health proof remain. |
| Browser capture | Popup/background/controller, immediate media/action persistence, Pause/Resume/restart recovery, [capture review](../apps/extension/src/CaptureReview.tsx), new/existing Finish and guarded batch actor Undo/Redo; annotations and explicit True Redaction selection are mounted | Plan122 now implements supported one-shot Retake and explicit recovery/choice: focused117/985, real both-kind/new-existing source Finish8/220 and native mounted components7/63. Installed native recording/permission/restart composition, complete recents and broader review/release acceptance remain. Server/controller/component proof is separately qualified in088/110/111/122. |
| Document authoring | [DraftEditor](../apps/portal/src/DraftEditor.tsx): all seven block kinds, rich text, Sections, creation/deletion/duplication/order, screenshots/marks/crop/redaction, inline upload, source links, collaboration/actor Undo, retained History/Restore and authenticated language/tag/icon/cover editing | Complete current mixed-feature, App-shell/accessibility/theme/zoom/touch and failure/release acceptance remain; bounded metadata SQL/full-editor proof is verified in108. |
| Demo authoring | [DemoDraftEditor](../apps/portal/src/DemoDraftEditor.tsx): Chapters/Screens, upload/library/duplication/replacement/order, Guides, CTA, Highlight, Text notes, geometry controls, collaboration/history/Undo, preview/player; [slice109](../plans/109-demo-authored-cards.md) verifies authenticated Welcome/Finish creation/settings, lifecycle, public/private playback and analytics;108 verifies cover editing | Mounted Note editor124/125 has bounded two-account inverse/cleanup evidence. Crop server Save/Clear/inverses/recovery now pass bounded actual SQL checks in070; actor browser controls/player remain incomplete. Guide point retention is accepted; rectangle clipping remains pending. App shell, failures and full theme/accessibility/zoom/touch acceptance remain. |
| Publish, Links and Embed | Publication services, shared Share dialog, immutable snapshots, public/private media/readers, Link create/expiry/revoke/rename/duplicate, Project collection | Existing085/086 acceptance is incomplete under recorded restrictions. Plan114 now verifies mixed screenshot Overlay Publish→Link/Embed→player/analytics; broader App/Share shell and distribution acceptance remain. |
| Document exports | [export routes](../apps/portal/server/document-export-routes.ts) and HTML/Markdown/PDF builders: selected source, packaged media, limits/cancel, authorized explicit Download | Plan119 verifies current metadata/media through immutable Publish and both-source preparation (1/125 plus routes11/213). Plan121 now verifies actual App Shared Links Details → Share source selection and six explicit native downloads, conservation, repaired missing-media retry and revoked Member denial (root3/529). Native Tab focus clipping is fixed; desktop/narrow and PDF pages inspected. Broader editor entry, preparation Cancel/failure variants, themes/devices and release remain; Markdown entity-like URL regression passes17/82. |
| Analytics | Both-kind Link/Content/Project collectors and reports, weighted completion, filters/pages, private read permissions | Historical bounded records; fresh current mixed-overlay/public/embed and purge-retention acceptance remain. No extra visitor metrics are required. |
| Shared appearance and startup | Shared `packages/ui` controls, original branding, six theme/font pairs, separate internal/publication settings; startup configuration, media write probe, health/readiness and font notices | Full cross-product Doop/state/keyboard/200% zoom/theme audit and supported deployment proof remain. |

## Functionality that still needs implementation or integration

1. **Installed capture into existing Documents/Demos.** Plan088 mounts original-
   destination Start, frozen atomic Finish, Demo parent/gap selection and exact
   recovery. Both full editors mount one guarded inserting-author batch Undo/Redo;
   real HTTP/SQL/socket10/326, worker148/1237 and desktop/narrow production-component
   checks pass. The last inserted Guide continues to the following existing Screen,
   or Finish at the global end. Complete installed recording, native permissions
   and restart-to-existing-Finish acceptance remain; the principal path is built.
2. **Complete extension review and recents.** Current review edits instruction/alt,
   order and exclusion. Document annotation controls are now mounted with bounded
   synthetic browser evidence (plan110). Plan111 now mounts protected True
   Redaction Create/Check and explicit derivative selection into frozen new/existing
   Finish, with actual server12/433, existing live-service2/126 and mounted15/70.
   Composed real-controller/modeled-transport and six-theme420/320 browser checks
   pass; these do not establish installed native recording/restart. Plan122 now
   mounts supported Retake with guarded original-tab one-shot/explicit choice,
   focused117/985, real source-selection Finish8/220 and mounted7/63 evidence.
   Event metadata now has validated UTC time, viewport,
   original sequence and a loaded-image click marker with bounded component proof
   in plan104. New Document source-link inclusion now has mounted UI,
   Finish/recovery contracts and bounded
   component checks in plan103; native extension/database acceptance remains.
   Side-panel recents now have a bounded authorized route/broker and mounted
   mixed-kind list with component state/width checks in plan105; actual native
   extension/database acceptance remains. Installed Retake permission/recording/restart composition remains separate.
3. **User-authored Demo crop/fit.** Optional geometry/coordinate compatibility exists;
   semantic server Save/Clear/inverses/recovery now pass real14/483 with replacement
   and purge regressions in070. Actor browser controls and playback are incomplete.
   Guide-point retention is accepted; rectangle clipping remains pending.
4. **Demo welcome/finish card acceptance.** Slice109 now implements optional
   authored card Screens, rich body creation/editing on original shared XML,
   Welcome action settings and fixed Finish actions. Screen copy confirmation
   accepts the actual native types; deletion/restore retains card bodies/actions.
   Mounted duplicate/delete reviews show the full payload with fixed title and
   confirmation/recovery rows. Native model/controller tests and synthetic browser
   checks pass. Actual PostgreSQL lifecycle/Undo/History, immutable Publish/public
   read/Restore, public Finish analytics and full-editor/private Welcome Preview
   now pass (plan109 real5/154, full-editor/public1/76 and Welcome/Preview1/71).
   App shell, broader mixed-feature/theme/accessibility/zoom/touch and release
   acceptance remain; bounded authenticated card integration is verified.
5. **Content metadata.** Slice108 adds bounded saved-native Document locale/tag
   decoding and independent duplication, retaining defaults `en`/empty tags.
   Atomic local expected-source editing and actor grouping now have native inverse
   preflight checks for valid peers and duplicate/tag-limit refusal. Live reviewed
   Apply and native admission now integrate with the collaboration hook and existing
   atomic history/Audit persistence. Original tags container and other structure
   remain guarded; native ownership reviews reject peer changes, including equal
   values and round trips. The mounted metadata form now retains local proposals, requires peer review,
   validates literal values, and guards navigation/Publish/history. Client-only
   desktop/narrow browser acceptance passes. Plan108 now verifies actual database/
   socket and full-editor language/tag/icon/both-kind-cover acceptance (real8/191,
   native browser2/102), peer rereview, actor inverses and retained immutable media.
   Full App-shell/theme/accessibility/zoom/touch and broader release integration
   remain. Reader authored text/alt and portaled presentation now use saved locale with
   English interface labels. HTML and native tagged PDF preserve it; Markdown
   records it without changing literal guide/media bytes. These bounded checks
   do not prove full release acceptance. Cover model/protection/copy/Publish/Restore collections now include strict
   image references. Native cover edits now verify same-Project originals before
   persistence; reviewed Apply/Clear, actor Undo and shared Library controls are
   mounted for both kinds. Publish repair focuses the chooser. Focused native/model
   checks and synthetic desktop/narrow browser checks pass; the bounded authenticated
   editor/database path is verified as above. Reviewed Document emoji icon
   Apply/Clear/Discard, guarded native Undo/Redo, strict public/review validation,
   reader and HTML/Markdown/PDF presentation are locally implemented. Focused
   native/model suites, desktop/narrow synthetic component checks and native PDF
   rendering pass; authenticated persistence passes as above, with release coverage
   still separate.
   Authorized Publish review now names missing cover images with strict client
   validation and blocked Publish; scoped synthetic dialog evidence passes. Saved
   covers now render in shared Document/Demo readers and HTML/Markdown/PDF exports.
   Focused checks and synthetic desktop/narrow browser evidence pass, including
   Demo readiness independent of cover failure. Plan108 verifies protected original
   delivery and immutable Publications through Clear/Restore; full release acceptance
   remains. Working title/summary already exist.
Organization home (plan106) and Project home (plan107) now mount authorized totals,
recent private work and existing creation/resource paths. Project Capture opens
explicit extension guidance; it does not launch the extension automatically. Their
bounded component checks are separate from actual database/creation acceptance.

## Implemented code that still needs acceptance

- **Whole-Content Delete/Restore/recovery/purge:** plan087 verifies real migration,
  HTTP/socket6/136 and both-kind protected public pause/reactivation2/188. Mixed
  current-schema Project purge1/224 additionally verifies transactional rollback,
  analytics/media removal, ten private receipt families and unaffected second
  Project. Concurrent edit/authority races, broader semantic receipt families,
  loaded socket purge and operating-system resource failures remain separate.
- **Full editor and current distribution integration:** fresh Note 121 passes
  **9 tests / 812 assertions** through real HTTP/providers/PostgreSQL. Its identities,
  all 501 sealed inputs and exact cleanup are verified. It proves bounded Draft
  behavior; mounted two-account production editor124 records eighteen verified revisions and one refused inverse. Fresh125 verifies both older inverse refusals, bounded desktop/narrow/keyboard checks and normal early cleanup. Its two axe scans have zero violations/two incomplete categories; current Doop comparison is blocked by sign-in. Earlier124 scheduled cleanup failed and separate exact-owned recovery succeeded;125 does not reproduce the scheduled signal race. Plan124 now verifies the successful all-seven full-editor duplication path (root1/119), and plan125 real image Retry/access-loss callback plus bounded parent disposal (root3/189). Broader App routing, mixed-feature Chapter
  fences (125 already verifies the two older Note inverse barriers), newer Overlay publishing/public playback and broader access/generation/
  failed-media boundaries still require appropriate actual checks.
- **Cross-product design/accessibility:** many individual Doop and scoped browser
  checks exist, but every required state/width/theme/keyboard/200% zoom combination
  has not been accepted. Do not replace this with a screenshot or passing build.
- **Self-hosted release:** actual configured entry startup1/21 and stopped-source
  synthetic database/media restore1/153 now pass. Supported installation/upgrade/
  rollback, TLS/proxy, installed browser/extension reconnect and broader database-
  down/media-full/failed-migration acceptance remain unfinished.
- **Remote delivery:** small local commits exist; push/deployment remain restricted.
  No remote checkpoint or production-ready release is claimed.
- **Local database schema:** the approved main upgrade now reaches071 with private
  validated backups and unchanged original row hashes. The lifecycle columns are
  present. Plan113 now verifies actual recents/home queries and HTTP authority;
  full App-shell/browser creation/recovery remains separate.

## Evidence and ongoing work

Latest required `bun run check` exits 0 in
/tmp/ossie-crop-server-final-workspace-070.log; that command runs workspace
typechecks and builds, not the complete test suite. Selected meaningful test and
runtime evidence is recorded by each slice. Current source audits are retained in
/tmp/ossie-progress-audit-2026-10-06. Some older raw browser/SQL artifacts are absent
at their documented locations; this limits fresh verification and never authorizes
restarting old terminal fixtures or retrying denied operations.

Fresh125 actual targeted acceptance passes five declared revisions, both complete-state inverse refusals and exact normal early cleanup. Its bounded checks and remaining limits are recorded in plan102. Next work must
close the actual gaps above, with small commits and distinct source, runtime and
release evidence. AI, video/DOCX export, password Links, profile/password reset,
email delivery, operator/backup UI, analytics CSV and persistent visitor identity
remain intentionally outside initial scope and are not counted as unfinished.

Plan114 now closes the bounded newer mixed-Overlay screenshot publication/public
Embed gap: fresh root1/58 verifies real capture, semantic saves, immutable copy,
original delivery, native passive interaction and explicit CTA Finish analytics.
All four Overlay kinds survive; repeated collector Finish is idempotent and
private rows/bytes stay unchanged. Desktop/narrow actual Doop comparison and owned
cleanup pass. Full App/Share shell, remote iframe hosts/TLS, broader authority races
and complete cross-product design/release acceptance remain unfinished. This
supersedes the newer-Overlay public-playback pending claim only for that path.


Crop client checkpoint `5f20eaa`/`6ac5a22` now implements strict controller/actions,
actor Undo/Redo receipts, exact recovery and collaboration lifecycle/common gates.
Root85/541 and required workspace checks pass. Six actual desktop/narrow Doop
candidate/failure/stale frames are reviewed. Controls, real client/server/browser
chronology, cropped rendering and Guide Publish repair remain unfinished; rectangle
policy stays pending and main stays071. Plan070 records evidence and limitations.

Plan126 implements contextual Document metadata in local commit6e572b4. The
full Language/Tags form appears in Draft details; block selection retains local
proposals and shows compact guarded Review/Discard actions. Root actual mounted
editor4/236 and focused20/112 checks pass, including real PostgreSQL Apply/
Undo/Redo and write-free local typing/Discard. Actual desktop/narrow renders and
keyboard focus were inspected against selected-Step Doop composition. Required
workspace checks and owned cleanup/main72/latest072/lease0 pass. This establishes
placement, not the full canvas/inspector design, wider races/device acceptance
or supported release. It does not justify an overall completion percentage.

Plan127 locally commits compact Document header/actions and healthy-state Retry
removal in3f16028. Real service shutdown/native Retry/recovery preserves all saved
rows/media. Keyboard acceptance reproduced and fixed focus falling to BODY when
Retry disappears. Final affected1/56 plus required workspace checks pass; broad
5/290 editor regression is earlier evidence before the focus addition. Actual
desktop/narrow/recovery renders and owned cleanup/main72/latest072/lease0 pass.
This is bounded header progress, not full Doop canvas/inspector or release
completion. No overall percentage or remote delivery is established.

Plan128 supersedes the selected-block-only editor composition: local menu243ecfa,
ordered canvas77393fc and responsive integration33b6e19 are verified by final
native6/371 in76dbcc0. Real production editor/cookies/providers/PostgreSQL cover
all seven ordered cards, one unchanged body DOM across resize, exact-gap keyboard
Menu insertion, empty states, retained proposals, native created-title focus,
peer fanout/actor inverses and unchanged originals/prior History/Audit. Earlier
duplication, image repair, removed-Member clearing, metadata and reconnect cases
also pass. Actual Doop references and desktop/narrow/failure/empty runtime renders
were inspected; owned cleanup/main72/latest072/lease0 pass. Publication-repair
portal focus and complete App/device/theme/release acceptance remain separate.
The plan records evidence, corrected harness readiness and concrete design gaps;
no overall completion percentage or remote delivery is inferred.

Plan129 locally corrects empty-content publication Fix navigation inb5f891e and
verifies cover/image/empty/supporting-only handoff in1404847. Focused3/99 and
earlier six editor6/371 pass on final source; required checks and exact owned
cleanup/main72/latest072/lease0 pass. Actual HTTP readiness, native visible
controls/sheet ownership and write-free saved-table conservation are verified
at both widths. Doop/reference and runtime captures were inspected. This closes
128's cover/image repair-focus limit; saved-title/crop repair, performing repair
through final Publish, complete App/design/device/races and release remain.

Plan130 locally moves title/summary editing into the Document canvas in f419846.
Native6bc082e verifies literal saves/peer fanout, actor Undo/Redo, stable controls
across selection/width and write-free local invalid input. A broad all10 run
found real offscreen Escape and competing publication focus regressions; c06c16a
fixes them at closing-dialog focus boundaries. Final affected5/205, required
checks and exact cleanup/main72/latest072/lease0 pass. Earlier five passing broad
cases precede that bounded focus change; no final all10 rerun is claimed. Root
inspected actual desktop/narrow/invalid and cover-sheet evidence. Full compact
Doop header/App/device/authority/repair-to-Publish and release remain unfinished.

Plan131 locally retires Document media authority callbacks in ea7e9cf. Native
b45fa64 reproduces an old controlled404 closing a healthy reopened editor and
verifies the fixed case1/52 at desktop/narrow widths, plus separate fresh current
denial. The actual image Retry and Member-removal cases pass separately; the
plan records prior harness diagnostics/cache setup failure rather than counting
them as product failures or all-green runs. Root inspected runtime captures;
owned cleanup and main72/latest072/lease0/schemas0 pass. Production checks pass;
final checks pass after equivalent test cleanup factoring in41e5d90. Broader
App/scope/room/Doop/Crop/
installed recording and release acceptance remain.

Plan132 locally implements authored Document identity and compact header in
28d7292, centered repair focus in210ae42 and native regression in e5d529d. Final
all11/575 passes on final assets/source, including prior media lifetime/cleanup
and actual-authority cases. Required checks and exact cleanup/main72/latest072/
lease0 pass. Strict viewport assertions caught fractional edge clipping and were
preserved through the correction. Root inspected actual Doop and runtime desktop/
narrow/outage/recovery/invalid/empty/cover-sheet evidence. The five-action fixture
does not prove full App permission-dependent controls, overflow, compact inline
fields or all-theme/device/release acceptance; these remain unfinished.

Plan133 locally implements the Document More menu in385ed66 and fixes actual
Duplicate cancellation focus in d09ba6a. Meaningful missing-More RED precedes
implementation; real lifecycle cancellation then reproduces invoker timing.
Strict ownership/visible-focus checks stay intact through correction. Final
full11/602, visual1/109 and affected metadata2/102 pass with SQL/media/peer
conservation. The plan records earlier outdated-sheet/fault-readiness fixture
failures, actual menus/dialogs and unchanged production behavior. Required checks,
exact cleanup and independent main72/latest072/lease0/no duplicate-or-metadata
schemas pass. Root inspected actual Doop and runtime desktop/narrow evidence.
This bounded wrapper does not establish full App History routing, Member action
visibility, complete Doop alignment or supported release. Crop/installed recording
and wider theme/device/authority acceptance remain. All commits remain local.

Plan134 locally fixes Demo's retired media authority callback in86f3ade by reusing
the unchanged Document ownership guard under the general Draft name. Real native
RED1062 distinguishes startup reads, actual missing-original delivery and delayed
controlled404 disposal of a healthy reopened Demo. Final Demo51245 passes1/34;
Document86714 passes1/52. Actual new image completion, retained editor usability,
fresh current private clearing, SQL/media conservation and exact owned cleanup
pass at desktop/narrow widths. Required checks and independent main72/latest072/
lease0/no owned schemas pass. Root inspected actual Doop and bounded runtime
captures. Full App routing/real membership, room/scope races and broader design/
device/Crop/installed recording/release remain unverified; no push is claimed.


Plan135 shares the authored Draft header with Demo in451c2cd, retaining every
recovery/action guard and the linked History Undo-session explanation. Actual
full App screenshot review exposed a desktop grid conflict;58c240a centralizes
the editor override and fixes both Document and Demo overlap. Final Demo2/95,
affected Document1/109 and full App3/111 pass on final assets. Required checks,
exact owned cleanup and independent main72/latest072/lease0/no fixture schemas
pass. Native tests retain SQL/media, authored focus, creation recovery and actual
membership-loss assertions. The plan records the earlier layout failure and a
menu-focus synchronization correction. Root inspected actual desktop/narrow
and empty App captures against Doop. Simultaneous recovery buttons, private
preview shell integration, complete design, mixed Crop, installed recording and
supported release remain. All changes are local; full goal remains active.


Plan136 fixes the full-App private Demo Preview grid conflict in a7c43de;
native af80f7b proves protected image,1180px desktop/358px narrow layout,
Finish/restart/return selection/focus and unchanged SQL/media/analytics. Final
App4/145 and required workspace check pass, with exact owned cleanup and main72/
latest072/lease0/no fixture schemas. Root inspected actual Doop and failed/final
runtime captures. Historical Preview shares the selector and is source-reviewed;
its native journey, missing-image Retry, complete design, mixed Crop, installed
recording and supported release remain outside this proof. No push is claimed.


[Slice137](../plans/137-demo-secondary-actions.md) shares the guarded Draft More
menu with Demo in856865c; native e5c0a36 verifies actual full-App History/Back,
keyboard menus, Duplicate/Delete cancellation focus and competing Guide reviews.
Final App5/203, Demo2/95 and Document1/109 pass with required checks and exact
cleanup/main72/latest072/lease0/no fixture schemas. Actual desktop/narrow menu
and dialog captures were inspected against Doop. Menu Rename and fixed-footer
focus clearance remain targets, alongside full design, mixed Crop, installed
capture and supported release. Commits are local; the whole goal remains active.


[Slice138](../plans/138-draft-menu-rename.md) adds Rename to the shared Draft More
menu in `5c89353`, focusing the existing title field after menu closure. Actual
full-App keyboard checks at desktop/narrow preserve Document selection, select
Demo Draft details, clear bottom navigation and conserve saved SQL/media/analytics.
Final App 6/246, Demo 2/95 and Document 1/109 pass; required check and exact cleanup
confirm main 72/latest072, zero leases and no fixture schemas. Actual menu/focus
captures were inspected against Doop. General fixed-footer focus clearance, full
design/themes/devices, mixed Crop, installed capture and supported release remain.
All commits are local and the whole goal stays active.


[Slice139](../plans/139-workspace-footer-scroll-clearance.md) fixes native narrow
scrolling behind the fixed workspace navigation in `a7d7c10`. Actual 390/320 focus,
ShiftTab/Tab, pointer activation and Escape return now expose the Chapter/Screen
picker; prior Preview/Menu/Rename scrolling workarounds are removed. Final App
7/265 and required check pass, with conserved saved data and exact cleanup/main
72/latest072/lease0/no fixture schemas. Root inspected failure and final captures
against Doop. All-field, theme/device/zoom/safe-area acceptance, complete design,
mixed Crop, installed capture and supported release remain. Commits are local;
the whole goal remains active.


[Slice140](../plans/140-demo-narrow-inspector.md) is in progress: `160da34` moves
Guide destination proposal/review ownership above the future responsive inspector;
`3562b20` verifies current native invalid-URL correction, dirty guard and Cancel
without saved writes. Required checks and exact cleanup/main72/latest072/lease0
pass. Root inspected actual validation focus. The Demo sheet is still required
and not implemented; close/reopen, resize and local editor-state retention must
pass before that UI is accepted. Complete design/themes/devices, mixed Crop,
installed capture and supported release remain. The full goal remains active.


Slice140 closeout: focused Demo narrow details are locally implemented in465db55
with shared inspector724eac6, repair focusc258a09, overlay activation05c03ca,
Preview return39fe31f and rich interaction boundaryf930b6b. Actual native
App12/444, Demo2/96, Document6/314, Cards1/88 and final Note1/70 pass, plus required
workspace check24855 (existing chunk-size warnings). Root inspected the actual
selected sheet, Publication Fix, Preview, settled Link and390/320 Note position
captures against Doop; native tests conserve saved data for navigation and Cancel.
Fixtures are exact-cleaned; read-only observer shows main72/latest072, lease0
and no owned App/Demo/Document/Card schemas. Tests are committed in9d6c7e6 and
c8dea5d. Genuine OS IME, broad design/themes/devices/zoom/touch, mixed Crop,
installed capture/restart and supported install/upgrade/release remain. Local
commits only; whole application goal remains active.

Slice141 locally groups selected Screen/Chapter secondary actions in the shared
Menu while retaining primary creation and semantic save/recovery guards. Native
REDs expose missing action grouping, offscreen review Cancel focus and fresh
Publish image failure against a cached stage image. Focused corrections preserve
operation admission and original bytes: Menu7c5a428, return2892130, repairac58135,
integrationcc9729d. Final full Demo4/199, Card1/152, App footer1/19 and focused
visual1/73 pass, plus required check61219. Root inspected actual settled Menu,
Card, cached-image review/focus and footer captures. SQL/media/history/analytics
are conserved for navigation/Cancel; original14-point Card actor/peer history and
explicit public Finish remain verified. Exact cleanup and independent observer
confirm main72/latest072, lease0 and no owned schemas. Tests1b9f591/f66be31 are
local. Complete design/themes/devices/zoom/touch, genuine OS IME, mixed Crop,
installed capture/restart and supported installation/upgrade/release remain.
