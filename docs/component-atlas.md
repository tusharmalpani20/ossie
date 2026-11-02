# Ossie component and form-state atlas

This is the **single visual/behavior reference for agents building controls**. It is a design contract, not a claim that every control exists in code. Review it with `themes.md` and the matching Doop atlas frames before implementation. Reuse `packages/ui` first; then install from Neobrutalism shadcn or official shadcn into `packages/ui`; create a custom primitive only for an unmet Ossie interaction. Portal, editor, reader, and extension must import the same control implementations. Change a Button or Select once and every surface follows.

## Shared foundations

- Desktop workspace navigation starts with an Organization switcher showing its name and membership role. A compact header icon after the Ossie brand toggles the sidebar into an icon rail; the current page uses the shared ghost Button’s flat theme primary fill and thin outline, with regular-weight text and no inset stripe. Narrow screens retain the header Organization switcher and navigation drawer. Projects and creation actions share original board-shaped SVG icons from `packages/ui`.

- Inside a loaded Project, the workspace sidebar and mobile drawer use Project navigation, its verified name and selected section. All Projects returns to the Organization Project list. Mobile shortcuts use Overview/Documents/Demos plus More for the full drawer. Project Settings is a management shortcut; Members, Shared Links and Analytics remain visible to Project Members with their existing permissions.

- Projects visually hides settled result counts and list keyboard instructions while retaining their screen-reader status/description semantics. Refresh/loading and errors remain visible, and a gap separates filters from the column headings.

- Organization Members omits the visible active-member/Admin summary. Its settled result-count announcement and list keyboard instructions remain screen-reader accessible; the results focus heading remains available for recovery. Pending member changes and refresh messages remain visible. The list and footer pagination carry the visible counts and roles.

- Invitations search uses the shared Search icon button with matching hover/focus label and native form submission on Enter. Search and Clear sit together in the toolbar; the controls wrap to two columns before selected values become cramped. Clicking Search or pressing Enter applies the draft query and returns to page one while retaining the other filters. Equivalent collection search/filter resets use the shared custom eraser icon button, retain their specific accessible labels, and preserve their existing reset behavior.

- The Invitations count heading is visually hidden while remaining a screen-reader heading and keyboard-focus target. Filters start at the top of the card; the visible empty state and pagination supply result context.

- Invitations uses a dedicated theme-swappable SVG showing a member invitation card and link badge, distinct from the generic shared-link illustration. The adjacent text explains private manual link sharing.

- Organization Members and Invitations collection cards fill the available viewport height, like Projects, with pagination at the bottom and centered invitation empty states. Use a minimum height and natural document scrolling so short/narrow viewports and long lists can grow.

- Organization Members uses custom Invite member, Manage role, Remove member and Search icons through shared IconButton tooltips. Row labels include the member’s name; Project owners retain “Transfer before removal” guidance. These actions open the existing forms and confirmations.

- Shared virtualized lists visually hide routine keyboard guidance by default while retaining the linked screen-reader description and keyboard behavior.

- Project Members uses labeled custom Add, Search, Transfer ownership and Remove icons with shared hover/focus tooltips. Settled direct-member and matching counts are visually hidden; pending changes, refresh and errors stay visible. Its card fills available viewport height with bottom pagination and centered empty states. Clear filters appears only beside Search when search or paging differs from default, with no duplicate empty-state reset. Project Members keeps one Add action in the heading, and the searchable roster. The repeated access banner, admin helper line and owner-only collaborator promotion are removed. The roster always shows pagination, including one-member and filtered-empty results. Add/Transfer candidate lists show pagination whenever there are candidates; only zero-candidate popups hide it. The Add dialog description is “Choose a member from your Organization.” Its candidate field is labeled “Search members”, with shared Search and conditional Clear filters icons on the same row. Settled candidate counts remain screen-reader-only. “Review member” opens the existing access confirmation; the final Add action saves membership. A confirmed empty candidate set reads “No members available to add.”

