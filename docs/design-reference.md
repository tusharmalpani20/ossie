# Ossie Doop design reference

The [Ossie Doop canvas](http://localhost:4300/c/nfLcJbOMIl) contains static product designs. They are **visual references**, not implemented behavior or settled sharing policy. Read the canvas guideline `ossie-design-reference` before editing frames. The earlier 142 frames cover a broad first pass but use the now-superseded restrained cream/text-wordmark direction. The original purple octopus, six Organization themes, component atlas, and richer publication/analytics/extension flows are the current direction.

## Current frame coverage

The previous frames cover account entry; shared portal; Organization and Project members/settings; Media Library; shared links; Document and Demo libraries, editors, readers, previews, history, and error/destructive states; and extension capture popup states at desktop/narrow sizes. Treat them as layout and state evidence only. They need review and visual updates to match [themes.md](themes.md), [component-atlas.md](component-atlas.md), and [screen-inventory.md](screen-inventory.md).

| New reference | Frame ID | State and verification |
| --- | --- | --- |
| UI Atlas · forms and validation · Ossie Pop | `e3GY5vueEQ` | Desktop 1280×835: octopus branding, valid/focus/invalid fields, open select, combobox, radio, checkbox, button variants, save/network/form errors. Screenshot reviewed for fit, hierarchy, contrast, alignment, and realistic copy. |
| UI Atlas · invalid form and select · narrow | `MUEFjDlK-F` | Narrow 390×844: invitation form error summary, invalid email, open role select, expiry, and reachable actions. Screenshot reviewed. |
| UI Atlas · six organization themes · same content | `vDZBVt6gLB` | Desktop 1280×940: equal content rendered in Ossie Pop, Confetti, Midnight Signal, Citrus Field, Atelier, and Quiet Current. Screenshot reviewed. |
| Document · Share / links · Ossie Pop · desktop | `ysFdkAmSzJ` | Desktop 1280×800: tabbed Share dialog, publication status, per-link views and management, another-link form, and explicit policy-proposal note. Screenshot reviewed. |
| Analytics · document link · populated · desktop | `X8IV39wL_c` | Desktop 1280×800: link-specific views, anonymous sessions, completion, foreground dwell, furthest-step bars, CTA clicks, and metric definitions. Screenshot reviewed. |
| Document · Share / embed · Ossie Pop · desktop | `RHVYlXoe4Z` | Desktop 1280×800: iframe preview, dimensions, accessible title, copyable code, and explicit policy-proposal note. Screenshot reviewed and spacing corrected. |
| Document · Share / export · Ossie Pop · desktop | `TXk4udItu7` | Desktop 1280×800: PDF, HTML, and Markdown options; later DOCX; PDF controls and output preview. Screenshot reviewed and typography/fit corrected. |
| Document · Share / links · Ossie Pop · narrow | `yfggLDDKG2` | Narrow 390×844: published-copy context, two active links with analytics and revoke controls, link creation fields, and reachable footer action. Screenshot reviewed for fit and legibility. |
| Extension · two instances / switcher open · 380 | `aegEzWMK0b` | Popup 380×600: two named connected instances, selected destination, Organization/Project context, and capture action. Screenshot reviewed; generic instance marks replaced with the original octopus. |
| Extension · add instance / verify · 380 | `_4s8FzgF29` | Popup 380×600: HTTPS URL, local label, verified Ossie server, sign-in next step, and connection isolation. Screenshot reviewed; footer collision corrected. |
| Extension · active instance disconnected · 380 | `xleb9jeic5` | Popup 380×600: paused capture, four locally unsaved steps, retry and switch actions, and explicit warning that switching will not move the capture. Screenshot reviewed. |
| Analytics · document link · no views · desktop | `7eXzNQKsev` | Desktop 1280×800: true zero visits, unset completion/time, theme-swappable chart illustration, copy-link action, and preview/ingestion explanation. Screenshot reviewed. |
| Analytics · document link · populated · narrow | `j_0YcMifqM` | Narrow 390×844: per-link metrics, progress by step, selected dwell rows, CTA count, and date/link actions. Screenshot reviewed; clipped footer copy was moved into the visible panel. |
| Analytics · link tracking disabled · desktop | `xQwJbDEUEl` | Desktop 1280×800: uncollected metrics shown as dashes, tracking-off illustration and explanation, settings path, and unresolved policy note. Screenshot reviewed. |
| Public reader · link unavailable · Ossie Pop · desktop | `Iy6g23ptRH` | Desktop 1280×800: generic expired/revoked/unknown state without a private title or metadata; separate SVG art and short reduced-motion-aware entrance. Screenshot reviewed. |
| Public reader · link unavailable · Ossie Pop · narrow | `StCtztwVX5` | Narrow 390×844: same safe copy and actions in one column with reachable footer. Screenshot reviewed. |
| Document export · PDF rendering · desktop | `vC0ZSZ5nsE` | Desktop 1280×800: published-copy export progress, page/asset status, cancel action, striped motion with reduced-motion fallback. Screenshot reviewed. |
| Document export · PDF failed · desktop | `8MeiQ8AaSi` | Desktop 1280×800: missing image detail, no partial download, safe retry and export-options actions. Screenshot reviewed; source-safety copy corrected. |
| Embed · shared content unavailable · 640 | `_y8a1_ZzD2` | 640×360 embed: compact generic unavailable state without private metadata, separate SVG, reduced-motion-aware entrance. Screenshot reviewed. |
| Document reader · published · Ossie Pop · desktop | `2OCpXeiz13` | Desktop 1280×800: octopus header, Contents rail, progress, tip, and large synthetic screenshot step. Screenshot reviewed. |
| Document reader · published · Ossie Pop · narrow | `1iBO46gPnG` | Narrow 390×844: collapsed Contents entry, readable first step, accessible action placement, and screenshot card. Screenshot reviewed. |
| Document reader · published · Midnight Signal · desktop | `vOYnp97MBH` | Desktop 1280×800: same content in a distinct dark layout with Sora/Manrope, restrained accents, Contents rail, and legible light screenshot. Screenshot reviewed. |
| UI Atlas · upload, dialogs, and loading · Ossie Pop | `a6GKor2wn8` | Desktop 1280×900: Project media upload/progress/error, date and time zone, switch, slider, textarea, reading-mode segment, named revoke dialog, skeleton, toast, and persistent banners. Screenshot reviewed; animated progress/skeleton have reduced-motion fallback. |
| Instance status · healthy · operator proposal · desktop | `ru7X9awvkk` | Desktop 1280×800: separate operator navigation, public-origin and service health, safe non-secret values, and recovery guidance. Screenshot reviewed; operator authorization remains an open decision. |
| Instance status · degraded · operator proposal · desktop | `7tj8d_i3c7` | Desktop 1280×800: database unreachable, local media low, public-origin mismatch, affected dependent routes, and recovery actions without exposing secrets. Screenshot reviewed. |
| Instance status · degraded · operator proposal · narrow | `UBe2JJTSAx` | Narrow 390×844: three actionable failures, run-checks action, distinct other-check status, and safe diagnostic copy. Screenshot reviewed and whitespace tightened. |
| Demo editor · selected hotspot · Ossie Pop · desktop | `w-6mmqzx3Q` | Desktop 1280×800: three-pane chapter rail, captured stage, selected guide hotspot, destination choices, accessibility label, placement, and safe delete/done actions. Screenshot reviewed for fit and hierarchy. |
| Demo editor · hotspot inspector · Ossie Pop · narrow | `RCUXPbjq_w` | Narrow 390×844: horizontal screen rail, scaled stage, selected hotspot, and bottom inspector sheet with reachable action. Screenshot reviewed for fit and legibility. |
| Demo editor · no screens · Ossie Pop · desktop | `J2uVMzYGvy` | Desktop 1280×800: blank stage, Project Media Library/capture paths, theme-swappable SVG art, disabled stage tools and preview/publish, and first-screen action. Screenshot reviewed for fit, hierarchy, and legibility. |
| Demo editor · broken destination · Ossie Pop · desktop | `04Dmd3gold` | Desktop 1280×800: deleted destination called out on hotspot and inspector, proposed replacement, publish checklist, blocked publication, and explicit promise that existing links are unchanged. Screenshot reviewed and option selection corrected. |
| Demo playback · published · Ossie Pop · desktop | `7kLrK0qqke` | Desktop 1280×800: published guide context, selected target attached to a synthetic captured screen, anchored instruction, progress, previous/skip/close controls, and reduced-motion-aware entrance. Screenshot reviewed and target alignment corrected. |
| Demo playback · published · Ossie Pop · narrow | `V_P_Ui8sU0` | Narrow 390×844: readable target and instruction on separate surfaces, progress, previous/skip/close controls, and reduced-motion-aware entrance. Screenshot reviewed and target/footer fit corrected. |
| Demo editor · save failed · Ossie Pop · desktop | `I996E9IQYN` | Desktop 1280×800: visible unsaved status, persistent retry banner, preserved stage/inspector edits, and disabled Publish until a save succeeds. Screenshot reviewed for fit, recovery clarity, and action hierarchy. |
| Demo playback · complete · Ossie Pop · desktop | `HUhquYwZaT` | Desktop 1280×800: original octopus, full progress, chapter summary, Restart and Close actions, and reduced-motion-aware entrance. Screenshot reviewed for fit and visual hierarchy. |
| Demo playback · complete · Ossie Pop · narrow | `3hF_pd6RKF` | Narrow 390×844: the same completion, summary, and actions in one column. Screenshot reviewed and vertical balance corrected. |
| Demo editor · delete screen · Ossie Pop · desktop | `kAD5e9jhor` | Desktop 1280×800: named destructive dialog, two inbound destinations needing repair, retained Project Media Asset, unchanged existing Publications, and Cancel/Delete actions. Screenshot reviewed for fit and legibility. |
| Demo editor · member cannot publish · Ossie Pop · desktop | `WyVBRh5_UD` | Desktop 1280×800: Project Member can edit and preview the Draft, while Publish is disabled with role explanation and Project members route. Screenshot reviewed; draft/publication copy corrected across related editor frames. |
| Demo draft · access denied · Ossie Pop · desktop | `A_bvnn4E7x` | Desktop 1280×800: private title, screenshots, and editor are replaced by a generic permission state, theme-swappable lock SVG, and Projects/Organization recovery. Screenshot reviewed and technical copy removed. |
| Demo draft · access denied · Ossie Pop · narrow | `XnIjlOgH-h` | Narrow 390×844: the same safe state in one column with reachable actions and no private metadata. Screenshot reviewed for fit and legibility. |
| Demo editor · screen loading · Ossie Pop · desktop | `0WaxD5LN3A` | Desktop 1280×800: known Screen title and rail selection, stage-sized screenshot skeleton, unavailable overlay controls, loading explanation, and reduced-motion fallback. Screenshot reviewed for fit and hierarchy. |
| Demo editor · screenshot failed · Ossie Pop · desktop | `jgR2wEgIuU` | Desktop 1280×800: named Screen stays selected; failed media replaces the stage image, Retrying/Replacement paths remain available, guide geometry is retained, and publication waits for verification. Screenshot reviewed. |
| Demo editor · screenshot failed · Ossie Pop · narrow | `gigdG3XG1l` | Narrow 390×844: selected Screen, compact media failure, recovery sheet with Retry/Replace actions and retained-guide warning. Screenshot reviewed after transient asset/font rendering settled. |

More atlas frames and updated product screens must be added before claiming the canvas is complete. The [screen inventory](screen-inventory.md) is the coverage checklist. Record each completed group and representative frame IDs here, including narrow and contrasting theme variants.

## Use in implementation

1. Read [product-spec.md](product-spec.md), [authoring-spec.md](authoring-spec.md), [distribution-spec.md](distribution-spec.md), [themes.md](themes.md), and [component-atlas.md](component-atlas.md) for the relevant flow.
2. Find a populated, empty, narrow, loading/error, permission, and destructive frame as applicable. If the frame still carries old style or ambiguous rules, update it to current guidance before treating it as visual authority.
3. Build with shared controls and semantic tokens from `packages/ui`. The original octopus asset is in `docs/brand/`; empty-state art is separate theme-swappable SVG.
4. Verify actual behavior in a browser. Doop does not prove keyboard operation, persistence, authorization, capture, or analytics.

## Open policy decisions

Public access, draft-to-Publication mechanics, retention, and analytics privacy remain open as marked in the specifications. A polished frame cannot silently settle them. No email invitations, profiles, password reset, edit locking, or AI features are in the current scope.
