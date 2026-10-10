# Shared workspace navigation

User requested the agreed header/sidebar polish in Ossie's existing theme.

The authenticated shell keeps the original octopus, gives the Organization
switcher more room, and replaces the separate account name/Menu button with an
initials account trigger. Existing workspace-menu switching, account actions,
permission checks and navigation guards remain the shared implementation.

Desktop navigation has a visible collapse/expand control and a 220px/64px rail.
Icon buttons retain accessible names and supplemental native titles. Workspace
and Settings groups distinguish Appearance from everyday navigation. Mobile
adds a dismissible navigation drawer while retaining the established bottom
navigation. Shared Button and Dialog already provide the required control and
modal behavior, so no new primitive or dependency is needed. Layout state does
not remount the editor subtree or persist Organization data.

Inspected actual Doop populated Projects bAhw9tDVCe/UmcHvWpQRh, empty
xkSVx-IHNa, and failed overview 2qAx3eoiRw. Their original mascot, compact
header, quiet inactive navigation and highlighted current route guide this
bounded user-approved adaptation. The new collapse control and grouped drawer
extend those references; old frames are preserved.

Verification: both required `bun run check` runs passed (four workspace
TypeScript checks and Portal/extension builds; existing bundle-size advisory).
Actual authenticated Projects at 1703px verified expanded/collapsed rail and
header against the inspected references. At 320px/390px the drawer fits, retains
the active route, and closes through Close, Escape and outside click with focus
returned to Open navigation. The avatar opens the existing workspace/account
Dialog. No horizontal overflow was observed. A stopped-server request failure
retained usable shell controls; reload after restart recovered saved access.
Normal viewport restored and the clean E2E server deliberately remains live.
No test accounts/data or theme preferences were changed. Other themes,
Project-editor remount behavior and complete application acceptance were not
independently browser-tested in this bounded visual change.

Follow-up: user requested immediate themed icon labels. The existing navigation
label now appears beside collapsed icons on hover or visible keyboard focus;
expanded/mobile labels remain in normal flow. Native title removed to prevent
an additional delayed duplicate. No new general-purpose primitive is introduced.
Required check passes. Actual authenticated temporary IAB tab confirms Overview
on Tab focus and mouse hover, with other icon labels hidden. Screenshot reviewed;
DOM reports hovered label display:block. Temporary tab closed. The original IAB
error document could not be refreshed through its URL policy after downtime;
server HTTP200 and the new authenticated tab verify recovery independently.
