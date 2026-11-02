# Organization appearance interaction contract

Status: **design target, not shipped behavior**. Read with [themes.md](themes.md), [component-atlas.md](component-atlas.md), and the appearance frames indexed in [design-reference.md](design-reference.md). An Organization has separate current internal-app and publication theme/font choices; content Publications remain immutable.

## Ownership and data

- Appearance belongs to an **Organization**, not a User or Project. A User in two Organizations sees the active Organization's theme and fonts after switching. One deployment can serve Organizations with different presets at the same time.
- Store two choices for the Organization: **internal app** and **current publication**, each a preset ID plus one approved display/body font-pair ID. The six initial presets and pairs are in [themes.md](themes.md). A preset supplies the default pair; an Admin may pick another approved pair. Arbitrary CSS, uploaded fonts, and Project-specific overrides are outside the initial scope.
- Organization Admins may change appearance. Organization Members and Project Owners/Members without the Admin role may view the active appearance, but receive no editable or save controls. Server authorization is required on read and mutation routes; hiding controls is not protection.
- Each saved choice includes actor and update time so the UI can identify the current state. A meaningful committed appearance change receives a durable Organization audit record in the same PostgreSQL transaction as the setting mutation. A general Organization activity screen is deferred.
- Shared controls and tokens live in `packages/ui`; portal and extension use the Organization's internal choice. The one connected extension instance determines which Organizations are available. Switching Organization cannot move a pending capture to another destination; changing instance requires sign-out and reconnection.
- Public readers and embeds use the Organization's current **publication** theme and font pair. Changing that choice restyles existing Links without changing immutable Publication content or repointing Links. No Link stores a theme snapshot. Changing only the internal choice does not restyle public readers.

## Admin page anatomy

1. Header identifies the Organization, `Organization settings / Appearance`, and the Admin role. Show the **saved internal choice** and **saved publication choice** separately from their staged previews. Never label an unsaved selection as active. The page uses two compact summaries with scope, preset, swatches and font names. Each follows that scope’s staged choice when present, explicitly marked Preview · not saved, with its saved preset and font pair named below. Saved actor/time metadata remains accessible in those summaries and visible beside the active preview. Summary styling follows the displayed choice’s palette, fonts, border geometry and shadow; unedited summaries remain marked Saved. Both Admin and Member views use the same saved summaries.
2. Show six named preset cards in a consistent order. Each card includes mood, a typography sample, action styling, meaningful swatches and an original theme-aware SVG motif: stacked cards, confetti shapes, a night grid, citrus/leaves, paper/ink or flowing waves. The original purple octopus remains the Ossie mark in every preview; it is not the empty-state illustration.
3. The chosen card has both a visible border/mark and text such as `Trying`; the saved card has a separate `Saved` label. Keyboard focus has its own ring. A card can be selected with pointer, Enter, or Space. Arrow navigation is appropriate if implemented as a radio group; do not mix incompatible keyboard models.
4. Each scope has a labeled Select containing the approved **font pairs**, labeled only by heading/body font names without color-theme names (identical pairs appear once), with a check on its selected pair and a sample line in each option. Selecting a pair stages it locally and updates that scope's preview and summary. Color/style cards retain the selected font pair instead of resetting it; both controls are independent, and theme cards use that chosen pair for comparison. An incompatible or unloaded pair cannot be saved. Show actionable permission/font-check guidance only; omit the generic instruction to choose a preset or pair.
5. The large preview is the focal point beside the theme picker on desktop, with a sticky column where space allows. It names the selected theme and explicitly marks unsaved changes as `Trying` / `Not saved yet`. The selected theme and font pair scope the whole preview card, including its frame, title and surface tabs, as well as the sample content. The surrounding settings page retains the saved internal theme until confirmation. The internal preview shows Portal, Editor, and Extension; the publication preview shows Reader and Embed. Each uses representative synthetic content. Previewing a public surface does not mutate a Publication or a Link. Keep sample screenshots readable and preserve the original octopus.
6. The impact note distinguishes changes: saving internal appearance updates workspace/editor/extension; saving publication appearance restyles readers and embeds for existing active Links. Publication content remains unchanged; no republish is needed for appearance alone.
7. Footer shows `Unsaved preview` for each changed scope and offers `Cancel preview` and `Save appearance`. Cancel restores saved choices without a server mutation. A return/navigation attempt with unsaved changes offers Keep editing or Discard preview.

