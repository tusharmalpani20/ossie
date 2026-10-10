# Account dropdown and read-only profile

The user approved an anchored avatar dropdown with identity, current
Organization role, Profile, Settings and Sign out. Replace the remaining shared
Workspace dialog using existing packages/ui Menu primitives. Mobile More uses
the same account content anchored above its own trigger. Settings opens the
existing Organization appearance page. My profile opens a read-only session
details page; editing names, passwords and account settings remains deferred.

Existing App callbacks continue to guard sign-out and navigation, with pending
and Project-settings restrictions. Dropdown action closure hands focus to
editor confirmations. Scope-key changes reset only transient menu state; no
editor identity, authorization, database or session write protocol changes.

Doop desktop/narrow Workspace menu frames 2294K6rpkZ/pwtCbXZZG4 were inspected
in the preceding chunk. The user's explicit dropdown request replaces their
combined modal layout. Shared Menu anatomy and semantic tokens remain.

The identity header uses the existing yellow initials treatment, display font,
lavender surface and a separate role badge after the user's feedback that the
initial text-only header looked dull.

Verification: `bun run check` passed after the final polish. Desktop and 390px
browser checks confirmed anchored avatar/More menus without a modal overlay,
readable identity, Profile and Settings navigation, and Escape focus return.
With an unsaved appearance preview, Profile opened the existing discard dialog;
focus stayed on Keep editing. Keeping edits and cancelling the preview left the
saved appearance unchanged. Independent review checked guarded callbacks and
scope-key behavior; final-focus handling was corrected to suppress trigger
restoration only when a confirmation dialog actually takes over.

A disposable seven-Organization harness verified search typing, filtered
ArrowDown/Enter selection, no-match feedback and Escape focus return using the
actual switcher component with in-memory callbacks. It did not verify database
switch writes. The real authenticated single-Organization page verified visual
layout at desktop and narrow widths in the preceding chunk. No real switch,
creation or sign-out mutation was performed. Temporary tabs and servers were
closed; the user's manually started server was left running.
