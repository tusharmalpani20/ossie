# Ossie brand and organization themes

Status: current six-theme and four-typography contract. Each theme has its own palette, geometry, depth and card motif. An Organization Admin selects an **internal app theme** and a separate **current publication theme**, each with one of four curated typography directions. Internal appearance covers portal, editor, and extension; publication appearance covers public readers and embeds. Every public Link uses the Organization's current publication choice. A later change restyles existing Links without changing immutable Publication content or storing a per-Link theme snapshot. The detailed setting states and save contract are in [appearance-flow.md](appearance-flow.md). Historical verification below applies to the recorded versions, not automatically to this refresh.

## Brand and theme variants

The accepted application identity is the **2D A1 Ossie character** from the supplied brand kit, owned by `packages/brand`. This replaces the previous requirement to retain the 3D purple mascot unchanged. Preserve the A1 silhouette, facial construction, arm overlaps and suction details. The full theme palette is the default across all six Organization themes, combining the primary body color, deep shading, soft eye details and contrasting suction details. Moonstone keeps pale eyes for readability. Iris is purple-led, Guava terracotta, Moonstone periwinkle, Fern green, Mulberry plum and Lagoon teal. The package retains tonal (`current`) and two-color (`accent`) alternatives; omitting the direction selects `full`. All eight optional animations remain packaged for later use, without adding new product placements. The mascot changes color with the active theme rather than remaining purple in every preset.

Use the app-icon treatment at existing header and account-entry brand placements. Browser-tab favicons use the dedicated portrait crop and follow the page's current internal or publication theme; pages without an Organization use Iris. The extension popup and side-panel header follow the selected Organization's internal theme. Installed extension manifest icons are static Iris assets: the browser owns those global icons independently of the currently rendered Organization. Verify legibility at 16, 32, 64 and 128px.

The complete supplied kit, including its original palette, logos, states, motion files and raster exports, remains available in the brand package. Its palette serves artwork, not a replacement for semantic UI tokens. States and animations are reusable assets for later placement decisions; adopting the kit does not add them to existing loading, empty, success or error states. The previous 3D files in `docs/brand/` remain historical references. See [brand-kit.md](brand-kit.md) for package boundaries.

Empty states use **separate SVG illustrations**, never the mascot as filler. Illustrations are named by meaning (`empty-projects`, `empty-documents`, `empty-demos`, `empty-media`, `empty-links`, `offline`, `permission`) and rendered with semantic SVG variables or preset-specific assets. A theme changes their colors, line weight, texture, and framing. Decorative SVGs get empty alt; informative illustrations get concise text alternatives. Keep product icons from one consistent icon set per theme; no emoji icons.

An optional user-authored Document emoji is metadata beside its title, separate
from product controls and branding. Its surrounding card uses the theme's semantic
highlight, border and radius tokens; the literal emoji remains unchanged.

## Six presets

Display names are Iris, Guava, Moonstone, Fern, Mulberry, and Lagoon. Their stored preset IDs remain `ossie-pop`, `confetti`, `midnight-signal`, `citrus-field`, `atelier`, and `quiet-current`, respectively. Saved IDs need no migration; they resolve to the refreshed names and visual recipes. Primary actions use white text except Moonstone, which uses dark ink `#171925`.

| Preset | Mood and use | Palette roles | Suggested typography | Shape, depth and card motif |
| --- | --- | --- | --- | --- |
| **Iris** (default) | Original purple identity with a quieter studio feel | Ground `#FAFAFF`; surface `#FFFFFF`; ink `#1F0F4D`; primary `#6C4DF6`; soft `#E9E4FF`; highlight `#FFC845` | Studio · Instrument Sans | 2px muted-purple borders, 12px corners, selective 2px offset shadows; layered folder and paper motif with honey-gold details |
| **Guava** | Warm ceramic, terracotta and cool mint | Ground `#FFF8F3`; surface `#FFFCF9`; ink `#402C28`; primary `#B14D35`; soft `#F5DED1`; highlight `#C6DED6` | Character · Bricolage Grotesque / DM Sans | 2px warm borders, 16px corners, shallow 3px clay shadow; fruit-cut and leaf motif |
| **Moonstone** | Dark ink with periwinkle and quiet jade accents | Ground `#171925`; surface `#222536`; ink `#EEEFF7`; primary `#B9ACFF`; soft `#323149`; highlight `#92D9C7` | Studio · Instrument Sans | 1px cool borders, 10px corners, soft elevation; orbital moon and fine-line motif |
| **Fern** | Linen, forest green and a small lilac flourish | Ground `#F5F7F0`; surface `#FEFFF9`; ink `#21392D`; primary `#38624D`; soft `#E5EDDF`; highlight `#D9C9EE` | Companion · Plus Jakarta Sans | 2px green borders, 8px corners, shallow 2px botanical shadow; layered leaves and stem motif |
| **Mulberry** | Rose paper, plum ink and pale citron | Ground `#FBF6F7`; surface `#FFFCFD`; ink `#382C36`; primary `#7C3E66`; soft `#F0DFEB`; highlight `#D8DF9B` | Editorial · Literata / Instrument Sans | 1px fine plum borders, 4px corners, minimal soft shadow; ruled paper and pen motif |
| **Lagoon** | Sea glass, deep teal and soft coral | Ground `#F2F8F7`; surface `#FCFFFE`; ink `#173B3B`; primary `#176B68`; soft `#DBEEEA`; highlight `#F2B8A2` | Companion · Plus Jakarta Sans | 1px muted-teal borders, 18px corners, light diffuse shadow; flowing waves and coral sun motif |