- Shared search Inputs suppress the browser’s native cross and show one themed, keyboard-accessible Clear search icon. Its inline hover treatment darkens only the glyph, without a filled panel; retain a 44px target, tooltip and inset keyboard focus indicator. Clearing invokes the existing change handler and returns focus to the input; it only clears text. Collection Clear filters uses the eraser icon to reset the whole query/filter set. Projects keeps its controls on one row at desktop workspace widths and wraps to two columns, then one, on smaller screens. Show Clear filters beside Search only when there is something to reset; do not duplicate this action inside the Projects no-match state. Do not reserve a blank slot or show a disabled placeholder; let field widths adjust naturally when it appears. It resets search, status, role, sort and page together. Empty/error states inside stretched collection cards fill and center within the space between controls and pagination.

- Documents and Demos use an Active-default Status filter inside the collection toolbar instead of separate Active/Deleted buttons. Deleted remains limited to existing management roles. Creation uses shared custom icons with Create Document/Create Demo tooltips. Search supports its icon button and Enter; Clear filters appears only when search, status, sort or paging differs from its default. Active and deleted collection cards fill available height with centered empty states and a bottom pager. The active empty illustration is larger and capture help remains expandable with concise instance, Organization and Project instructions.

- Each collection keeps its search/filter controls, result status, results and pagination inside one visible card, including empty, loading and failed-result states. Page headings and page-level creation actions sit outside that card. Embedded collections retain the enclosing card's boundary; picker/search dialogs use their existing dialog panel. Dashboard-wide filters may control several panels, while each paginated result table keeps its own pager inside its result panel.

- Page headers omit subtitles that repeat the title, selected Organization, navigation, or obvious page purpose. This applies to Organization overview and members, Project members and settings, active Project/Document/Demo/media/shared-link libraries, deleted Content libraries, and My profile. Project overview shows an authored description only, with no generic fallback. Keep meaningful guidance: Deleted Projects recovery deadlines, access/permission and loading/error states, analytics scope, internal versus publication appearance, private/historical Draft context, authored descriptions/summaries, form instructions, and action consequences. Do not hide all subtitle elements with CSS; decide from their content.

- Workspace route titles use the shared `workspace-page-title` style: 32px desktop, 28px at widths up to 760px, display font, weight 800, line height 1.2. Their `workspace-page-subtitle` uses the body font at 14px, weight 400, line height 1.55, muted ink and an 8px title gap. Dialog, section and authored-content headings retain their own hierarchy.

- Control height: compact 36px, default 44px, large 52px; touch targets at least 44×44px even if the visible icon is smaller. Field width follows layout, never a fixed desktop width on narrow screens.
- Labels are above controls and never replaced by placeholder text. Required indicator is text/symbol with accessible explanation. Help appears below label or field; errors appear directly below the affected control and are linked with `aria-describedby`. Group errors anchor to the group legend.
- All text and interactive states use semantic theme tokens: surface, foreground, muted, border, focus, accent, success, warning, danger, disabled, and shadow. Theme recipes may change border/radius/shadow character, but states and affordances remain recognizable.
- Default, hover, focus-visible, pressed, selected, disabled, loading, success, invalid, readonly, and permission-denied states are documented where meaningful. Hover-only behavior cannot carry information. Disabled controls show a reason nearby when non-obvious.
- Icon-only controls keep a stationary outer tooltip target while the inner button retains its theme’s clicky hover translation and shadow effect and use the shared IconButton and registry-based Tooltip with matching accessible name and hover/keyboard-focus label. Project creation is labeled “Create Project” in both locations; its empty-state action is 56px with a 28px icon. Every menu/option has keyboard behavior, visible focus, and a non-color selection cue.
- Motion is brief and purposeful: 120–180ms control feedback, 180–260ms menus/sheets; opacity and transform rather than layout jumps. Reduced-motion preference removes translation/scale and nonessential looping.
- Do not add decorative eyebrow or overline text above page and card headings. Put location in breadcrumbs, state in a badge or alert, and the page purpose in its actual heading. Keep semantic labels and section headings.

## Form anatomy and validation

