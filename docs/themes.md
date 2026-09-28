# Ossie brand and organization themes

Status: initial six-theme design target. These are distinct systems, not six hue swaps. An Organization Admin selects a preset and a compatible display/body font pair, previews it on portal, editor, public reader, embed, and extension, then saves. The selected theme is inherited by Project content unless a future explicit override is approved. Public Publications must preserve a stable visual snapshot of the theme used at publish time; an Admin theme change should not silently alter already shared material until publication behavior is settled.

## Brand stays constant

Use the **original Ossie purple octopus** supplied by the previous project for the application mark and extension/app icons. Preserve its silhouette, face, eight-arm character, and purple material; do not regenerate or recolor it per Organization. The original brand-sheet palette includes purple `#6C4DF6`, deep purple `#1F0F4D`, lavender `#E9E4FF`, gold `#FFC845`, and off-white `#FAFAFF`. It may sit on a theme-aware contrast tile, but the mascot itself remains recognizable. Use the original lockup where space allows and icon at small sizes. Verify legibility at 16, 32, 64, and 128px; use a dedicated small-size crop if the current raster fails.

Empty states use **separate SVG illustrations**, never the mascot as filler. Illustrations are named by meaning (`empty-projects`, `empty-documents`, `empty-demos`, `empty-media`, `empty-links`, `offline`, `permission`) and rendered with semantic SVG variables or preset-specific assets. A theme changes their colors, line weight, texture, and framing. Decorative SVGs get empty alt; informative illustrations get concise text alternatives. Keep product icons from one consistent icon set per theme; no emoji icons.

## Six presets

| Preset | Mood and use | Palette roles | Typography | Shape, depth, icons, illustration | Motion character |
| --- | --- | --- | --- | --- | --- |
| **Ossie Pop** (default) | Playful purple studio; bold and colorful without drowning content | Ground `#FAFAFF`; ink `#1F0F4D`; primary `#6C4DF6`; soft `#E9E4FF`; highlight `#FFC845`; action contrast `#FFFFFF` | Bricolage Grotesque 700–800 display; DM Sans 400–700 body | 2px ink borders, 10px corners, selective 4px offset shadows; rounded line icons; layered SVG cut-paper shapes with purple/yellow/coral accents | Short snappy entrances and tactile press; no perpetual bounce |
| **Confetti** | Colorful editorial party for upbeat teams | Ground `#FFFDF6`; ink `#22203B`; primary `#EE3D91`; soft `#FFE4F2`; secondary `#21B6A8`; highlight `#FFD54F` | Bricolage Grotesque display; DM Sans body | 12px corners, 2px borders, irregular sticker accents used sparingly; solid filled icons in key CTAs; playful geometric SVGs | Staggered small reveals, spring only on celebratory completion |
| **Midnight Signal** | Cool nocturnal control room for technical demos | Ground `#101525`; surface `#1B2235`; ink `#F3F5FF`; primary `#9A8BFF`; soft `#2C3350`; highlight `#5EE0D6` | Sora display; Manrope body | 8px corners, 1px cool borders, subtle elevation rather than hard shadows; fine-stroke icons; luminous grid/line SVGs | Crisp fades and directional stage transitions, little bounce |
| **Citrus Field** | Bright daylight, sporty and optimistic | Ground `#F6F9ED`; ink `#182E24`; primary `#2D8F57`; soft `#DFF3C7`; highlight `#F6C64A`; secondary `#F27F56` | Archivo Black display; Archivo body | 6px corners, sturdy 2px borders, shallow offset shadows; bold simple icons; botanical/fruit-cut SVG forms | Quick slides and small directional progress cues |
| **Atelier** | Warm paper, considered craft and storytelling | Ground `#F5F0E7`; ink `#332B2A`; primary `#7C4D67`; soft `#EBDEE5`; highlight `#C99B56`; surface `#FFFCF7` | Fraunces display; Source Sans 3 body | 4px corners, 1px lines, little shadow, ruled separators; delicate outline icons; printmaking SVG texture | Gentle fades and slower section transitions; no overshoot |
| **Quiet Current** | Subtle, spacious, calm professional reading | Ground `#F8FAFC`; ink `#26384A`; primary `#436B9A`; soft `#E7EFF8`; highlight `#C8D9EB`; surface `#FFFFFF` | Newsreader display; Work Sans body | 12px corners, 1px muted borders, almost no shadow; restrained stroke icons; sparse contour SVGs | Mostly instant state changes with soft opacity transitions |

The default uses purple as the brand anchor, but component color still follows meaning: danger stays danger, success stays success, and a selected item has a shape/mark cue. The octopus purple persists even in non-purple themes; it is the cross-theme application identity rather than a token to override.

## Centralized implementation contract

Theme registration lives once in `packages/ui`: named preset ID, display/body font identifiers, semantic color tokens, geometry tokens, shadow recipe, icon treatment, illustration mapping, and motion recipe. Shared primitives consume semantic names (`--surface`, `--text`, `--control-border`, `--focus`, `--danger`, `--control-radius`) rather than preset hexes. Portal and extension load the Organization's preset and fonts through the same provider. Public readers and embeds load the Publication's recorded presentation preset. Exports use that same snapshot. Avoid screen-local overrides for Button, Select, Radio, Combobox, Dialog, etc.

Minimum tokens: ground, surface, raised surface, text, muted text, border, strong border, primary, primary text, subtle primary, focus ring, success, warning, danger, disabled surface/text, overlay, selection, radius small/medium/large, border width, shadow, font display/body, motion fast/normal/slow. Each preset needs contrast-tested pairs for body text, muted text, buttons, badges, links, focus, error, and disabled explanatory text. Theme change preview must not make edit controls unreadable.

Theme select UI shows six named preview cards with sample heading, Button, field, color chips, and empty-state SVG. It offers a live representative portal/editor/reader/extension preview, current selection, unsaved change status, Save/Cancel, and a permission state for non-Admins. Admin can choose a curated display/body pair from the six preset families; unrestricted arbitrary font upload is later work. Font files should be self-hosted for self-hosted deployments, with license text bundled where required. Bricolage Grotesque and DM Sans are the starting pair to install first; install other families when their presets are implemented rather than merely listed.

## Motion and accessibility

Use Motion for React for stage/overlay transitions that need interruption, layout awareness, or gesture handling; CSS transitions handle simple hover/focus/pressed states. No motion library is needed for the extension popup's basic feedback. Do not animate every card. Use `prefers-reduced-motion` to remove spatial movement and looping. Ensure a theme's decoration never obscures text, high-contrast focus, or screenshot details. At narrow widths, preserve reading order and meaningful action placement rather than shrinking desktop panels.

## Design verification

The Doop theme comparison frame must show the same actual content in all six presets, including Button, Select open state, invalid input, card, empty-state SVG, and reader step. Representative portal, editor, reader, embed, and extension screens should be updated for the default and at least one contrasting subtle/dark preset so the token system is credible. Browser implementation later requires contrast, keyboard, 200% zoom, and reduced-motion review in every preset.
