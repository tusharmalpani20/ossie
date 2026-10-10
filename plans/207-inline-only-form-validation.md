# Inline-only form validation

The user requested removal of filler validation banners from every form, using
Create Project's duplicate “Check the highlighted fields” alert as the example.
Specific field errors, invalid styling and first-invalid-field focus remain.

Audited Portal and extension forms. Removed duplicate validation summaries from
account/Organization entry, Project creation/settings, profile name, content
creation, media metadata, sharing, Draft metadata, annotation and Demo authoring
dialogs. A shared Portal helper suppresses the known generic API validation
message only when field errors are present. Other server, connection, conflict,
permission and uncertain-result messages remain visible. Hidden fixed-size
embed corrections and out-of-crop Guide warnings retain their useful context.

Updated the component atlas to reflect the user's explicit preference over the
previous multiple-field summary rule. Inspected Doop desktop and narrow form
atlas frames e3GY5vueEQ and MUEFjDlK-F; inline invalid styles and focus treatment
are retained while the duplicate summary is intentionally removed.

## Verification

Related authoring checks: 33 tests passed, zero failed, 142 assertions across
four files. `bun run check` and `git diff --check` pass. The existing build
chunk-size advisory remains.

Browser verification used a temporary port-4001 server with its matching local
origin and the existing synthetic E2E workspace. Empty Project submission shows
specific name and slug messages, red invalid fields, first-field focus and no
generic banner. Verified desktop and 390×844 mobile drawer layouts. No Project
was created. The temporary tab/server were closed and viewport restored; the
user's port-4000 server was left untouched. Other forms were audited in source
and covered by relevant checks, rather than individually submitted in-browser.

Unrelated capture-destination-choice test edits remain outside these commits.
