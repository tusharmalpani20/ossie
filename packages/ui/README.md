# Ossie UI

`@ossie/ui` provides the controls, styles, and theme tokens used by the portal and browser extension. The landing page also uses shared controls.

## Use the package

Import controls by name from `@ossie/ui/components/*`. Load `@ossie/ui/styles.css` once at the app entry point. It includes the theme definitions.

```tsx
import "@ossie/ui/styles.css";
import { Button } from "@ossie/ui/components/button";
```

Theme and font selection come from the app's `data-ossie-theme` and `data-ossie-font-pair` attributes. Style controls with semantic tokens such as `--surface` and `--foreground` so they follow the selected theme.

## Find controls and styles

- [`src/components/ui`](src/components/ui) holds reusable controls, including buttons, fields, dialogs, and collection controls.
- [`src/styles`](src/styles) holds global styles and theme tokens.
- [`src/hooks`](src/hooks) and [`src/lib`](src/lib) hold shared UI behavior and helpers.

See the [component atlas](../../docs/component-atlas.md) for control anatomy and keyboard behavior and the [theme guide](../../docs/themes.md) for appearance settings.

## Check the package

From the repository root:

```sh
bun --cwd=packages/ui run typecheck
bun run test:fast packages/ui/
```
