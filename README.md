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

The complete application remains in progress. Existing-Draft capture insertion and actor Undo, extension review/recents, Demo welcome/finish cards, content metadata, overview screens, and Content Delete/Restore have implemented paths with bounded database/browser evidence. Exact-position Document editor Capture handoff now has composed editor/Popup/HTTP/database insertion and Undo acceptance. These checks do not establish installed-extension recording, native permissions, or restart verification.

Demo Add Screen Capture handoff is locally implemented and still needs composed acceptance. A copied source workspace now passes bounded Linux/Bun startup, resource delivery and first-account/Organization checks. Empty-Step screenshot Capture, user-facing Demo Crop integration, broader design/accessibility/device acceptance, and supported self-host release acceptance remain required. The [implementation status](docs/implementation-status.md) records current slices and their limits; the [requirement/code audit](docs/implementation-audit-2026-10-06.md) separates functionality from verification gaps. Follow [the current plans](plans/README.md) for ongoing work and existing authorization boundaries.
