# Shared collection controls

The first implementation for plan 003 lives in `packages/ui/src/components/ui/virtual-list.tsx` and `collection-pagination.tsx`. Integration and browser evidence belong to the owning feature's plan; this note does not claim every collection already uses these controls.

## Component choice

The [Neobrutalism component index](https://www.neobrutalism.dev/docs) was inspected before the [official shadcn component index](https://ui.shadcn.com/docs/components). Both provide pagination, scrolling, and ordinary item/table components, but neither index provides a measured, windowed collection with retained keyboard focus and collection position metadata. A scroll area alone keeps every row mounted. This requirement therefore warrants a small custom composition using [TanStack Virtual's documented virtualizer](https://tanstack.com/virtual/latest/docs/api/virtualizer). Existing shared Button and Select supply pagination controls; no new button or selection primitive is introduced.

## Viewport and keyboard contract

`VirtualList` receives only the current authorized server page. It mounts visible rows, three rows of overscan on each side, the keyboard entry row, and any focused row. Durable item keys identify rows across measurement and scrolling. `measureElement` observes actual row sizes, including wrapping at narrow widths and zoom. The viewport is bounded to 480 pixels or 60 percent of the dynamic viewport height, whichever is smaller.

The wrapper exposes a labeled list. Rows expose list-item roles and absolute positions from `offset`, with `total` as the set size; an unknown total uses the accessible unknown-size value. The keyboard entry row is focusable even if manually scrolled away. Every result can be reached with Up/Down and Home/End; navigation scrolls the destination into view and focuses its first enabled interactive descendant, or its wrapper when there is none. Enter on the wrapper activates the primary descendant. Native Tab navigation remains available for secondary row controls and for leaving the collection. Arrow keys inside editable controls, comboboxes, sliders, spinbuttons, and menus retain their native/control-specific behavior. Visible instructions explain this interaction.

Changing `resetKey` returns the virtual window to its start. The list keeps focus only when focus was already inside it, so search updates cannot steal search-field focus. Features choose and announce their result heading/first-result focus after an explicit page action; pagination controls cannot infer whether a refresh came from search, Back navigation, or paging. Features must ignore stale requests and clear tenant-scoped results themselves.

`CollectionPagination` receives a reliable total and one-based page. It shows a range, page count, Previous/Next, numbered choices at desktop widths, and the existing shared Select for 25/50/100 rows. The feature owns server requests, page changes after deletion, query/filter preservation, loading, empty/error/permission states, and its current page size (default 25).

## Verification boundary

The shared UI TypeScript check passes. Real-browser verification must confirm bounded mounted rows, Home/End and Up/Down movement across unmounted results, secondary action Tab navigation, focus preservation while scrolling, narrow layout, and zoom remeasurement against the integrated collection. Passing type checking alone does not establish those interactions or screen-reader usability.
