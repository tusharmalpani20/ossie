# Compact workspace shell

Status: implementation and native acceptance underway; full release unfinished.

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
