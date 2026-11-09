# Self-hosted deployment contract

Status: later operational preparation, not an initial product feature. The current Bun/React scaffold is **not** a supported self-hosted release. One deployment serves multiple Organizations, with local PostgreSQL and local media storage first. The initial scope has **no operator interface and no built-in backup/restore workflow**. The sections below are future release-preparation notes, not screens or implementation requirements for the first product slice.

## Deployment configuration

Optional transactional email uses installation-owned Resend credentials and a
stable, independent queue-encryption key. The public portal origin supplies all
email links. See [email configuration and operations](email.md). Copyable
invitations and existing authentication remain usable without a mail provider.

Configuration belongs to the installation, not an Organization theme or Project. Read secrets from environment or a protected operator-managed secret source; never expose raw values through portal HTML, logs, API responses, screenshots, or support exports. Initial configuration is outside the product UI. Future authorized diagnostics may show **set/missing/needs restart** and non-secret effective values.

| Setting | Purpose and validation | User-facing safe status |
| --- | --- | --- |
| Public base URL | Absolute HTTPS origin used for sign-in callbacks, shared Links, Embed code, and extension discovery; localhost exception for development | Origin only; valid/invalid/mismatch with request host |
| Server bind address | `SERVER_BIND_ADDRESS`, default `127.0.0.1`; explicit IPv4 or unbracketed IPv6 literal for the Bun upstream; validated before SQL | Installation configuration only; no tenant status surface |
| Database URL | PostgreSQL connection and migration target | Connected, migration pending, unreachable; never reveal credentials |
| Local media root | Durable directory for Project Media Assets and generated output | Writable, low space, full, unavailable; do not reveal private paths to tenant users |
| Session credential handling | Opaque database-backed login sessions use independent fully random credentials; invitation and extension one-time codes also use random expiring credentials. A stable environment signing secret is needed only if another signed payload is later introduced. | Future diagnostics may show configuration state without revealing credentials; no scheduled rotation UI now. |
| Trusted proxy/origins | Correct scheme/host behind reverse proxy, allowed extension origins, and embed frame policy | Effective public origin and allowed policy summary |
| Mail delivery | Not required for the initial copied-link invitation flow | No mail configuration gate for first launch |
| Telemetry/analytics | Initial per-link views, step progress, and completion; Project-lifetime retention | Collection status in future diagnostics; no initial operator UI |
| File/export limits | Server-enforced deployment-configurable 25 MB default per PNG/JPEG/WebP/GIF upload; access-controlled temporary export storage and job concurrency | Effective limits, used space, warning threshold |

The exact environment variable names and defaults should be documented only after the runtime implements them. An example config must use synthetic values, never local credentials copied from another installation. Startup should fail clearly on an invalid public URL, incompatible database, unwritable media root, or a secret actually required by an implemented signed payload; it must not require a signing key solely for opaque database sessions or run with insecure silent defaults in production.

[Slice089](../plans/089-startup-configuration.md) validates public-origin/production requirements and existing media configuration before connecting or migrating. `NODE_ENV=production` requires `DATABASE_URL`, explicit HTTPS `PUBLIC_BASE_URL` and `MEDIA_ROOT`; supplied public bases are root origins without credentials/path/query/fragment. Development preserves optional database/origin and explicit loopback HTTP. This is startup configuration validation, not proof of database compatibility, media writability, proxy operation or release readiness; those gates remain below. The listener port is validated before database work. `/api/health` reports process liveness; `/api/ready` requires configured/reachable PostgreSQL and a readable nonempty regular built portal index. It returns a generic503 when either prerequisite is unavailable. Later slices117/120 add live collaboration ownership and private media-directory access checks; this narrow service check does not establish complete built assets, available upload capacity or release readiness.

The implemented True Redaction renderer reads `MEDIA_REDACTION_MAX_DECODED_BYTES` (default `67108864`, minimum `4`), `MEDIA_REDACTION_MAX_FRAMES` (default `1000`), and `MEDIA_REDACTION_TIMEOUT_SECONDS` (default `30`). Values must be positive safe integers. The decoded-byte and frame bounds include expanded animation frames; generated originals and thumbnails each use `MEDIA_MAX_FILE_BYTES`. One renderer runs at a time per server process; a busy renderer returns a scoped service error. These limits protect derivative generation and do not prevent reading an already retained original because today's upload limit is lower. Configuration examples are in [`.env.example`](../.env.example); this runtime configuration does not establish supported self-hosted release readiness.

