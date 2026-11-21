# Ossie component and form-state atlas

The ready-to-publish Document dialog shows the Document title, one saved/ready
confirmation and a short explanation that publishing stays private until a link
is shared and existing links do not change. Block/Section/Step totals, image
counts and theme explanations are omitted from this ready state. Readiness,
permission, stale-source and unavailable-media checks still gate publication;
issues retain their specific repair actions. Back, Preview and Publish retain
shared icon controls with hover/focus labels.

Unconfirmed Text operations show “Save unconfirmed · Editing paused” with a
“Check save status” action and plain-language verification errors. The action
reads the original operation status without submitting the insertion again.
Editing remains guarded until the receipt is verified. Keep an uncertain tab
open while comparing its content with a freshly opened saved Draft; a fresh
tab does not recover local-only changes or the old tab’s session Undo.

Editor Text, Tip and Alert cards omit repeated visible type headings. A colored
type icon stays in its original top-left position with a hover/focus label;
the accessible heading and action names remain. Actions retain their existing
hover/focus placement on the right. Contents uses the first authored heading or
opening text, with block icons and indentation under Sections. Empty bodies use
their type and position so otherwise blank entries remain distinguishable.

Document Section headings use a themed accent band, Section number and larger
editable title to distinguish them from body blocks. Section actions still
appear on hover or focus. Connected editors appear once per account as initials
badges, even across multiple tabs. An account is marked editing when any of its
sessions is editing. Badges appear alongside sticky editor header actions, with
full names on hover and keyboard focus through the shared Tooltip. Session-level
awareness remains unchanged; the badges do not count public readers.

Document editor Contents uses compact icon rows rather than large cards. Section
names carry a Section label; Steps show their number and title. Document details
navigates to the title and summary without opening settings. Keep focus outlines
inside the list gutter, reserve scrollbar space, and retain keyboard navigation
through the shared VirtualList, including the first and last items.

This is the **single visual/behavior reference for agents building controls**. It is a design contract, not a claim that every control exists in code. Review it with `themes.md` and the matching Doop atlas frames before implementation. Reuse `packages/ui` first; then install from Neobrutalism shadcn or official shadcn into `packages/ui`; create a custom primitive only for an unmet Ossie interaction. Portal, editor, reader, and extension must import the same control implementations. Change a Button or Select once and every surface follows.

## Shared foundations

- Existing Ossie header, entry and reader branding uses the shared `@ossie/brand` app icon and the active scoped theme. Keep accessible home-link names and navigation behavior unchanged. The complete mascot state and animation family is packaged for later use; it does not replace separate empty-state illustrations. See [brand-kit.md](brand-kit.md).

- Desktop workspace navigation starts with an Organization switcher showing its name and membership role. A compact header icon after the Ossie brand toggles the sidebar into an icon rail; the current page uses the shared ghost Button’s flat theme primary fill and thin outline, with regular-weight text and no inset stripe. Narrow screens retain the header Organization switcher and navigation drawer. Projects and creation actions share original board-shaped SVG icons from `packages/ui`. The header account initials use the shared raised Button treatment, including its press translation and shadow, with theme-aware highlight colours.

- Inside a loaded Project, the workspace sidebar and mobile drawer use Project navigation, its verified name and selected section. All Projects returns to the Organization Project list. Mobile shortcuts use Overview/Documents/Demos plus More for the full drawer. Project Settings is a management shortcut; Members, Shared Links and Analytics remain visible to Project Members with their existing permissions.

- Projects visually hides settled result counts and list keyboard instructions while retaining their screen-reader status/description semantics. Refresh/loading and errors remain visible, and a gap separates filters from the column headings.

- The signed-out extension popup fits its connection form instead of reserving the recording workspace height. A verified instance shows its name, address and sign-in status without a lock illustration. Sign in, Open side panel and Open Ossie workspace share one compact icon row with hover/focus labels. The side panel retains its full-height workspace, and unresolved connection/recovery messages remain visible.

- Extension approval uses the existing portal account, a compact instance/account summary, short consent copy and shared icon actions. Matching approved requests return to the extension automatically; one-time code copy/entry is available under a manual fallback disclosure. Keep the separate extension-session and capture-consent boundaries visible. Approval errors, expiry, revocation and uncertain outcomes retain their specific recovery actions.

  Background approval checks keep the fallback summary and keyboard focus stable
  while masking the code and handoff payload. Restored pages reconcile the
  original operation without replaying approval. Clipboard feedback belongs only
  to the same still-valid approval; retired or expired codes show no stale result.