Field order: label + optional required mark → help/constraint → control → inline error or success. Submit row follows all fields. Validate required fields on submit and format after blur or a reasonable editing pause; never show red errors before the user interacts. On submit, focus the first invalid field. Explain each problem inline without a generic banner or duplicate list of the same field errors. Keep distinct server, connection, conflict and uncertain-result errors visible, with values and focus context preserved. Show pending on the submit action and prevent duplicate submission without blanking the form.

| State | Treatment and copy example |
| --- | --- |
| Pristine | Neutral border, useful example placeholder, no validation judgment. |
| Focused | Tokenized ring with 3:1 visible contrast; label remains visible. |
| Valid after edit | Optional small check/text; do not turn the whole form green. |
| Required error | Danger border plus icon and text: “Enter a project name.” |
| Format error | “Enter a valid email address.” State the fix, not “Invalid input.” |
| Constraint error | “Use 3–80 characters.” Retain entered value and show relevant limit. |
| Cross-field error | Attach to the affected pair: “Passwords do not match.” |
| Server conflict | “A project with this name already exists in this organization.” Offer edit. |
| Network/server failure | Non-field banner with Retry; never mislabel as a field validation error. |
| Permission failure | Explain the role needed and offer back/navigation; do not display a usable submit action. |
| Saving | Button spinner + “Saving…”; keep fields readable, announce status politely. |

Danger text is paired with icon/label and never conveyed by red alone. Errors must meet contrast targets in every theme. An error does not replace help text when both are useful. Long localized error text may wrap to two or more lines without clipping.

## Control inventory

| Primitive | Visual anatomy, behavior, and specific states |
| --- | --- |
| Button | Primary solid accent, secondary surface, tertiary/ghost, danger, and link variants; default/hover/pressed/focus/disabled/loading. Icon may lead or trail with 8px gap. One primary action per dialog or surface. Destructive action names the verb (“Delete Document”). Spinner preserves width. |
| Icon button | Same state tokens as Button; 44px target; tooltip, accessible name, selected/pressed if toggling. Ellipsis opens an action menu rather than hiding critical actions on mobile. |
| Text input | Label, help, prefix/suffix slots, clear control only when useful, invalid/readonly/disabled/loading states. Search adds search icon, clear, result count, and no-results state. Password adds show/hide with accessible label. |
| Textarea | Same states as input, visible multiline affordance, character limit/counter where constrained, resize or autosize without covering adjacent controls. |
| Select | Trigger looks like a field with selected value and chevron. Open panel has theme surface, clear edge/shadow, minimum trigger width, selected checkmark, hover and keyboard-active highlight, grouped headings where needed, and an empty/unavailable state. Arrow keys move, Enter selects, Escape closes, typeahead finds. Long labels wrap or truncate with full accessible name. Invalid style applies to trigger; error lives below. On narrow screens, use a sheet when a popover cannot fit. |
| Combobox | Input + disclosure with suggestions. Distinguish typed query from committed value. Panel includes search, loading, no matches, create-new only when allowed, selected check, and clear. Keyboard Up/Down/Enter/Escape; escape restores committed value if appropriate. Multi-select renders removable chips with accessible removal. |
| Checkbox | Square control + label + optional description, checked/unchecked/indeterminate, focus, disabled, invalid-group. Clickable label. Use for independent multiple choices and “Apply to all steps.” |
| Radio group | Circular choices with group legend, optional descriptions, one selected at a time, keyboard arrow navigation, selected marker plus background/border cue. Use for mutually exclusive destinations, link audience, viewing mode. |
| Switch | Immediate on/off setting with persistent label and current state announced; confirm first if toggling has irreversible effects. Do not use for form choices whose effect waits for Save. |
| Attachment/file picker | Drop zone plus Browse and Select from Media Library; accepted types/size, drag-over, upload progress, success, file error/retry, remove; never rely on drag alone. Selected filename and size visible. |
| Date/time picker | Labeled input with calendar trigger, timezone and expiry meaning, invalid past date, keyboard date entry, clear if optional. |
| Slider/range | Use only for continuous values such as image zoom; numeric readout and keyboard increments; min/max labels. Avoid for precise coordinates without a paired value. |
| Tabs | Clear active indicator, focus, keyboard navigation, overflow on narrow. Share/Embed/Export are peers; preserve unsaved form data on tab switch or warn. |
| Segmented control | 2–3 short mutually exclusive options such as Scroll/Slides; selected border/fill and check where space allows. Narrow layout wraps or becomes select. |
| Menu and context menu | Trigger with accessible name; panel aligned to trigger, keyboard navigation, separators, icons, destructive item last and danger text. Permission-hidden actions should not be replaced by unexplained dead items. |
| Dialog and sheet | Title states action/object; short consequence copy; close and cancel; focus trap/return; Escape except during an irreversibly pending action; scroll inside at narrow sizes. Destructive dialog shows named target, primary danger button, pending/error state. |
| Toast and inline banner | Toast confirms transient success such as link copied; banner carries persistent save/network errors with action. Announce through appropriate live region. Never make toast the only record of a failed operation. |
| Tooltip and popover | Tooltip is supplemental, not essential instructions. Popover has explicit dismissal and focus behavior. No nested popover traps in editor. |
| Skeleton/progress | Skeleton mirrors final shape with no distracting loop under reduced motion. Progress conveys bytes or stages when known; indeterminate state says what is happening. |
| Table/list row | Header or label structure, sortable columns with direction, selection, keyboard target, loading/empty/error row, narrow card translation. Row actions visible on focus and accessible without hover. Search results use a virtualized row/card renderer with stable focus and announced result position. |
| Breadcrumb, pagination, stepper | Current position stated in text; links remain keyboard navigable. Main collections show result range, page number, custom Previous/Next arrow buttons with accessible names and focus/hover tooltips, and page-size choices; narrow controls remain reachable. Document and Demo progress uses step number plus title, not color alone. See [collection navigation](collection-navigation.md). |

