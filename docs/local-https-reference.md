# Local HTTPS reverse-proxy reference

This is a tested local reference, not a supported self-hosted release or public
deployment. [Plan116](../plans/116-local-https-proxy-acceptance.md) exercises the
actual production entry with nginx TLS termination, PostgreSQL, authentication,
collaboration and immutable public media. Broader release gates remain in
[self-hosting-spec.md](self-hosting-spec.md).

The checked configuration is [ops/nginx.conf.example](../ops/nginx.conf.example).
Substitute its origin, certificate, key, PID, upstream and temporary directory
paths. Create the temporary base with ownership for the nginx worker account;
explicit paths avoid distribution defaults in system-owned directories. The
acceptance runs nginx foreground as the current unprivileged user, with an owned
0700 temporary directory and an ephemeral loopback port instead of 443.

Configure the Bun process using a protected operator-managed environment file:
`NODE_ENV=production`, `DATABASE_URL`, HTTPS origin-only `PUBLIC_BASE_URL`,
`MEDIA_ROOT` and `PORT`. `SERVER_BIND_ADDRESS` defaults to `127.0.0.1` for this
same-host proxy; it accepts an IPv4 or unbracketed IPv6 literal. The synthetic example values are in
[.env.example](../.env.example); never copy private development credentials into
Git. Build with `bun run build`, then run
`bun --env-file=/private/operator/ossie.env run start`. Normal startup applies
migrations before listening and verifies the media root. A failed migration
requires operator review; do not start traffic against a partially understood
schema or assume an older binary can read a newer schema. Back up database and
media together before upgrades; see the separate stopped-source restore proof
in [plan112](../plans/112-local-backup-restore-acceptance.md).

The Bun entry now binds loopback by default; [plan148](../plans/148-explicit-server-binding.md)
verifies its actual owned kernel socket and HTTPS/wss forwarding. A proxy in a
separate container or host needs an explicit reachable `SERVER_BIND_ADDRESS`
and an appropriate deployment network boundary. Binding does not configure a
firewall or establish complete network isolation. This reference does not choose privileged
port binding, service supervision, certificate issuance or rotation policy.

The proxy preserves Host and explicitly forwards WebSocket Upgrade/Connection
using HTTP/1.1. The application uses configured `PUBLIC_BASE_URL` for canonical
URLs and checks Origin for authenticated operations. The reference adds no IP
identity or forwarded-header trust policy. Its 26 MiB body ceiling accommodates
the default 25 MiB original plus bounded transport overhead; adjust it with the
application's `MEDIA_MAX_FILE_BYTES` when changing that deployment limit.

For a local trusted certificate check, use
`curl --cacert /private/operator/test-ca.pem https://127.0.0.1:8443/api/ready`
after substituting the actual listener. `/api/health` reports liveness;
`/api/ready` checks database, current collaboration ownership, media root and
manifest-declared built portal dependencies. [Plan117](../plans/117-database-outage-readiness.md) verifies that lost
ownership stays unready after database recovery until Bun restarts. Neither
endpoint establishes complete release readiness. The HTTPS acceptance explicitly trusts only its ephemeral CA for
HTTP and wss and requires hostname/certificate verification; default trust
rejects that certificate. Its separate disposable Chromium session bypasses
certificate errors. Browser trust provisioning is therefore not verified.

To rerun the automated proof, provision an **empty**, app-role-owned database
named `ossie_https_116_<32 lowercase hexadecimal characters>` at local
PostgreSQL port5432 with the installed `ulid` extension. Store only its URL as
`OSSIE_HTTPS_TEST_DATABASE_URL` in a 0600 private file, then run:

```sh
OSSIE_BROWSER_ACCEPTANCE=1 bun --env-file=/private/operator/https-test.env test apps/portal/server/https-proxy-live.test.ts
```

The test refuses other database names, nonlocal targets, other ports, URL query
options and nonempty public schemas. It starts the actual entry, reuses the
checked nginx template, and cleans up its browser, processes, certificate and
media directory. The provisioning operator must separately retire the exact
disposable database and private URL file after confirming no live connections.
Omitting `OSSIE_BROWSER_ACCEPTANCE` runs the transport/SQL path alone. It never
falls back to the main application's `DATABASE_URL`.

Root verification passed 1 test/82 assertions and `bun run check` on
2026-10-08 using Bun 1.4.0, nginx 1.30.4, OpenSSL 3.6.4, PostgreSQL 18.6 and Chrome
for Testing 152.0.7977.82. This is one local configuration, not a compatibility
matrix. Controlled database shutdown/recovery is separately verified in plan117;
network-blackhole behavior, real installed-extension recording/reconnect,
disk-full, failed migration/rollback, all themes/devices and complete Doop layout
alignment remain separate gates.
