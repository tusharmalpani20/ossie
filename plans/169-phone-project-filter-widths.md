# Readable Project filters on phones

Purpose: improve actual saved Project Status/Role/Sort readability at320/390px.
168's rendered evidence shows half-width Status/Sort clipping and a lone Sort
half-row. Existing Select truncation with a full accessible name is allowed by the
component atlas; this is a responsive readability improvement, not a demonstrated
accessibility/authority defect. Keep all settled filters, including Status that is
absent from older static Project frames.

Read Project/Organization and cross-cutting product rules, authoring/distribution
tenant/publication invariants, appearance architecture, themes, component atlas,
collection navigation, screen inventory and design references. Actual populated
Project narrow UmcHvWpQRh and no-match EvV-TMOs0t were inspected again.168 additionally
inspected populated/empty/loading/failure desktop/narrow and the six-theme atlas.
Use their hierarchy and shared control anatomy, not removal of newer functionality.

## Minimal change

At the smallest phone breakpoint420px, make only `.project-search-controls` a
single-column grid. Existing child spans, labels, shared Select trigger/value/
panel/keyboard, fonts, tokens and padding remain. Preserve the existing two-column
641-down tablet range above420 and desktop flex layout. The selector belongs only
to ProjectsLibrary, including embedded Organization overview; member and recovery
filter forms must not be changed through global `.collection-select` overrides.

No database, API, dependency, primitive or authority change. Keep query/status/
role/sort/page navigation and response validation, counts, permission clearing,
native focus and immutable saved data. Keep separate publication appearance.
All local database and runtime work remains with one runtime owner, main72 unchanged.

## Verification

Extend the bounded actual App168 fixture rather than add a second server/browser
fixture. Before CSS change, measure actual selected-value scroll/client width to
reproduce phone clipping. After the owning layout change, use six saved presets
and both320/390 widths with their actual loaded font pairs. Check longest existing
Status/Role/Sort labels fully fit, no horizontal overflow, native open/Arrow/Enter/
Escape and whole44px/footer-safe focus/hit bounds. Verify existing filter URL/
server-count behavior and conservation; selections perform reads, no saved work
mutation. Preserve168's broader card/state regression; explicitly distinguish
empty/no-creation media/Publication/Link/analytics from populated conservation.

Exercise a wider phone/tablet width to confirm its two-column rule remains, and
retain desktop checks. Inspect actual renders against Doop. Run affected checks
and final original `bun run check`, with exact browser/schema/storage cleanup and
main72/latest072/zero lease observation. Source review and small local commits;
no remote/native-extension retry. Full accessibility/device/theme/layout, Crop,
installed acquisition/restart and supported-release work remain.
