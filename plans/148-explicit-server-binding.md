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
