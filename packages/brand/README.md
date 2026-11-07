# @ossie/brand

Ossie's local workspace brand package. The complete supplied kit is preserved
unchanged in `assets/`; `generated/` contains all 23 production SVG assets in each
of the six Organization palettes. The original 3D files remain in `docs/brand/`
as historical references.

```tsx
import { OssieIcon, OssieMascot, BrandFavicon } from '@ossie/brand/components';
import { getBrandAsset, getBrandSvg, brandStates, brandPalettes } from '@ossie/brand';

<OssieIcon /> // Inherits the nearest data-ossie-theme; decorative by default.
<OssieIcon theme="citrus-field" label="Ossie" size={48} />
<OssieMascot state="celebrate" size={180} animated label="All done" />
<BrandFavicon /> // Mount in a page header; temporary reader owners restore on close.

const wordmark = getBrandAsset({ theme: 'quiet-current', kind: 'logo', variant: 'wordmark' });
```

Artwork is isolated in image elements, so repeated SVG IDs and motion selectors
cannot collide. Three character tones preserve the face and silhouette, with
separate pale details, surface tiles and theme accents. `src/palettes.ts` owns the
curated colors; semantic application styling stays with `@ossie/ui`.

Motion is opt-in and supported for Curious (Hello), Thinking, and Celebrate.
Unsupported animated states fall back to their static assets. The React component
selects static files whenever reduced motion is active, including live changes.
The other expressions are packaged without being placed in new product states.

Run `bun --cwd=packages/brand run generate` from the repository root after changing
source SVGs or palettes. This rebuilds the catalog, theme SVGs, and raster browser/
extension icons. `@ossie/brand/build` exports the server-only raster generator;
it must not be imported into client code.

For manual review, start the portal development server and open
`/brand-preview.html`. It shows all eight expressions, optional motion, icon sizes,
logo variants, downloads, and six-theme comparisons. It is a development page,
not a product navigation destination or production build entry point.

See `docs/brand-kit.md` for the adoption boundary and verification record.