Database readiness now has a three-second deadline and returns the same generic
`database_unavailable`503 on timeout. One persistent probe shares SELECT1 across
concurrent checks. Timeout requests best-effort cancellation once; a stuck query
keeps its slot until actual settlement, and later checks fail immediately rather
than accumulating queries. A late result cannot make an expired check ready.
This bounds the database check, not filesystem stalls or complete service/release
readiness. [Plan117](../plans/117-database-outage-readiness.md) now independently
verifies actual loss/restart of a separately owned PostgreSQL cluster. Production
readiness also checks its pinned collaboration backend/advisory lease within the
same three-second deadline. Reachable ordinary SQL cannot make a process with a
lost, missing or closed collaboration owner ready: it returns generic
`collaboration_unavailable`503. Database failure retains priority. A fresh Bun
restart reacquires ownership; no automatic old-room revival is implemented.
Root1/39 actual assertions and32/247 focused checks pass, preserving saved rows
and refusing persistence of an unacknowledged outage edit. This is controlled
database shutdown/recovery evidence, not a real network-blackhole cancellation,
filesystem stall, disk-full or migration rollback proof. The broader storage and
deployment gates remain required.

[Plan120](../plans/120-live-media-readiness.md) adds live read-only private
media-root checks under the same SQL/collaboration three-second deadline.
Missing/non-directory/symlink/public or inaccessible roots return generic503
`media_storage_unavailable`; valid restored permissions can recover200. The
probe checks current read/write/search access and directory identity, changes no
files/SQL and retains one timed-out filesystem task until actual settlement.
Startup's write/sync/remove remains separate. Actual non-root permissions and
production-entry loss/restoration pass35/234 plus1/29; required checks pass.
This cannot guarantee free capacity or future writes; complete asset availability,
actual full disks/readonly mounts/network filesystem stalls remain unverified.
Existing maintenance may independently recreate a missing root. Plan146 below adds portal artifact
inspection to the dependency deadline. No operator UI is supplied.

[Plan146](../plans/146-portal-build-readiness.md) now additionally checks the
built portal under the same3s readiness deadline after SQL, collaboration and
media. Build with `bun run build` and preserve the entire portal dist directory,
including hidden `.vite/manifest.json`, when packaging or copying it. The private
manifest is not served by the asset routes. Actual index module/stylesheet URLs
must agree with its bounded metadata; every declared JS/CSS/chunk/font must be
regular, readable and nonempty. Missing/incoherent files or observed directory
replacement return generic `portal_build_unavailable`503; restored coherent
files recover200. One pending task retains ownership through actual filesystem
settlement after expiry. Actual built-output10/148 and focused14/111 checks pass
with required workspace check. This is availability, not a file-integrity or atomic
deployment check; copied public files, OS filesystem stalls/capacity and the
broader supported-platform/TLS/installation gates remain.

[Plan148](../plans/148-explicit-server-binding.md) makes the Bun upstream binding
explicit through `SERVER_BIND_ADDRESS`. Absence defaults to IPv4 loopback for the
same-host proxy. Supplied values must be IP literals: blank, hostname, URL, port,
bracketed IPv6 and zone-identifier values fail generically before SQL construction
or migration. Wider addresses are explicit operator choices; a separate-container
or remote proxy needs a suitable reachable address and deployment network policy.
`PUBLIC_BASE_URL` remains the independent canonical HTTPS origin. The startup log
reports the actual listener URL. Linux-owned kernel sockets establish actual
default/explicit IPv4 and IPv6 loopback binding; actual production PostgreSQL/nginx
HTTPS and authenticated wss forwarding pass. This is one local configuration,
not a firewall, container, DNS or supported-platform/deployment proof.

## Implemented Document export runtime