## Four typography directions

Color and typography are independent. A theme's suggested pair supplies its CSS default; selecting a color card preserves the Admin's current font choice. The picker lists these four options once each, with the direction name, actual families and a live sample:

| Direction | Heading / body | Canonical stored font-pair ID |
| --- | --- | --- |
| **Studio** (default) | Instrument Sans / Instrument Sans | `ossie-pop` |
| **Companion** | Plus Jakarta Sans / Plus Jakarta Sans | `citrus-field` |
| **Character** | Bricolage Grotesque / DM Sans | `confetti` |
| **Editorial** | Literata / Instrument Sans | `atelier` |

The existing `midnight-signal` font-pair ID is an alias of Studio; `quiet-current` is an alias of Companion. All six historical wire IDs remain accepted, while only four distinct directions appear in the picker. This refresh changes the families attached to those stable IDs; it does not rewrite saved settings or operation receipts. The same registry supplies preview, live app, reader and export typography. **Reset to defaults** stages Iris plus Studio for the active scope, then requires an explicit Save.

The default uses purple as the brand anchor, but component color still follows meaning: danger stays danger, success stays success, and a selected item has a shape/mark cue. Theme-specific mascot colors come from the shared brand package; the preserved A1 character construction is the cross-theme identity.

## Centralized implementation contract

Application theme registration lives once in `packages/ui`: named preset ID, display/body font identifiers, semantic color tokens, geometry tokens, shadow recipe, icon treatment, illustration mapping, and motion recipe. Shared primitives consume semantic names (`--surface`, `--text`, `--control-border`, `--focus`, `--danger`, `--control-radius`) rather than preset hexes. Portal and extension load the Organization's current internal choice; public readers and embeds load its current publication choice. Themed exports use the explicitly selected export presentation rule in the export contract. Avoid screen-local overrides for Button, Select, Radio, Combobox, Dialog, etc.

Minimum tokens: ground, surface, raised surface, text, muted text, border, strong border, primary, primary text, subtle primary, focus ring, success, warning, danger, disabled surface/text, overlay, selection, radius small/medium/large, border width, shadow, font display/body, motion fast/normal/slow. Each preset needs contrast-tested pairs for body text, muted text, buttons, badges, links, focus, error, and disabled explanatory text. Theme change preview must not make edit controls unreadable.

The following slice records describe historical verification of shared mechanics and earlier palettes. They do not establish browser or contrast acceptance for the refreshed recipes above.

[Slice163](../plans/163-shared-theme-border-width.md) supplies an explicit
`--border-width` in every preset and shares it across decorative control borders.
Actual1280/320px checks verify all six widths, nested resets, caller overrides and
native control/panel behavior. [Slice162](../plans/162-dark-capture-attachment.md)
also corrects shared Dialog titles to the display family and verifies the actual
Midnight capture/attachment flow. These bounded checks do not establish complete
App geometry, theme accessibility or all font combinations; app-local decoration
remains. [Slice164](../plans/164-textarea-semantic-error.md) subsequently removes
the Textarea hardcoded invalid-color override and independently verifies Input/
Textarea borders against the scoped danger token across six themes and nested
previews. Its native1/1408 and required check pass; no new contrast ratio is claimed.

