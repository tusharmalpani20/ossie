# Self-hosted deployment contract

Status: later operational preparation, not an initial product feature. The current Bun/React scaffold is **not** a supported self-hosted release. One deployment serves multiple Organizations, with local PostgreSQL and local media storage first. The initial scope has **no operator interface and no built-in backup/restore workflow**. The sections below are future release-preparation notes, not screens or implementation requirements for the first product slice.

## Deployment configuration

Configuration belongs to the installation, not an Organization theme or Project. Read secrets from environment or a protected operator-managed secret source; never expose raw values through portal HTML, logs, API responses, screenshots, or support exports. Initial configuration is outside the product UI. Future authorized diagnostics may show **set/missing/needs restart** and non-secret effective values.

| Setting | Purpose and validation | User-facing safe status |
| --- | --- | --- |
| Public base URL | Absolute HTTPS origin used for sign-in callbacks, shared Links, Embed code, and extension discovery; localhost exception for development | Origin only; valid/invalid/mismatch with request host |
| Database URL | PostgreSQL connection and migration target | Connected, migration pending, unreachable; never reveal credentials |
| Local media root | Durable directory for Project Media Assets and generated output | Writable, low space, full, unavailable; do not reveal private paths to tenant users |
| Session/signing keys | Protect sessions and public tokens where applicable | Present/rotation needed; never show value or fingerprint publicly |
| Trusted proxy/origins | Correct scheme/host behind reverse proxy, allowed extension origins, and embed frame policy | Effective public origin and allowed policy summary |
| Mail delivery | Not required for the initial copied-link invitation flow | No mail configuration gate for first launch |
| Telemetry/analytics | Initial per-link views, step progress, and completion; Project-lifetime retention | Collection status in future diagnostics; no initial operator UI |
| File/export limits | Media upload, temporary export storage, and job concurrency | Effective limits, used space, warning threshold |

The exact environment variable names and defaults should be documented only after the runtime implements them. An example config must use synthetic values, never local credentials copied from another installation. Startup should fail clearly on a missing critical secret, invalid public URL, incompatible database, or unwritable media root; it must not run with insecure silent defaults in production.

## First start and upgrades

An operator prepares PostgreSQL, a durable media directory, keys, the public origin, and a reverse proxy/TLS endpoint, then runs schema migrations and starts Bun. The first normal user uses the UI to sign up and create an Organization; other users can create their own Organizations on the same deployment. No seeded Organization or old Ossie data is required. Document exact commands, package/runtime versions, health checks, migration behavior, and rollback constraints once implementation exists.

On upgrade, verify the new binary/schema compatibility before switching traffic. Database and media files must be backed up as one consistent recovery point because Drafts, Publications, and Links refer to media IDs. A migration failure should stop startup or enter a safe maintenance state rather than serve mixed schema behavior. Do not report “healthy” merely because the HTTP port responds.

## Deferred backup and restore preparation

Backup instructions must include PostgreSQL data, local media originals and derived assets, configuration needed to reproduce public URLs, and signing/session keys under operator custody. Never package secrets into a convenience download exposed to an Organization Admin. Restore verification uses synthetic data to confirm:

1. Multiple Organizations remain tenant-isolated.
2. Drafts, audit history, immutable Publications, shared Links, and their media references resolve.
3. Generated Links use the intended public base URL after restore.
4. Revoked/expired access rules and per-link analytics records remain consistent with retention policy.
5. The extension can reconnect to the restored instance without silently treating it as a different deployment.

Changing public origin can invalidate existing copied Links and extension connections. A migration/redirect policy for an origin change is **Open** and must be decided before a production move.

## Deferred operator status and settings surface

Only **Organization settings** is part of the initial product UI. Instance status is a deferred operator surface; any existing Doop frame for it is a future proposal. Deployment-wide database, storage, secret, and proxy status must not be leaked to Organization Admins. An operator-only access model remains Open for that later surface.

An operator status page or equivalent diagnostics should show instance label and effective public origin, portal/API health, PostgreSQL connectivity/migration state, local media writability/capacity, session-key readiness, analytics collector state, backup recency if the product truly tracks it, and extension compatibility. Every status has last-check time and a direct action: retry check, view safe setup instructions, or go to the specific operator setting. Status language distinguishes **healthy**, **degraded**, **unconfigured**, **unreachable**, and **checking**. A gray “unknown” value must not appear healthy.

Do not render a raw secret, DB URL, filesystem path, private token, or full environment dump. Copy diagnostic summary omits sensitive fields by default. An Organization theme change cannot edit deployment-wide configuration.

## Failure states

| Condition | Visible operator message | Safe next action |
| --- | --- | --- |
| Missing public URL | Links and extension discovery cannot be generated reliably | Set a valid origin, restart if required, rerun check |
| URL/proxy mismatch | Generated links may use the wrong scheme/host | Inspect trusted proxy/TLS configuration; do not silently rewrite existing Links |
| Database down | Drafts, memberships, and link state unavailable | Retry check and inspect PostgreSQL; serve maintenance/error state |
| Migration pending/failed | Runtime and schema are incompatible | Run/repair migration before serving; preserve backup |
| Media root unwritable/full | Capture/upload/export may fail; existing referenced files must remain readable | Restore permissions/free space, retry; never delete referenced assets automatically |
| Session key missing/rotated | Sign-in or link verification may fail | Configure key; disclose session impact before rotation |
| Analytics collector off/failed | Visits may not be collected, distinct from a true zero | Show tracking off or delayed state in authorized analytics views |
| Backup stale/unknown | Recovery confidence is weak, not a data-loss assertion | Run and test an operator-managed backup |

For all failures, provide a timestamp and state what is confirmed versus inferred. Do not promise a save, export, or public reader works when a dependent service is degraded. A tenant user sees a scoped service error, not deployment internals.

## Storage and tenant boundaries

All durable records carry Organization and Project scope. Media paths and retrieval routes derive authorization from database ownership, not a guessable filename or ULID. An export is scoped to the same Project and protected while temporary; published media uses the Link authorization path. Original captured media is immutable; garbage collection cannot remove media referenced by Drafts, audit-restorable states, or Publications. Local disk is the first backend; an object-storage adapter is future work and must preserve identical authorization and retention semantics.

## Required proof before release

Document clean install, sign-up/Organization creation, second Organization isolation, copied invitation flow, capture and local media save, Publish/Link/Embed from configured public origin, migration, backup, restore, key rotation, and extension reconnect. Test media-full, database-down, invalid-origin, proxy mismatch, and failed migration states. Check desktop/narrow status UI, keyboard and 200% zoom where such UI exists. A Doop frame or passing build alone does not prove self-hosted operation.

**Later open decisions:** operator identity/access model, origin migration, secret rotation/grace period, exact backup tooling, media quotas, supported reverse proxies/TLS deployment recipe, and production upgrade/rollback support. The initial analytics and Project-deletion retention decisions are recorded in [accepted decisions](accepted-decisions-2026-09-30.md). Resolve later operational choices before claiming the corresponding capability.
