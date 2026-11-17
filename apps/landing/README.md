# Ossie landing page

The standalone React/Vite app for ossie.io. It implements the desktop and mobile
Doop landing-page designs, with the Iris full-palette brand and waving Welcome
mascot from `@ossie/brand`. Reduced-motion preferences use the static mascot.
The page has no database, session or API dependency and no theme selector.

## Development

From the repository root:

```sh
bun install
bun run dev:landing
```

The default address is `http://localhost:5175`. The ordinary `bun run dev`
continues to run the portal, server and extension without the landing page.

The portal destination is resolved once at build/dev-server startup from the
repository root environment files (`.env`, `.env.local`, and Vite's mode-specific
files) or the process environment. `PUBLIC_BASE_URL` is the shared deployment
setting. An optional `VITE_APP_URL` explicitly overrides it for the landing page:

```sh
VITE_APP_URL=http://localhost:5173 bun run dev:landing
```

Development falls back to `http://localhost:5173` only when neither setting is
provided. A production build requires an explicit portal origin and fails if it
is missing or invalid. Use an HTTPS origin, or loopback HTTP for local builds;
paths, credentials, query parameters and fragments are rejected. A trailing root
slash is removed. Changes require restarting the development server or rebuilding
the static site.

Navigation links, the no-JavaScript link and illustrative portal host labels all
use that same resolved destination. Only the public destination is selected for
the client bundle; server credentials such as the Resend key are not exposed.
The existing portal account entry defaults to account creation and exposes Sign
in as an in-page mode switch.

## Build and hosting

```sh
bun --cwd=apps/landing run build
```

Deploy `apps/landing/dist` with a static host independently of the portal. The
build bundles its own fonts and brand assets and retains font license notices.
The workspace `build`, `typecheck` and `check` commands include this app.
This implementation does not configure DNS, hosting or a deployment.

Product screenshots are illustrative examples. The Document/Demo preview switch
demonstrates the two output forms; it does not create or publish content.

## Design reference

The implementation follows the user-reviewed [desktop](http://localhost:4300/c/AnXJDXz09F?frame=lWMrjSYbGQ)
and [mobile](http://localhost:4300/c/AnXJDXz09F?frame=4akcAs12bO) Doop designs.
The mobile preview keeps Welcome above the browser, with the output card below.
The native picture element selects static Welcome for reduced motion. Fonts and
SVGs are bundled locally, so the shipped page does not depend on Doop or Google Fonts.
