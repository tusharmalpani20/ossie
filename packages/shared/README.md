# Ossie shared code

`@ossie/shared` is the common vocabulary for the portal, server, browser extension, and UI package. It contains domain types, validation, and operations that must behave the same across those surfaces.

## What belongs here

- **Data shapes and validation** for Projects, capture, Documents, Demos, and related results.
- **Draft operations** for building and reading Yjs drafts, editing content, and working with captures and history.
- **Shared helpers** for IDs, Markdown bodies, screenshot geometry, and other domain behavior.

Import from `@ossie/shared`. The [package entry point](src/index.ts) lists its exports. For example, `Draft` describes saved draft content, `buildBlankDraft` creates a starting draft, and `decodeDraft` reads its encoded state.

The [portal server](../../apps/portal/server/README.md) owns HTTP, database writes, and access checks. The [UI package](../ui/) owns shared components and styles.

## Check the package

From the repository root:

```sh
bun --cwd=packages/shared run typecheck
bun run test:fast packages/shared/
```

See the [authoring specification](../../docs/authoring-spec.md) for Document and Demo rules.
