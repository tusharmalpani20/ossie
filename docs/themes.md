# Ossie brand and organization themes

Status: initial six-theme design target. These are distinct systems, not six hue swaps. An Organization Admin selects an **internal app theme** and a separate **current publication theme**, each with one of the six curated display/body font pairs. Internal appearance covers portal, editor, and extension; publication appearance covers public readers and embeds. Every public Link uses the Organization's current publication choice. A later change restyles existing Links without changing immutable Publication content or storing a per-Link theme snapshot. The detailed setting states and save contract are in [appearance-flow.md](appearance-flow.md).

## Brand stays constant

Use the **original Ossie purple octopus** supplied by the previous project for the application mark and extension/app icons. Preserve its silhouette, face, eight-arm character, and purple material; do not regenerate or recolor it per Organization. The original brand-sheet palette includes purple `#6C4DF6`, deep purple `#1F0F4D`, lavender `#E9E4FF`, gold `#FFC845`, and off-white `#FAFAFF`. It may sit on a theme-aware contrast tile, but the mascot itself remains recognizable. Use the original lockup where space allows and icon at small sizes. Verify legibility at 16, 32, 64, and 128px; use a dedicated small-size crop if the current raster fails.

Empty states use **separate SVG illustrations**, never the mascot as filler. Illustrations are named by meaning (`empty-projects`, `empty-documents`, `empty-demos`, `empty-media`, `empty-links`, `offline`, `permission`) and rendered with semantic SVG variables or preset-specific assets. A theme changes their colors, line weight, texture, and framing. Decorative SVGs get empty alt; informative illustrations get concise text alternatives. Keep product icons from one consistent icon set per theme; no emoji icons.

An optional user-authored Document emoji is metadata beside its title, separate
from product controls and branding. Its surrounding card uses the theme's semantic
highlight, border and radius tokens; the literal emoji remains unchanged.

## Six presets

Display names are Ossie Pop, Confetti Club, After Hours, Citrus Rush, Paper & Ink, and Quiet Tide. Stored preset/font-pair IDs remain `ossie-pop`, `confetti`, `midnight-signal`, `citrus-field`, `atelier`, and `quiet-current`, respectively. This naming update does not migrate saved choices or change the palettes.

| Preset | Mood and use | Palette roles | Typography | Shape, depth, icons, illustration | Motion character |
| --- | --- | --- | --- | --- | --- |
| **Ossie Pop** (default) | Playful purple studio; bold and colorful without drowning content | Ground `#FAFAFF`; ink `#1F0F4D`; primary `#6C4DF6`; soft `#E9E4FF`; highlight `#FFC845`; action contrast `#FFFFFF` | Bricolage Grotesque 700–800 display; DM Sans 400–700 body | 2px ink borders, 10px corners, selective 4px offset shadows; rounded line icons; layered SVG cut-paper shapes with purple/yellow/coral accents | Short snappy entrances and tactile press; no perpetual bounce |
| **Confetti Club** | Colorful editorial party for upbeat teams | Ground `#FFFDF6`; ink `#22203B`; primary `#EE3D91`; soft `#FFE4F2`; secondary `#21B6A8`; highlight `#FFD54F` | Bricolage Grotesque display; DM Sans body | 12px corners, 2px borders, irregular sticker accents used sparingly; solid filled icons in key CTAs; playful geometric SVGs | Staggered small reveals, spring only on celebratory completion |
| **After Hours** | Cool nocturnal control room for technical demos | Ground `#101525`; surface `#1B2235`; ink `#F3F5FF`; primary `#9A8BFF`; soft `#2C3350`; highlight `#5EE0D6` | Sora display; Manrope body | 8px corners, 1px cool borders, subtle elevation rather than hard shadows; fine-stroke icons; luminous grid/line SVGs | Crisp fades and directional stage transitions, little bounce |
| **Citrus Rush** | Bright daylight, sporty and optimistic | Ground `#F6F9ED`; ink `#182E24`; primary `#287F4D`; soft `#DFF3C7`; highlight `#F6C64A`; secondary `#F27F56` | Archivo Black display; Archivo body | 6px corners, sturdy 2px borders, shallow offset shadows; bold simple icons; botanical/fruit-cut SVG forms | Quick slides and small directional progress cues |
| **Paper & Ink** | Warm paper, considered craft and storytelling | Ground `#F5F0E7`; ink `#332B2A`; primary `#7C4D67`; soft `#EBDEE5`; highlight `#C99B56`; surface `#FFFCF7` | Fraunces display; Source Sans 3 body | 4px corners, 1px lines, little shadow, ruled separators; delicate outline icons; printmaking SVG texture | Gentle fades and slower section transitions; no overshoot |
| **Quiet Tide** | Subtle, spacious, calm professional reading | Ground `#F8FAFC`; ink `#26384A`; primary `#436B9A`; soft `#E7EFF8`; highlight `#C8D9EB`; surface `#FFFFFF` | Newsreader display; Work Sans body | 12px corners, 1px muted borders, almost no shadow; restrained stroke icons; sparse contour SVGs | Mostly instant state changes with soft opacity transitions |

