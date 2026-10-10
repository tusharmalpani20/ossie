# Direct shared validation messages

The user asked for `Enter a name of 1–120 characters.` directly in red, with an
invalid red input border. Remove the shared Field's redundant `Error:` prefix.
Its error description ID, aria-invalid association and semantic danger treatment
remain. Also exclude errors/alerts from Workspace card copy's muted-text selector;
that broad selector had overridden the shared red error text. The correction
applies to shared Field users across Portal and extension, not a profile-only
style. Doop atlas e3GY5vueEQ/MUEFjDlK-F show the intended inline validation.

Verification: `bun run check` passed. Root inspected desktop and390px native invalid forms. The name message is exactly `Enter a name of 1–120 characters.` with no prefix; computed text and input border both match semantic danger rgb(181,31,81), aria-invalid remains true and first-field focus is preserved. Password inline messages and linked validation summary also render in danger red.
