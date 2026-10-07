# Current implementation audit — 2026-10-06

This replaces the informal 80% estimate. Requirements were checked against current
mounted code, models, routes, tests and retained verification artifacts on main
through commit `08eb870`, with Note acceptance updated through `5ecf6c5`. Plans were used to locate evidence, not to infer implementation.
Older “scaffold”, “source only” and “still required” paragraphs sometimes describe
historical checkpoints. No overall percentage is substantiated by this audit.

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

| Area | Current evidence | Remaining acceptance limits |
| --- | --- | --- |
| Accounts and Organizations | [API](../apps/portal/server/api.ts), [entry UI](../apps/portal/src/Entry.tsx), [app routing](../apps/portal/src/App.tsx): signup/signin/signout, random database sessions, Organization creation/switch, copied invitations | Historical entry/team browser/SQL records plus fresh121 signup/Organization setup; complete fresh cross-state regression remains separate. |
| Membership and Project management | Organization/Project member routes and mounted management; [Projects](../apps/portal/src/Projects.tsx), [Project settings](../apps/portal/src/ProjectSettings.tsx), [lifecycle routes](../apps/portal/server/project-lifecycle.ts): create/search/pages, role guards, transfer, settings, Project Delete/Restore | Later mixed Content/Publication/Link purge and public recovery need complete acceptance. Home overviews are mounted in106/107 with bounded component checks; actual database acceptance remains limited. |
| Media and image editing | [Media Library](../apps/portal/src/MediaLibrary.tsx), [media routes](../apps/portal/server/project-media.ts), annotation/redaction/replacement/attachment services; immutable originals and protected references | Actual recent upload097 and Note121 media conservation complement earlier records; broad failure and release disk-health proof remain. |
| New-content browser capture | Popup/background/controller, immediate media/action persistence, Pause/Resume/restart recovery, [capture review](../apps/extension/src/CaptureReview.tsx), server new-content Finish | Existing-Draft insertion and complete review/recents are missing. Historical native extension acceptance covers a subset, not the entire target. |
| Document authoring | [DraftEditor](../apps/portal/src/DraftEditor.tsx): all seven block kinds, rich text, Sections, creation/deletion/duplication/order, screenshots/marks/crop/redaction, inline upload, source links, collaboration/actor Undo and retained History/Restore | Complete current mixed-feature, accessibility/theme/zoom/touch and failure acceptance is unfinished; metadata is incomplete. |
| Demo authoring | [DemoDraftEditor](../apps/portal/src/DemoDraftEditor.tsx): Chapters/Screens, upload/library/duplication/replacement/order, Guides, CTA, Highlight, Text notes, geometry controls, collaboration/history/Undo, preview/player; [slice109](../plans/109-demo-authored-cards.md) adds Welcome/Finish creation, rich body editing, owned action settings and card-aware lifecycle reviews | Mounted Note editor124 has partial two-account acceptance; fresh125 verifies both older inverse refusals and normal cleanup, with bounded desktop/narrow and keyboard checks. Cards have native model/controller tests and synthetic mounted component evidence, but authenticated card persistence/history/distribution acceptance remains unfinished. User-authored crop remains incomplete. Cover controls have scoped client browser verification; fresh Doop comparison, broader failures and mixed-overlay distribution acceptance remain. |
| Publish, Links and Embed | Publication services, shared Share dialog, immutable snapshots, public/private media/readers, Link create/expiry/revoke/rename/duplicate, Project collection | Existing085/086 acceptance is incomplete under recorded restrictions. Latest Overlay Publish→Link/Embed→player/analytics still needs actual integrated proof. |
| Document exports | [export routes](../apps/portal/server/document-export-routes.ts) and HTML/Markdown/PDF builders: selected source, packaged media, limits/cancel, authorized explicit Download | Current full export pipeline/release validation remains; fresh Markdown entity-like URL regression passes 17 tests / 82 assertions. |
| Analytics | Both-kind Link/Content/Project collectors and reports, weighted completion, filters/pages, private read permissions | Historical bounded records; fresh current mixed-overlay/public/embed and purge-retention acceptance remain. No extra visitor metrics are required. |
| Shared appearance and startup | Shared `packages/ui` controls, original branding, six theme/font pairs, separate internal/publication settings; startup configuration, media write probe, health/readiness and font notices | Full cross-product Doop/state/keyboard/200% zoom/theme audit and supported deployment proof remain. |

## Functionality that still needs implementation or integration

1. **Capture into existing Documents/Demos.** Chooser/recovery/grammar groundwork
   exists, but actual Start is disabled and Finish is new-only. Complete durable
   destination freezing, atomic insertion, Demo parent/gap controls and recovery.
   Plan088 now verifies the prepared original-destination Start command against
   PostgreSQL (3 tests/84 assertions), including two-login exact recovery and the
   immutable binding trigger. This is command acceptance, not mounted Start.
   Demo scratch batch insertion now implements the accepted global continuation
   rule and preserves existing native payloads; atomic Finish and one guarded
   actor batch Undo still need integration. Both previously pending choices are
   resolved in the 2026-10-07 decision record.
2. **Complete extension review and recents.** Current review edits instruction/alt,
   order and exclusion. Document annotation controls are now mounted with bounded
   synthetic browser evidence (plan110); redaction/retake remain missing.
   Event metadata now has validated UTC time, viewport,
   original sequence and a loaded-image click marker with bounded component proof
   in plan104. New Document source-link inclusion now has mounted UI,
   Finish/recovery contracts and bounded
   component checks in plan103; native extension/database acceptance remains.
   Side-panel recents now have a bounded authorized route/broker and mounted
   mixed-kind list with component state/width checks in plan105; actual native
   extension/database acceptance remains. Retake is specified “where supported”; do not silently count it as built.
