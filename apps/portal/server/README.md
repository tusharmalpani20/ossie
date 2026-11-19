# Ossie application server

The Bun server serves the built portal and owns the API, accounts, Project access, media, and live draft collaboration. It also serves published Documents and Demos, prepares Document exports, and hosts [Agent Connections](../../../docs/agent-connections.md) when enabled.

## Run locally

Follow the [root setup guide](../../../README.md#run-ossie-locally) to configure Bun, PostgreSQL with `pgx_ulid` installed and `ulid` enabled, and `.env.local`. From the repository root, use `bun run dev` to start the portal, server, and extension preview, or `bun run dev:server` to start just Bun. The server listens on `127.0.0.1:4000` by default.

The server applies the portal migrations on startup when `DATABASE_URL` is set. To apply just the portal schema explicitly, run:

```sh
bun --env-file=.env.local scripts/migrate.ts
```

With Agent Connections enabled, normal server startup also applies the MCP schema after the portal schema.

## Run the built portal

Build the portal from the repository root:

```sh
bun --cwd=apps/portal run build
```

Bun serves `apps/portal/dist`. Keep the entire build directory, including `.vite/manifest.json`, which the readiness check uses.

For local use of the built portal, set `PUBLIC_BASE_URL` to the address you will open on the Bun listener, such as `http://127.0.0.1:4000`, then run `bun run start`. Each database supports one Bun collaboration server. To run a second instance beside development, use its own database, media directory, and listener port.

For a deployment, set `NODE_ENV=production`, `DATABASE_URL`, an HTTPS `PUBLIC_BASE_URL` with just the origin, and an absolute private `MEDIA_ROOT` writable by the server. Set `PORT` or `SERVER_BIND_ADDRESS` if the defaults do not fit. Start from the repository root with `bun --env-file=/path/to/ossie.env run start`, using your deployment's environment file. Use the [local HTTPS reference](../../../docs/local-https-reference.md) for proxy setup, including the original Host header, WebSocket upgrades, and streaming responses.

- `GET /api/health` reports whether the server is running.
- `GET /api/ready` checks the database, collaboration ownership, built portal, and private storage.
- Keep the database and media together when planning a backup or restore. See the [self-hosting guide](../../../docs/self-hosting-spec.md) for storage, upgrades, and PDF requirements.
- [Email delivery](../../../docs/email.md) and [Agent Connections](../../../docs/agent-connections.md#self-hosted-setup) have separate configuration.

## Test

Use an empty dedicated PostgreSQL database at `127.0.0.1` named `ossie_e2e_*`. Enable `ulid` and give the test role permission to create schemas. Set `OSSIE_TEST_DATABASE_URL` in an ignored file such as `.env.test.local`. Build the portal first so the integration tests can read the production assets.

```sh
bun --cwd=apps/portal run build
bun --env-file=.env.test.local run test:integration apps/portal/server
```

The test runner supplies the isolated database URL to the test process. For browser and system tests, see the [testing guide](../../../docs/testing.md).
