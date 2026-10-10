# Password modal and mobile drawer

The user requested a compact Change password action rather than an always-visible
form, and removal of the duplicate validation summary. The Security card now opens
the existing shared Dialog: centered on desktop and a bottom drawer through 640px.
The shared mobile geometry/focus trap is reused; only the owning dialog's narrow
transform, padding/safe-area and stacked actions are specified. No new primitive
or dependency is needed. Root inspected Doop a6GKor2wn8/Dc6xm_pXb_ dialog/feedback
references; the user's explicit short-form preference overrides the atlas's
multi-field summary guidance here.

Inline field errors, aria-invalid descriptions and first-invalid focus remain.
Server field errors also stay inline; server/connection failures retain a separate
alert. Cancel/Close/Escape/backdrop dismissal clears credentials by unmounting the
form. A pending update blocks dismissal and duplicate submission. Confirmed success
closes the dialog and announces success on the Security card. Both profile forms
retain their combined dirty/pending navigation guard. The password API, hash and
session-revocation policy are unchanged.

Verification: `bun run check` and `git diff --check` passed. Browser acceptance
confirmed the compact card, centered desktop dialog, clean reopening, Cancel and
Escape dismissal, restored trigger focus, and inline-only validation with focus
on the first invalid field. At 390×844 the mobile drawer sits at the viewport
bottom with stacked actions; all three invalid fields fit without a repeated
summary. Independent review found no actionable dismissal or parent-guard bugs.
No real password was entered or changed during browser verification; the API is
unchanged.
