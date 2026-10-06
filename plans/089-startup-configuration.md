# Startup configuration before database work

Status: startup configuration checks verified locally; not a supported deployment or release claim.

## Purpose and governing rules

The current entry point connects/migrates before checking media configuration or the public origin, and production without a database starts the development scaffold. The existing self-hosting contract requires clear startup failure for invalid public URL/configuration and no insecure production defaults. Validate configuration before connection, migrations, maintenance or listener creation. Preserve optional database/origin development mode and existing localhost HTTP exception. Do not select a proxy/operator access model or introduce packaging, backup, migration execution or tenant UI.

## Small implementation

Add a pure startup configuration reader: production requires a database URL and explicit HTTPS public origin; supplied public URLs must be HTTP(S) root origins without credentials/path/query/fragment, with HTTP permitted only on existing development loopback hosts. Return the canonical origin for API/collaboration. Reuse existing media configuration validation, moving it before database work when a database is configured. Existing migration/verification/maintenance order after valid configuration remains unchanged. No schema, data relationship, permission, retention or public-route change.

## Verification

Use focused public-helper tests for accepted canonical origins and generic failures that omit configuration values. Exercise the real entry point in bounded child processes with synthetic configuration and an unsupported SQL-scheme constructor sentinel: invalid production/malformed/media configuration must exit before any database connection or listening. Never import/start a valid database-configured server, run migrations, use real credentials or contact PostgreSQL. Demonstrate development no-database health/readiness only with an owned ephemeral local listener if safe. No browser-visible UI change or Doop adaptation is required. Run relevant tests and `bun run check`, independent review, small local commits and explicit owned-process cleanup. Preserve previously denied fixtures/migrations/push and pending capture decisions.

## Verified implementation

Local `a97f14f` validates configuration before database construction/migration. Production requires database, explicit HTTPS public root origin and existing media-root configuration. Development keeps optional database/origin and the existing explicit loopback HTTP exception. Canonical public origin goes to API and collaboration; raw credentials/path/query/fragment/backslashes and normalized-away dot paths are rejected with generic errors. Existing media configuration validation precedes connection; database-dependent directory verification and maintenance retain their prior order. This does not execute or approve migration058 or any previously denied fixture.

Helper stub first fails0pass/3fail (`/tmp/ossie-startup-config-red-089.log`). A later raw dot-path regression independently fails2pass/1fail (`/tmp/ossie-startup-normalized-path-red-089.log`); raw root-authority validation fixes it. Final pure helpers pass3tests/43assertions (`/tmp/ossie-startup-config-final-unit-089.log`). Independent source review identifies the same dot-path gap and finds no further issue after correction.

The actual old entry reaches the unsupported synthetic SQL constructor before reporting missing public-origin configuration (0pass/1fail/3assertions, `/tmp/ossie-startup-entry-red-089.log`). The final actual-entry suite passes16tests/111assertions on handle42288 exit0 (`/tmp/ossie-startup-entry-final2-089.log`):15 invalid configuration cases reject before constructor/listening, and no-database development health200/readiness503 remains available. It uses only explicit synthetic environment values and an owned temporary cwd away from dotenv. Unsupported SQL protocol is a constructor sentinel, not a PostgreSQL connection or emulated SQL service. Every child has a deadline and is killed/awaited in cleanup; the exact temporary directory is removed. Default sandbox run passes the15 negative cases but development listener getsEPERM; that failed run is excluded, and the permitted exact test passes without a production workaround.

Required `bun run check` exits0 on actual handle41191 (`/tmp/ossie-startup-config-workspace-089.log`) after final production edits, with existing bundle-size advisories. Combined test count is19/154; no broad SQL server suite runs. Independent read-only entry-test review finds no concrete defect. Diff whitespace passes. No UI behavior changes, so no browser/Doop claim is made; the only live HTTP acceptance is owned no-database health/readiness. Successful PostgreSQL migration, storage writability, TLS/proxy, release/backup and deployment operation remain unverified. Local commits preserve pending capture decisions and prior denied boundaries; full application goal remains active.


## Listener port preflight follow-up

Current entry converts PORT with Number but does not validate it until listening,
after database construction/migration. Add a pure port reader before database
work. Preserve4000 default and port0 for an ephemeral listener; reject noninteger,
nonfinite and outside0–65535 values with a generic message omitting the input.
This selects no deployment/proxy policy and starts no real database. Meaningful
negative-entry tests use the existing unsupported-SQL constructor sentinel and
must reject before construction/listening; pure tests cover valid boundaries.
Run only selected negative cases, then relevant checks and bun run check.

Acceptance: the original entry failed all five invalid-port cases by reaching the
unsupported SQL constructor first (`/tmp/ossie-startup-port-entry-red-089.log`).
The port reader now runs before configuration, storage and SQL work. Selected
port/configuration tests pass21/151; combined port and font-delivery checks pass
23/189 with four unrelated cases filtered out
(`/tmp/ossie-port-font-delivery-focused-090.log`). No listener or SQL connection
ran in this follow-up. Independent source review found no actionable defect.
Final `bun run check` exits0 on handle66473
(`/tmp/ossie-port-font-delivery-workspace-090.log`), with existing bundle-size
advisories. Valid database startup and deployment remain unverified.

## Portal shell readiness follow-up

The current readiness route can report ready after SELECT1 even when the built
portal index is absent and every portal page returns503. Extract the existing
Request response boundary, preserve missing-database/database-unavailable priority,
and require a readable nonempty regular portal index before reporting ready.
This is a narrow service check, not release readiness or verification of every
asset, media writability, proxy, PDF runtime or schema compatibility. No UI,
Doop, schema, tenant data, security/privacy decision, deployment, real SQL or
listener is involved. Test observable Responses against owned synthetic files
and a database probe callback; the callback models only reachability. Confirm
the absent-build regression before fixing it, then focused checks, independent
review and required bun run check.

Acceptance: the extracted old readiness boundary reproduces healthy-database plus
absent shell as200 (1pass/1fail, `/tmp/ossie-readiness-shell-red-089.log`).
The final helper requires a readable nonempty regular shell using a one-byte
read and closes its descriptor on every path. The index path is shared with
portal fetch; missing database/database failure retain priority. Missing, empty,
directory, valid and subsequently removed real synthetic files plus generic
database failures pass2tests/13assertions. Adjacent startup/font checks give
8/105 (`/tmp/ossie-readiness-shell-final-089.log`). Independent source review
finds no actionable defect. Final required bun run check exits0 on39750
(`/tmp/ossie-readiness-shell-workspace-089.log`), with existing bundle warnings.
No SQL, listener, migration or deployment ran. Permission/FIFO behavior and
complete assets/rendering are not established by these tests.
