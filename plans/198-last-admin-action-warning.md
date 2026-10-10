# Last-Admin warning at action time

The user approved removing both permanent last-Admin warnings and keeping
Manage role and Remove discoverable on every member row. Reuse the existing
shared action dialog: it fetches current member details, explains the last-Admin
restriction, and disables role selection and submission when protected.

No database, server authorization or mutation behavior changes. Pending,
unknown-result and stale-authority checks remain in the existing controller.
The inspected Doop narrow blocked-role frame i0GF9dLup1 already places the warning
inside the sheet. Existing populated, empty and failure roster frames reviewed
in slice197 retain their shared controls and theme; permanent warning placement
is superseded by this explicit user request.

Acceptance: roster has both actions and no duplicated protection warning;
opening either action for the sole Admin shows the warning and a disabled
submit; Cancel/Escape closes and returns focus. Inspect desktop and narrow
layout, run bun run check, and preserve unrelated capture test edits.

Verification: bun run check and git diff --check passed. Independent read-only
review confirmed fresh-detail submit blocking and the unchanged locked
server-side last-Admin rejection. Actual browser checks at desktop (1265px) and
390px verified both visible row actions, absence of permanent warnings, warning
inside both dialogs, disabled role selection and submit, scrollable narrow
sheets, and Escape/Cancel returning focus to the originating action. No role or
membership mutations were performed. Temporary tab and viewport override were
cleaned up; the isolated local E2E app remains running with rebuilt assets.