## Product-specific controls

- **Organization/Project switcher:** searchable grouped combobox with the one connected instance shown in the extension. Show current selection, recent items, no access, loading, and stale selection after membership removal. Capture fixes one destination; finish or discard before changing Project. Changing instance requires sign-out and a fresh connection.
- **Collection search:** visible label, scope, clear action, query-updating status, total matches, and no-match recovery. Search the full authorized collection on the server; pair paginated requests with virtualized result rendering. Preserve filter/sort/query when paging and reset to page one when they change. The full keyboard, accessibility, and recovery contract is in [collection navigation](collection-navigation.md).
- **Block insertion:** between-block plus button reveals labeled Step, Tip, Alert, Capture, Header, and text options. The inserted block receives focus and the outline updates. On narrow screens the menu becomes a bottom sheet. Do not present GIF as a video-export feature; an animated media block needs its own validated asset contract before implementation.
- **Image annotation toolbar:** mode choices Highlight, Arrow, Box, visual Blur, Crop, and pixel-removing True Redaction; zoom, actor-scoped Undo/Redo, alt choice, and Save/Cancel. Show handles and high-contrast selection; offer keyboard nudge and equivalent controls. Presentation marks and Crop preserve the source asset. True Redaction creates a new derivative Media Asset and changes this Step's reference after confirmation; it never overwrites the original.
- **Demo hotspot inspector:** destination radio group (next, screen/chapter, URL, end), conditional target field, button label, position, style, and accessible text. Invalid destination marks the specific field and prevents Publish.
- **Share link row:** status, audience, expiry, publication, views, copy, open, analytics, revoke. Revocation confirmation explicitly mentions embeds.
- **Theme/font picker:** two distinct Organization Admin settings: internal app (Portal, Editor, Extension) and publication (public Reader and Embed). Each offers six named theme and tested font-pair presets, selected indicator, representative scoped preview, contrast status, and Save/Cancel. Preview is local; saving the publication choice restyles all active public Links without changing Publication content or the internal app.

## Atlas frames and implementation proof

