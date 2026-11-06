# Organization appearance interaction contract

Status: **accepted interaction contract**. Read with [themes.md](themes.md), [component-atlas.md](component-atlas.md), and the appearance frames indexed in [design-reference.md](design-reference.md). Historical frames and verification records may show earlier palettes or a permanent Save footer; they are not proof of the refreshed behavior. An Organization has separate current internal-app and publication theme/font choices; content Publications remain immutable.

## Ownership and data

- Appearance belongs to an **Organization**, not a User or Project. A User in two Organizations sees the active Organization's theme and fonts after switching. One deployment can serve Organizations with different presets at the same time.
- Store two choices for the Organization: **internal app** and **current publication**, each a preset ID plus one approved display/body font-pair ID. The six themes and four typography directions, including compatible historical wire aliases, are in [themes.md](themes.md). A preset supplies the default pair; an Admin may pick another approved pair. Arbitrary CSS, uploaded fonts, and Project-specific overrides are outside the initial scope.
- Organization Admins may change appearance. Organization Members and Project Owners/Members without the Admin role may view the active appearance, but receive no editable or save controls. Server authorization is required on read and mutation routes; hiding controls is not protection.
- Each saved choice includes actor and update time so the UI can identify the current state. A meaningful committed appearance change receives a durable Organization audit record in the same PostgreSQL transaction as the setting mutation. A general Organization activity screen is deferred.
- Shared controls and tokens live in `packages/ui`; portal and extension use the Organization's internal choice. The one connected extension instance determines which Organizations are available. Switching Organization cannot move a pending capture to another destination; changing instance requires sign-out and reconnection.
- Public readers and embeds use the Organization's current **publication** theme and font pair. Changing that choice restyles existing Links without changing immutable Publication content or repointing Links. No Link stores a theme snapshot. Changing only the internal choice does not restyle public readers.

## Admin page anatomy

1. Header identifies the Organization, `Organization settings / Appearance`, and the Admin role. Show the **saved internal choice** and **saved publication choice** separately from their staged previews. Never label an unsaved selection as active. The page uses two compact summaries with scope, preset, swatches and font names. Each follows that scope’s staged choice when present, explicitly marked Preview · not saved, with its saved preset and font pair named below. Saved actor/time metadata remains accessible in those summaries and visible beside the active preview. Summary styling follows the displayed choice’s palette, fonts, border geometry and shadow; unedited summaries remain marked Saved. Both Admin and Member views use the same saved summaries.
2. Show six named preset cards in a consistent order. Each card includes mood, a typography sample, action styling, meaningful swatches and its own theme-aware motif: layered folder/paper for Iris, fruit-cut/leaf for Guava, an orbital moon for Moonstone, leaves for Fern, paper/pen for Mulberry and flowing waves for Lagoon. Card corners, border weight and depth follow each theme's recipe. The original purple octopus remains the Ossie mark in every preview; it is not the empty-state illustration.
3. The chosen card has both a visible border/mark and text such as `Trying`; the saved card has a separate `Saved` label. Keyboard focus has its own ring. A card can be selected with pointer, Enter, or Space. Arrow navigation is appropriate if implemented as a radio group; do not mix incompatible keyboard models.
4. Each scope has a labeled Typography Select containing four **font directions**: Studio, Companion, Character and Editorial. Each option shows its direction name, actual heading/body families and a sample line; a check identifies the selected direction. Historical aliases do not create duplicate options. A specimen below the selector shows a heading, a short project-context paragraph and numeric/status text in the selected fonts. Selecting a pair stages it locally and updates that scope's preview, specimen and summary. Color/style cards retain the selected font pair instead of resetting it; both controls are independent, and theme cards use that chosen pair for comparison. An incompatible or unloaded pair cannot be saved. Show actionable permission/font-check guidance only; omit the generic instruction to choose a preset or pair.
5. The large preview is the focal point beside the theme picker on desktop, with a sticky column where space allows. It names the selected theme and explicitly marks unsaved changes as `Trying` / `Not saved yet`. The selected theme and font pair scope the whole preview card, including its frame, title and surface tabs, as well as the sample content. The surrounding settings page retains the saved internal theme until confirmation. The internal preview shows Portal, Editor, and Extension; the publication preview shows Reader and Embed. Each uses representative synthetic content. Previewing a public surface does not mutate a Publication or a Link. Keep sample screenshots readable and preserve the original octopus.
6. The impact note distinguishes changes: saving internal appearance updates workspace/editor/extension; saving publication appearance restyles readers and embeds for existing active Links. Publication content remains unchanged; no republish is needed for appearance alone.
7. The footer is absent when both choices match their saved state. It appears for changed scopes, pending saves/checks and unknown outcomes. Changed scopes are named explicitly beside `Discard changes` and `Save appearance`; do not show the ambiguous clean-state message `Both choices are saved`. Discard restores the latest confirmed saved choices without a server mutation. A return/navigation attempt with unsaved changes offers Keep editing or Discard preview. Pending and unknown operations retain the footer and recovery guidance even if a separate dirty comparison becomes false.
8. `Reset to defaults` sits beside the scope tabs and stages **Iris + Studio only for the active scope**. It changes the preview, never saves immediately and never resets the other scope. It is disabled when the active choice is already the default, during loading/pending/unknown states, or without management permission. An explicit Save applies the staged reset. Reset is distinct from Discard: Discard returns to the last saved choice, which may be any theme or font direction.

## Save and validation

