# Scoped workspace search

The header search is restricted to the selected Organization outside Projects and to the current verified Project inside a Project. Project search has no Organization expansion control. Initial result types are Projects, Documents and Demos; Project search contains only Documents and Demos.

Search matches names/descriptions and current visible Document/Step or Demo/Screen authored text. It excludes metadata, source URLs, history, hidden retained units and deleted items. Existing PostgreSQL records remain the source of truth; no separate search table is added. Every read authorizes fresh session and Organization/Project memberships before returning bounded deterministic 25-row pages.

The dialog uses shared Input, Dialog, Button, VirtualList and pagination primitives. Results identify type and Project. Debounce, Enter, IME handling and request identity checks prevent stale query/scope results. Navigation runs through the existing unsaved-editor guard. Actor, Organization or verified Project context changes remount the dialog and clear previous results. No query is persisted outside ephemeral dialog state.

Verification: `bun run check` passed. PostgreSQL integration tests passed (3 tests, 80 assertions), and shared response validation passed (1 test, 10 assertions). Browser checks confirmed Organization results and navigation, Project isolation, fresh results on reopening, keyboard focus, and the 390px header/search dialog. The 320px header was also inspected; the existing shared body minimum width of 320px produces slight horizontal overflow when the browser reserves scrollbar space. No user records were changed during browser checks. Temporary test server and tab were closed; port 4000 was left untouched.
