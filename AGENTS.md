# Agent guidance

Read `docs/product.md`, `docs/architecture.md`, `docs/design-system.md`, and the relevant plan before implementing a feature. For UI work, also read `docs/design-reference.md` and inspect the relevant populated, empty, narrow, and failure-state frames in the Doop canvas. The frames are static references, not implemented behavior or accepted sharing rules.

## UI components

- Reuse a component already in `packages/ui` before adding another one. Portal and extension must import the same shared primitives.
- For a missing general-purpose control, check the Neobrutalism shadcn registry first, then the official shadcn registry. Install the suitable component into `packages/ui` using the shadcn CLI and adapt it to Ossie's semantic theme tokens.
- Create a custom primitive only when neither registry has a suitable component or a specific Ossie interaction requires one. Record the reason in `docs/design-system.md` or the relevant plan. Compose existing components for product-specific layouts instead of duplicating controls.
- Keep each primitive's variants and styling in one shared implementation. A theme change to a button, select, or other control must propagate across the portal and extension. Avoid screen-specific colors, shadows, and radii.
- Do not install the entire registry in advance. Add components as a real screen needs them.

Use small, focused commits. Run `bun run check` for code changes and keep credentials out of Git.
