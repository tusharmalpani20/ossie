# Local database and media restore acceptance

Status: bounded local restore acceptance verified; no supported deployment claim.

## Purpose and scope

Verify the stopped-source recovery point required by the self-hosting contract.
Existing migration backups validate archives but do not serve restored application
data with its copied media. This adds an opt-in test, not an operator/product UI or
an online-backup policy. Governing rules are product isolation, immutable originals,
Draft/History/Publications, distribution access/analytics and deployment identity
in `docs/product-spec.md`, `docs/authoring-spec.md`, `docs/distribution-spec.md`,
`docs/architecture.md` and `docs/self-hosting-spec.md`.

Use two entirely separate operator-provisioned local databases, each owned by the
existing app role with the documented ULID extension. Dedicated source/restore
variables must have distinct guarded names and empty-table preflight; never fall
back to main or use a schema/public fallback. No existing migration, production
code, media policy, global role, origin relocation or deployment changes.

## Synthetic source

Two Users, Organizations and Projects hold a captured Document and Demo. Include
one Document True Redaction derivative, actual Publish/Links and accepted analytics.
A real saved native edit after Publish distinguishes mutable Draft from immutable
copy. Bound active, separately revoked and genuinely expired Links. Check current
portal/extension sessions and cross-Organization denial through actual APIs.

Complete service/API listeners use the same synthetic HTTPS configured origin
over owned local HTTP transport. This checks origin construction and server
protocols; it does not establish TLS, browser cookies or installed extension UI.
No browser-visible UI changes or new Doop frames are needed.

## Coherent recovery and security

Finish writes, close all providers/services/listeners and pools, and confirm source
writers retired before snapshot/dump/copy. Record exact sorted application-table
counts/hashes and media key/byte hashes without printing rows or credentials.
pg_dump creates a private0600 custom archive under0700. Preinstalled ULID is an
explicit prerequisite; exclude only that extension, retaining application tables.
pg_restore uses app-role credentials, no owner/ACL/comments, one transaction and
exit-on-error against only the empty target. Keep credentials in protected files
or child environment, never URL arguments or transcripts. Bound and await native
tool processes on every path.

Copy bounded verified originals, derivative and thumbnails into a separate private
root. Compare complete table/media hashes after restore before target services or
new writes. Then verify original/private/public access, native retained History,
Draft versus Publication, active/revoked/expired rules and persisted analytics.
Preserve deployment identity and old/fresh extension server-protocol credentials;
do not regenerate identity or silently relocate the origin.

## Verification and delivery

Use one new opt-in server test with synthetic records and exact owned cleanup.
Absent dedicated configuration skips without SQL. Report any product defect
before production fixes. Nested cleanup retires child tools/listeners/pools/media/
archive; the coordinating agent reviews plain exact-name database removal and
private env deletion. Independently verify absence and main ledger71 preservation.
Run affected tests, required `bun run check`, review results and make small local
commits. Keep unsupported machine/extension installation, TLS/proxy, full browser
flows, storage-full/failure, online backup, globals and supported upgrade/release
claims separate from this bounded evidence.

## Result — 8 October 2026

Local `3a3f20a` adds the guarded opt-in test. Both the first cohort and the root's
fresh final cohort pass one test/153 assertions. The final test uses independently
provisioned empty source/restore databases, actual PostgreSQL18.6 tools and the
complete local API/collaboration service. Source writers retire before backup;
all application table counts/hashes and six media byte/key hashes match before
restored services or fresh writes. Native saved post-Publish edits, retained
History/Audit, immutable copies, active/revoked/actually expired Links, analytics,
foreign-Organization denial and old/fresh extension server credentials pass.

Root's required `bun run check` exits0; absent dedicated configuration safely
skips the test without SQL. Two synthetic provider-close4003 diagnostics occur
after saved edit acknowledgment and are teardown observations. No product defect
or production implementation change resulted from this slice.

Root independently verifies expected synthetic counts and zero other backends,
then uses plain exact-name dropdb to remove all four cohort databases. Both
private environment directories and all owned archive/media directories are
removed; independent database-prefix count is0. Main ledger remains71. Safe
logs: `/tmp/ossie-backup-restore-root-112.log`,
`/tmp/ossie-backup-restore-workspace-112.log`,
`/tmp/ossie-backup-root-cleanup-112.log` and
`/tmp/ossie-backup-agent-cleanup-112.log`. Source review and the first cohort
limitations are recorded in `/tmp/ossie-backup-restore-proof-112.md`.

This closes stopped-source synthetic restore verification only. Supported
installation/upgrade/rollback, online backup, operator role provisioning,
origin relocation, TLS/proxy and installed extension/browser acceptance remain
separate. The complete application goal continues; commits remain local.