Maintain Doop frames titled `UI Atlas · ...` for desktop and narrow: (1) buttons/inputs and form errors, (2) select open/combobox/radio/checkbox, (3) dialogs, banners, upload and loading, (4) six-theme comparison. The reviewed desktop references are `e3GY5vueEQ`, `tyVs5A8fgw`, `a6GKor2wn8`, and `vDZBVt6gLB`; the narrow references are `MUEFjDlK-F`, `PqLU6UK1WF`, and `Dc6xm_pXb_`. Every implementation slice should compare the actual browser render against the matching atlas state. `bun run check` and browser keyboard/zoom review verify behavior; Doop frames are visual references only.


Shared CropStage now implements four named corners with exact outline markers
and independent44px hit areas, opposite-anchor resizing and source-pixel Arrow/
Shift/Alt controls. Frozen gestures retire on source/layout change; Escape cancels
an active gesture before Dialog dismissal. Plan070 records native Demo/Document
component checks and the under88px stage limitation; full editor/theme/device
acceptance remains separate. Demo's local review history does not reach author
Undo, and image failure/stale review retains candidates without enabling Apply.

## Analytics charts

Daily public views use the shared ECharts time-series component in `packages/ui`, with resolved Organization colors and fonts, SVG rendering, responsive sizing and reduced motion. Arrow keys and Home/End expose exact UTC daily counts; a visually hidden native data table preserves screen-reader access to all counts. Load only the line chart, grid, tooltip, accessibility and SVG modules. The Neobrutalism and official shadcn chart controls use Recharts; the explicitly selected ECharts engine requires this small shared adapter instead.

Rollup analytics places the daily trend before Link results and explains metrics in three compact cards: Views, Completion and Link status. The cards stack on narrow screens and use small decorative SVGs from the shared MetricIllustration component, with Organization color tokens and the existing product-art style. Loading, unavailable and measured-zero states remain distinct. Authenticated workspace headers stay visible; desktop navigation sticks beneath the header and scrolls within short viewports.

## Scoped workspace search

The authenticated header offers search of the current verified Project, or the selected Organization outside a Project. Project search never expands to another Project or the Organization. The dialog groups Projects/Documents/Demos (Documents/Demos only within Projects), displays Project context, and uses shared windowed results and server pagination. Only authorized current visible authored text is searchable; metadata and retained hidden content are excluded. Query and result state reset with actor/scope/authority changes. The search shortcut is Cmd/Ctrl+K; narrow headers use an accessible search icon. Result navigation follows unsaved-editor guards.

Media Library uses a full-height collection card with a centered, enlarged empty state and pagination at the bottom. Search supports the shared icon button and Enter while retaining live search; Clear search and filters appears for a nondefault query/filter/sort and resets all three with paging. The Upload files icon button exposes its label on hover and focus. Original-file preservation guidance belongs beside the title/alt text fields, rather than under the collection.

Shared Links uses a full-height result panel with a larger theme-aware Document/Demo/link illustration centered in its true empty state. Desktop search, status, content type, sort and icon actions share one row; narrow controls wrap. Search supports Enter; Clear filters appears only for nondefault search/filter/sort and resets them with paging. Refresh Links and Create Link use labeled IconButtons; Browse Documents/Demos retain text with icons. Whole-Project status counts remain read-only summaries, independent of list filters.

The Shared Link content chooser keeps one short instruction and publishing prerequisites. Its shared published-content picker hides repeated section/result/filter descriptions visually while retaining accessible headings and live result counts. Search is a labeled icon beside Content type; Clear filters appears for a query or nondefault type, resets both and returns focus to search. Enter and live search remain available.

Project Analytics uses a short Analytics heading and one labeled Refresh icon. A verified empty Project (all Link statuses and both content types) shows one centered “No analytics yet” card and an Open Documents & Demos action; it omits filters, zero metrics, chart and Link table. A filtered-empty result retains filters and its conditional Reset filters icon with “No matching Links.” Existing Links with zero visits retain their Link results and show “No views in this date range” instead of an empty chart. Errors, pending reads and denied access remain distinct.

