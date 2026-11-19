# @ossie/brand

Ossie's workspace brand package provides logos, icons, mascot artwork, and
React components. The source kit lives in [`assets/`](assets/). Earlier
3D-style reference images are in [`docs/brand/`](../../docs/brand/).

**Full theme palette is the default across all six Organization themes.** It
combines the theme's primary body color, deep shading, soft eye details and
contrasting accents. Moonstone keeps pale eyes for readability. The earlier
tonal (`current`) and two-color (`accent`) directions remain available alongside
`full`.

```tsx
import { OssieIcon, OssieMascot, BrandFavicon } from '@ossie/brand/components';
import { getBrandAsset } from '@ossie/brand';

function BrandExample() {
  return (
    <>
      <OssieIcon />
      <OssieIcon theme="citrus-field" label="Ossie" size={48} />
      <OssieIcon direction="accent" />
      <OssieMascot state="celebrate" size={180} animated label="All done" />
      <OssieMascot state="resting" direction="current" animated />
      <BrandFavicon />
    </>
  );
}

const wordmark = getBrandAsset({
  theme: 'quiet-current', kind: 'logo', variant: 'wordmark', direction: 'full',
});
```

`getBrandSvg` and `getBrandAsset` accept `direction: 'current' | 'accent' | 'full'`,
as do `OssieIcon` and `OssieMascot`. Omitting it selects `full`. Existing app icons,
favicons and generated raster icons therefore use the accepted full palette.
Artwork is isolated in image elements, so repeated SVG IDs and motion selectors
cannot collide. Semantic application styling stays with `@ossie/ui`.

Motion is opt-in for all eight states: Curious sway, Welcome arm wave,
Thinking/Working blinking dots, Celebrate hop/confetti, Wink sparkle, Resting
breathing/sleep marks and Encourage heartbeat. The React component selects static
files whenever reduced motion is active, including live changes. The landing page
uses the animated Welcome artwork with a static reduced-motion alternative.

`generated/{theme}/` contains the default full-palette outputs. All three
directions are also exported under `generated/directions/{direction}/{theme}/`.
Each theme/direction includes `animated/ossie-{state}-animated.svg` for all eight
states. The source kit's original assets and examples remain untouched.

Static web surfaces with a fixed theme can import individual generated SVGs
through the package instead of loading the runtime theme catalog:

```tsx
import logo from '@ossie/brand/generated/ossie-pop/logos/ossie-logo-horizontal.svg';
import welcome from '@ossie/brand/generated/ossie-pop/animated/ossie-welcome-animated.svg';
import welcomeStill from '@ossie/brand/generated/ossie-pop/states/ossie-welcome.svg';

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcSet={welcomeStill} />
  <img src={welcome} alt="" width={133} height={143} />
</picture>
```

A bundler such as Vite emits only the imported assets. The browser selects the
static source when reduced motion is preferred, including preference changes.
The landing app uses this path because its branding stays Iris; app surfaces
that change themes continue to use the runtime components.

Run `bun --cwd=packages/brand run generate` from the repository root after changing
source SVGs or palettes. This rebuilds the catalog, theme/direction SVGs, and raster
browser/extension icons. `@ossie/brand/build` exports the server-only raster
generator; it must not be imported into client code.

For manual review, start the portal development server and open
`/brand-preview.html` for the package default, all expressions and optional motion,
icon sizes, logo variants and downloads. `/brand-color-preview.html` compares all
three packaged directions, starts with full palette selected, and shows four color
swatches for each theme. Both are development pages, not product navigation
destinations or production build entry points.

See the [brand kit guide](../../docs/brand-kit.md) for source artwork, palettes,
and preview pages.

The Welcome wave bends one continuous arm, its underside, silhouette clip and
suction cups together. It uses CSS path interpolation; SVG viewers without that
capability retain the original rest pose. Browser and React reduced-motion
handling also preserve the static rest artwork.