- Extension popup and side panel use icon buttons with accessible names and hover/focus labels for commands. Keep text on fields, selections and content rows. Group secondary icons with their related content. Put portal and side-panel navigation together in the signed-in popup footer. Keep account identity compact, Organization and Project side by side, and the screenshot attachment entry directly below Capture, ahead of Recent work. The camera entry checks the prepared Step from the editor tab. Taking the screenshot and attaching it in the editor remain explicit actions. The side panel does not offer an action to open itself. Only the content region scrolls; document chrome must not acquire horizontal or competing vertical scrollbars. Picker rows select directly, omit redundant Choose/Close actions, and use compact pagination only when more than one page is needed. Search waits for IME composition to finish. Clear stays beside its field and appears only for an active query. Successful label/destination changes return focus to their controls, with success announcements kept screen-reader accessible instead of persistent visible copy.

- Capture actions follow the current state: Pause while recording, Resume while paused, Check for uncertain recovery, and no Finish/Resume while finalizing. Image tools own their actions while open; hide the unrelated Finish toolbar. Review, annotation, Retake and True Redaction action rows follow their content in normal flow, never floating over screenshots or fields. Foreground capture transitions focus the updated heading, and New capture returns to its start action. Retake image measurements stay under Capture details. Keep the screenshot before secondary metadata, preserve required screenshot descriptions, and retain concise immediate-upload and original-image retention disclosures. Native installed-extension permission and persistence acceptance must be reported separately from synthetic component checks.

- After capture adds Screens to an existing Demo, the saved receipt leads with a Preview saved Demo icon. Open saved Draft and New capture remain available beside it. Preview opens the saved Demo's private playback in a portal tab.

- The footer house icon opens the Ossie workspace. The folder icon beside Recent work opens the Project overview, and a recent row opens that specific Document or Demo. Keep the current list visible during a refresh within the same Project and clear it when access changes.

- Password fields reserve space inside the themed border for the 44px visibility button. Its hover background stays inside the field, with the shared hover/focus label and keyboard focus indicator retained.

- Project filters use their panel width rather than the browser width. Keep Search, filters and their action icons together when they fit; otherwise put Search above readable filter rows with Search/Clear paired. The Organization overview retains table columns at desktop widths, like the Projects library. Shared pagination keeps the range, page controls and page-size selector on one row when its own panel has room, including below 1024px browser width; compact panels show the current numbered page before expanding to neighboring page buttons.

- Organization Members omits the visible active-member/Admin summary. Its settled result-count announcement and list keyboard instructions remain screen-reader accessible; the results focus heading remains available for recovery. Pending member changes and refresh messages remain visible. The list and footer pagination carry the visible counts and roles.

- Invitations search uses the shared Search icon button with matching hover/focus label and native form submission on Enter. Search and Clear sit together in the toolbar; the controls wrap to two columns before selected values become cramped. Clicking Search or pressing Enter applies the draft query and returns to page one while retaining the other filters. Equivalent collection search/filter resets use the shared custom eraser icon button, retain their specific accessible labels, and preserve their existing reset behavior.

- The Invitations count heading is visually hidden while remaining a screen-reader heading and keyboard-focus target. Filters start at the top of the card; the visible empty state and pagination supply result context.

- Invitations uses a dedicated theme-swappable SVG showing a member invitation card and link badge, distinct from the generic shared-link illustration. The adjacent text explains private manual link sharing.

- Organization Members and Invitations collection cards fill the available viewport height, like Projects, with pagination at the bottom and centered invitation empty states. Use a minimum height and natural document scrolling so short/narrow viewports and long lists can grow.

- Organization Members uses custom Invite member, Manage role, Remove member and Search icons through shared IconButton tooltips. Row labels include the member’s name; Project owners retain “Transfer before removal” guidance. These actions open the existing forms and confirmations.

- Shared virtualized lists visually hide routine keyboard guidance by default while retaining the linked screen-reader description and keyboard behavior.

- Project Members uses labeled custom Add, Search, Transfer ownership and Remove icons with shared hover/focus tooltips. Settled direct-member and matching counts are visually hidden; pending changes, refresh and errors stay visible. Its card fills available viewport height with bottom pagination and centered empty states. Clear filters appears only beside Search when search or paging differs from default, with no duplicate empty-state reset. Project Members keeps one Add action in the heading, and the searchable roster. The repeated access banner, admin helper line and owner-only collaborator promotion are removed. The roster always shows pagination, including one-member and filtered-empty results. Add/Transfer candidate lists show pagination whenever there are candidates; only zero-candidate popups hide it. The Add dialog description is “Choose a member from your Organization.” Its candidate field is labeled “Search members”, with shared Search and conditional Clear filters icons on the same row. Settled candidate counts remain screen-reader-only. “Review member” opens the existing access confirmation; the final Add action saves membership. A confirmed empty candidate set reads “No members available to add.”

- Shared search Inputs suppress the browser’s native cross and show one themed, keyboard-accessible Clear search icon. Its inline hover treatment darkens only the glyph, without a filled panel; retain a 44px target, tooltip and inset keyboard focus indicator. Clearing invokes the existing change handler and returns focus to the input; it only clears text. Collection Clear filters uses the eraser icon to reset the whole query/filter set. Projects keeps its controls on one row at desktop workspace widths and wraps to two columns, then one, on smaller screens. Show Clear filters beside Search only when there is something to reset; do not duplicate this action inside the Projects no-match state. Do not reserve a blank slot or show a disabled placeholder; let field widths adjust naturally when it appears. It resets search, status, role, sort and page together. Empty/error states inside stretched collection cards fill and center within the space between controls and pagination.

