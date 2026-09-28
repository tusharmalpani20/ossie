# Ossie

Ossie is a tool for capturing workflows and creating shareable Documents and guided Demos.

## Workspace

- `apps/portal`: React portal and Bun HTTP server
- `apps/extension`: browser extension
- `packages/ui`: shared themed components and styles
- `packages/shared`: shared types and helpers
- `docs`: product and technical documentation
- `plans`: implementation plans

## Local development

Requires Bun 1.4+, PostgreSQL, and the `pgx_ulid` PostgreSQL extension.

1. `bun install`
2. Copy `.env.example` to `.env.local` and set a database connection for the new Ossie database.
3. `bun run dev`

The portal opens at `http://localhost:5173`. Its `/api` requests proxy to the Bun server on port 4000. The extension's development page runs on port 5174. Build the extension with `bun --cwd apps/extension run build` and load `apps/extension/dist` as an unpacked browser extension.

Run `bun run check` before committing. The new data model and product workflows are planned but not yet implemented.
