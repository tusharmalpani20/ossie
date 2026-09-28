# Design system

Ossie starts with the vibrant **Ossie Pop** theme, led by the original purple octopus. It offers six genuinely different Organization themes; see [themes.md](themes.md) for exact recipes and the publication appearance rule. The six-theme system is a design target. The code currently contains a single scaffold theme and a few controls, so future work must not treat the specification as shipped behavior.

## Single source of components and tokens

`packages/ui` owns all shared primitives and semantic tokens. Portal and extension import the same components. Changes to Button, Select, or any other shared control must propagate from that single implementation. Product layouts compose primitives; they do not reimplement their styling. Use CSS variables for theme colors, typography, geometry, shadows, and motion, with one named preset selector/provider at the application boundary. Do not write a hex color into one screen to fix a missing token.

Component sourcing order: reuse `packages/ui`; check the Neobrutalism shadcn registry; check official shadcn; install a suitable component into `packages/ui`; build a custom primitive only when those cannot meet an Ossie-specific interaction, and record why. Do not preinstall the entire registry. Base UI supplies interaction behavior for current primitives. The [component atlas](component-atlas.md) defines anatomy and state behavior; Doop `UI Atlas · ...` frames illustrate it. Every control must cover focus, keyboard, error, disabled/permission, loading, and narrow composition where applicable.

## Brand and illustration

The original source assets are in `docs/brand/`: mascot, horizontal lockup, app icon, and brand sheet. Preserve the recognizable purple octopus in all themes. Runtime use should generate small optimized derivatives, not load the 1.4 MB source into a compact header. The mascot is a brand mark, not the illustration for every empty state. Empty states use separate, theme-swappable SVGs with meaningful names and decorative/accessibility treatment recorded in [themes.md](themes.md).

## Typography and motion

Starting fonts: Bricolage Grotesque for display, DM Sans for body. The six preset pairings are installed through Fontsource packages and declared in `packages/ui/src/styles/globals.css`, allowing self-hosted installations to work offline. Preserve the fonts' license notices in distribution. Organization theme selection and persistence are future product behavior; the CSS token sets alone do not provide that UI. Motion for React is installed for interruptible stage/overlay/layout transitions; the portal scaffold uses it for one reduced-motion-aware entrance. CSS handles simple control feedback. Avoid animations that delay work or distract from screenshots.

## Verification

Compare actual browser implementation with the atlas and representative Doop screens at desktop, 390px, extension 380/320px, and 200% zoom. Verify keyboard and screen-reader labels, contrast for every theme, long translated text, loading/errors, and reduced motion. Doop frames are static design references and cannot prove behavior or authorization.

References: [Neobrutalism components](https://www.neobrutalism.dev/docs), [shadcn/ui monorepos](https://ui.shadcn.com/docs/monorepo), [Base UI](https://base-ui.com/react/overview/about), [Fontsource Bricolage Grotesque](https://fontsource.org/fonts/bricolage-grotesque/install), [Motion for React](https://motion.dev/docs/react-installation).
