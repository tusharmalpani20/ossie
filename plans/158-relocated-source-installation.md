# Relocated source installation acceptance

Status: bounded copied Linux/Bun source startup acceptance passes. This does not
establish a supported release, clean dependency install or installed extension.

## Contract and scope

Prove that an explicit Ossie source distribution can start outside the original
checkout, using the current Linux/Bun environment, an already provisioned locked
dependency snapshot, a coherent prebuilt portal, local PostgreSQL with pgx_ulid,
and an independently owned private media directory. Run the existing root
`bun run start` command from the relocated workspace. This is source execution,
not a compiled standalone binary, downloadable release, clean dependency install,
supported-platform matrix or production deployment claim.

The governing requirements are [product.md](../docs/product.md), the entry and
Organization flows in [product-spec.md](../docs/product-spec.md), media ownership
in [authoring-spec.md](../docs/authoring-spec.md), retained distribution resources
in [distribution-spec.md](../docs/distribution-spec.md), the Bun workspace and
PostgreSQL boundaries in [architecture.md](../docs/architecture.md), and first
start/configuration in [self-hosting-spec.md](../docs/self-hosting-spec.md).
[Start here](../docs/start-here.md) requires a verified self-host deployment recipe
before production claims. No operator UI, backup UI, container/service manager,
mail delivery, origin migration or new dependency belongs to this slice.

## Current source evidence

- Root [package.json](../package.json) declares Bun1.4.0, workspace package layout,
  build scripts and the source `apps/portal/server/index.ts` start command.
- [index.ts](../apps/portal/server/index.ts) resolves portal `dist` relative to its
  own module, migrates before listening, checks private media, owns collaboration,
  and serves assets, brand and both license-notice trees.
- [database.ts](../apps/portal/server/database.ts) reads ordered SQL from its
  module-relative `migrations` directory and records exact migration names.
- Existing [entry tests](../apps/portal/server/startup-entry.test.ts) and
  [PostgreSQL startup tests](../apps/portal/server/startup-postgres-live.test.ts)
  launch the original checkout's entry, even with a temporary working directory.
  They therefore do not prove relocation or complete source/dependency packaging.
- [Vite configuration](../apps/portal/vite.config.ts) emits the private manifest.
  [Font notices](../packages/ui/build/font-license-notices.ts) and
  [data notices](../packages/shared/build/data-license-notices.ts) emit required
  resource copies. Workspace package manifests define source exports and imports;
  copying only the entry or only compiled portal assets is insufficient.

## Explicit payload and prerequisites

Use an allowlisted payload, never a recursive copy of the whole checkout. Include
the root package manifest, Bun lockfile and workspace/TypeScript configuration;
portal source, server source and every migration; shared/UI source, package
manifests, build helpers and Unicode notices; and the complete built portal
`dist`, including hidden `.vite/manifest.json`, assets, fonts, brand and license
notices. Retain extension source/manifest/configuration if the payload is described
as the complete buildable workspace; its installed-browser operation is not part
of this proof. Include synthetic `.env.example` and existing installation/proxy
reference documentation as references, not live configuration.

Snapshot the already installed dependency layout needed by the declared workspace,
including Bun's dependency store and native packages. Preserve package identities
and only links resolving inside the copied layout; explicitly check containment
after relocation, including workspace links and module resolution from the copied
entry. Refuse escaping absolute links instead of borrowing the original checkout.
Record the installed Bun/platform and lockfile identity. This same-machine native
dependency snapshot is not a portable package or proof of `bun install` offline,
network availability, lockfile reproducibility or cross-platform compatibility.

Exclude `.git`, live `.env*`, attachments, browser state, credentials, runtime
media, generated private fixtures and unrelated working changes. Supply test
configuration separately through an explicit private environment with no inherited
application database URL or implicit dotenv lookup. PostgreSQL/pgx_ulid must
already be provisioned; do not install extensions or system packages implicitly.
PDF additionally needs the documented sandboxed Chromium/system prerequisites;
this startup slice does not add PDF compatibility or installed-extension proof.

## Deterministic acceptance and cleanup

Create an opt-in actual-entry fixture and a small allowlisted-copy helper, each
bounded below the project's source-size limit. First demonstrate the intended
failure when a required source/resource is absent or a dependency link escapes.
Run only after root coordinates sole runtime ownership. Use a random private
temporary root and a separately provisioned empty local fixture database with
verified identity, pgx_ulid and no application rows. Never fall back to the main
database. Preserve source-file/resource hashes before and after the test.

Launch the copied root start script with the installed Bun executable, copied cwd,
explicit configuration and owned loopback listener. Bound startup, HTTP and child
shutdown waits. Assert the running source entry and resolved runtime dependencies
belong to the copied root; no original-checkout entry or external workspace link
may satisfy the proof. Do not rename or disable the user's original checkout.

Assert the ledger exactly matches the copied migration filenames, health returns
200 and complete readiness returns200. Request the actual copied index and its
local module/stylesheet resources, manifest-declared chunks/assets/fonts, original
brand image and font/data notices. Compare meaningful bytes and MIME types with
the copied files so a200 SPA fallback cannot count as successful asset delivery.
Verify canonical discovery against the explicitly configured origin. Reuse146's
artifact probe rather than repeating its whole corruption/timeout matrix.

