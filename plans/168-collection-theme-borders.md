# Collection and Organization overview theme borders

Purpose: finish the settled theme geometry on existing Portal collection and
Organization overview cards. Current shared controls consume `--border-width`,
but `.collection-card`, `.organization-overview-total` and grouped recent/loading/
failure panels hardcode2px. Midnight Signal, Atelier and Quiet Current require1px;
Ossie Pop, Confetti and Citrus Field require2px in `docs/themes.md`.

Read product direction, Project/Organization and permission sections of product
specification, authoring/distribution tenant and publication boundaries, appearance
architecture, themes, component atlas, screen inventory and design references.
Root inspected actual Doop populated Organization6yIcr8TuPO/UnJ0eVLQtm and
Projects bAhw9tDVCe/UmcHvWpQRh, Organization empty0E0ru_PBX0/JqMFjo_WIA and
failed2qAx3eoiRw/zpuF5sxMOZ. Projects empty xkSVx-IHNa/DNwGDnzbOp, failed
SOmfIul7aE/fG4qMIjg5b and theme atlas vDZBVt6gLB supply remaining references.
These static layouts are targets, not proof of runtime theme propagation.

## Small implementation

Replace only the three outer decorative border widths with the existing semantic
token. Retain deliberate thin row separators, inset notices, role badges, selection
and focus cues, padding, radius, shadows and native controls. Add no primitive,
dependency, migration, endpoint or product choice. Collection-card is shared by
Projects, member lists, unavailable Project shell and Content recovery; the same
owning CSS must govern those existing uses. Do not claim all-surface parity.

Current Organization appearance selects the internal theme; publication appearance
is separate. Preserve saved content, tenant/role authority, capture destinations,
immutable Publications/Links/media, audit/analytics and ordinary read-only page
behavior. Explicit setup theme operations may change only appearance and their
declared receipts/Audit. No Crop or installed extension boundary is involved.

## Acceptance and ownership

Use a bounded independent full-App fixture rather than extend the nearly1,000-line
App-shell test. Reuse real HTTP/collaboration/private database setup. Seed synthetic
Admin, two Projects and saved content before the baseline; save each of six internal
presets using existing authorized appearance operations, preserving publication
appearance. Root owns production CSS; one runtime owner owns fixture, build/check,
SQL and native browser. Independent agent reviews source without runtime.

First reproduce the real Midnight1px-versus2px card defect before the CSS change.
Then verify actual saved themes at1280/320: Overview totals/recent/embedded Projects
and Projects collection use explicit normative widths, loaded fonts and no
horizontal overflow. Exercise native page navigation and reachable controls.
Cover loading/failure and empty layouts where the changed selectors apply using
bounded delivery adapters that cannot fabricate authoritative successful data.
Retain data/conservation and exact process/schema/storage/browser cleanup receipts;
main stays72/latest072 with zero leases. Inspect actual renders against Doop.

Run affected checks and final original `bun run check`; retain limitations and
failures honestly. Small focused local commits only under the recorded remote
boundary. All-theme contrast/accessibility/device, other app-local decoration,
Crop, installed acquisition/restart and supported release remain whole-goal work.
