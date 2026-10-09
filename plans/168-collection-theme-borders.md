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

## Verified local checkpoint

`2eb40044` changes exactly three decorative border rules to the existing token.
No radius/shadow/padding, thin separators/badges/inset notices or authority code
changed. The shared collection-card also propagates to member/recovery/unavailable
surfaces; those additional journeys are source-reviewed, not natively exercised
here. `73cba6bd` corrects stale design-system single-scaffold/future-theme-settings
statements against existing registration, actual App/settings routes and slice080.

Before the fix, actual native70250 failed for the intended reason after21 guards:
Midnight's computed token was1px while all four totals, recent panel and embedded
collection rendered2px. Raw JSON/PNG are retained under
`/tmp/ossie-collection168-evidence-qNoEmi/`; root personally read/inspected them.
The owned browser/schema/storage closed and the independent RED observer confirms
main72/latest072, zero leases and no168 schemas/storage.

Portal build15901 passed after the CSS fix. Initial GREEN26422 confirmed the
correct1px borders, then failed because the fixture used unsupported `find … focus`.
This was a test-command defect; no product assertion changed. The fixture now
resolves the named button from a fresh snapshot and uses installed-guide-supported
`focus @ref`. Retained failed evidence: `/tmp/ossie-collection168-evidence-Triscd/`.
Portal fixture typechecks74119/84033 passed.

Final actual native65212 passed1 test/811 assertions in38.75s:
`/tmp/ossie-collection168-green-nativefocus.log`. Evidence
`/tmp/ossie-collection168-evidence-zIwnul/` contains48 PNG/raw geometry pairs,
native focus receipts and `proof.json`. Six saved themes pass populated Overview
and Projects at1280/320; Midnight/Pop additionally pass both widths of loading,
controlled delivery refusal/Retry and true-empty pages. All measured panels use
the explicit normative width with no horizontal overflow. Expected fonts are
loaded; retained thin rules pass. Native Projects/Project/Overview navigation and
selected Search/Refresh/Retry controls retain44px whole-visible focus/hit targets.

Two synthetic Projects, one ordinary saved Document and membership/Draft/History/
nonappearance Audit rows remain equal across reads/navigation. Exactly ten changed
appearance operations have accounted revisions and linked Audit receipts; current
publication appearance remains unchanged. No repeated-choice no-op is exercised.
Media, Publications, Links and analytics tables are empty and prove no creation,
not conservation of prior bytes or immutable pins. Holds/refusals operate only
after actual authorized GET200, never fabricate successful authority/data, and
release on teardown. No natural network outage is claimed.

Root independently read all48 geometry receipts and inspected18 representative
actual populated/state renders across six themes and both widths against the17
reviewed Doop references. Additional loading refs: F5llEbayZy/y5_SuHICs4 and
wUtSADAXZ5/iiI2d-WdAi. The frames establish composition; exact border widths come
from themes.md. This is bounded card-geometry acceptance, not complete pixel parity,
all controls/contrast, native touch/zoom/IME, broad permission or all-surface proof.
Selected collection options still truncate in some narrow/embedded layouts and
remain a separate layout follow-up.

Final original `bun run check`7751 passes four typechecks and both builds:
`/tmp/ossie-collection168-final-check.log`; existing Vite chunk-size advice remains.
`/tmp/ossie-collection168-observer-final.json` independently confirms main72/latest072,
zero leases, no168 schemas and all three exact storage roots absent. Final named
browser dfc369bb is closed; fixture fcd697f3328f43428486d27ef73b733e and ZP9fri
storage are removed. Small commits stay local under the recorded remote boundary;
the entire application goal remains active.