Populated Project Analytics leads with Views and Completions, with current active-Link/linked-content counts in a compact secondary line. Metric help uses shared hover/focus tooltips; full definitions sit under About these metrics. Period presets are Last 7/28/90 days, with Custom revealing native UTC dates; Apply filters applies the draft range/status/type and resets paging. Link status and content type live under Filters, expanded for nondefault selections. The applied UTC cohort remains available to screen readers. Per-content and per-Link metric contracts remain unchanged.

Project Settings places name/description and the stable URL slug in two columns within one Project details card. Ownership and Delete Project sit side by side at equal height below; both rows stack on narrow screens. The details divider spans the full column height on desktop, and URL slug matches the bold field labels. Normal section titles use the display font at weight 800 with supporting icons, matching the destructive section’s heading hierarchy. Action icons supplement visible labels; deletion retains its danger styling and all existing review, disabled and unknown-result safeguards.

Project Settings’ leave confirmation keeps the normal theme surface. “Keep editing” comes first and receives initial focus; the danger-styled “Discard changes” follows. The ordinary unsaved message is “Your unsaved changes will be lost.” Unconfirmed-save warnings retain their separate explanation because leaving cannot undo a save that may have committed. Keep editing/Escape preserve the proposal and return focus; Discard continues the already-requested navigation.

Project URL slug is edited inline with its own Save and Cancel controls, disabled until changed. Details and slug edits are kept separate; an unsaved slug blocks details submission and deletion. Enter reviews the proposed slug, validates before confirmation, and preserves the inline proposal when that confirmation is canceled. Existing shared links keep their URLs; a new slug applies to future links. Background refresh, navigation/discard, authorization and unknown-result safeguards also cover inline slug edits. Ownership helper copy is concise, and Delete retains immediate access blocking, Owner/Admin recovery within 30 days and eventual permanent deletion. The two management cards share the same outer shadow and margin treatment as well as equal grid height.

Media Library’s applied-filter summary and settled asset counts are visually hidden while remaining screen-reader accessible; the selected controls and pagination provide the visible context. A filter change from an empty collection must not briefly reveal a zero-asset heading or count/update line. The collection exposes aria-busy during reads; updates to a previously populated collection and errors remain visible.

Collection recap cleanup: Shared Links hides its repeated result heading, query/type/status recap and filter-scope explanation visually, retaining them for screen readers; the whole-Project count badges remain. Documents and Demos hide saved-Draft badges and settled result counts; a previous nonempty result keeps visible updating/last-confirmed feedback, while empty-result refreshes do not reveal transient count text. Project and Organization Members follow the same empty-refresh rule but always show pending membership warnings. Invitations hides its applied-filter recap and repeated matching count; refresh/stale warnings remain visible for retained rows, and pending or unknown invitation changes remain visible even with zero rows. These texts remain accessible to screen readers. Initial loading and read errors are retained. Project Analytics already hides its selected-cohort recap; its distinct loading, failure and empty states remain unchanged.

Blank content creation dialogs use the title “Create Document” or “Create Demo” and show Title, optional Summary and Cancel/Create actions without the repeated private-draft explanation. The accessible dialog name comes from its title. Validation, unconfirmed-creation recovery and access rules remain unchanged.

Documents, Demos, Media and Analytics empty illustrations form a coordinated SVG family: layered numbered guide pages and pencil; a browser with a cursor/hotspot path; stacked photos and a screenshot frame; and a public-link badge feeding an outlined dashboard. They use semantic theme colors and bold offset layers. Analytics art is decorative, without measured values or a fabricated trend. All remain hidden from assistive technology beside explanatory empty-state text.

These four scenes use 200px artwork in their primary library empty states, constrained to the available width. Decorative pencil/line, hotspot/cursor, photo and signal motion settles within 4.8 seconds; it does not loop indefinitely or represent loading. Paper & Ink and Quiet Tide substitute gentle opacity changes. With reduced motion enabled, all four remain still. The animation lives in the shared UI stylesheet and introduces no timers, requests or external assets.
