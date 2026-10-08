# Actual database outage and service readiness

Status: implementation and acceptance in progress.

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
