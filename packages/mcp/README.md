# Ossie MCP

`@ossie/mcp` is the internal workspace package for the tool catalogue,
wire contracts and official TypeScript SDK adapter. The portal server owns
the actual OAuth issuer, credential and Project checks, native domain
commands and private resources.

## Deployment shape

One Ossie deployment uses one issuer at `/mcp/oauth`. Each named Agent
Connection has its own Streamable HTTP resource at
`/mcp/connections/{connection-id}`. The URL is a locator. OAuth grants and
personal tokens bind to that exact resource, reconcile with current
Project authority and can be revoked independently.

The complete catalogue composes in
[the server application factory](../../apps/portal/server/mcp/application.ts).
The Bun server enables it when configured with a stable `MCP_OAUTH_SECRET`.
See the [Agent Connections guide](../../docs/agent-connections.md) for operator
and client setup and the [completion ledger](../../plans/216-ossie-mcp-completion.md)
for acceptance evidence.

The reverse proxy preserves Host. Issuer metadata, resource audiences and
redirects use the configured HTTPS origin. The portal login supplies the
real Ossie account for consent. MCP stores provider data and grants in the
same PostgreSQL database using a separate migration lane.

The server composition requires a stable secret of at least 32 bytes.
Keep database backups and the secret private. Apply the existing Ossie
application migrations before the MCP migrations. OAuth client metadata
fetches require a public HTTPS address with a valid TLS certificate.

Private exports require a durable, access-restricted directory separate
from Project media. Production export configuration requires
`MCP_EXPORT_ROOT`. `MCP_EXPORT_STORAGE_BYTES` controls the server-wide
budget and defaults to 2 GiB. Export artifacts expire after 24 hours.
The MCP resource template returns bounded byte ranges and the
authenticated portal download streams the complete file.
PDF uses the portal's sandboxed Chromium runtime. Its executable defaults
to `/usr/bin/chromium` and can be set with `PDF_CHROMIUM_EXECUTABLE`.

## Local verification

Set `OSSIE_TEST_DATABASE_URL` to a dedicated local test database accepted by
the test runner before running the database-backed lanes.

```sh
bun run check
bun run test:integration mcp/
bun run test:browser agent-connections-mounted.test.ts mcp-security-mounted.test.ts private-citations-mounted.test.ts export-run.test.ts
bun run test:system mcp-http-live.test.ts
```

The export fixture runs a real sandboxed Chromium PDF renderer and
checks the resulting PDF with `pdftotext`. The TLS system fixture uses
a disposable certificate and its own ports.
