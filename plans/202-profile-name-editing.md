# Profile layout and display-name editing

The user explicitly approved moving display-name editing into scope, replacing
the read-only profile from slice201. The page uses a normal32px heading, yellow
initials identity card, Account details form and separate read-only Organization
membership card. Existing shared Field/Input/Button/Dialog primitives and theme
tokens provide control anatomy. Root inspected Doop form/invalid references
e3GY5vueEQ and MUEFjDlK-F, including populated, focused, pending and failure
treatments; no dedicated profile reference existed in the supplied inventory.

POST `/api/account/profile` accepts a trimmed1–120-character display name for
the authenticated actor only. Session→User row locks and final database-clock
expiry checks protect the write. `user.profile.updated` audit is atomic and does
not contain the name/email; unchanged names do not write an event. Fresh session
reads join Users and therefore reflect the change across authorized sessions.
The Portal immediately merges the confirmed user identity into its existing
session without changing active Organization/editor context.

Dirty forms require discard confirmation before shell navigation or sign-out.
Pending/unknown name updates block leaving; unknown outcomes read the current
session name before retry. Confirmed authentication loss refreshes the App session
instead of trapping an uncheckable proposal. Independent review found and fixed
that expiry case and a stale wait notice. No form state is stored in browser
storage. Email/role editing is not included.

Verification: real isolated-schema HTTP suite3 tests/32 assertions passed,
including authorization, CSRF, lengths, other-session identity, no-op audit,
atomic rollback and expiry after a dependent lock wait. `bun run check` passed. Root verified desktop1550 and390px layouts, blank-name inline validation/first-field focus, dirty navigation confirmation, Keep editing and Cancel without any account mutation. Successful save propagation is covered by real HTTP tests and source review; the browser did not rename the manually signed-in account.
