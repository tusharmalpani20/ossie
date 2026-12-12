# Ossie landing page

Ossie’s public website lets visitors try a three-step hike booking, read the
illustrated guide and follow a branching demo. Visitors can also try capture
review, annotate a screenshot and download the guide in three formats.

The site runs as a standalone React/Vite app. The booking, browser capture,
demo, team activity and agent conversation use sample data. The editor uses
Ossie’s screenshot tools and keeps changes in the page. The examples need
no account, extension or running portal. The films load when opened.

The site imports the two `-audio.mp4` files and their matching PNG covers
from [video/extension](../../video/extension/README.md). Rebuild the site
after replacing them. Vite gives changed files new URLs automatically.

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

Sign in and Get started use the same portal origin. Keep secrets out of
`VITE_*` values.

## Build and hosting

```sh
VITE_APP_URL=https://portal.example.test bun --cwd=apps/landing run build
```

Replace the example URL with your portal's origin. Deploy `apps/landing/dist`
with a static host independently of the portal. The build bundles its fonts and
brand assets and includes font license notices. The workspace `build`,
`typecheck`, and `check` commands include this app.

The canonical address and social preview in `index.html` point to
`https://ossie.io/`. Change them if you serve the site at another domain.

## Browser checks and examples

After building, run the smoke test from the repository root with Node 24 and
Chromium. Set `PDF_CHROMIUM_EXECUTABLE` if Chromium is outside `/usr/bin/chromium`.

```sh
bun --cwd=apps/landing run test:smoke
```

The check starts a temporary local preview of the build. It covers automatic
playback, reduced motion, navigation, both films, the interactive examples,
editing and downloads on desktop and narrow screens.

The files in `public/example` come from Ossie’s Document exporters and three
sample screenshots in `public/example/media`. To regenerate the PDF, HTML
and Markdown examples with Chromium and `unzip` installed, run
`bun apps/landing/build/example.ts` from the repository root.

## Design reference

The original [desktop](http://localhost:4300/c/AnXJDXz09F?frame=lWMrjSYbGQ)
and [mobile](http://localhost:4300/c/AnXJDXz09F?frame=4akcAs12bO) Doop frames
show the brand direction. The page uses shared Ossie controls, local fonts and
the purple octopus from `@ossie/brand`. With reduced motion enabled, visitors
see static illustrations and can step through the example at their own pace.