## Save and validation

| State | Visible treatment | Action and persistence |
| --- | --- | --- |
| No edits | Both saved scopes show their preset and pair marked Current; Save absent or disabled with reason. | Preview tabs are still available. |
| Staged edit | Changed scope marks selected preset Preview while its saved preset remains Current; status names which scope is pending. | No Organization setting changes yet. |
| Pair unavailable | Inline error under font Select names the pair; preserve preset choice. | Save blocked until a compatible installed pair is chosen. |
| Preset unavailable | Explain that the selected preset cannot load; retain the saved theme and font. | Do not save an unknown preset ID. |
| Saving | Save label becomes `Saving appearance…`; controls remain readable, duplicate submit blocked. | Do not apply the candidate globally until the server confirms both preset and pair. |
| Saved | Mark changed scope Current, clear pending state, announce success. | Apply each confirmed choice to its own internal or public surfaces; Publication content and Link targets remain unchanged. |
| Network/server failure | Persistent banner: `Appearance was not saved. Your preview is still here.` Keep selected card, font pair, and preview surface. | Retry sends the same intended choice; Cancel can still restore the saved choice. Do not show a success toast. |
| Permission changed during edit | Explain that only an Organization Admin may save, without erasing the preview. | Disable Save; reload current saved appearance or return to settings. Never submit using a stale client role. |
| Concurrent update | Explain that another Admin saved a different choice, show the newly saved preset/pair, and let the current Admin review before applying their candidate. | Do not silently overwrite a newer choice. Exact conflict protocol is an implementation detail. |

The server validates the preset and font IDs for both scopes and commits the requested Organization setting change with its audit record. The response identifies both saved choices; local UI should not treat an optimistic display as confirmation. A failed font load may use a readable system fallback temporarily but should keep a clear warning and must not be represented as a successful preview of that font.

## Member view and access states

- A non-Admin sees `View only · Organization Member`, both saved choices, their color/shape samples, and display/body fonts. Do not render a tempting disabled Save action without a clear role explanation. Provide a route back to Projects and guidance to ask an Organization Admin for changes.
- If Organization membership is missing or removed, render a generic access state with no private Organization name, theme choice, members, or Project context. Sign-in/session failures are distinct from lack of authorization.
- During loading, retain the Organization context that is already authorized and show shape-matched skeletons for the cards and preview. A fetch failure offers Retry without inventing a current choice. A default Ossie Pop fallback may keep controls usable, but it must not be shown as the Organization's saved setting unless confirmed.

## Narrow layout, motion, and proof

- On stacked layouts, View preview and Back to themes links connect the picker and sample without saving or changing scope. At 390px, use a clear Internal/Publication scope selector, two compact preset columns or one readable list, a labeled font Select, one preview surface at a time, and reachable Save/Cancel actions. The selected card and Current label remain visible without horizontal scrolling.
- Theme cards lift briefly on hover and the preview swaps with a brief opacity transition; switching preset may use one short directional transition. Disable movement under `prefers-reduced-motion`. Save/error status is announced independently of animation. No looping celebratory motion on the settings page.
- Labels, selected/current states, focus, help, error, and disabled reasons must survive every theme. Test contrast for text, focus ring, danger text, badges, Button, Select menu, and the octopus contrast tile in all six presets.
- Doop frames prove visual composition only. Browser verification must cover keyboard card/Select operation, focus return, 200% zoom, reduced motion, font fallback, unsaved navigation, server error, role loss, concurrent update, and existing Links rendered with the Organization's current publication preset.

## Later possibilities outside the initial scope

- A general Organization activity screen; committed setting mutations are audited now.
- Arbitrary font mixing or uploads beyond the six curated pairs.
- Per-Project or per-Link appearance overrides. Current publication appearance is Organization-wide.
