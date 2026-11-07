# Ossie brand package

The accepted Ossie identity is the supplied 2D A1 character. `packages/brand`
(`@ossie/brand`) is its local workspace owner, separate from `packages/ui`.
The supplied folder is retained as source artwork, including the master SVG,
seven logos, four icons, eight static expressions, three animated files, PNG/ICO
exports, presentation sheets, palette, tokens, preview and original React example.
The previous 3D artwork in `docs/brand/` remains historical reference material.

## Current integration boundary

Use the app-icon treatment wherever the application already displays its brand:
portal navigation, sign-in/sign-up and Organization setup, reader/preview headers,
extension authorization, Appearance previews, and extension popup/side-panel
headers. Browser-tab favicons use the supplied portrait crop. Preserve each
placement's existing navigation, dimensions and accessible name.

Do not introduce mascot illustrations into new product states in this change.
Curious, Welcome, Thinking, Working, Celebrate, Wink, Resting and Encourage are
available for future contextual use. Hello, Thinking and Celebrate motion is
optional and must remain opt-in with a static reduced-motion fallback. Loading,
empty, success and failure UI keeps its existing behavior. Separate themed
empty-state illustrations remain the contract.

## Theme colors

The character construction stays consistent while each preset receives a curated
related body, shade and ink palette: Iris purple, Guava terracotta, Moonstone
periwinkle, Fern green, Mulberry plum and Lagoon teal. Preserve contrast in eyes,
suction details and background tiles, and retain the same geometry and expression
across theme variants. The complete original palette is retained as source data;
brand colors do not replace semantic application colors, typography or controls.

Brand rendering follows the closest scoped `data-ossie-theme`, including nested
Appearance previews. Browser-tab favicons follow the page's actual theme rather
than an unrelated preview selection. Internal pages use the Organization's
internal theme; public readers and embeds use its current publication theme.
Unauthenticated entry and pages without a resolved Organization use Iris.

Installed extension manifest icons use a static Iris rendition. These are global
browser-owned icons, independent of the Organization being viewed; the rendered
popup and side-panel brand still follows the selected Organization theme.

## Reuse and audit

Import shared rendering and asset helpers from the brand package instead of
copying artwork or recoloring files inside an application. SVG image rendering
isolates internal IDs and animation selectors between instances. Keep artwork
proportions intact; decorative icons beside the visible Ossie name need an empty
text alternative, while informative standalone artwork needs a useful label.

The package retains the original kit preview for source comparison. The
application brand preview presents the reusable state family and themes for
manual review. Verify all expressions, supported motion/static pairs and icon
sizes across the six themes, including narrow layouts and reduced motion.
Historical Doop frames and the source kit's verification notes are not evidence
that the new runtime theme variants have passed these checks.

## Development review and package API

With the portal development server running, open `/brand-preview.html`. The
review page has a theme selector, optional motion, all eight static expressions,
icon sizes, the seven logo variants and a six-theme icon comparison. It is not
linked into product navigation or included as a production build entry point.

`@ossie/brand/components` exports `OssieIcon`, `OssieMascot` and `BrandFavicon`.
`@ossie/brand` exports the state/theme lists, curated palettes and the pure
`getBrandAsset` (data URI) / `getBrandSvg` helpers. The package README includes
examples. Regenerate all theme and raster artifacts with
`bun --cwd=packages/brand run generate`.

The extension action toolbar updates to the current confirmed Organization's
theme and resets after sign-out. Manifest/installed-extension icons remain Iris.

## Verification boundary

The asset checks cover all 138 generated production SVGs, preserved geometry and
local references, all eight expressions and supported motion pairs across all six
palettes. The native browser fixture covers changing nearest theme scopes,
independent nested/explicit previews, reader favicon ownership/restoration,
repeated image isolation, and live reduced-motion static/animated switching.
The review page has been screenshot-inspected at desktop and narrow widths; an
axe scan of the default review page reported no violations. Entry screens were
reviewed with a modeled signed-out session, and the extension header was reviewed
outside Chrome's installed-extension runtime. These are brand/UI checks, not
new authentication or installed-extension end-to-end acceptance. The Doop server
was unavailable during this pass, so no fresh Doop comparison is claimed.

## Color and motion exploration

`/brand-color-preview.html` is a second development-only review page. It compares
the shipped tonal treatment with two-color accents and a full-theme-palette
study. Its theme selector shows four swatches for each preset; labeled hex values
are read from the existing UI theme tokens rather than a second palette registry.
The studies keep the original geometry, with pale eyes retained in dark themes.

This page also prototypes motion for all eight expressions: Curious sway,
Welcome arm wave, Thinking/Working blinking dots, Celebrate hop/confetti, Wink
sparkle, Resting breathing/sleep marks and Encourage heartbeat. Animation can be
switched off; reduced-motion preferences select genuinely static image sources.
Downloads preserve the selected study as isolated SVGs. These are review options,
not replacements for package assets or new animations in product flows. The
original review page and current application branding remain unchanged.
