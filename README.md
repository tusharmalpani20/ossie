# Ossie

Ossie is a tool for capturing workflows and creating shareable Documents and guided Demos.

## Workspace

- `apps/portal`: React portal and Bun HTTP server
- `apps/extension`: browser extension
- `apps/landing`: separate static React landing page for ossie.io
- `packages/ui`: shared themed components and styles
- `packages/brand`: shared Ossie artwork, icons and optional mascot animations
- `packages/shared`: shared types and helpers
- `docs`: product and technical documentation
- `plans`: implementation plans

## Local development

Requires Bun 1.4+, PostgreSQL, and the `pgx_ulid` PostgreSQL extension.

1. `bun install`
2. Copy `.env.example` to `.env.local` and set a database connection for the new Ossie database.
3. `bun run dev`

Optional Resend configuration enables emailed Organization invitations and
forgot-password recovery. See [email setup](docs/email.md); copied invitations
and ordinary signup/sign-in do not require an email provider.

The portal opens at `http://localhost:5173`. Its `/api` HTTP requests and live Draft WebSocket connections proxy to the Bun server on port 4000. If an editor remains on “Connecting…” after changing the proxy configuration, restart `bun run dev` and reload the editor. The extension's development page runs on port 5174. Build the extension with `bun --cwd apps/extension run build` and load `apps/extension/dist` as an unpacked browser extension. See the [extension runtime guide](apps/extension/README.md); the development page does not verify extension permissions or the background broker.

Run the landing page separately with `bun run dev:landing` at `http://localhost:5175`.
It needs no database or API server. Portal links use `PUBLIC_BASE_URL` from the
root environment; `VITE_APP_URL` is an optional landing-only override. Development
falls back to `http://localhost:5173`; builds require an explicit destination. Build it with
`bun --cwd=apps/landing run build`; `apps/landing/dist` is an independent static
hosting artifact. See the [landing app guide](apps/landing/README.md).

Run `bun run check` before committing. It runs type checking, fast tests and builds.
`bun test` discovers every test; use the named lanes for routine work:

- `bun run test:fast` (also `bun run test`): frontend, extension, shared code and tooling.
- `bun run test:integration`: server contracts and real PostgreSQL/HTTP tests.
- `bun run test:browser`: mounted browser acceptance and native PDF/export tests.
- `bun run test:system`: separately provisioned installation, TLS, backup and fault scenarios.
- `bun run test:all`: the complete discovered suite, with browser/artifact/export checks enabled.

Narrow a lane with a filename substring, for example
`bun run test:browser document-editor-chrome-mounted`. See [testing](docs/testing.md)
for prerequisites, filtering, timing and the skipped operator scenarios.

For the separately prepared empty local test instance and the ordered manual
E2E checks, see [clean manual E2E testing](docs/manual-e2e-checklist.md). Its
explicit `.env.e2e.local` configuration preserves the earlier database/media.

The repository now includes browser recording and local capture recovery, Finish into new Documents/Demos, collaborative editors with actor Undo/history, private previews, immutable Publications, public Links/embeds, Document exports, analytics and Organization appearance. These paths have separate verification records and limits in [implementation status](docs/implementation-status.md); a passing build does not establish a supported release.

The complete application remains in progress. Existing-Draft capture insertion and actor Undo, extension review/recents, Demo welcome/finish cards, content metadata, overview screens, and Content Delete/Restore have implemented paths with bounded database/browser evidence. Exact-position Document editor Capture handoff now has composed editor/Popup/HTTP/database insertion and Undo acceptance. These checks do not establish installed-extension recording, native permissions, or restart verification.

Demo Add Screen Capture has composed App/Popup/HTTP/collaboration acceptance in
[159](plans/159-demo-capture-handoff.md). Empty-Step screenshot Capture has
composed admission/recovery/Return/Attach/Undo acceptance in
[160](plans/160-empty-step-screenshot-capture.md); current installed Chrome ports
remain unverified. Actual saved Demo Crop, cropped playback and Guide correction
through Publish are verified in [183](plans/183-demo-crop-editor-playback.md),
and actual App whole-Content Delete/Restore in
[184](plans/184-content-lifecycle-app-acceptance.md). Their setup and viewport
qualifications remain explicit.

Current failed-upgrade, independent screenshot reuse/expiry, stopped-source
backup/restore with Crop/lifecycle data and database outage pass in186–189. See
[the original-goal audit](docs/goal-completion-audit.md) for current evidence and
concrete boundaries, and [implementation status](docs/implementation-status.md)
for feature history. New installed-extension permission/storage/browser-restart
acceptance, PDF temporary-full capability and required remote delivery remain
separate. A tested local HTTPS recipe is documented; deferred operator and
production-support decisions are not initial application screens.
