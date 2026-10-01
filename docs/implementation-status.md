# Implemented behavior

Updated 2026-10-02. Specifications and Doop frames remain targets unless listed here with runtime evidence.

## Foundation and entry

Shipped in this checkout: Bun workspace/server, React portal/extension scaffold, shared themed controls/fonts/brand assets, local PostgreSQL ULIDs, local sign-up/sign-in/sign-out, digest-backed opaque sessions, Organization creation and selection, and Admin-created copied invitations with explicit acceptance and revocation. Server-side Organization isolation and invitation permissions are enforced. Successful account, session, Organization, membership creation, and invitation changes persist their audit events in the same transaction.

Passwords currently require 12–128 characters; sessions have a 30-day absolute lifetime. Production cookies require HTTPS; local loopback development can use HTTP. Invitation links are role-fixed, single-use, seven-day credentials shown only at creation; accepting as an existing member consumes the credential without changing their role. Uncertain entry/invitation results offer authoritative checks before another mutation. Organization setup includes an editable URL slug as required by the accepted decision.

Evidence: six real HTTP/PostgreSQL tests, 69 assertions, using a disposable isolated schema and four connections; `bun run check`; actual Chromium account → Organization → invitation → new recipient sign-up → explicit acceptance → restricted Member view; server-confirmed revoke; 1280×800 and 390×844 screenshots; keyboard role Select and confirmation focus return; 640×400 reflow (equivalent CSS viewport to 200% desktop zoom). Accessibility checks found no violations on final account invalid, workspace, and unavailable-invitation states. A clipped confirmation sheet and missing invitation main landmark were found and fixed in shared/UI code.

## Projects and collections

Implemented: Organization-scoped Project creation with sole Owner assignment, actor-idempotent creation recovery, authorized search/pagination, measured windowed rows, overview access context, revision-checked name/description settings and independently confirmed slug changes. Owner/Admin identity permission is enforced on every request; Member settings are read-only. Conflicts preserve local proposals; focus/30-second permission refresh and navigation discard guards protect open settings. Mutations and audit commit atomically.

Evidence: 11 HTTP/PostgreSQL tests and 185 assertions; `bun run check`; browser creation, save, real stale conflict, slug confirmation and canceled/confirmed navigation; 121 local synthetic Projects, full-collection search, restored query/page size, six mounted rows on a 100-result narrow page and keyboard End at item 100. Desktop/narrow screenshots and 640×400 reflow were inspected. Settings and collection accessibility audits found zero violations; collection Select contrast required manual screenshot review. See [slice 003](../plans/003-projects-and-collections.md) for frames, scope and limitations.

## Project membership and ownership

Implemented: searchable/paginated/windowed direct roster and eligible candidates; Owner/Admin add/remove and one-Owner transfer, former Owner retained as Member; atomic audit/revision updates, same-tenant checks, fresh authority and serialized uncertain-result recovery. Members inspect a read-only roster. Access refresh clears revoked Project data and removes management controls after role changes.

Evidence: 17 PostgreSQL/HTTP tests, 303 assertions, `bun run check`; two-account browser add/remove/access refresh and transfer/settings authority, including a deliberately lost successful response reconciled from the server; candidate search beyond page one and keyboard windowing using 60 synthetic people; desktop/narrow screenshots. See [slice 004](../plans/004-project-membership.md).

## Organization member administration

Implemented: Admin-only searchable, role-filtered, sorted, paginated/windowed Organization roster; named promote/demote/removal confirmations; stale-role review; serialized uncertain-result checks; last-Admin protection and all-owned-Projects removal guard with searchable/paginated transfer links. Demotion retains direct Project membership/ownership. Removal atomically deletes Organization/direct Project memberships and records audit, retaining content and other-Organization account access. Self-access changes clear private management data. Ordinary Members get a restricted state without private roster identities/counts.

Evidence: 27 real HTTP/PostgreSQL tests, 526 assertions; `bun run check`; actual two-account Chromium promotion, ownership blocker/transfer, self-demotion, removal after deliberately lost successful response, retained other Organization, stale proposal, full collection search and keyboard windowing. Desktop/narrow and 640×400 reflow inspected. Roster audits found zero violations/incomplete checks; dialog audits had zero violations and two manual-review categories. Long Organization labels and shared option-panel overflow were found and fixed. See [slice 005](../plans/005-organization-members.md) for exact frames and limits.

## Invitation collections and recovery

Implemented: Admin-only full-collection ID/creator search, role/status filters, deterministic sort, exact counts, 25/50/100 pagination and windowed rows. Creation operations persist actor-scoped identity without a raw credential; authoritative lookup resolves an uncertain result across reloads. Recovered ready invitations require explicit revoke before replacement. Revoke recovery reads the exact target independently of collection filters. Permission refresh clears private data, URLs and pending operations. Session expiry is rechecked after Organization lock waits across administration and Project routes.