[Slice168](../plans/168-collection-theme-borders.md) additionally propagates the
same border-width token through Portal collection cards and Organization totals,
recent/loading/failure panels. Actual saved six-theme1280/320px checks and selected
loading/refusal/empty journeys pass with native navigation and data conservation.
Thin row/badge/inset rules remain intentional. Broader app decoration, complete
layout/contrast/device acceptance and truncated collection options remain separate.

[Slice169](../plans/169-phone-project-filter-widths.md) subsequently makes Project
filter rows full width through420px. Actual six-theme320/390 loaded-font checks
verify complete selected labels and native keyboard/GET behavior;421–640px and
desktop layouts remain. Wider truncation and complete layout/contrast/device
acceptance remain separate.

[Slice170](../plans/170-project-overview-theme-panels.md) extends the shared
border-width token to Project overview cards and state panels. Six saved presets
at1280/320 populated/empty and selected loading/failure browser checks pass.
Other owning app decoration and complete design/device/contrast acceptance remain.

[Slice171](../plans/171-project-management-theme-panels.md) applies shared widths
to outer Project settings and lifecycle recovery/danger/icon panels. Six saved
presets at1280/320 pass native settings/review/recovery checks. Thin nested notes,
owner/slug/count chips and4px policy stripes keep their separate hierarchy.
Conflict propagation is source-reviewed; broader surface acceptance remains.

[Slice172](../plans/172-project-role-badge-contrast.md) fixes the shared Portal
role badge foreground for bright grounds while preserving the separate
Organization-heading secondary-ground pair.48 computed opaque badge samples
across all six themes1280/320 exceed4.5:1; Midnight settings improves from1.47:1
to11.34:1. This is bounded badge acceptance, not complete theme contrast proof.

[Slice173](../plans/173-media-theme-panels.md) extends shared decorative widths
to Media cards, states and the explicit Download anchor. Real uploaded image
acceptance across six saved themes1280/320 conserves protected original/thumbnail
bytes and metadata, with44px actions and exact focus return. Thin1px insets and
the2px dashed upload boundary keep their separate purpose. Complete contrast,
all-device and all-surface design acceptance remain separate.

Theme select UI has separate Internal app and Publication controls, each showing six distinct preview cards with a mood, sample heading/action, color chips and its own decorative motif. It offers representative portal/editor/extension and public reader/embed previews, separate saved-current summaries, conditional Save/Discard controls, Reset to defaults and a permission state for non-Admins. The typography picker offers the four directions above, with a heading, paragraph and numeric specimen below it; unrestricted arbitrary font mixing/upload is later work. Five active font families are installed and self-hosted through Fontsource: Instrument Sans, Plus Jakarta Sans, Bricolage Grotesque, DM Sans and Literata. Their installed OFL license notices remain in distributed builds. Organization selection and atomic persistence were implemented locally in [slice080](../plans/080-organization-appearance.md), including separate choices, fresh authorization, exact recovery and bounded browser checks. That plan records its historical all-surface/theme/accessibility limits; it is not proof of this refresh, deployment or complete visual acceptance.

Portal and extension builds retain the installed font notices unchanged under `dist/font-licenses/`, using one shared build hook and a package index. [Slice090](../plans/090-font-notices.md) records exact output verification and its distribution/deployment limits.

## Motion and accessibility

Use Motion for React for stage/overlay transitions that need interruption, layout awareness, or gesture handling; CSS transitions handle simple hover/focus/pressed states. No motion library is needed for the extension popup's basic feedback. Do not animate every card. Use `prefers-reduced-motion` to remove spatial movement and looping. Ensure a theme's decoration never obscures text, high-contrast focus, or screenshot details. At narrow widths, preserve reading order and meaningful action placement rather than shrinking desktop panels.

## Design verification

The Doop theme comparison frame must show the same actual content in all six presets, including Button, Select open state, invalid input, card, empty-state SVG, and reader step. Representative portal, editor, reader, embed, and extension screens should be updated for the default and at least one contrasting subtle/dark preset so the token system is credible. Browser implementation later requires contrast, keyboard, 200% zoom, and reduced-motion review in every preset.

Historical Citrus Field contrast correction: slice080 replaced `#2D8F57`/white (4.055:1) with `#287F4D`/white (4.961:1). Fern now uses the different `#38624D` primary shown above. Older static Doop frames retain earlier names, fonts or palettes; their interaction anatomy remains useful, but historical contrast results must not be reused as proof of the refreshed colors.