- Documents and Demos use an Active-default Status filter inside the collection toolbar instead of separate Active/Deleted buttons. Deleted remains limited to existing management roles. Creation uses shared custom icons with Create Document/Create Demo tooltips. Search supports its icon button and Enter; Clear filters appears only when search, status, sort or paging differs from its default. Active and deleted collection cards fill available height with centered empty states and a bottom pager. The active empty illustration is larger and capture help remains expandable with concise instance, Organization and Project instructions. Search, Status, Sort and conditional Search/Clear actions stay in one row at desktop workspace widths, including 1135px. Below 850px the toolbar uses two columns (search spans both), and below 420px it uses one column; Clear never reserves an empty slot.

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

- The Document Step’s Screenshot menu opens Redact screenshot directly. The dialog shows a black preview in place and offers two destinations for the selected area. Editors can use the copy on this Step or save it separately to the Media Library. Use shared IconButtons with hover and focus labels for editing, movement, resize and recovery commands. Cancel is on the left and the selected destination’s approval is on the right. Keep original retention visible beside approval and offer Check if saved for an unconfirmed result.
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

Media Library image details offer a Redact screenshot icon beside Download. Draw and adjust a black area directly on the image. Editing, save and recovery use the same labeled icon controls as Document redaction. Cancel sits on the left and Save redacted copy on the right. An unconfirmed save focuses Check if saved. A saved copy can open in the Media Library for selection in an editor’s Replace screenshot flow.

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

Documents and Demos use aligned desktop collection headers for title, Steps/Screens, Updated by, Updated and Actions. Title/summary and metadata open the saved Draft; separate custom Duplicate and red Delete IconButtons expose the exact item title in hover/focus labels. Duplicate precedes Delete. Rows stack into readable cards on narrow screens without horizontal overflow, and existing management permissions still hide Delete from Members.

Content Delete review keeps immediate editing/public Link/embed interruption and the 30-day recovery limit visible. The confirmation field uses a plain label such as “Type ‘Test’ to confirm”, so the title remains visible after clearing the input without a colored title box. Ordinary Delete review omits dependency badges, technical retention text and advanced linked-content explanations. Restore and pending/unknown recovery states retain their own necessary details. Close is available only when safe to dismiss; pending, unknown and checking operations retain the existing recovery guards. The final Delete action remains danger-styled. Duplicate review uses a plain Original/title line, the new title field and a short note that Links, published copies, analytics and history are not copied. Technical source counts, generation/revision, media/empty-structure explanations and the Copy details disclosure are omitted; controller source validation and recovery remain unchanged.

Saved Document and Demo previews use a compact header with Back, Duplicate, Analytics, History and Edit custom IconButtons. Each has a hover/focus label and the shared press effect. Optional summaries remain below the title; saved metadata reads “Updated [date] by [name]”, with revisions available through History. The redundant saved-Draft instruction banner is omitted. Empty previews fill the remaining viewport below the header and metadata, centering the illustration, “Start your Document/Demo”, “Add your first Step/Screen” and a visible Edit action as one group. Narrow layouts stack the header and wrap its actions while preserving bottom-navigation clearance. Both Edit entry points open the existing editor; they do not create content automatically. Populated preview navigation, read failures and authorization remain unchanged. First-Step editor verification is still pending.

Per-Document and per-Demo Analytics now follow the compact reporting hierarchy: labeled Back, Project analytics, Refresh and content-navigation icons; no repeated header subtitle or applied-cohort recap visually. A confirmed all-status receipt with no Links shows one centered “No analytics yet” panel and a content action, without filters, zero metric cards, charts or an empty Link table. A filtered zero-Link receipt retains filters and conditional Reset with “No matching Links”; existing Links with zero visits retain metrics and Link rows but omit the zero-only chart. Metric explanations use hover/focus information buttons and a collapsed About these metrics section. Loading, failed reads and denied access remain distinct; dates still filter visits, not Link existence. Populated reporting still needs the planned walkthrough with real public visits.

Document and Demo History use labeled Back icons, a Search icon that submits on Enter and conditional Clear search & filters in the toolbar. Repeated history badges and applied-filter recaps are omitted; settled result counts and keyboard instructions remain available to screen readers. The introduction is concise, with necessary local Undo guidance retained. Saved change details use “Preview version” and “Restore version”; Restore still opens the existing review and never restores immediately. The Demo's existing editor entry uses a labeled icon.

History uses one full-width surface at a time for both content kinds. The list has a top search/filter toolbar and aligned Change, Person and Date columns; narrow rows stack those fields. Selecting a saved change replaces the list with its full-width read-only detail (or historical preview), without an idle right-hand panel. Back to saved changes preserves URL search/type/actor/page state and returns focus to the history heading. Preview and Restore remain explicit separate actions; the restore review and uncertain-operation handling are unchanged.

