# Agent guidance

This is the **new Ossie repository**. Do not inherit implementation decisions or skills from the older Ossie repository. Preserve existing work and distinguish design targets from shipped behavior.

Before implementing a feature, read `docs/product.md`, the relevant sections of `docs/product-spec.md`, `docs/authoring-spec.md`, and `docs/distribution-spec.md`, then `docs/architecture.md`. For UI work also read `docs/themes.md`, `docs/component-atlas.md`, `docs/screen-inventory.md`, and `docs/design-reference.md`; inspect the matching Doop populated, empty, narrow, and failure-state frames. Explicit **Open** decisions cannot be converted into security/privacy behavior without resolution.

## UI components and brand

- Reuse a component already in `packages/ui` before adding another. Portal and extension import the same shared primitives.
- For a missing general-purpose control, check the Neobrutalism shadcn registry first, then official shadcn. Install the suitable component into `packages/ui` and adapt it to semantic tokens. Create a custom primitive only when neither registry meets the interaction; record the reason.
- Keep variants and styling in one shared implementation. Changing a Button, Select, Radio, Combobox, or error style in one place must affect every application surface.
- Follow the control anatomy, invalid form treatment, open option panels, keyboard behavior, and narrow layouts in `docs/component-atlas.md` and Doop atlas frames.
- Use the original purple octopus in `docs/brand/` for app branding/icons. Use separate theme-swappable SVGs for empty states. The default is bold, colorful, and purple-led; six Organization themes are defined in `docs/themes.md`.
- Install dependencies when the feature actually uses them. Do not add AI features. Remotion is optional until its license is resolved for open-source self-hosted distribution.

Use small focused commits. Run `bun run check` for code changes, compare browser-visible work against Doop at desktop/narrow widths, and keep credentials out of Git.
