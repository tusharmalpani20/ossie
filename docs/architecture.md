# Architecture

Ossie is one Git repository and one Bun workspace. The portal and browser extension are React applications built with Vite. The portal's production assets and its secure HTTP routes are served by `Bun.serve`, without a separate Fastify service.

| Folder | Responsibility |
| --- | --- |
| `apps/portal` | Portal UI and Bun HTTP server |
| `apps/extension` | Browser extension UI and future capture runtime |
| `packages/ui` | Shared themed components and semantic style tokens |
| `packages/shared` | Types and validation shared across app boundaries |
| `docs` | Product and technical documentation |
| `plans` | Delivery plans |

PostgreSQL is the durable database. The local development database is `ossie_rebuild`, kept separate from the old Ossie database. It has the installed `pgx_ulid` implementation enabled as the `ulid` extension. Database-issued IDs can use its native type and generator; the JavaScript `ulid` package is available when a capture needs an ID before persistence.

`DATABASE_URL` belongs in the ignored `.env.local` file, never in Git. Only database credentials needed by this new app were carried from the old local environment. Old cookie and JWT secrets were not copied into a system that does not use them.

Turborepo is intentionally absent. Bun workspaces are sufficient for this two-app starting point.

The entry schema and route boundaries are now implemented; see [server documentation](../apps/portal/server/README.md) and [implementation status](implementation-status.md). PostgreSQL transactions atomically persist entry mutations and audit records. Session and invitation credentials are independent random values with only digests stored. Future collaboration remains unimplemented.

## Capture persistence boundary

The [slice 010 server boundary](../plans/010-immediate-capture-persistence.md) freezes Capture Session scope and serializes actor-scoped creation/action identities across extension logins. Multipart body reading and shared Sharp validation run before tenant locks while holding session/operation serialization; final Organization→Project→Capture Session locks and fresh database-clock checks authorize the commit. Screenshot file reservations are committed before the long transaction, held during exclusive writes/fsync, then removed atomically with the asset/event/reference/audit commit. Rollback or crash leaves durable cleanup jobs.

Project-local SHA reuse preserves existing metadata/source type; persistent `has_capture` supports screenshot filtering separately from temporary capture references. Discard releases protection without erasing confirmed Library assets. Thirty-day expiry cleanup scrubs private action metadata before bounded asset removal, preserves manual reuse and other references, records retention audit atomically and keeps stripped operation tombstones. Project dependency review/purge includes capture rows. Browser capture, durable local event recovery, Finish and collaborative Document/Demo structure remain unimplemented; discovery still reports `capture: false`.
