# Collection navigation: search, pagination, and virtualized results

Status: product design contract, not shipped behavior. This applies to the Portal and to searchable Extension pickers. It is separate from Document Contents and Demo step navigation.

## Where it appears

Projects, Documents, Demos, Project Media Library, Organization Members, Project Members, Shared Links, and any growing audit or analytics list expose a visible, labeled search field and result navigation. Organization and Project scope stay visible. Short, fixed option sets (for example, six theme presets) do not need search or pagination. An empty collection offers its first action; a search with no matches offers **Clear search** and keeps the user's query visible.

## Search contract

- Search the authorized collection on the server, not only the currently fetched page. The query combines with status/type filters and sort. A result count describes all matches; the visible page count is separate.
- Match the fields a user can reasonably identify: Project name/description; Document or Demo title/summary; Media Asset filename and editable title; member name/email; Shared Link internal name and content title. Search never returns content from another Organization or Project.
- Label the field “Search projects”, “Search documents”, and so on. Provide a search icon, a clear action with an accessible name, and a keyboard submit path. An input value is never the only indication of active filtering; show applied filter chips or a compact results summary.
- Apply a short editing debounce for network requests; Enter submits immediately. Cancel or ignore stale requests when the query, scope, filter, sort, or page changes. Keep the previous result list visible with a subtle updating status where safe; do not present stale rows as the confirmed result of the new query.
- Put search, filters, sort, and page in navigable view state so Back restores the collection. Reset to the first page when the query, filter, or sort changes. Clear search restores the unfiltered list and its appropriate first page.
- Show the distinct states: untouched populated; query updating; matches; no matches; request failed with Retry; permission lost; and no items in the underlying collection. Announce result count or failure politely to assistive technology without moving focus on each keystroke. Never show “0 items” while the first request is still loading.

## Pagination contract

- Main collections show a footer with “Showing 1–25 of 238”, current page, Previous/Next, and numbered page choices when a reliable total exists. Default page size is 25, with 50 and 100 as deliberate choices. On narrow screens, show the range and compact Previous/Next controls; keep page-size selection in a reachable menu.
- Pagination is server-backed and stable under a deterministic sort with a durable tie-breaker. Rows should not jump between pages because several records share an update time. If an exact total is unavailable, show “Showing 25 results” and cursor-based Previous/Next without inventing a final page number.
- Preserve query, filters, sort, and page size when moving pages. New search/filter/sort starts at page one. On page change, scroll the result region to its start and announce the new range; keyboard focus moves to the new list heading or the first result according to the control used.
- Disable Previous on the first page and Next on the last. Handle an empty page after deletion by moving to the preceding available page, with a truthful count and confirmation. Request errors retain the current query/page and offer Retry.
- Result counts and page controls are scoped to the chosen Organization and Project. A role change or scope switch invalidates old results before they can be displayed in the new context.

## Virtualized result rendering

- Searchable result lists and grids use windowed rendering: mount the visible rows/cards plus a small overscan buffer, and fetch only the current server page. This applies to main collections and long combobox/member/project pickers. Pagination limits fetched data; virtualization limits DOM nodes. Both are required for large result sets.
- Reserve or measure row/card heights so the scrollbar does not jump as results arrive. On query or page change, reset the virtual window to its start. Preserve active selection across window changes and scroll it into view before focus would land on an unmounted item.
- Keyboard Up/Down, Home/End, Enter, Escape, and Tab work in search suggestions and pickers. The active option, total result count, and item position remain perceivable to screen readers even when offscreen items are unmounted. Use stable IDs and accessible set size/position metadata or an equivalent tested pattern.
- Do not virtualize a short static control such as a six-option theme picker. Never trade away readable zoom/reflow or screen-reader navigation merely to keep the DOM small. Verify the chosen implementation with keyboard and assistive technology using a synthetic list larger than one page.

Routine list keyboard guidance is visually hidden by default, while remaining linked to the list as a screen-reader description. Keyboard navigation and result-position announcements remain unchanged.

## Wireframe presentation

Remove decorative eyebrow/overline text from the screen designs. State the page purpose in its main heading, location in breadcrumbs or the Organization/Project switcher, and workflow status in a real status badge or alert. Keep semantic field labels, table headings, section headings, progress text, and permission explanations. Agent-only actor/state annotations belong in the frame name or design index, outside the product UI.

Every populated collection frame should visibly demonstrate search, filters where relevant, a match count/range, pagination, and the chosen page. Add a search-in-progress, no-match, next-page, and narrow composition where they materially differ. A Doop frame can illustrate a virtualized viewport and its count, but only browser testing can prove that offscreen DOM nodes are windowed and keyboard navigation works.
