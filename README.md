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

Run `bun run check` before committing.

The repository now includes browser recording and local capture recovery, Finish into new Documents/Demos, collaborative editors with actor Undo/history, private previews, immutable Publications, public Links/embeds, Document exports, analytics and Organization appearance. These paths have separate verification records and limits in [implementation status](docs/implementation-status.md); a passing build does not establish a supported release.

The complete application remains in progress. Capture into existing Drafts, additional Demo Overlay types and user-facing Demo crop remain unfinished. Whole-Content Delete/Restore has checked client paths but pending database/server acceptance. Broader responsive/accessibility checks and a verified self-host deployment recipe are also required. Follow [the current plans](plans/README.md) for the next work and existing authorization boundaries.
