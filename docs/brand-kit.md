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
available for future contextual use, each with an optional packaged animation.
Motion remains opt-in with a static reduced-motion fallback. Loading,
empty, success and failure UI keeps its existing behavior. Separate themed
empty-state illustrations remain the contract.

## Theme colors

The **full theme palette** is the accepted default across all six presets: Iris
purple and gold, Guava terracotta and mint, Moonstone periwinkle and jade, Fern
green and lilac, Mulberry plum and citron, and Lagoon teal and coral. It uses the
primary color for the body, deep shading, soft eye details and contrasting suction
details. Moonstone keeps pale eyes for readability. Preserve the same character
construction and expression across theme variants. The complete original palette
is retained as source data; brand colors do not replace semantic application
colors, typography or controls.

The package also retains the earlier tonal treatment (`direction: 'current'`)
and two-color accents (`direction: 'accent'`). Omitting `direction` selects the
full palette (`direction: 'full'`); callers can deliberately choose either
alternative without copying or modifying artwork. Existing header icons, tab
favicons and generated browser/extension raster icons use the full default.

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
review page uses the package default and has a theme selector, optional motion
for all eight expressions, icon sizes, the seven logo variants and a six-theme
icon comparison. It is not
linked into product navigation or included as a production build entry point.

`@ossie/brand/components` exports `OssieIcon`, `OssieMascot` and `BrandFavicon`.
`@ossie/brand` exports the state/theme lists, curated palettes and the pure
`getBrandAsset` (data URI) / `getBrandSvg` helpers. Their options and the
`OssieIcon` / `OssieMascot` props accept `direction: 'current' | 'accent' | 'full'`,
with `full` as the default. `BrandFavicon` uses the full default. The package
README includes examples. Regenerate all theme and raster artifacts with
`bun --cwd=packages/brand run generate`.

The extension action toolbar updates to the current confirmed Organization's
theme and resets after sign-out. Manifest/installed-extension icons remain Iris.

## Previous verification boundary

The initial integration asset checks covered 138 generated production SVGs, preserved geometry and
local references, all eight expressions and the then-supported motion pairs
across all six palettes. The native browser fixture covers changing nearest theme scopes,
independent nested/explicit previews, reader favicon ownership/restoration,
repeated image isolation, and live reduced-motion static/animated switching.
The review page has been screenshot-inspected at desktop and narrow widths; an
axe scan of the default review page reported no violations. Entry screens were
reviewed with a modeled signed-out session, and the extension header was reviewed
outside Chrome's installed-extension runtime. These are brand/UI checks, not
new authentication or installed-extension end-to-end acceptance. The Doop server
was unavailable during this pass, so no fresh Doop comparison is claimed.

## Color and motion review

`/brand-color-preview.html` is a second development-only review page. It compares
all three packaged directions, starts with full palette selected, and uses the
same package rendering as the application. Its theme selector shows four swatches
for each preset, with labeled hex values below it.

All eight expressions have optional package motion: Curious sway, Welcome arm
wave, Thinking/Working blinking dots, Celebrate hop/confetti, Wink sparkle, Resting
breathing/sleep marks and Encourage heartbeat. Animation can be switched off;
reduced-motion preferences select genuinely static image sources. Downloads
preserve the selected direction and motion as isolated SVGs. These reusable
animations are available for later product placements; the review page does not
change saved Organization settings or introduce them into product flows.

The source kit in `assets/` remains unchanged. `generated/{theme}/` retains the
default full-palette output paths. All three directions are also exported under
`generated/directions/{direction}/{theme}/`, including
`animated/ossie-{state}-animated.svg` for each of the eight states.

The full-default adoption pass verifies all three packaged directions, six themes
and eight optional animations, including generated-download/runtime agreement.
The 10 package tests, three native brand browser tests and the 2,980-test fast
suite pass. All theme/direction/state combinations load at 320px without horizontal
overflow. Welcome was reviewed at rest and both wave extremes in tonal, accent
and full palettes, including pale-eyed Moonstone; it now morphs a single continuous
arm instead of overlapping cut copies. The comparison-page axe scan reports no
violations. Extension build/typecheck and portal Vite bundling pass. The required
workspace check stopped on unrelated TypeScript errors in concurrently modified
DemoScreenStage.tsx (`settingsDisabled`) and useDemoPublicationFlow.tsx (`finalFocus`);
those files were left untouched by the brand work.

## Final package audit

The final audit checks all 144 combinations (three directions × six themes ×
eight animations) in real Chromium SVG documents: every expected animation is
active, visible properties change through sampled phases, and all stop with
reduced motion. All 696 generated SVGs parse with unique IDs and valid references;
all 174 default aliases exactly match their full-palette counterparts.

Welcome was independently checked as 90 actual SVG image renders and at 37 points
through each of the 18 waves. Its outline and clip remain synchronized, with no
seams, duplicated hand or detached cups observed. All 63,936 sampled suction-cup
boundary points remained inside the body.

The audit found and fixed one issue: Moonstone floating marks reused dark facial
ink and disappeared on dark ground. Wave lines, thought outlines, activity dots,
sleep marks and hearts now use the existing jade accent in all three directions.
Facial ink and pale eyes stay unchanged. A focused regression test covers this.

Shared app-icon consumers omit a direction override and use full palette. All 30
public icon artifacts and 30 distribution copies match the current generator.
Installed extension identity icons remain full-palette Iris; its action toolbar
uses the confirmed Organization theme. Installed-extension behavior was traced
in source and built assets, without a fresh Chrome installation session.

Package/toolbar tests (14), native brand browser tests (3), and the full workspace
check pass; the latter includes 2,983 fast tests and both production builds. The
previously recorded Demo type errors no longer block this final workspace check.
