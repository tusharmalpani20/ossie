# Shared theme border width

Status: locally implemented and bounded native control acceptance verified.
Final required repository check passes; no complete application theme claim.

## Settled requirement and current gap

`docs/themes.md` defines two-pixel decorative borders for Ossie Pop, Confetti and
Citrus Field, and one-pixel borders for Midnight Signal, Atelier and Quiet Current.
Its centralized implementation contract includes a border-width token. These are
existing preset requirements, not a new appearance or permission decision.

Before the correction, `packages/ui/src/styles/themes.css` defined colors, radius
and shadow but no border-width token. Shared primitives used fixed `border-2` utilities:
Button variants; Input and Textarea; Select trigger, popup, selected value and
options; Dialog popup; Menu popup and items; Tabs list and triggers; Checkbox and
Radio visual controls; Attachment container and media tile. Transparent borders
also reserve geometry for highlighted or selected states and must keep that
behavior. Portal and extension consume the same implementations.

`apps/portal/src/document-step-delete.css` already uses `var(--border-width)`
without a fallback, making that preview declaration invalid before the fix. Header and
Section-delete consumers with a two-pixel fallback also cannot vary by preset
until the shared token exists.

The actual six-theme Doop atlas `vDZBVt6gLB` has been inspected. Existing static
references establish design composition, not computed browser geometry. Slice162's
actual Midnight Signal Popup/Portal baseline recorded2px shared buttons before
the fix. Those actual renders were reviewed before changing production code.

## Bounded implementation

Define `--border-width: 2px` in the shared default tokens and explicitly define
the token in every one of the six theme selectors: two pixels for Ossie Pop,
Confetti and Citrus Field; one pixel for Midnight Signal, Atelier and Quiet Current.
Do not rely on the root default for bold presets: a Confetti or Citrus preview
nested inside Midnight would otherwise inherit one pixel. Each local theme scope
must reset its own width, consistently in both apps.

Use one shared variable-based border-width utility in the owning primitives in
place of their decorative fixed-width utility. Keep color, transparency, border
style, selected/highlighted state, error semantics and existing caller overrides.
Use the literal typed utility `border-[length:var(--border-width)]` in the owning
component classes. `cn()` already combines `clsx` with `tailwind-merge`; the installed
merge configuration recognizes labeled arbitrary lengths in the border-width
class group. This preserves trailing caller overrides such as `border-0` or
`border-4` without adding a custom class or custom merge configuration. Keep the
literal utility visible to the existing component source scanner. Source inspection
of merge recognition is not generated-CSS or browser proof. No dependency or new
general control is needed.
Do not add a global universal-selector override or theme-specific app overrides.

Preserve focus ring and outline widths, 44px controls and hit targets, screenshot
handles, stage selection contours and intentionally stronger selected indicators.
Do not convert every border in application CSS. Shell/card decoration still using
fixed widths remains a separately bounded follow-up; this slice cannot claim full
six-theme geometry completion. Defining the token fixes the existing Step-delete
consumer without rewriting its behavior.

## Acceptance and conservation

First reproduce the mismatch through actual mounted shared primitives with settled
production CSS. Reuse current theme acceptance and Popup/Portal fixtures rather
than adding tests that assert CSS source strings. Read computed border widths for
representative Button, invalid Input/Textarea, open Select/Menu, Dialog, Tabs,
Checkbox/Radio and Attachment surfaces under all six token scopes. Verify both
one-pixel and two-pixel cases, including a local preview scope inside a differently
themed root. Record all four border sides where the control reserves them.

Use native keyboard interaction for open panels, selection, Escape and return
focus. Check focused controls remain visible and hit-testable, preserve their
existing minimum sizes, and fit desktop/narrow layouts. Retain fixed-width focus
rings and selected screenshot handles as explicit unaffected comparisons. Compare
an ordinary token-sized Button with explicit caller `border-0` and
`border-4` variants through real computed browser styles. The shared Attachment
Action's existing `border-0` must remain borderless. Preserve Input's distinct
`file:border-0` modifier. Checkbox and Radio changes affect only their inner
visual spans, retaining the outer 44px controls and focus rings. Select/Menu
separator heights are explicit rules and remain unchanged. Width measurement alone
does not prove contrast, touch behavior or complete accessibility.

For the existing Step-delete preview, verify its computed decorative border is
present and follows the same theme token. Opening/cancelling review changes no
Draft, receipt, History, media or native editor ownership. Appearance changes use
existing authorized Admin HTTP operations and account for their own receipt/audit;
no SQL theme injection or new persistence behavior is introduced.

Run affected shared/control regressions and required `bun run check` after source
review and the sole runtime owner's release. Inspect actual desktop/narrow results
against the existing atlas and slice162 baseline. Keep focused local commits and
report remaining app decoration and broader theme/device/accessibility limits.
No Crop rule, installed extension permission, namespace, deployment or remote
write is part of this slice.


## Source implementation checkpoint

The shared default/Ossie Pop scope now defines two pixels, and every other preset
explicitly resets the same token to its specified width. The ten listed shared
primitive files use the literal typed length utility for decorative borders.
The existing DialogTitle typography correction from slice162 is preserved exactly;
no other font behavior changes here. Caller borderless overrides, focus rings,
separators, outer Checkbox/Radio hit areas and screenshot contours are unchanged.

This source checkpoint preceded the native verification below. Full-App
Step-delete preview rendering remains outside the control-only fixture.

## Verified checkpoint

Production correction `a0d4352` defines explicit widths in all six selectors and
replaces23 decorative utilities in10 shared primitives. Required check34322 and
final99961 pass (`/tmp/ossie-theme162-163-final-check.log`), including all package
types and Portal/extension builds; the existing chunk-size advisory remains.

Actual generated CSS/native control acceptance passes1/1212 (native14016,
`/tmp/ossie-shared-theme163-mounted.log`). Evidence is
`/tmp/ossie-shared-theme163-evidence-mQOOuC/proof.json`:12 root cases across six
presets at1280/320px and two additional Confetti/Citrus previews inside Midnight.
All four border sides, nested inheritance, caller0/4 and existing AttachmentAction0,
inner Checkbox/Radio decoration with unchanged44px roots, native selection/panels,
Escape/return focus, hit tests and no horizontal overflow pass. Separators retain
their original1px/2px heights. No SQL/Organization appearance propagation is claimed
by this fixture;162 separately proves actual Midnight/Pop application flow.

Root reviewed Midnight320 Dialog, Pop1280 open Select, Confetti320 controls and
the nested Citrus320 render against the inspected atlas direction. These are
scrolled control-showcase views with root-themed portals and inline nested scopes,
not full application layout parity or nested portal inheritance proof. The exact
owned session closed and harness `/tmp/ossie-shared-theme163-harness-3MWcV8` was
removed; only evidence remains.

Retained fixture failures covered manual Tab activation, transient prior panel
visibility, retained hidden popup nodes, selected-value chevron text and fractional
nearest scrolling. Corrected real interactions/readiness preserve all strict
assertions. The showcase reserves96px footer space and uses supported page
scrolling to expose its final trigger before testing Dialog. No Dialog scroll-
restoration product defect is claimed. Earlier partial runs are not final passes.

Remaining app decoration, full-App Step-delete preview and wider theme/device/
zoom/accessibility acceptance remain follow-ups. The separately confirmed
hardcoded Textarea invalid color is subsequently corrected and verified in
[slice164](164-textarea-semantic-error.md). No remote push, deployment or release
is claimed.
