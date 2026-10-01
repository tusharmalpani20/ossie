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

The portal opens at `http://localhost:5173`. Its `/api` requests proxy to the Bun server on port 4000. The extension's development page runs on port 5174. Build the extension with `bun --cwd apps/extension run build` and load `apps/extension/dist` as an unpacked browser extension. See the [extension runtime guide](apps/extension/README.md); the development page does not verify extension permissions or the background broker.

Run `bun run check` before committing. Local accounts, Organizations and invitations, Project identity/membership/lifecycle, Organization member administration, manual Media Library, independent extension sign-in/destinations, server screenshot/action persistence and new-content Finish, and typed Document/Demo creation/read-only Draft inspection are implemented. Browser recording, local capture recovery, Finish review UI, editors and collaboration remain unimplemented. See [implemented behavior and remaining work](docs/implementation-status.md).
