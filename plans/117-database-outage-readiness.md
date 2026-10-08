# Actual database outage and service readiness

Status: local outage/ownership/readiness acceptance verified; full release remains unfinished.

The self-hosting contract requires real database-down/error recovery evidence.
Existing readiness tests model failed/stalled promises; actual startup and TLS
tests do not stop PostgreSQL. A current source audit also finds that database
reconnection can restore SELECT1 readiness while the process has permanently lost
its collaboration lease. Verify this actual lifecycle before changing behavior.

Read product.md, product-spec.md permission/Audit boundaries, authoring-spec.md
live persistence, distribution-spec.md isolation/immutable copies, architecture.md
single collaboration owner and self-hosting-spec.md failure gates. This backend
slice adds no operator interface, automatic lease reacquisition, new data policy,
schema, dependencies or proxy trust. Crop rectangle policy remains pending; its
dependent editor/player admission work stays separate.

Use installed PostgreSQL18 binaries to create one private0700 temporary cluster
with a fresh random host credential, loopback ephemeral port and private socket
directory. Never connect it to or stop the shared main PostgreSQL service. The
opt-in test starts actual index.ts with only explicit synthetic configuration;
normal startup applies the current migration ledger and owns its own lease.
All database/media/password/log files remain inside the owned temporary root.

Verify readiness/liveness and real signup/Organization/saved Document first.
Stop only the owned cluster, observe bounded generic503 readiness and API error,
then restart only that cluster. Confirm sessions/saved state/History/Audit survive
and read access returns. Lost collaboration ownership must keep this process
unready; a fresh Bun process must reacquire it and restore actual socket editing.
The first regression should demonstrate whether current readiness falsely returns
ready after restart. Preserve source data and immutable history; no failed edit
may be acknowledged as durable. Retain credential-safe evidence only.

If confirmed, expose the existing lease's active lifecycle through a read-only
collaboration readiness callback. Integrate it into the same bounded readiness
response, preserving database failure priority and generic nonsecret responses.
Do not automatically revive old rooms/lease or expand what readiness claims about
media/assets/capacity. Tests cover missing/retired/closing ownership and actual
outage/restart rather than replacing failure with a mock.

Root reviews delegated fixture/source, independently repeats actual acceptance,
runs affected readiness/startup checks and bun run check, and uses focused local
commits. Retire browser if any, Bun/socket/pools/owned PostgreSQL before removing
the root; independently verify both owned listeners are gone and main72/lease0.
No product UI changes require new Doop frames. Disk-full, migration failure,
supported release, installed extension, full layout/theme/device and Crop gates
remain required; the full goal stays active.

## Result

The actual regression reproduced false200 readiness after the owned PostgreSQL
cluster restarted, despite the existing Bun process having permanently lost its
collaboration owner. Four concurrent down-state readiness requests and an
authenticated session request returned generic503; actual socket loss and nine
complete retained-table hashes established failure/recovery independently of a
mock. Initial red1/24 is in `/tmp/ossie-database-outage-117-red.log` and
`/tmp/ossie-database-outage-evidence-117-CxAX6H/recovered-readiness.json`.
The focused helper regression also failed200 versus503 before the fix.

Production `checkReadiness` now verifies the existing reserved backend/lease,
including when no rooms are open, and refuses missing/closing ownership.
`/api/ready` runs SQL then ownership under one three-second deadline, preserving
database failure priority and generic `collaboration_unavailable`503. It does
not reacquire leases or revive old rooms. Portal shell checks remain afterward;
filesystem stalls, capacity, complete asset/media health and release readiness
are outside this bounded service response.

Root's independent final actual run passes1 test/39 assertions in3.29s. It covers
the second production Bun process with no lease, the owner remaining ready,
real database stop/restart, unchanged complete rows for users/sessions/
Organizations/membership/Projects/Content/Draft/History/Audit, an unsaved outage
edit absent from durable state, and a directly closed service refusing readiness.
Fresh Bun restart reacquires ownership and an actual new provider saves revision3
with exact native projection and History revisions1,2,3. Main PostgreSQL never
stops; the test uses host scram credentials, a separate loopback port, a non-
superuser/non-CREATEDB/non-CREATEROLE application role and private cluster/media.

Focused readiness/startup checks pass32 tests/247 assertions. An initial focused
run's development listener is sandbox-denied EPERM; the authorized socket rerun
passes, without a code change. Final `bun run check` exits0; only the existing
Vite chunk-size warning remains. No UI changes or browser/design acceptance are claimed.

Repeat with `OSSIE_DATABASE_DOWN_ACCEPTANCE=1 bun test
apps/portal/server/database-outage-live.test.ts`. The test uses only its own
temporary cluster and refuses the shared5432 port; it does not need an operator
URL or use the repository's main database configuration. It requires installed
PostgreSQL18/ULID binaries and permitted local socket/process access.

Evidence: `/tmp/ossie-database-outage-117-root.log`,
`/tmp/ossie-readiness-117-focused-final.log`,
`/tmp/ossie-readiness-117-workspace.log`, and
`/tmp/ossie-database-outage-evidence-117-1FeqHD/`. Fixture cleanup verifies all
three Bun listeners and the owned PostgreSQL listener retired, exact cluster
status stopped, and all owned media/password/cluster files removed. An unproven
retirement now preserves the private root instead of deleting a live cluster.
Root independently confirms its owned root absent and a read-only main checkpoint
at72/latest072, lease0 and zero outage databases in the main cluster:
`/tmp/ossie-readiness-117-main-final.log`. All commits remain local.