Documents and Demos pilot compact populated rows: 64px desktop content rows without the VirtualList’s default inter-row gap, 36px light-tint headers, 28px file marks, one-line titles/summaries and compact metadata. A faint background spans the entire hovered or keyboard-focused row, including actions, without movement or resizing. Existing neutral/danger Button variants keep Duplicate and Delete compact while retaining the selected theme’s border, raised shadow and clicky hover press. Delete stays red at rest. Desktop actions have 16px spacing and descriptive tooltips. Compact IconButtons are 36px on desktop, 44px on small/coarse-pointer screens. Narrow content rows keep readable wrapped metadata and touch targets. Other collections retain their current row density and action variants pending review.

History identifies the selected Document or Demo with its content title as the main heading, aligned beside Back, and a smaller history context label directly below the title. A saved version has a compact header grouping its change title, person/date, version number and explicit Preview/Restore actions. The event summary stays visible. Ordinary field comparisons are inside a collapsed “View changes” disclosure; creation shows “What was created” with only saved values, omitting nonexistent Before boxes. Comparison fields flow in the page rather than a nested virtualized scroll area. Read-only previews and Restore review/unknown-result guards are unchanged.

Projects, Project Members and Organization Members now follow the compact Document/Demo collection treatment: 64px minimum desktop rows, 36px headers, subtle bottom separators, no virtual row gaps, and a full-row theme tint on hover or focus within. Member avatars are 28px; names and secondary text use single-line ellipsis with full text retained in the DOM and title attributes. Member actions reuse compact shared IconButtons (36px desktop, 44px on small/coarse-pointer screens), with 16px between Organization member actions. Removal stays red at rest; role management and ownership transfer stay neutral. Existing full-height cards, pagination, permission checks and confirmation flows are retained; narrow layouts stack metadata and grow naturally.

Shared Links and Invitations use the same compact collection treatment: 64px minimum desktop rows, 36px light-tint headers, subtle bottom separators, no virtual row gaps and a stationary full-row hover/focus tint. Shared Links has compact labelled Copy, Analytics, Manage/Details and Open actions; expanding the published-content title reveals creator and full UTC creation/publication timestamps. Invitations retains its reference, creator, creation/expiry dates and status in aligned columns; ready invitations use a red compact Revoke icon that opens the existing review. Existing Link revocation remains red in its management dialog. Shared IconButtons retain raised shadows and the clicky press effect, with 16px spacing, 36px desktop controls and 44px small/coarse-pointer controls. Narrow rows stack their metadata and grow naturally; full-height empty collections and pending/unknown/access guards are unchanged.

Document and Demo history now follow the compact collection density: 64px minimum desktop rows, 36px light-tint headers, no virtual row gaps, compact one-line change summaries with full text retained, and theme-aware hover/focus treatment. The selected-version header uses compact labelled Preview and Restore IconButtons with raised shadows and 16px spacing. Creation details use aligned label/value rows on desktop and stack on narrow screens; full values, before/after comparison panels, historical preview and guarded Restore review remain available. Small/coarse-pointer controls retain 44px targets, with reduced-motion transitions disabled.

The Document working editor keeps one save-status message and a centered canvas beside its Contents outline. Back, Preview, Undo, Redo and Document settings use shared custom IconButtons with hover/focus labels; Review & publish and Share remain explicit text actions. Title and optional summary edit inline, retaining accessible labels, validation and automatic-save guidance without permanent helper text. A blank Document leads with Add first Step and Capture. Add content opens the supporting Text, Tip, Alert, Header, GIF and Divider choices; populated gaps retain Step and Capture in the same icon-and-label menu. The opened menu freezes its exact insertion position and preserves existing connection/operation guards.

Optional Document settings no longer occupy a permanent third column: they open in a right-hand dialog on desktop and the existing bottom sheet on narrow screens. Closing preserves unapplied proposals. Confirmed new Section, Step and Header creation opens its title details and retains the existing focus handoff. Narrow screens retain Open Contents. The Demo editor is unchanged by this pass. Native synthetic chrome tests cover menus, settings, guarded Undo/Redo and no writes; the first-Step end-to-end audit remains pending.

A completely empty Document editor hides its empty Contents navigation. The title and optional summary remain inline above one centered “Add your first Step” prompt and a single Add content menu containing Step, Text, Tip, Alert, Header, GIF, Divider and Capture. The existing insertion guards and exact Section position remain intact. Its sole empty Section heading and duplicate Edit Draft details action are omitted; Document settings remains available in the top toolbar. Multiple intentionally created empty Sections keep their own headings and insertion positions. Contents returns as soon as a block exists; populated editing is unchanged.