| State | Visible treatment | Action and persistence |
| --- | --- | --- |
| No edits | Both saved scopes show their preset and pair marked Saved; the save footer is absent. | Preview tabs and the active-scope Reset control remain available. |
| Staged edit | Changed scope marks selected preset Preview while its saved preset remains Saved; the footer names each changed scope and offers Discard changes / Save appearance. | No Organization setting changes yet. |
| Pair unavailable | Inline error under font Select names the pair; preserve preset choice. | Save blocked until a compatible installed pair is chosen. |
| Preset unavailable | Explain that the selected preset cannot load; retain the saved theme and font. | Do not save an unknown preset ID. |
| Saving | Save label becomes `Saving appearance…`; controls remain readable, duplicate submit blocked. | Do not apply the candidate globally until the server confirms both preset and pair. |
| Saved | Mark changed scope Saved, clear pending state, hide the footer and briefly announce `Appearance saved`. The success notice expires instead of occupying permanent space. | Apply each confirmed choice to its own internal or public surfaces; Publication content and Link targets remain unchanged. |
| Definite network/server failure | Persistent error guidance retains the selected card, font pair and preview surface. | Preserve the intended choice for retry; Discard can restore the saved choice when no operation outcome is unknown. Do not show success. |
| Unknown save outcome | Retain the footer and exact-operation guidance with `Check status`, even if a dirty comparison alone would hide it. | Do not allow another save, reset or discard until the original operation is confirmed. Checking recovers that operation, not a new mutation. |
| Permission changed during edit | Explain that only an Organization Admin may save, without erasing the preview. | Disable Save; reload current saved appearance or return to settings. Never submit using a stale client role. |
| Concurrent update | Explain that another Admin saved a different choice, show the newly saved preset/pair, and let the current Admin review before applying their candidate. | Do not silently overwrite a newer choice. Exact conflict protocol is an implementation detail. |

The server validates the preset and font IDs for both scopes and commits the requested Organization setting change with its audit record. The response identifies both saved choices; local UI should not treat an optimistic display as confirmation. A failed font load may use a readable system fallback temporarily but should keep a clear warning and must not be represented as a successful preview of that font.

## Member view and access states

- A non-Admin sees `View only · Organization Member`, both saved choices, their color/shape samples, and display/body fonts. Do not render a tempting disabled Save action without a clear role explanation. Provide a route back to Projects and guidance to ask an Organization Admin for changes.
- If Organization membership is missing or removed, render a generic access state with no private Organization name, theme choice, members, or Project context. Sign-in/session failures are distinct from lack of authorization.
- During loading, retain the Organization context that is already authorized and show shape-matched skeletons for the cards and preview. A fetch failure offers Retry without inventing a current choice. An Iris fallback may keep controls usable, but it must not be shown as the Organization's saved setting unless confirmed.

## Narrow layout, motion, and proof

- On stacked layouts, View preview and Back to themes links connect the picker and sample without saving or changing scope. At 390px, use a clear Internal/Publication scope selector, reachable Reset, two compact preset columns or one readable list, a labeled Typography Select with its specimen, one preview surface at a time, and reachable conditional Save/Discard actions. The selected card and Saved label remain visible without horizontal scrolling.
- Theme cards lift briefly on hover and the preview swaps with a brief opacity transition; switching preset may use one short directional transition. Disable movement under `prefers-reduced-motion`. Save/error status is announced independently of animation. No looping celebratory motion on the settings page.
- Labels, selected/current states, focus, help, error, and disabled reasons must survive every theme. Test contrast for text, focus ring, danger text, badges, Button, Select menu, and the octopus contrast tile in all six presets.
- Doop frames prove visual composition only. Browser verification must cover keyboard card/Select operation, focus return, 200% zoom, reduced motion, font fallback, conditional footer visibility, active-scope reset followed by explicit Save, Discard restoring the saved state, unknown-save recovery, unsaved navigation, server error, role loss, concurrent update, and existing Links rendered with the Organization's current publication preset. This contract does not itself claim those checks passed.

## Later possibilities outside the initial scope

- A general Organization activity screen; committed setting mutations are audited now.
- Arbitrary font mixing or uploads beyond the four curated directions.
- Per-Project or per-Link appearance overrides. Current publication appearance is Organization-wide.

## Appearance refresh verification — 2026-11-06

The Iris/Guava/Moonstone/Fern/Mulberry/Lagoon refresh and four typography directions
are implemented. `bun run check` passes for Portal, extension and shared packages;
70 focused appearance, font-resource, license and HTML-export tests pass. Separate
isolated-schema server checks passed 19 appearance/publication cases and the
focused export route case. Existing large-chunk build warnings remain.

Live browser checks at 1280px, 390px and 320px verified theme-only and font-only
saves, application styling after confirmation, persistence through reload,
keyboard card/font selection, active-scope Reset, Discard, and removal of the
clean-state Save footer. Publication reset/discard left the separately saved
internal choice unchanged. The workspace was finally saved as Iris plus Studio.
A shared body minimum-width correction removes scrollbar-width overflow on a
320px viewport. The temporary viewport override was reset.

Shared token calculations cover body/muted/action/error contrast; this is not a
complete accessibility or all-surface acceptance claim. Installed extension and
live public-reader journeys, forced browser network/font failures, native 200%
zoom and a separate Member session were not repeated in this refresh. Indexed
Doop frames were unavailable through the current tools/local artifacts; the
approved palette direction and live desktop/narrow layouts were reviewed instead.