Evidence: 40 real HTTP/PostgreSQL tests, 746 assertions; `bun run check`; real Chromium lost-response creation/revoke recovery, stale acceptance, two-Admin permission loss, copy/hide, full search, query/Back, skeleton/error/Retry and empty states. With 119 synthetic invitations, a narrow 100-result page mounts five rows and keyboard End reaches item 100. Desktop/narrow and 640×400 reflow were inspected; final populated and empty accessibility checks reported zero violations/incomplete checks. See [slice 006](../plans/006-invitation-collections.md) for references, deviations and limits.

## Project deletion and restoration

Implemented: Owner/Admin-only dependency review, exact typed-name and stale revision/count checks, atomic 30-day soft deletion and restoration, management-only searchable/paginated deleted discovery, authoritative status recovery and active-route blocking. Ownership/memberships and unique identity remain during recovery. A bounded maintenance scan purges current owned rows after the deadline and retains only stripped actor/operation tombstones to prevent delayed creation retries recreating purged content. Unhandled foreign references roll back cleanup safely.

Evidence: all four HTTP/PostgreSQL suites pass, 55 tests / 1,046 assertions; the lifecycle suite contributes 11 tests / 271 assertions. `bun run check` passes. Two-account browser deletion/restore, true successful lost responses, stale review, ordinary Member clearing, Owner recovery after Organization demotion and restored Member access were exercised. With 31 synthetic deleted Projects, full search, page two, windowed End navigation and owned-Project recovery links work. Desktop/narrow confirmations and reflow were inspected; audit limits are recorded in [slice 007](../plans/007-project-lifecycle.md).

Documents, Demos, Publications, public Links and embeds remain unimplemented: their current dependency counts are zero. Media dependency counts now include actual assets and upload operations. Their future persistence/access/purge paths must extend the lifecycle boundary. No runtime public-Link resumption claim is made.

## Project Media Library

Implemented: Project-scoped PNG/JPEG/WebP/GIF uploads, immutable private originals, bounded static previews, actual format/decode/size validation, Project-local duplicate reuse, searchable/paginated/windowed collection, title/alt-text revision checks, original download, and Owner/Admin deletion of unused assets. Members may upload/read/edit. Every metadata/byte/operation route freshly authorizes access; removed access clears open private UI. Upload identities reconcile lost responses across reloads without persisting filenames or bytes. A durable cleanup queue handles rollback, deletion and Project purge; storage startup verifies actual write/sync/removal. The internal reference ledger protects future Draft/history/Publication assets, with no fabricated authoring references.

Evidence: five real HTTP/PostgreSQL suites pass, 69 tests / 1,246 assertions; Media adds 14 tests / 200 assertions with real filesystem cleanup, decoder, concurrent upload, expiry, role, reference and lifecycle checks. `bun run check` passes. Real Chromium checks cover four formats, invalid and oversized files, duplicate reuse, 34 synthetic assets, full search/page two, keyboard windowing, stale metadata, lost upload/save/delete acknowledgements, reload recovery, role demotion and removal, authority failure and list Retry. Desktop, 390×844 and 640×400 layouts were inspected. Final populated and empty accessibility checks found zero violations; upload dialogs also require manual review of inert guards/offscreen contrast. See [slice 008](../plans/008-project-media.md) for inspected frames, deviations and limits.

## Extension connection and destinations

Implemented: one verified deployment at a time, independent portal-approved extension sign-in, five-minute proof-bound one-time codes, digest-only server credentials, separate 30-day extension sessions and independent sign-out. A trusted Manifest V3 broker owns fixed-origin requests and restricts local credential storage to trusted contexts. Serialized recovery resolves uncertain approval/exchange/sign-out results; confirmed authority loss clears private display state even on storage-write failure. Authorized Organization/Project collections provide full search, pagination and windowed keyboard navigation. Discovery truthfully reports capture unavailable.

Evidence: 81 real HTTP/PostgreSQL tests / 1,415 assertions and 11 extension tests / 43 Bun assertions. Real unpacked Chromium checks cover recovered lost portal approval acknowledgement, independent sign-in, sequential isolated origins on ports 4000/4001, and Project pagination/search/keyboard navigation at 320 pixels. Localhost host permission was granted in extension settings. Final rebuilt-extension checks cover signed-out and signed-in worker reload with refreshed destination, local label editing, approval reload/revoke recovery, canceled-change focus return, real unreachable/incompatible responses, 320-pixel invalid-URL reflow and the inspected 380-pixel layout. The final accessibility check found zero violations/incomplete checks; `bun run check` passed. Native permission-prompt acceptance/denial and lost exchange-acknowledgement UI browser checks remain outstanding. The portal approval page composes inspected shared controls because no dedicated Doop frame exists. See [slice 009](../plans/009-extension-connection.md) and the [extension runtime guide](../apps/extension/README.md).

## Remaining ordered work

Extension immediate capture/Pause/recovery, Document and Demo collaboration/authoring/history/redaction, Publications/Links/readers/embeds, Document exports, minimal analytics, appearance settings, and verified self-host deployment remain unimplemented. No production-readiness claim is made.

The current Organization/invitation landing is an entry slice, not the full Organization overview. Its invitation administration now uses the shared server-paginated/windowed collection pattern. Only the default theme is exercised in these browser checks; six-preset appearance verification remains outstanding. Synthetic browser fixtures remain only in the local development database, never as production seed data.