Document insertion menus use a horizontal custom icon-and-label palette without a repeated visible heading. Base UI owns horizontal arrow-key navigation, typeahead, Escape and focus return. Eight choices fit one row on desktop; small screens wrap into four or three columns while retaining the same ordered keyboard navigation and disabled controls. The menu retains an accessible name identifying the insertion position.

The Document editor toolbar now uses custom labeled IconButtons for Back, Document settings (a document-and-gear mark), Preview, Publish and Share Document. Publish still opens the existing readiness/review dialog; it does not publish directly. Share Document keeps the existing Link-management flow. The editor omits More: saved-Document History, Duplicate and Delete remain outside the working editor. Inline title editing remains available. Each Document insertion trigger is now a centered plus-only IconButton with its position-specific accessible name and hover/focus label; its horizontal content palette, disabled guards and exact insertion anchor are unchanged.

Document settings uses concise Cover, Icon, and Language & tags sections. Optional explanations are omitted; short field hints and validation remain. Save cover, Save icon and Save details each apply only their own local proposal; the panel's Close button only closes and retains unapplied changes. Current-value comparisons appear when a proposal is stale or retired, preserving explicit review before replacing a peer's values. Demo settings keep their existing copy.

Tags use a compact + Add tag control and removable chips composed from the existing shared Input and Button. The registry lookup found no suitable tag-input component; this domain editor retains the existing literal metadata proposal and validation rather than introducing another general-purpose primitive. Enter confirms a chip locally; Escape cancels the current entry. Typing, adding and removing chips send nothing until Save details. Tags retain their 20-item/80-character, distinct-literal-value rules. Closing settings retains the metadata proposal. Section creation lives in the content insertion palette; existing Section details retain their position-specific action. These actions retain their existing guarded creation/review flow.

Compact Document icon and language/tag forms have only Save and Cancel changes IconButtons, with hover/focus labels. Clearing the emoji field proposes icon removal; Save icon confirms it, so a separate Remove button is unnecessary. Cancel restores saved values. The tag editor is one persistent input: Enter confirms a valid local chip, clears the input and keeps focus ready for another. Clearing or escaping an unfinished entry cancels that entry without adding a blank tag. Chips and typing remain unsaved until Save details; no metadata persistence or peer-review guards change. Demo controls retain their existing behavior.

Compact settings action rows consistently place Cancel changes before Save. Cover uses the same labeled custom icons, retaining image selection and an image-specific Remove cover action. Routine readiness text is omitted from these sections because the editor already reports connection/save state; field errors, failed operations and peer-change review remain visible. Cancelling one section only resets its own unsaved changes.

Document Publish review and Share dialogs use matching tinted action footers with custom IconButtons, hover/focus labels and the existing clicky press treatment. The review's empty-content explanation says the Document is empty and offers Add content; that control returns to the existing insertion target without creating anything. Reviewed revision/count metadata stays available to screen readers. Publish, Preview, recheck and unknown-outcome controls keep their existing eligibility and callbacks; pending/unknown outcomes still prevent dismissal or a repeated publish.

Document Share keeps clearly named Link, Embed and Download tabs without repetitive tab subtitles. Analytics sits beside these choices as a labeled icon. Close stays at the top right; Refresh and the primary creation/check/revoke action remain in the footer. Fixed footer scrolling and narrow square hit areas remain; tab values, public-Link creation confirmation, permission/expiry/revocation handling and export preparation are unchanged. Empty Link creation still requires a published version. These presentation changes do not publish or share the editor's Draft automatically.

The working Document toolbar has one publication-review entry: the Publish icon. The redundant “Return to publication review” button and retained issue counter are omitted after closing review. Publish keeps its existing fresh-review flow; pending/unknown publication recovery and dismissal guards are unchanged.

## Contextual Document blocks and Sections

Document canvas cards expose theme-aware screenshot (Steps), red Delete and
More icons with shared hover/focus labels. More contains Duplicate and Move to Section, with consistent icons. Titles are native inline inputs; clicking a
reading body selects its single inline editor. Image descriptions are available only inside the screenshot menu when an image exists. Step numbers are derived
from order; Tips, Alerts and supporting blocks use distinct custom SVG badges.
Sections, including an empty default Section, expose Move and red Delete.
The last Section cannot be deleted or moved. Existing Section deletion reviews
still include its contents. Repeated inspector action buttons are omitted.

A six-dot handle sits left of each desktop card and inside the narrow card.
Dragging proposes the highlighted dotted insertion gap and releases through the
existing atomic block-move controller, without a routine confirmation dialog.
It freezes the source order, cancels on scope/order/access changes or Escape,
and preserves source-excluded exact neighbors, actor Undo and unknown-result
checking. Enter on the handle and More → Move to Section retain keyboard positioning.
No bulk-selection checkboxes or Guide Me features are introduced.

Body formatting uses compact custom icons. Pointer activation preserves the
selected text; Bold/Italic affect selected characters, while paragraph styles and
lists affect paragraphs. Keyboard focus and shared tooltips remain available.
The shared body editor also gives Demo bodies this same toolbar. Empty Step
screenshots use a single top screenshot menu instead of an illustration panel. Insertion remains the centered plus on a dotted separator.

