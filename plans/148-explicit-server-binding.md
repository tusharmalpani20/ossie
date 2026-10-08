# Explicit upstream server binding

Purpose: give the local self-hosted Bun listener a validated installation setting
instead of Bun's implicit all-interface default. Governing product, authoring,
distribution, architecture and self-hosting contracts and the tested same-host
HTTPS reference were inspected. This is installation configuration, with no
tenant/operator UI, Doop frame, database/schema, public-origin, forwarded-header,
firewall, certificate, deployment, permission or dependency change.

Implement SERVER_BIND_ADDRESS as an IPv4/IPv6 literal. Absent configuration uses
127.0.0.1, matching the same-host nginx upstream. Explicit wildcard/private/IPv6
addresses remain operator choices. Reject blank, hostnames, URLs, ports, brackets
and zone identifiers with one generic message before SQL construction/migration.
Keep PUBLIC_BASE_URL independent as the canonical HTTPS origin. Wire the validated
address to Bun.serve hostname and log the actual listener URL. Document that a
separate-container/remote proxy needs an explicit suitable address and network
boundary; loopback binding alone is not a complete deployment/isolation proof.

Use installed Node-compatible IP validation, without resolution or new packages.
Official Bun server docs confirm hostname selects the bind address; local actual
Bun1.4.0 evidence remains authoritative. Meaningful RED checks invalid settings
through the actual entry with the existing SQL-constructor sentinel and verifies
the child's owned kernel socket is loopback rather than wildcard. Config unit
tests cover valid/default/invalid address grammar without value disclosure.

Verify development health/unready and owned IPv4/IPv6 listeners (Linux-specific
socket evidence explicitly identified). Update only affected bootstrap log
readers. Reuse actual owned PostgreSQL/nginx HTTPS and authenticated WebSocket
acceptance to show the same-host proxy still works; no main database fixture,
firewall mutation, public deployment or push. Run relevant tests, required check,
exact cleanup and small local commits. Preserve the user's shared-test changes.
Supported release packaging, platform compatibility, OS capacity/stalls, installed
capture and unfinished mixed Crop/application/design gates remain open.

## Implemented and verified

Local `f5b45c0` validates the numeric address through installed `node:net` and
passes it to Bun's hostname option before any database construction/migration.
[Official Bun server documentation](https://bun.sh/docs/runtime/http/server#changing-the-port-and-hostname)
confirms the option and implicit wildcard default; actual installed Bun1.4.0
verification is the behavioral evidence. The startup log reports its actual URL.

Meaningful actual-entry RED64025 had8 failures: seven invalid settings reached
the SQL-constructor sentinel and the default child owned an IPv6 wildcard socket.
Final configuration/entry58860 passes36/315 after extracting the test-only Linux
fd-inode/socket helper. Default IPv4 loopback and explicit IPv4/IPv6 loopback
are actual owned kernel LISTEN sockets with matching successful health and
missing-database readiness checks. These tests are saved in `29a6b3c`; explicit
wildcard/private/mapped literals have grammar tests, not live-network proof.

Actual production/nginx19030 passes1/77: owned upstream127.0.0.1:37817, TLS
endpoint36731, secure sessions/canonical URLs, authenticated wss editing and
immutable public media. This is transport/SQL acceptance; browser mode was
explicitly absent and no browser/frame/device parity is claimed. Source is saved
in `725b1ea`, along with affected actual-URL bootstrap readers. Required final
check17593 passes with existing chunk warnings. Logs
`/tmp/ossie-server-bind-148-{red,final-entry,proxy,final-check}.log`; kernel proof
`/tmp/ossie-https-evidence-116-cuIQvk/production-owned-listener148.json`.

All owned children, sockets/pools and runtime temporary roots were closed. Root
then verified no remaining test connections, removed only disposable database
ossie_https_116_f02f41e7802845ddb4a8d14c6455877d and its exact private env root.
Main72/latest072 remains unchanged, disposable database count0 and lease0. User
shared-test changes remain untouched. Wider/container/remote binding, firewall
isolation, platform matrix, packaging, OS failures, installed capture, mixed
Crop and complete design/application acceptance remain open. Small commits are
local; the full application goal remains active.