Exercise normal first-account signup and Organization creation through the actual
HTTP application: no seeded account/Organization, session receipt/cookie contract,
persisted first User and Admin membership, and authorized Organization readback.
Use existing request/session helpers without weakening production cookie rules.
If a browser UI claim is made, add separately coordinated actual desktop/narrow
App acceptance; HTTP alone does not prove UI entry flow or trusted TLS. A loopback
development-origin run and production-start validation must be qualified distinctly.
Reuse116's existing HTTPS evidence; do not call this a new proxy/TLS verification.

Stop and await only the owned child, confirm its listener is gone, close all pools,
verify collaboration lease retirement, and remove only the exact disposable
database and private snapshot/media/environment roots. Report unchanged original
source/media and main migration ledger, no remaining fixture sessions/leases, and
cleanup failures explicitly. Do not emit private environment values or raw child
diagnostics. Required checks and a small focused local commit follow root review.

## Evidence retained and limitations

Preserve prior actual startup089, stopped restore112, HTTPS/wss116, PostgreSQL
outage117, media-access120, failed pending migration123, built-artifact146 and
explicit listener148 proof. Plans153–155 already prove real kernel ENOSPC on an
owned8MiB tmpfs with upload/capture recovery and source conservation; this slice
must not describe those as mocked or unverified. Physical devices, export-temp
capacity, atomic upgrades/integrity, supported operator environments, trusted
browser certificates, installed recording permissions and the unresolved Crop
policy remain separate. Relocation acceptance supports a bounded local source
installation recipe; it cannot establish the entire supported-release gate.

## Copy preparation checkpoint

The test-owned `relocated-source-installation-fixture.ts` helper now copies an
explicit runtime/build payload and provisioned dependency tree, with sorted byte
hashes and relative-link receipts. Source tests/private fixtures and unrelated
working test edits are excluded. It requires an empty owned destination, rejects
escaping or excluded dependency routes, and preserves Bun executable links that
descend through an internal package-directory alias. Detected source replacement
fails; this is not an atomic snapshot against an adversarial writer.

Required workspace check1731 exits0 for this frozen preparation.
Focused filesystem acceptance passes10 tests/49 assertions in
`/tmp/ossie-relocated-copy-158-green.log`, including failing-first coverage of the
actual `.bin/tsc` alias shape. Root reviewed source and the installed link shape.
No real workspace copy, relocated entry, database, install, browser or release
acceptance is claimed. Those remain the next composed checks after sole runtime
ownership is released by157.

## Relocated entry fixture preparation

`relocated-source-installation-live.test.ts` now defines an opt-in composed check
against an explicitly provisioned, empty, locally owned disposable database.
It starts the copied root entry with private explicit configuration, checks
readiness and the exact migration ledger, serves copied resource bytes and MIME
types, and exercises normal signup and first Organization/Admin creation. Linux
session/group discovery and per-process start-time fences cover cleanup even if
the Bun command wrapper exits first. Source and copied byte receipts must remain
unchanged throughout this check.

Root reviewed the fixture and its current API/resource expectations. Loading the
test without its dedicated database configuration reports **one skip, zero
passes**. The real copy/startup/database path and required workspace check for
this new fixture have not run yet. Coordinate a source freeze and sole runtime
owner before execution; this preparation does not prove relocated installation
or a supported release.

## Composed acceptance and cleanup

Actual test handle **48410 exits 0**: one composed test passes in 6.69 seconds,
recorded in `/tmp/ossie-relocated-installation158-live.log`. Its 39,770 assertions
include per-file source/copied byte conservation; this is one installation path,
not that many independent product scenarios. It proves the copied root entry's
actual kernel listener and working directory, health/readiness, all 72 copied
migrations, emitted JS/CSS/fonts/brand/notices bytes and MIME, discovery origin,
normal HTTP signup and first Organization/Admin session/SQL readback.

The first provisioning attempt used unavailable noninteractive sudo and failed
before creating a database. The existing authorized local `tm` peer operator then
provisioned the dedicated database through explicit `/run/postgresql:5432`, using
an unpredictable owned name, template0 and the installed ulid extension. No main
database mutation or credential output was needed.

Fixture cleanup verified owned process retirement, listener closure, zero lease
and other fixture connections, and removed copied workspace/media/temporary roots.
The owner independently checked zero database connections, dropped the exact
database, verified zero remaining catalog rows and removed the private environment
root; receipt: `/tmp/ossie-relocated-installation158-cleanup.json`. Root's separate
read-only observer confirms main **72/latest072**, zero collaboration leases,
absence of the exact fixture database and private root. Copy path/listener PID
were checked inside the fixture but were not retained in output; no ID receipt
is invented. Final required workspace check **47309 exits 0** for this fixture and
slice159's corrected source. Small local fixture commits: `af70496`, `e5cd55d`.

This verifies one relocated source payload with already provisioned dependencies
on the current Linux/Bun machine, explicit development loopback configuration and
actual HTTP/SQL. It does not prove a fresh dependency installation, production
TLS, browser UI, native extension permissions/restart, atomic upgrade, physical
device/storage capacity or complete supported-platform release acceptance.