Isolated native tests cover selected-word marks and actor Undo/Redo, contextual
callbacks/Section guards, drag gaps/cancellation and desktop/narrow layouts.
They do not replace live two-account persistence acceptance or the pending
first-Step end-to-end audit.

The Document Contents rail is now optional navigation: a labeled Contents icon
opens the existing outline in a dialog at every width. It no longer occupies a
permanent editor column. Section titles and their initial insertion separators
align with the card edge, including empty Sections. An empty Section keeps only
its insertion plus; the repeated “This Section has no blocks yet” note is omitted.
Section Move uses paired vertical up/down arrows and retains its hover/focus
label, existing position chooser and last-Section guards.

The editor shows Tip/Alert labels once, in each card heading; inner callout
surfaces retain their theme tint without repeating the label. Readers retain
ordinary callout labels. Fixed block previews omit duplicate captions. Divider
is no longer offered in the insertion palette; already-authored Dividers remain
readable and removable without changing saved content automatically.

Step, Header and Section titles are inline text fields without Edit icons.
Image description opens from the screenshot menu only when an image exists; Document settings retains its separate sheet.
Screenshot operations use one top image menu: Select from Library/Capture for an
empty Step, or Annotate/Replace/Remove for an existing image. The compact canvas
image panel has no second action row; loading failures still expose Retry.
Both Move entries use paired up/down arrows, with their existing review and
keyboard behavior. Shared tooltip/press styling and save/Undo guards remain.

Document edit targets use native inline title inputs, with steady geometry and
subtle hover/focus outlines; never render a heading through the tactile Button
primitive. Fixed block-type labels remain plain text. Remove redundant Edit
pencils. Section actions follow the block-card hover/focus reveal, and remain
visible on no-hover/coarse-pointer/narrow layouts. Screen-reader names, visible
validation, and keyboard body entry remain available even when routine help is
visually hidden. Rich-body formatting is contextual to the focused editor.

The six-dot block handle offers Move up/down by keyboard; More keeps Duplicate
and Move to Section. Section Move retains its compact exact destination picker.
Deletion confirmations name the target and, for populated Sections, the contained
block count; complete reviewed contents are optional except during stale review.
Keep the labeled Cancel icon before the red Delete icon and preserve pending/unknown dismissal locks.

### Inline Document insertion and readable formatting

Step and Header additions open a compact title form at the chosen plus,
with focus in the title and Escape/Cancel returning to the insertion control.
Sections are created immediately as “Untitled Section” with focus in the title;
there is no routine Add/Cancel form. Text, Tip and Alert enter inline editing directly. Media and Capture still use
their dedicated selection flows. Frozen placement, stale review and uncertain-save
recovery remain authoritative; an interrupted creation retains its proposal.
Routine placement explanations are visually hidden while errors remain visible.

The optional Image description entry appears inside the screenshot menu when an
image exists. It opens beside the Step; there is no separate source webpage control.

Body editing now uses literal Markdown source with custom labeled toolbar buttons,
including paragraph/headings, emphasis, lists, links, inline code and tables. There
is no Text style dropdown. Clicking outside renders the body; clicking the rendered
body or pressing Enter/Space reopens its source. Toolbar controls stay within the
editing interaction and wrap at narrow widths. A focused source uses a monospace
field; the reading view uses Organization typography and semantic theme tokens.
Headings apply to the current/selected source lines, emphasis to selected words.
Tables scroll inside their own bounded region rather than widening the page.
Insertion and block badges share theme-aware custom SVGs. Delete confirmations
keep optional reviewed contents in a spaced, bounded disclosure and show labeled
Cancel/Delete icons with hover and keyboard-focus tooltips.

The desktop working editor header uses the page background token and sticks below
the measured main navigation height. Its scroll clearance includes both bars and
updates when either bar resizes. Narrow layouts retain the non-sticky editor header.

### Retiring separate Document Step source links

Links in body text remain supported. The separate Step source-link editor and its
local proposal/write commands are removed. New Capture Finish/retake choices do
not attach source URLs to Document Steps, even for older inclusion flags. Captured
page provenance remains capture data; Demo navigation is unchanged.

Schema-v1 source fields, old reader/export support and exact operation receipt
hashes remain for compatibility. Do not drop `capture_actions.source_url` or
rewrite immutable Draft history/Publications: those are not disposable editor
settings. This retirement requires no destructive database migration.

Step screenshots use an explicit image description when supplied, otherwise the
Step title. Decorative screenshots retain empty alternative text. This rendering
fallback does not rewrite saved descriptions or immutable canonical content.

Download starts with Version and Format. PDF and inclusion settings are collapsed under Options. One Download action prepares the file and rechecks access before releasing it; the prepared file can be downloaded again. Published confirmation emphasizes the document title, publisher and local date, without internal content counts.

