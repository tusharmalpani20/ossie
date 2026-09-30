# Document reader navigation

This is a **design target**, not shipped behavior. A public or Organization-authorized reader displays one immutable Document Publication through a valid Shared Link. A Project editor's Draft preview uses the same content composition with an unmistakable **Draft preview** status, no public view event, and no public Share URL. Existing links remain on their referenced Publication when a Working Draft changes.

## Reader entry and structure

- Resolve the link's audience, expiry, and revocation before returning Publication metadata or media. A blocked reader shows the safe unavailable state from [distribution-spec.md](distribution-spec.md), without Document title, cover, Step count, or original asset URLs. The active Shared Link and Publication, not the latest Working Draft, supply all reader content.
- The header carries the Ossie octopus, concise Document title, Contents access, and Share/Copy link only when the link is shareable. Published status and Organization identity can appear as useful metadata; avoid decorative overlines. Public readers never show edit, audit, or Draft controls.
- Below the title/summary, show relevant publication metadata, ordered sections and blocks, a progress indicator, numbered Steps computed from Publication order, Tip/Alert treatment, readable screenshot/caption, accessible image alternative, and safe source links. The original screenshot is displayed with non-destructive Publication annotations in its intrinsic coordinate system. Zoom preserves the mark's alignment and the reader's position.
- Desktop Scroll mode uses a sticky Contents rail with section headers and Step anchors; the current Step is distinct by text, shape, and color. At narrow widths, a Contents button opens a modal drawer/sheet with the same hierarchy and current position. The drawer closes after selection and returns focus to the selected heading. It supports Escape, focus containment while open, and a visible close control.

## Navigation and viewing modes

| Interaction | Scroll mode | Slides mode |
| --- | --- | --- |
| Contents selection | Jump to the named section or Step heading, update the active Contents item and progress, then keep the chosen heading visible below sticky chrome. | Show the selected Step or block as the active slide; update the slide count and Contents selection. |
| Previous/Next | Move to the adjacent section/Step anchor as labeled. Do not reset to top or skip Tips/Alerts that belong between Steps. | Move one item at a time through the Publication's ordered reader sequence. Disable Previous on the first item and Next on the last; offer a clear completion state after the final item. |
| Progress | Reflect the furthest/current visible Step without claiming completion from an initial page load. State both number and total. | State the active item and total, with a visual track and accessible text. |
| Mode switch | Preserve the nearest stable section/Step identity when switching to Slides. | Preserve that identity when returning to Scroll; avoid a jump to the beginning. |
| Keyboard | Tab follows semantic actions; Contents items work with Enter/Space. Avoid hijacking arrow keys while an input, dialog, or zoom view is active. | Left/Right move slides only when the reader has focus and no dialog, input, or zoom view owns the key. Buttons remain the primary visible path. |

Start in Scroll unless the Shared Link explicitly stores an agreed viewing-mode preference. Do not make Movie a selectable mode until a real playback/export path and its content mapping are defined. A mode switch changes presentation, not Publication content or the Shared Link's access policy. The reader can show a compact mode control only for modes actually supported by the deployment.

## State handling and responsive layout

- A contents drawer is a navigation surface, not a full copy of the reader. Show section titles, numbered Step titles, current position, and a close action; long Contents lists have their own bounded scroll. Indicate current item to assistive technology with `aria-current="step"` or equivalent.
- Loading retains safe header/link context and uses skeletons sized like the title, Contents, and Step image; it does not invent a Step count or completion. A failed authorized read offers Retry without presenting a false empty Document. If the link expires or is revoked during viewing, remove Publication content and media from view and show the generic unavailable page.
- An unavailable image inside an otherwise authorized Publication shows a named media error, alt/caption if known, and retry. It must not display an unrelated capture or leak a direct asset URL. A blocked link or revoked Publication is a whole-reader unavailable state.
- At 390px width, use one content column, a collapsed Contents entry, full-width Step cards, and a bottom or in-flow Previous/Next pair with both labels visible. At desktop, keep rail and content aligned and avoid a giant gap below a short screenshot. At 200% zoom, reader actions, drawer, and image zoom reflow without essential horizontal scrolling.
- Focus rings, non-color-only active states, alt text, annotation descriptions, source-link destination hints, and reduced-motion alternatives apply to both modes. A Step change may use a short transition, but focus and reading order must settle immediately; reduced motion removes the transition.
- Opening image zoom moves focus into a labeled dialog/full-screen view and keeps the current Step beneath it. Show Zoom in, Zoom out, Reset, and Close as labeled controls with the current scale. On narrow screens, start with a useful target/annotation in view and allow pan without losing the annotation's alignment. Keyboard users can pan with arrow keys while zoom owns focus; Escape/Close returns focus to the image trigger at the same reader position. Provide the image description and annotation text outside the bitmap.

## Analytics and sharing boundary

- A successful authorized reader/embed load may record one per-link view according to the configured analytics and consent policy. Draft preview, editor navigation, crawler prefetch, mode switching, Contents opening, and image zoom are not new views. Step exposure/completion events must follow the agreed privacy contract and must not include raw captured input.
- Share/Copy returns the current authorized public link, not a newly published Draft. If the link is expired, revoked, or otherwise not copyable by this viewer, hide or disable that action with a truthful reason. Print/export actions, where allowed, use the Publication and do not bypass access checks.

**Accepted behavior:** a public Document opens in Scroll and the viewer may switch to Slides. A Link cannot set the initial mode, and a viewer's choice lasts only for the current visit. Scroll reaches a Step after at least half of it is visible for about one second; Slides reaches the active Step. A Document completes when the final Step reaches that threshold. Editor preview and prefetch do not count. Initial Links are public only; Organization-only access is deferred. The design frames illustrate navigation; runtime tests must verify event timing and exclusion.
