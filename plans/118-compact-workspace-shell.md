# Compact workspace shell

Status: compact shell and bounded native acceptance verified locally; full release unfinished.

Match the actual populated Projects Doop frames `bAhw9tDVCe` (1280×800)
and `UmcHvWpQRh` (390×844): compact branded header, desktop navigation rail,
and narrow fixed bottom navigation. The existing permanent Organization picker
pushes narrow content below several rows of controls. Move it into a shared
Dialog workspace menu, retaining its search, Select, role labels and Create
Organization action. Extend the established Doop style with separate menu-open
references; preserve existing frames and original octopus branding.

Read product.md, relevant product-spec entry/Organization/permission rules,
authoring-spec navigation/persistence boundaries, distribution-spec isolation,
architecture.md, themes.md, component-atlas.md, screen-inventory.md and
design-reference.md. This slice changes no database, server authorization,
retention, Publication, capture or Crop rules, and adds no dependency or new
Settings feature. Existing shared Dialog, Button, Input and Select remain the
control implementation. Use semantic tokens and readable44px targets. The
Neobrutalism Button registry has no ghost variant; the official shadcn Base UI
Button documentation and `button-ghost` registry example provide the tertiary
treatment. Adapt that variant in the existing shared Button, with semantic
hover/selected tokens and an aria-current selected shape. Do not strip borders
or shadows in workspace CSS or install another Button implementation.

Root retains App state, guarded session actions, session refresh and editor
callbacks. A small WorkspaceShell composes header, rail, bottom navigation and
menu around the existing main content. Keep restricted Project and entry branches
unchanged. Menu state retires on actor/Organization/membership-role changes,
without remounting the editor. Accepted navigation closes the menu, including
same-path requests; rejected requests must not mutate context or discard edits.
Errors and access-check recovery remain reachable inside the open menu. Project
settings retain their existing switch/Create/signout disablement. Narrow layouts
reserve bottom-navigation space and safe-area inset; long names remain readable.

Delegate bounded menu design/component work and independent native fixture;
root reviews code and owns App wiring and acceptance. Use actual compiled App,
real isolated SQL/HTTP and an owned named agent-browser session. Check desktop,
390/320, keyboard/Escape/focus return, searchable no-match, Admin/Member actions,
Organization switching, same-path navigation, unsaved Appearance guard/cancel,
membership loss and settings restrictions. Re-run existing full App creation
recovery acceptance for the editor guard/receipt boundary, run bun run check,
inspect screenshots against actual Doop and retire every owned resource.
Record specific evidence and remaining visual/theme/device limits; small local
commits only. No remote push/deployment is authorized in the current checkpoint.

## Result

The compact authenticated shell now has a64px desktop/58px narrow header,
desktop navigation rail and narrow bottom navigation with safe-area spacing.
Organization search/selection, Create Organization, account identity/Sign out,
Appearance and Admin Invitations live in the existing shared Dialog. Original
branding, six semantic themes, role-specific navigation and Project-settings
restrictions are retained. Without a selected Organization the main content uses
one full-width column. Context changes retire only menu state, preserving editor
identity and proposals. The home logo uses the existing guard for ordinary clicks.

Actual acceptance reproduced a pre-existing double-guard defect: Discard preview
permitted the session switch but a second navigation guard kept the route on
Appearance. Navigation now supports an action after its single accepted route
transition; Organization selection writes only after that transition. Native
Keep editing sends zero selection POSTs; accepted Discard sends one and opens
Projects in the new Organization without carrying over the preview. Closed menu
triggers no longer reference an absent aria-controls target. Long narrow labels
shrink inside the single header row, and hidden More triggers return focus to
the visible Menu after resizing.

Root's independent final actual App/HTTP/isolated PostgreSQL browser run passes
4 tests/266 assertions in32.35s. It verifies real two-Organization switching,
search/no-match clearing, same-path accepted navigation, Menu/More Escape and
focus return, dirty Appearance switching/Signout/home guards, explicit Discard,
settings locks, pending Signout/pre-HTTP failure with retained session, and
removal of the active Member Organization while another remains authorized.
Private context and the open menu retire on normal session refresh; the
remaining Organization still works. These tests do not fabricate SQL outcomes.
The Signout failure is a controlled browser transport interruption.

Final `bun run check` exits0 after the settled test edits; the existing Vite
chunk-size warning remains. Log: `/tmp/ossie-workspace-shell-118-check-final.log`.

Root independently repeats the existing full App creation/recovery fixture:
3 tests/107 assertions pass after the final navigation fix, including unknown
creation, same-operation retry, live editor entry and actual membership loss.
The fresh-login HTTPS fixture is adapted to open the Workspace menu; it is not
rerun over TLS in this slice. Earlier plan116 TLS proof remains its own checkpoint.

Root inspects actual desktop/narrow renders against the reviewed Doop frames.
Settled390/320 headers measure58px, long labels fit, and tested layouts have no
horizontal overflow. Initial screenshots captured shared Button transitions
during resize; they are excluded from final fit evidence. Native tests wait for
finite animations and the Select's actual closed state before further keyboard
input. A hidden retained listbox is not mistaken for an open popup.

All six synthetic saved themes receive scoped navigation/menu checks at1280
and320, plus default640×400 reflow. Root reviews narrow theme renders. The26
scoped axe reports have zero violations and six narrow DialogDescription
color-contrast incompletes. Those raw partial-overlap determinations remain
retained; separate computed opaque foreground/background, opacity1 and visible
contained bounds prove11.49–16.71:1 contrast. This is qualified supplemental
evidence, not fully automated axe clearance or all-surface accessibility.
Existing shared narrow bottom sheets differ from the inset static menu target;
collection-body composition, actual200% browser zoom, touch/device/platform and
broader release acceptance remain separate.

Evidence: `/tmp/ossie-workspace-shell-118-root-final.log`,
`/tmp/ossie-workspace-shell-evidence-118-L3mB4v/`,
`/tmp/ossie-workspace-shell-118-creation-regression-final.log`, and
`/tmp/ossie-workspace-shell-118-main-final.log`. Root verifies both owned media
roots absent, no owned shell schemas, main72/latest072 and collaboration lease0.
Owned browsers/servers/SQL pools are retired. The unrelated capture-choice test
change is preserved. Checkpoints remain local; no deployment or full-application
completion is claimed. Crop admission/player and its pending rectangle decision,
installed extension and remaining operational/release gates continue separately.
