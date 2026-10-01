# Entry HTTP server

The Bun server applies the entry schema on startup when `DATABASE_URL` is configured. To apply it explicitly:

```sh
bun --env-file=.env.local scripts/migrate.ts
```

Use PostgreSQL with the installed `ulid` extension (`gen_ulid()`). The database URL stays in ignored `.env.local`. Production deployments set `PUBLIC_BASE_URL` to their canonical HTTPS origin, especially behind a reverse proxy. Same-origin POST requests require an exact Origin header and JSON content type; configure the reverse proxy to preserve that browser origin. HTTP credentials are permitted only for local development on localhost/127.0.0.1/::1. HTTPS receives Secure cookies; cookies always use HttpOnly and SameSite=Lax. Portal pages reject embedding and suppress referrers to protect invitation URLs.

Passwords currently require 12–128 characters and use Bun Argon2id. Sessions expire after 30 days and sign-out deletes the current session. Session and invitation credentials contain 256 random bits; only SHA-256 digests persist. Invitation credentials expire in seven days and are shown only upon creation. Explicit acceptance consumes the credential, including when an existing member accepts; their role stays unchanged. Meaningful account, session, Organization, membership, and invitation mutations commit with durable audit records. Selecting an Organization changes session context only.

Run the focused real HTTP/PostgreSQL tests:

```sh
bun --env-file=.env.local test apps/portal/server/api.test.ts
```

The suite creates a randomly named schema in the configured database, uses four database connections for races, and drops only that schema. It uses synthetic accounts and verifies credential/session lifecycle, tenant isolation, Admin checks, expiry/revoke/accept races, and audit rollback. The configured database user requires permission to create schemas for this suite. `bun run check` remains the repository-wide code/build check.

This slice supplies local accounts and copied invitations. Password reset, email delivery, member role/removal management, and extension handoff are later slices; this entry server is not a production deployment guide.
