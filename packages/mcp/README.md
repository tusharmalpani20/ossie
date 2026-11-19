# Ossie MCP

`@ossie/mcp` defines the tools external assistants can use with Ossie. It provides the tool catalogue, permission rules, and request validation. Its TypeScript MCP SDK adapter runs inside the Ossie application server.

## Package boundaries

| Import | What it provides |
| --- | --- |
| `@ossie/mcp/policy` | Tool catalogue and access rules |
| `@ossie/mcp/contracts` | Tool argument schemas and types |
| `@ossie/mcp/management` | Connection management request schemas |
| `@ossie/mcp/server` | Tool binding and SDK routing |

The [portal server](../../apps/portal/server/mcp/application.ts) owns OAuth, credentials, Project authorization, tool implementations, and private files. Each Agent Connection has its own Streamable HTTP URL under `/mcp/connections/`. See [Agent Connections](../../docs/agent-connections.md) for client setup and server configuration.

## Check the package

From the repository root:

```sh
bun --cwd=packages/mcp run typecheck
bun run test:fast packages/mcp/
```

To test the server integrations, build the portal and use an ignored test environment file with `OSSIE_TEST_DATABASE_URL` pointing to a dedicated local `ossie_e2e_*` database. See the [testing guide](../../docs/testing.md) for prerequisites.

```sh
bun --cwd=apps/portal run build
bun --env-file=.env.test.local run test:integration apps/portal/server/mcp/
bun --env-file=.env.test.local run test:browser apps/portal/server/mcp/
```

For the focused HTTPS and notification tests, set both `DATABASE_URL` and `OSSIE_TEST_DATABASE_URL` in that test file to the same dedicated database URL. The fixture also uses OpenSSL and the PostgreSQL backup utilities.

```sh
bun --env-file=.env.test.local run test:system mcp-http-live.test.ts
```
