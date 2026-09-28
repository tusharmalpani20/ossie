# Design system

The first Ossie theme is neobrutalist. The Button, Select, and Attachment components are sourced from the Neobrutalism shadcn registry and live once in `packages/ui`. Base UI provides their interaction behavior. Portal and extension import those same components.

The semantic CSS variables in `packages/ui/src/styles/globals.css` are the single source for colors, radius, shadows, and type weights. Components use those tokens rather than owning a palette. Future Organization themes will supply another named token set; product surfaces will select the active theme based on the current Organization. The initial scaffold uses the neobrutalist default and does not yet persist theme selection.

When a screen needs a control, first reuse the existing component in `packages/ui`. If it is missing, check the Neobrutalism shadcn registry, then the official shadcn registry. Install a suitable component with the shadcn CLI into `packages/ui`, export it from that package, and map its styling to the semantic tokens. Do not create separate Portal and extension copies. Keep component variants and styles in the shared implementation; application layouts may have their own composition styles.

Create a custom primitive only when neither registry offers a suitable component or Ossie needs a specific interaction the available components cannot support. Document that reason here or in the relevant plan before building it. Add registry components as screens require them rather than installing every possible component up front.

References: [Neobrutalism components](https://www.neobrutalism.dev/docs), [shadcn/ui monorepos](https://ui.shadcn.com/docs/monorepo), [Base UI](https://base-ui.com/react/overview/about).
