# Ossie landing page

The public landing page introduces Ossie, illustrates Documents and Demos, and
links visitors to the portal. It is a standalone React/Vite app served as a
static site, with branding from `@ossie/brand`.

## Development

From the repository root:

```sh
bun install --frozen-lockfile
bun run dev:landing
```

The default address is `http://localhost:5175`. The ordinary `bun run dev`
continues to run the portal, server and extension without the landing page.

The portal destination is resolved once at build/dev-server startup from the
repository root environment files (`.env`, `.env.local`, and Vite's mode-specific
files) or the process environment. A nonblank `VITE_APP_URL` takes precedence over
`PUBLIC_BASE_URL` for the landing page:

```sh
VITE_APP_URL=http://localhost:5173 bun run dev:landing
```

If both settings are missing or blank, development uses `http://localhost:5173`.
A production build requires an explicit portal origin and fails if it
is missing or invalid. Use an HTTPS origin, or loopback HTTP for local builds;
paths, credentials, query parameters and fragments are rejected. A trailing root
slash is removed. Changes require restarting the development server or rebuilding
the static site.

Navigation links and the illustrative portal host labels use the same resolved
destination. Use a public portal origin and keep secrets out of `VITE_*` values.

## Build and hosting

```sh
VITE_APP_URL=https://portal.example.test bun --cwd=apps/landing run build
```

Replace the example URL with your portal's origin. Deploy `apps/landing/dist`
with a static host independently of the portal. The build bundles its fonts and
brand assets and includes font license notices. The workspace `build`,
`typecheck`, and `check` commands include this app.

The Document and Demo previews are illustrations of the two output formats.

## Design reference

The implementation follows the user-reviewed [desktop](http://localhost:4300/c/AnXJDXz09F?frame=lWMrjSYbGQ)
and [mobile](http://localhost:4300/c/AnXJDXz09F?frame=4akcAs12bO) Doop designs.
The mobile preview keeps Welcome above the browser, with the output card below.
The native picture element selects static Welcome for reduced motion. Fonts and
SVGs are bundled locally, so the shipped page does not depend on Doop or Google Fonts.