HTML, Markdown and PDF share server-process admission and selected-media bounds. `EXPORT_MAX_ASSETS` defaults to `256` (maximum `4096`), `EXPORT_MAX_INPUT_BYTES` to `67108864` (maximum `536870912`), `EXPORT_MAX_OUTPUT_BYTES` to `100663296` (maximum `268435456`), and `EXPORT_MAX_CONCURRENT` to `2` (maximum `16`). These settings require positive safe integers. Preparation returns a scoped error when a bound or admission limit is reached; it does not create a durable job or output in the media root.

Image rendering reads `EXPORT_MAX_RENDER_BYTES` (default `268435456`, maximum `536870912`), `EXPORT_MAX_RENDER_FRAMES` (default `1000`, maximum `10000`), and `EXPORT_RENDER_TIMEOUT_SECONDS` (default `30`, maximum `120`). Markdown reserves peak sequential image work; PDF also fences aggregate decoded display images. Cancellation waits for an active bounded native image stage to finish before discarding its result and releasing admission.

PDF additionally requires an operator-installed Chromium executable, selected by `PDF_CHROMIUM_EXECUTABLE` (default `/usr/bin/chromium`). Run the portal under a non-root account with the Chromium OS sandbox available, a writable private temporary directory, and the browser's required system libraries. There is no fallback that disables the sandbox. Missing or unusable Chromium fails PDF preparation with a scoped administrator-action message; HTML and Markdown remain available. Playwright Core is pinned to `1.63.0`; local verification uses Chromium `152.0.7977.82`, not a supported-platform compatibility matrix. The six bundled theme font pairs are used for printing; install appropriate system fallback fonts for characters outside their coverage. Required font/image failures refuse the PDF instead of delivering a silently incomplete copy.

`EXPORT_PDF_TIMEOUT_SECONDS` defaults to `60` and accepts positive integers up to `300`. This covers PDF preparation; cleanup can add Playwright's bounded graceful-close period of up to 30 seconds. Each admitted PDF gets a fresh sandboxed browser with a minimal environment and only exact generated in-memory resources. It receives no application credentials or tenant origin, and foreign requests are blocked. The PDF is read through a bounded native stream. Generated documents/media/PDF remain in memory; Chromium's owned temporary profile is removed before admission is released on success, cancellation or deadline. These verified runtime boundaries do not establish production-ready deployment, backup/restore or operating-system resource isolation.

## First start and upgrades

[Plan174](../plans/174-fresh-https-invitation.md) now composes the fresh source
install/build with actual current production entry behind local nginx HTTPS.
All73 migrations, exact generated resource bytes/MIME, authenticated wss,
immutable public media/Embed and native invitation-URL signup/explicit Member
acceptance pass. No Project membership is inferred; exact Audit/tenant refusals
and source/generated conservation pass. Owned database/process/root retirement
and required original check pass. This is Linux x64/Bun1.4.0 local ephemeral-CA
evidence; browser-only certificate bypass, clipboard Copy, clean OS/platform,
public certificate, installed extension and supported release remain qualified.

[Plan167](../plans/167-fresh-source-cold-start.md) composes the fresh installation
below with actual startup of that exact workspace against an empty dedicated
database. All73 migrations, actual generated Portal resource bytes/MIME, normal
HTTP signup/Organization creation and reciprocal Organization isolation pass.
Post-start source/generated conservation, owned process/listener/SQL retirement
and independent database/root cleanup pass; the main database remains72. The
extracted standalone install regression and final original workspace check pass.
This closes the fresh-install-to-startup gap on current Linux x64/Bun1.4.0 with
development HTTP. It does not establish clean OS provisioning, production TLS,
browser forms, complete tenant authorization, native extension or supported release.

[Plan166](../plans/166-fresh-source-dependency-install.md) independently verifies
fresh dependency installation and build on Linux x64/Bun1.4.0: an allowlisted
source copy with no dependencies/prebuilds and an empty private cache installs206
locked packages, using frozen lockfile and ignored lifecycle scripts. Native Sharp
pixels, all four typechecks, both builds and generated fonts/notices/assets pass.
Original source/lock bytes stay unchanged; owned processes/files are removed.
This current-host test requires absent global package config and a minimal child
environment. It is not a general operator configuration recipe, clean OS proof,
startup/TLS/native-extension check or supported self-hosted release. The separate
158 startup proof below still uses provisioned dependencies.

