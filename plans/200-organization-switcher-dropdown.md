# Direct Organization dropdown

User approved separate header controls. First chunk makes the Organization
button open its own anchored list using the existing shared Menu primitives.
List all session-authorized Organizations with role and current checkmark;
search appears for longer lists or an active query. Create Organization remains
available. Existing guarded App callbacks own switching and creation.

No backend or permission changes. Pending/Project-settings restrictions remain;
keyed menu owner resets ephemeral state on actor/Organization/membership changes.
Action closure hands focus to existing dirty-editor confirmations. Account menu
replacement and read-only profile route are the next chunk.

Verification: bun run check and git diff --check passed. Actual browser desktop
and 390px inspection confirms an anchored menu, current role/checkmark, Create
Organization, ArrowDown opening/focus and Escape return. One Organization is
present in the existing E2E session, so multi-Organization switching/search was
not exercised against real session mutations. The existing guarded callbacks
are unchanged. Doop 2294K6rpkZ/pwtCbXZZG4 were inspected; the user's approved
dropdown replaces those older combined modal compositions. Temporary server,
tab and viewport override cleaned up; user's manual server preserved.
