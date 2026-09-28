# Design system

The first Ossie theme is neobrutalist. The Button, Select, and Attachment components are sourced from the Neobrutalism shadcn registry and live once in `packages/ui`. Base UI provides their interaction behavior. Portal and extension import those same components.

The semantic CSS variables in `packages/ui/src/styles/globals.css` are the single source for colors, radius, shadows, and type weights. Components use those tokens rather than owning a palette. Future Organization themes will supply another named token set; product surfaces will select the active theme based on the current Organization. The initial scaffold uses the neobrutalist default and does not yet persist theme selection.

When adding a component, install or build it in `packages/ui` and export it from that package. Do not create separate Portal and extension copies. Styles for a component belong alongside that shared implementation; application layouts may have their own composition styles.

References: [Neobrutalism components](https://www.neobrutalism.dev/docs), [shadcn/ui monorepos](https://ui.shadcn.com/docs/monorepo), [Base UI](https://base-ui.com/react/overview/about).
