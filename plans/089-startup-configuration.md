# Startup configuration before database work

Status: implementation in progress; not a supported deployment or release claim.

## Purpose and governing rules

The current entry point connects/migrates before checking media configuration or the public origin, and production without a database starts the development scaffold. The existing self-hosting contract requires clear startup failure for invalid public URL/configuration and no insecure production defaults. Validate configuration before connection, migrations, maintenance or listener creation. Preserve optional database/origin development mode and existing localhost HTTP exception. Do not select a proxy/operator access model or introduce packaging, backup, migration execution or tenant UI.

## Small implementation

Add a pure startup configuration reader: production requires a database URL and explicit HTTPS public origin; supplied public URLs must be HTTP(S) root origins without credentials/path/query/fragment, with HTTP permitted only on existing development loopback hosts. Return the canonical origin for API/collaboration. Reuse existing media configuration validation, moving it before database work when a database is configured. Existing migration/verification/maintenance order after valid configuration remains unchanged. No schema, data relationship, permission, retention or public-route change.

## Verification

Use focused public-helper tests for accepted canonical origins and generic failures that omit configuration values. Exercise the real entry point in bounded child processes with synthetic configuration and a disposable local connection sentinel: invalid production/malformed/media configuration must exit before any database connection or listening. Never import/start a valid database-configured server, run migrations, use real credentials or contact PostgreSQL. Demonstrate development no-database health/readiness only with an owned ephemeral local listener if safe. No browser-visible UI change or Doop adaptation is required. Run relevant tests and `bun run check`, independent review, small local commits and explicit owned-process cleanup. Preserve previously denied fixtures/migrations/push and pending capture decisions.
