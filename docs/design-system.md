# Design system

Ossie starts with the vibrant **Ossie Pop** theme, led by the original purple octopus. Six preset token systems and curated font pairs are implemented in `packages/ui`; [slice080](../plans/080-organization-appearance.md) records saved Organization appearance and its bounded verification. See [themes.md](themes.md) for exact recipes and the separate current publication appearance rule. Shared controls and selected application journeys have verified theme behavior; complete all-surface visual, accessibility and device acceptance remains unfinished.

## Single source of components and tokens

`packages/ui` owns all shared primitives and semantic tokens. Portal and extension import the same components. Changes to Button, Select, or any other shared control must propagate from that single implementation. Product layouts compose primitives; they do not reimplement their styling. Use CSS variables for theme colors, typography, geometry, shadows, and motion, with one named preset selector/provider at the application boundary. Do not write a hex color into one screen to fix a missing token.

Component sourcing order: reuse `packages/ui`; check the Neobrutalism shadcn registry; check official shadcn; install a suitable component into `packages/ui`; build a custom primitive only when those cannot meet an Ossie-specific interaction, and record why. Do not preinstall the entire registry. Base UI supplies interaction behavior for current primitives. The [component atlas](component-atlas.md) defines anatomy and state behavior; Doop `UI Atlas · ...` frames illustrate it. Every control must cover focus, keyboard, error, disabled/permission, loading, and narrow composition where applicable.

The shared RadioGroup was installed from the [Neobrutalism RadioGroup registry](https://www.neobrutalism.dev/r/radio-group.json) for Guide destination authoring. It reuses the installed Base UI interactions, applies semantic selected/error/focus colors and keeps a 16px visible circle inside a 44px target. Product labels wrap the item so the full label remains clickable. This primitive's installation does not claim the destination feature is accepted; [plan058](../plans/058-demo-guide-destinations.md) tracks its verification.

## Brand and illustration

The original source assets are in `docs/brand/`: mascot, horizontal lockup, app icon, and brand sheet. Preserve the recognizable purple octopus in all themes. Runtime use uses smaller optimized derivatives, not the 1.4 MB source in a compact header. The mascot is a brand mark, not the illustration for every empty state. `packages/ui/src/components/ui/empty-state-illustration.tsx` provides separate inline SVGs for projects, documents, demos, media, links, offline, and permission. They consume theme tokens and can later be replaced per preset without changing the consuming screen. This custom component is justified because the art is specific to Ossie's content states, not a general-purpose registry control. Adjacent copy carries the meaning; the SVG is decorative.

## Typography and motion

Starting fonts: Bricolage Grotesque for display, DM Sans for body. The six preset pairings are installed through Fontsource packages and declared in `packages/ui/src/styles/globals.css`, allowing bundled fonts to load without an external font service. Preserve their license notices in distribution. Organization theme selection and atomic persistence are implemented locally in slice080; CSS tokens alone do not prove that save flow or complete theme propagation. Motion for React is installed for interruptible stage/overlay/layout transitions. CSS handles simple control feedback. Avoid animations that delay work or distract from screenshots.

## Verification

Compare actual browser implementation with the atlas and representative Doop screens at desktop, 390px, extension 380/320px, and 200% zoom. Verify keyboard and screen-reader labels, contrast for every theme, long translated text, loading/errors, and reduced motion. Doop frames are static design references and cannot prove behavior or authorization.

References: [Neobrutalism components](https://www.neobrutalism.dev/docs), [shadcn/ui monorepos](https://ui.shadcn.com/docs/monorepo), [Base UI](https://base-ui.com/react/overview/about), [Fontsource Bricolage Grotesque](https://fontsource.org/fonts/bricolage-grotesque/install), [Motion for React](https://motion.dev/docs/react-installation).
