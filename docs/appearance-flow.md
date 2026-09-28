# Organization appearance interaction contract

Status: **design target, not shipped behavior**. Read with [themes.md](themes.md), [component-atlas.md](component-atlas.md), and the appearance frames indexed in [design-reference.md](design-reference.md). This defines the Organization setting and its preview; it does not settle the open Publication update policy.

## Ownership and data

- Appearance belongs to an **Organization**, not a User or Project. A User in two Organizations sees the active Organization's theme and fonts after switching. One deployment can serve Organizations with different presets at the same time.
- The stored choice is a preset ID plus one approved display/body font-pair ID. The six initial presets and pairs are in [themes.md](themes.md). A preset supplies the default pair; an Admin may pick another compatible pair. Arbitrary CSS, uploaded fonts, and Project-specific overrides are outside the initial scope.
- Organization Admins may change appearance. Organization Members and Project Owners/Members without the Admin role may view the active appearance, but receive no editable or save controls. Server authorization is required on read and mutation routes; hiding controls is not protection.
- The saved record should include the actor and update time so the UI can identify the current state. Whether Organization setting changes enter a general Organization activity log is **Open**; Document/Demo audit history is a separate requirement.
- Shared controls and tokens live in `packages/ui`; portal and extension use the active Organization choice. The selected extension instance determines which Organization can be active. Switching instance or Organization cannot move an unsaved capture to another destination.
- A Publication records its presentation preset and font pair when published. Public reader, embed, and export render that recorded appearance. Changing Organization appearance must not silently restyle existing shared material. How an owner explicitly updates a Publication's appearance or repoints Links is **Open**.

## Admin page anatomy

1. Header identifies the Organization, `Organization settings / Appearance`, and the Admin role. Show the **saved current choice** separately from any staged preview. Never label an unsaved selection as active.
2. Show six named preset cards in a consistent order. Each card includes mood, representative heading, Button, field or content surface, meaningful color chips, and a small separate theme-aware SVG illustration. The original purple octopus remains the Ossie mark in every preview; it is not the empty-state illustration.
3. The chosen card has both a visible border/mark and text such as `Preview`; the saved card has a separate `Current` label. Keyboard focus has its own ring. A card can be selected with pointer, Enter, or Space. Arrow navigation is appropriate if implemented as a radio group; do not mix incompatible keyboard models.
4. Font choice is a labeled Select containing the six approved **pairs**, with a check on the selected pair and a sample line in each option. Selecting a different pair stages it locally and updates the preview. The pair must stay readable in the selected preset; an incompatible or unloaded pair cannot be saved.
5. Preview switcher offers Portal, Editor, Reader, Embed, and Extension. Each preview uses the staged preset and font pair on the same representative synthetic content. The public Reader/Embed preview is illustrative; it does not mutate an existing Publication. Keep sample screenshots readable and preserve the original octopus.
6. An impact note explains that saving changes the Organization workspace and future inherited presentation, while already shared Publications remain visually stable. State the unresolved republish behavior plainly rather than silently choosing it.
7. Footer shows `Unsaved preview` after a change and offers `Cancel preview` and `Save appearance`. Cancel restores the saved choice without a server mutation. A return/navigation attempt with unsaved changes offers Keep editing or Discard preview.

## Save and validation

| State | Visible treatment | Action and persistence |
| --- | --- | --- |
| No edits | Saved preset and pair marked Current; Save absent or disabled with reason. | Preview tabs are still available. |
| Staged edit | Selected preset marked Preview; saved preset still marked Current; pending status near Save. | No Organization setting changes yet. |
| Pair unavailable | Inline error under font Select names the pair; preserve preset choice. | Save blocked until a compatible installed pair is chosen. |
| Preset unavailable | Explain that the selected preset cannot load; retain the saved theme and font. | Do not save an unknown preset ID. |
| Saving | Save label becomes `Saving appearance…`; controls remain readable, duplicate submit blocked. | Do not apply the candidate globally until the server confirms both preset and pair. |
| Saved | Mark new choice Current, clear pending state, announce success. | Apply the confirmed Organization configuration to its portal and extension contexts; never update a Publication snapshot implicitly. |
| Network/server failure | Persistent banner: `Appearance was not saved. Your preview is still here.` Keep selected card, font pair, and preview surface. | Retry sends the same intended choice; Cancel can still restore the saved choice. Do not show a success toast. |
| Permission changed during edit | Explain that only an Organization Admin may save, without erasing the preview. | Disable Save; reload current saved appearance or return to settings. Never submit using a stale client role. |
| Concurrent update | Explain that another Admin saved a different choice, show the newly saved preset/pair, and let the current Admin review before applying their candidate. | Do not silently overwrite a newer choice. Exact conflict protocol is an implementation detail. |

The server validates the preset and font IDs together and commits them as one Organization setting change. The response must identify the saved pair; local UI should not treat an optimistic display as confirmation. A failed font load may use a readable system fallback temporarily but should keep a clear warning and must not be represented as a successful preview of that font.

## Member view and access states

- A non-Admin sees `View only · Organization Member`, the saved theme, its color/shape sample, and display/body fonts. Do not render a tempting disabled Save action without a clear role explanation. Provide a route back to Projects and guidance to ask an Organization Admin for changes.
- If Organization membership is missing or removed, render a generic access state with no private Organization name, theme choice, members, or Project context. Sign-in/session failures are distinct from lack of authorization.
- During loading, retain the Organization context that is already authorized and show shape-matched skeletons for the cards and preview. A fetch failure offers Retry without inventing a current choice. A default Ossie Pop fallback may keep controls usable, but it must not be shown as the Organization's saved setting unless confirmed.

## Narrow layout, motion, and proof

- At 390px, show two compact preset columns or one readable list, a labeled font Select, one preview surface at a time, and reachable Save/Cancel actions. The preview-surface picker replaces the desktop tab row. The selected card and Current label remain visible without horizontal scrolling.
- Preview swaps use a brief opacity transition; switching preset may use one short directional transition. Disable movement under `prefers-reduced-motion`. Save/error status is announced independently of animation. No looping celebratory motion on the settings page.
- Labels, selected/current states, focus, help, error, and disabled reasons must survive every theme. Test contrast for text, focus ring, danger text, badges, Button, Select menu, and the octopus contrast tile in all six presets.
- Doop frames prove visual composition only. Browser verification must cover keyboard card/Select operation, focus return, 200% zoom, reduced motion, font fallback, unsaved navigation, server error, role loss, concurrent update, and a Publication rendered from its recorded preset.

## Open decisions

- Exact Organization setting change activity-log schema and retention.
- Whether a future explicit republish action can adopt a new Organization theme and how existing Links are repointed.
- Whether font pairs may be mixed beyond the six curated pairs after accessibility testing.
- Whether an Admin may set a separate Organization default for newly created public content while retaining a different workspace theme. The initial design uses one saved Organization choice plus Publication snapshots.