[Plan158](../plans/158-relocated-source-installation.md) verifies an explicit copied
source workspace and provisioned dependencies on the current Linux/Bun machine.
Its copied root entry starts against an empty dedicated PostgreSQL database,
applies all72 migrations, serves actual built JS/CSS/fonts/brand/notices bytes and
MIME, and admits normal HTTP signup plus the first Organization/Admin. Source
and copied byte receipts remain unchanged; owned process/listener/database/private
roots are cleaned and independently checked. This uses development loopback HTTP,
not a clean dependency install, production TLS, browser UI or supported release.

[Plan116](../plans/116-local-https-proxy-acceptance.md) verifies the actual
production entry behind a local nginx TLS proxy, including all72 migrations,
secure sign-in, canonical URLs, authenticated wss editing, immutable public
media and desktop/narrow App/Embed rendering. Root1/82 and required workspace
checks pass. The [local HTTPS reference](local-https-reference.md) records the
tested configuration and runtime versions, explicit HTTP/wss CA trust,
browser-only certificate bypass and unverified upstream network isolation.
This supersedes the lack of local proxy evidence below; supported release,
installed extension/reconnect and the broader failure gates remain unfinished.

An operator prepares PostgreSQL, a durable media directory, the public origin, and a reverse proxy/TLS endpoint, then runs schema migrations and starts Bun. A signing secret is configured only if an implemented feature needs one. The first normal user uses the UI to sign up and create an Organization; other users can create their own Organizations on the same deployment. No seeded Organization or old Ossie data is required. Document exact commands, package/runtime versions, health checks, migration behavior, and rollback constraints once implementation exists.

On upgrade, verify the new binary/schema compatibility before switching traffic. Database and media files must be backed up as one consistent recovery point because Drafts, Publications, and Links refer to media IDs. A migration failure should stop startup or enter a safe maintenance state rather than serve mixed schema behavior. Do not report “healthy” merely because the HTTP port responds.

Actual isolated PostgreSQL entry acceptance in slice089 now verifies all71
migrations, a private0700 media root with completed write/remove probes, and
health/readiness responses. A regular file configured as the media root prevents
listening. This verifies the local startup path, not ongoing disk capacity,
complete asset delivery, deployed TLS/proxy or a supported release.

[Plan123](../plans/123-failed-upgrade-rollback.md) now verifies controlled
failed-upgrade rollback through the actual production entry against a disposable
schema. A final072 index collision rolls back all pending071/072 DDL and ledger
entries, conserves every original owned table row and leaves the media directory
untouched. Startup exits before listening. Removing the owned fault permits
current72 readiness and the same authenticated saved Document/Demo reads.
Actual1/118, required checks and independent fixture/lease cleanup pass. This
adds no rollback of already committed upgrades, media-byte conservation, full-
disk/readonly-mount proof or supported-release claim. No operator UI is added.

## Deferred backup and restore preparation

Future operator backup instructions must include PostgreSQL data, local media originals and derived assets, configuration needed to reproduce public URLs, and any implemented signing secrets under operator custody. Opaque session records are database data; no separate session-signing key is required. Never package secrets into a convenience download exposed to an Organization Admin. Restore verification uses synthetic data to confirm:

1. Multiple Organizations remain tenant-isolated.
2. Drafts, audit history, immutable Publications, shared Links, and their media references resolve.
3. Generated Links use the intended public base URL after restore.
4. Revoked/expired access rules and per-link analytics records remain consistent with retention policy.
5. The extension can reconnect to the restored instance without silently treating it as a different deployment.

Changing the public base origin can break existing copied Links and extension connections. Initial Ossie provides no automatic migration or redirect. Generate new URLs from the current configured base and require the extension to reconnect explicitly to a changed origin. An operator must plan an external redirect or user communication before a production move; no built-in origin-migration capability is promised.