Link sharing uses a short public-access explanation, a readable published date, and an Expires selector (Never, 24 hours, 7/10/30 days, Custom date). Custom date retains an explicit UTC label. The compact image info note distinguishes visual Crop/Blur from a True Redaction derivative; it does not promise deletion of originals or history.

Download uses a square custom download IconButton before and after preparation, with format-specific hover/focus and accessible labels. Link, Embed and Download footers omit the redundant Close action; the dialog’s top-right Close remains available.

The Share dialog omits the repetitive description beneath Link, Embed and Download tabs. File-format guidance, access explanations and validation remain.

PDF, HTML and Markdown format choices are large cards with custom icons, visible format names and aria-pressed state. The selected format uses the primary theme color.

Link creation groups public-access guidance beneath its heading, followed by Link name, Link address with its URL preview, then Expires. Consistent gaps separate fields; the preview stays visually attached to its address input.

Publish confirmation explains that the saved version stays fixed while further edits change the draft. A new link shares that version; existing links keep their original published version. Publisher and date identify the saved version without internal counts.

Published Document versions are available in Publish → Previously published, newest first, with publisher, date and a private preview. Share → Link has a Published version selector (latest by default); its preview returns to the same selection. Download → Version includes every retained publication, including versions never used by a Link. Creating a Link targets the selected immutable publication; selecting or publishing another version never retargets existing Links.

Publication history expands without an internal scrollbar; only the dialog body scrolls when needed. The list reserves space for preview-button shadows and keyboard focus rings at desktop and narrow widths.

The saved Document detail page reads in a single centred column with normal page scrolling. Section headings introduce cards for Steps, text, Tips, Alerts and GIFs; callout types use theme-aware icon badges without repeated type labels. The toolbar reuses the editor's on-demand Contents control to jump to section headings and their nested blocks, named by titles or text snippets, with keyboard focus transfer. It has no permanent Contents rail, nested reading viewport, or Previous/Next Block controls. Demo playback and immutable/public reader modes retain their separate navigation contracts.

Private Document Draft preview reuses the saved Document card presentation: all sections and blocks in one scrolling preview, hierarchical Contents in the header, numbered Steps and Tip/Alert icons, with a subtle private-preview note. Scroll/Slides switching, the permanent outline and Step-only progress are absent. The same presentation is shared by public Document links, public embeds, private embed previews and immutable Publication copies: one page scroll, Contents in the header, and no Previous/Next block navigation. Screenshot zoom retains its own pannable image viewport. Public Step analytics still require half of the complete Step to remain visible for an uninterrupted second; Contents, zoom and hidden presentation suspend that exposure.

The Document Share Link tab lists each existing link once, using a compact name/status/version row and labelled icon actions for analytics, copy, open, duplicate, rename and revoke. A visible Create another Link action opens the existing version/name/address/expiry form; it suggests a locally unused address while the server remains authoritative for uniqueness. The URL is copied directly rather than duplicated in a selected-link panel. Clipboard failures remain visible.

Shared Link rows use the danger button variant for Revoke. Rename is a compact name form with a team-only visibility note and Cancel/Save actions; publication details and the URL stay in the share flow. Validation, stale-review and unconfirmed-save recovery guidance appears only when needed.

Document and Demo Embed configuration leads with Link and labelled Open preview/Copy code icons. Responsive sizing is the default. Size, accessible title and control appearance live under Customize embed; fixed dimensions appear only for Fixed size. The live private preview loads on demand under Show preview. Raw markup is collapsed under Show embed code and opens automatically for manual copy if clipboard access fails. Expiry, revocation, verification and authenticated preview behavior remain unchanged.

Responsive sizing uses valid default dimensions independently of retained fixed-size candidates. Invalid hidden fixed dimensions never block copying or keep the responsive preview fixed. Framed annotated screenshots clip the bitmap and overlay together to the frame's rounded corners; crop coordinates and zoom geometry remain unchanged.

Demo editing uses a collapsible Chapter/Screen thumbnail strip and a full-width
captured stage. Add Screen, Guide, Highlight, Text note, CTA and Screen actions
use shared labeled icon controls. Selecting a Guide exposes its existing text
fields on the screenshot; its settings icon opens an on-demand sheet at all
widths. Guide destination, accessible text and Bubble position stay visible;
its delete icon sits in a fixed tinted footer. Repair shortcuts reveal their
target before focusing it. Fit stage uses natural page
scrolling; explicit zoom retains a bounded panning viewport.

Desktop Demo thumbnails occupy an open left rail beside the stage, with Chapter
selection above and a labelled plus control at each insertion gap. The complete
thumbnail lifts during dragging; neighbours animate into the proposed gap and
the rail scrolls near its edges. Reduced-motion preferences disable the shifting
transition. Dropping uses the same reviewed move transaction and Undo as Move.
Escape cancels the gesture; keyboard users retain Move and Up/Down/Home/End
navigation reveals offscreen thumbnails. Cross-Chapter moves remain available
from Move to Chapter. Narrow windows retain a collapsible horizontal strip.