3. **User-authored Demo crop/fit.** Optional geometry/coordinate compatibility exists;
   semantic Save/Undo/recovery, controls and playback are incomplete. The excluded-
   target behavior remains an unresolved decision in plan070.
4. **Demo welcome/finish card acceptance.** Slice109 now implements optional
   authored card Screens, rich body creation/editing on original shared XML,
   Welcome action settings and fixed Finish actions. Screen copy confirmation
   accepts the actual native types; deletion/restore retains card bodies/actions.
   Mounted duplicate/delete reviews show the full payload with fixed title and
   confirmation/recovery rows. Native model/controller tests and synthetic browser
   checks pass. Authenticated PostgreSQL lifecycle/Undo/History, publication and
   public playback integration, full-editor and broader theme/zoom/touch acceptance
   remain unverified. These limits replace the earlier missing-code claim.
5. **Content metadata.** Slice108 adds bounded saved-native Document locale/tag
   decoding and independent duplication, retaining defaults `en`/empty tags.
   Atomic local expected-source editing and actor grouping now have native inverse
   preflight checks for valid peers and duplicate/tag-limit refusal. Live reviewed
   Apply and native admission now integrate with the collaboration hook and existing
   atomic history/Audit persistence. Original tags container and other structure
   remain guarded; native ownership reviews reject peer changes, including equal
   values and round trips. The mounted metadata form now retains local proposals, requires peer review,
   validates literal values, and guards navigation/Publish/history. Client-only
   desktop/narrow browser acceptance passes; actual database/socket and full-editor
   runtime acceptance remain unfinished. Reader authored text/alt and portaled presentation now use saved locale with
   English interface labels. HTML and native tagged PDF preserve it; Markdown
   records it without changing literal guide/media bytes. These bounded checks
   do not prove full release acceptance. Cover model/protection/copy/Publish/Restore collections now include strict
   image references. Native cover edits now verify same-Project originals before
   persistence; reviewed Apply/Clear, actor Undo and shared Library controls are
   mounted for both kinds. Publish repair focuses the chooser. Focused native/model
   checks and synthetic desktop/narrow browser checks pass; full authenticated
   editor/database acceptance remains unfinished. Reviewed Document emoji icon
   Apply/Clear/Discard, guarded native Undo/Redo, strict public/review validation,
   reader and HTML/Markdown/PDF presentation are locally implemented. Focused
   native/model suites, desktop/narrow synthetic component checks and native PDF
   rendering pass; full authenticated persistence and release coverage remain.
   Authorized Publish review now names missing cover images with strict client
   validation and blocked Publish; scoped synthetic dialog evidence passes. Saved
   covers now render in shared Document/Demo readers and HTML/Markdown/PDF exports.
   Focused checks and synthetic desktop/narrow browser evidence pass, including
   Demo readiness independent of cover failure; protected delivery and full release
   acceptance remain unverified. Working title/summary already exist.
Organization home (plan106) and Project home (plan107) now mount authorized totals,
recent private work and existing creation/resource paths. Project Capture opens
explicit extension guidance; it does not launch the extension automatically. Their
bounded component checks are separate from actual database/creation acceptance.

## Implemented code that still needs acceptance

- **Whole-Content Delete/Restore/recovery/purge:** routes, stores, room service and
  client controls exist. Real migration057-dependent mutation, race, public
  pause/reactivation and purge acceptance is not complete. Prepared code is not
  proof of that behavior; previously denied actions remain restricted.
- **Full editor and current distribution integration:** fresh Note 121 passes
  **9 tests / 812 assertions** through real HTTP/providers/PostgreSQL. Its identities,
  all 501 sealed inputs and exact cleanup are verified. It proves bounded Draft
  behavior; mounted two-account production editor124 records eighteen verified revisions and one refused inverse. Fresh125 verifies both older inverse refusals, bounded desktop/narrow/keyboard checks and normal early cleanup. Its two axe scans have zero violations/two incomplete categories; current Doop comparison is blocked by sign-in. Earlier124 scheduled cleanup failed and separate exact-owned recovery succeeded;125 does not reproduce the scheduled signal race. Full-editor acceptance for all-block duplication (slice094), broader mixed-feature Chapter
  fences (125 already verifies the two older Note inverse barriers), newer Overlay publishing/public playback and broader access/generation/
  failed-media boundaries still require appropriate actual checks.
- **Cross-product design/accessibility:** many individual Doop and scoped browser
  checks exist, but every required state/width/theme/keyboard/200% zoom combination
  has not been accepted. Do not replace this with a screenshot or passing build.
- **Self-hosted release:** configuration and local development work exist; a tested
  install, configured public origin/proxy, migration, operator backup/restore,
  reconnect and database-down/media-full/failed-migration recipe are unfinished.
- **Remote delivery:** small local commits exist; push/deployment remain restricted.
  No remote checkpoint or production-ready release is claimed.
- **Local database schema:** the fresh plan106 read-only EXPLAIN connected to the
  configured local PostgreSQL but failed with SQLSTATE42703: `contents.deleted_at`
  is absent. Plan105 recents and plan106/107 overviews require that lifecycle
  column. No migration, filter weakening or application write was performed;
  the previously recorded migration restriction still limits actual acceptance.

## Evidence and ongoing work

Latest required `bun run check` exits 0 in
/tmp/ossie-project107-complete-workspace.log; that command runs workspace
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
