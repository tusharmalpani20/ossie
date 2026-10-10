# Clean local manual E2E setup

User requests a clean complete project setup and exact manual verification list.
Preserve current source, unrelated capture-choice test, existing ossie_rebuild
database and media. Use existing main checkout, frozen dependency installation
and required check; no new worktree or product changes. Provision a distinct
empty local database and dedicated nonprivileged application role using existing
authorized local provisioning identity; install existing ULID, apply all current
migrations. Keep random credentials in ignored0600 `.env.e2e.local`, separate0700
media under ignored storage/e2e. No seeded account/Organization: user exercises
first signup. No delete/reset command or existing-data migration.

Use existing built Portal/API/collaboration entry on loopback4000 with canonical
development origin http://127.0.0.1:4000. This is one normal same-origin server;
no Vite or TLS production claim. Rebuild installed extension bundle. Check actual
database inventory/empty account data, media readiness, health/ready, generated
resources and anonymous entry at desktop/narrow. Leave exactly one explicitly
requested clean test server live with owned process/session and start/stop guide.

Manual checklist covers roles/isolation, authoring/Undo/history/collaboration,
real installed capture/native grants/restart, immutable publication/link/embed,
exports/analytics/themes/delete/restore, keyboard/narrow/zoom. Native Chrome
actions are user checks; PDF ENOSPC remains a separately constrained fault test,
not a request to fill the host disk. No remote push or denied-path retry.

## Prepared and verified

Frozen install exits0/no changes. Required check session80274 exits0; four types
and Portal/extension builds pass, existing large-chunk advisory only. Local
existing provisioning identitytm has CREATE DATABASE/superuser; existing
postgres catalog collation-version warning is observed, not changed. New DB
uses template0/C locale. Random dedicated role/database
`ossie_e2e_20261010_a33f3e42` created with nonprivileged app role; ULID installed.
Credentials exist only in ignored0600 `.env.e2e.local`.0700 media root is
`storage/e2e/ossie_e2e_20261010_a33f3e42/media`.

Root-reviewed temporary setup helper snapshots all95 existing main tables and
168 original/thumbnail byte hashes before/after provisioning: exact unchanged.
Existing migrate runner exits0 on isolated config; verifier confirms73 exact
ledger names, zero Users/Organizations/Projects/Contents/Captures, empty media,
private modes and no app superuser/create-role/create-database privileges.
Private safe setup/verification/preserved snapshot receipts stay under ignored
`storage/e2e/ossie_e2e_20261010_a33f3e42`; no source/user-file mutation.

Existing built entry starts in owned session23357 at127.0.0.1:4000. Health,
readiness, Portal and well-known extension discovery200. Only4000 listens; no
Vite services. Native browser `ossie-e2e192-root` renders anonymous signup at
1280×900/390×844; root views `/tmp/ossie-e2e192-{desktop,narrow}.png`, no account
submitted, QA browser closed. Live process identity and private stop script
are retained under the setup root. A sandboxed `/proc` read initially couldn't
see the process; authoritative live terminal/listener/escalated identity recheck
confirms the same server, with no duplicate restart.

[Manual checklist](../docs/manual-e2e-checklist.md) gives21 ordered checks,
expected outcomes, three synthetic account roles, extension exact origin and
start/stop instructions. Luna reporting reviewed governing permission/capture
contracts; root reviewed/edited the output. Actual manual user outcomes remain
unclaimed. Original full-goal blocked boundaries and pending remote approval are
preserved; the new doc commits are additional local work, not approved payload.