The default uses purple as the brand anchor, but component color still follows meaning: danger stays danger, success stays success, and a selected item has a shape/mark cue. The octopus purple persists even in non-purple themes; it is the cross-theme application identity rather than a token to override.

## Centralized implementation contract

Theme registration lives once in `packages/ui`: named preset ID, display/body font identifiers, semantic color tokens, geometry tokens, shadow recipe, icon treatment, illustration mapping, and motion recipe. Shared primitives consume semantic names (`--surface`, `--text`, `--control-border`, `--focus`, `--danger`, `--control-radius`) rather than preset hexes. Portal and extension load the Organization's current internal choice; public readers and embeds load its current publication choice. Themed exports use the explicitly selected export presentation rule in the export contract. Avoid screen-local overrides for Button, Select, Radio, Combobox, Dialog, etc.

Minimum tokens: ground, surface, raised surface, text, muted text, border, strong border, primary, primary text, subtle primary, focus ring, success, warning, danger, disabled surface/text, overlay, selection, radius small/medium/large, border width, shadow, font display/body, motion fast/normal/slow. Each preset needs contrast-tested pairs for body text, muted text, buttons, badges, links, focus, error, and disabled explanatory text. Theme change preview must not make edit controls unreadable.

[Slice163](../plans/163-shared-theme-border-width.md) now supplies an explicit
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

Theme select UI has separate Internal app and Publication controls, each showing six named preview cards with sample heading, Button, field, color chips, and empty-state SVG. It offers representative portal/editor/extension and public reader/embed previews, two saved-current labels, unsaved change status, Save/Cancel, and a permission state for non-Admins. Admin chooses a curated display/body pair from the six preset families for each choice; unrestricted arbitrary font mixing/upload is later work. The ten preset font packages are installed and self-hosted through Fontsource; their typefaces use OFL licenses in the package metadata. Keep the license notices in distributed builds. Organization selection and atomic persistence are implemented locally in [slice080](../plans/080-organization-appearance.md), including separate choices, fresh authorization, exact recovery and bounded browser checks. That plan records remaining all-surface/theme/accessibility limits; no deployment or complete visual acceptance is claimed.

Portal and extension builds retain the installed font notices unchanged under `dist/font-licenses/`, using one shared build hook and a package index. [Slice090](../plans/090-font-notices.md) records exact output verification and its distribution/deployment limits.

## Motion and accessibility

Use Motion for React for stage/overlay transitions that need interruption, layout awareness, or gesture handling; CSS transitions handle simple hover/focus/pressed states. No motion library is needed for the extension popup's basic feedback. Do not animate every card. Use `prefers-reduced-motion` to remove spatial movement and looping. Ensure a theme's decoration never obscures text, high-contrast focus, or screenshot details. At narrow widths, preserve reading order and meaningful action placement rather than shrinking desktop panels.

## Design verification

The Doop theme comparison frame must show the same actual content in all six presets, including Button, Select open state, invalid input, card, empty-state SVG, and reader step. Representative portal, editor, reader, embed, and extension screens should be updated for the default and at least one contrasting subtle/dark preset so the token system is credible. Browser implementation later requires contrast, keyboard, 200% zoom, and reduced-motion review in every preset.

Citrus Field primary actions use `#287F4D` with white text. Slice080 native audits found the earlier `#2D8F57`/white pair below4.5:1 for normal action text (4.055:1); the shared token correction provides4.961:1 without changing the preset's typography, geometry or other palette roles. Older static Doop frames may retain the earlier green; their composition remains the reference, while this contrast correction applies centrally to all shared controls and exported styles.