[Slice112](../plans/112-local-backup-restore-acceptance.md) now verifies a bounded
stopped-source synthetic restore using actual PostgreSQL tools, full application
table/media hashes and restored HTTP/collaboration services. Two Organizations,
saved Draft versus immutable Publication, History/Audit, protected originals and
derivatives, active/revoked/expired Links, analytics and preserved old/fresh
extension server credentials pass. This is opt-in test evidence, not a backup UI,
online-backup recipe, TLS/proxy or installed-extension/browser acceptance, or a
supported release. Disposable databases and private archives are removed.

## Deferred operator status and settings surface

Only **Organization settings** is part of the initial product UI. Instance status is a deferred operator surface; any existing Doop frame for it is a future proposal. Deployment-wide database, storage, secret, and proxy status must not be leaked to Organization Admins. An operator-only access model remains Open for that later surface.

Any later operator status page or equivalent diagnostics should show instance label and effective public origin, portal/API health, PostgreSQL connectivity/migration state, local media writability/capacity, session-store health, analytics collector state, backup recency if the product truly tracks it, and extension compatibility. Every status has last-check time and a direct action: retry check, view safe setup instructions, or go to the specific operator setting. Status language distinguishes **healthy**, **degraded**, **unconfigured**, **unreachable**, and **checking**. A gray “unknown” value must not appear healthy.

Do not render a raw secret, DB URL, filesystem path, private token, or full environment dump. Copy diagnostic summary omits sensitive fields by default. An Organization theme change cannot edit deployment-wide configuration.

## Failure states

| Condition | Visible operator message | Safe next action |
| --- | --- | --- |
| Missing public URL | Links and extension discovery cannot be generated reliably | Set a valid origin, restart if required, rerun check |
| URL/proxy mismatch | Generated links may use the wrong scheme/host | Inspect trusted proxy/TLS configuration; do not silently rewrite existing Links |
| Database down | Drafts, memberships, and link state unavailable | Retry check and inspect PostgreSQL; serve maintenance/error state |
| Migration pending/failed | Runtime and schema are incompatible | Run/repair migration before serving; preserve backup |
| Media root unwritable/full | Capture/upload/export may fail; existing referenced files must remain readable | Restore permissions/free space, retry; never delete referenced assets automatically |
| Session store unavailable | Sign-in and authorization may fail | Restore PostgreSQL/session availability; do not infer a missing signing key |
| Analytics collector failed | Visits may not be collected, distinct from a true zero | Show temporary collection failure or delayed state in authorized analytics views; there is no per-Link tracking-off control |
| Backup stale/unknown | Recovery confidence is weak, not a data-loss assertion | Run and test an operator-managed backup |

For all failures, provide a timestamp and state what is confirmed versus inferred. Do not promise a save, export, or public reader works when a dependent service is degraded. A tenant user sees a scoped service error, not deployment internals.

## Storage and tenant boundaries

All durable records carry Organization and Project scope. Media paths and retrieval routes derive authorization from database ownership, not a guessable filename or ULID. An export is scoped to the same Project and protected while temporary; published media uses the Link authorization path. Original captured media is immutable; garbage collection cannot remove media referenced by Drafts, audit-restorable states, or Publications. Local disk is the first backend; an object-storage adapter is future work and must preserve identical authorization and retention semantics.

## Required proof before release

Before claiming a production-ready self-hosted release, document and test clean install, sign-up/Organization creation, second Organization isolation, copied invitation flow, capture and local media save, Publish/Link/Embed from configured public origin, migration, operator-managed backup and restore, and extension reconnect. Test media-full, database-down, invalid-origin, proxy mismatch, and failed migration states. Key rotation is tested only if a signed-payload feature later requires a key. Check desktop/narrow status UI, keyboard and 200% zoom if such UI exists. A Doop frame or passing build alone does not prove self-hosted operation.

**Deferred operational design:** operator identity/access model, exact backup tooling, supported reverse proxies/TLS deployment recipe, and production upgrade/rollback support. Initial origin migration is explicitly absent, media upload defaults are accepted, and no scheduled signing-key rotation feature is planned. The initial analytics and Project-deletion retention decisions are recorded in [accepted decisions](accepted-decisions-2026-10-01.md). Resolve deferred operator choices before claiming the corresponding capability.