Demo settings retain the selected Screen behind the sheet and restore that
selection on close. Title and Description precede the compact Cover section;
routine character counts are screen-reader-only while validation and unconfirmed
saves stay visible. The cover picker uses one desktop search/filter/sort/action
row, automatic search plus Enter/Search, and a conditional Clear control that
resets the query, type and sort. Candidate rows show the image, name and dimensions;
pagination carries the visible count. Cover changes still require explicit Save
or Cancel after selection; opening and cancelling the picker does not change the
saved cover.

Demo Contents lists Demo settings, Chapters, and Screen cards without individual overlay rows. Chapter-end insertion uses a labelled plus icon between horizontal rules to separate chapters; overlay controls remain on the selected stage.

The empty Demo cover uses a full-width illustrated Choose image tile. It fills remaining settings-sheet space while title/description keep their natural height; short sheets scroll rather than compressing the chooser. The tile uses the shared theme-aware media SVG.

The Demo details sheet (title, description and cover) uses a document-edit icon and only its top close control. Its empty cover flexes into available space; overflow remains accessible for selected-image controls and short windows.

Demo Screen/card duplication shows the source title and offers Chapter and Position controls, defaulting to immediately after the source. Changing either refreshes the reviewed destination automatically, without a separate confirmation step or detailed navigation report. Screenshot copies show a compact image; cards need no image readiness check. Existing review and unknown-outcome guards remain; a themed footer contains labelled Cancel, Duplicate and conditional Check icons.

Demo sharing uses the same compact Link list, creation form, expiry presets and labelled icon actions as Documents. The selected published version can be previewed and returned to without clearing the form. Rename and duplicate Link forms retain only their actionable fields and necessary access/recovery messages. Demo publication review shows a concise readiness result, with issue-specific guidance when needed and icon actions in the themed footer; technical counts do not appear in the normal ready state.

Demo overlay placement controls belong above the screenshot in the stage column, never under the Chapter rail. A compact sticky toolbar names the selection and provides labelled Cancel and Continue icons; rectangle coordinates and keyboard instructions remain available to assistive technology. Continue opens the existing settings form; Cancel discards only the unsaved position proposal.

Selected Demo Guide bubbles dismiss through their marker, Close icon, Escape or screenshot-background click. Dragging still applies the point without dismissing the instruction. Guide title and Markdown body edit in the bubble; the settings sheet contains destination, accessibility and appearance without duplicate content fields or numeric point controls. The point remains draggable with its existing keyboard alternative.

Highlight position editing uses the rectangle itself as a grab surface while
retaining move/resize handles and keyboard nudges. Compact Cancel/Settings icons
sit beside the rectangle instead of a stage-wide placement banner. Highlight
settings use the shared inspector sheet with a fixed Delete/Save icon footer;
precise coordinate inputs and routine review copy are omitted. Its description
remains screen-reader-only. Fresh-state and uncertain-save checks still guard
saving, and deletion uses a compact confirmation with Undo guidance.

Document and Demo Publish dialogs both expose Previously published, newest first with date, publisher and a labelled Preview icon for each immutable copy. Opening an older copy leaves the Draft and existing share links unchanged; closing the reader returns to the publication review.

Demo editor Welcome and Finish cards use a centered canvas and aligned toolbar, sized from the first screenshot aspect ratio (16:10 for card-only Demos) and the screenshot Fit stage height cap. Long authored content can increase card height; narrow layouts retain readable text and reachable controls.

Collection pagination reserves three desktop columns: result range and page count at left, page navigation centered, and optional Per page at right. Analytics uses the same 25/50/100 selector and resets to page 1 on size changes. Narrow layouts stack the groups without horizontal overflow.

Analytics refresh retains the last confirmed report while reloading the same scope, filters and page, without replacing charts, rows or pagination with skeletons. Changed queries still withhold old results. Read failures and denied access clear the receipt; refresh status is announced without adding layout height.

Organization overview uses compact totals and a full-width Project collection instead of Recent work. Embedded Project rows retain description and role, and show Document/Demo counts, distinct guides with active public Links, and the latest active Content update; empty Projects say No content yet. Shared guides count content once even when it has multiple active links. New Project and Refresh use labelled square IconButtons.

Project overview places a compact full-width last-28-UTC-days usage strip beneath its totals, with Views, Completions and Analytics navigation. A full-width Published guides list follows: the six most recently published active guides, one latest immutable version per content, showing publication title/date, existing type icons and labelled Preview/Share actions. The list explicitly identifies the six-guide limit when more exist; full collections remain under Documents and Demos. Preview resolves and verifies that exact version using the existing private reader; Share opens the existing sharing controls with that publication and never creates a Link automatically. Draft edits do not change this published list. Empty Projects show No published guides yet. Active links expiring within seven days appear only when present. Capture with extension, New Document, New Demo and Refresh retain shared icon buttons and guarded creation flows. Counts and guide metadata remain permission scoped.
