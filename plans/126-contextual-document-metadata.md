# Contextual Document metadata

Purpose: remove the full Language/Tags form from every selected block so the
editor follows the focused contextual composition in Doop. Draft details already
owns cover/icon; it will also own the existing metadata form. Preserve the
current initial Draft-details selection, all fields and explicit Apply behavior.

Keep useDraftMetadata mounted in DraftEditor. Local literal values, validation,
stale peer review, generation/room retirement, navigation guards and actor
history remain unchanged. When another block is selected with a local proposal,
show a compact shared status with Review metadata proposal and Discard metadata
proposal. Review selects Draft details and focuses Language on form remount;
Discard clears only that local proposal and restores the selected heading focus.
No database/server/dependency or permissions change.

Root inspected actual selected-Step desktop HGF9FFFsKF and narrow7U4aSl2lFF,
which omit global metadata fields. Existing themes/atlas/shared controls govern
the notice. This change improves contextual placement; the full three-column
desktop canvas and narrow inspector sheet remain separate design work.

Extend the actual mounted editor fixture with a distinct real cookie/provider/
PostgreSQL case: selected Step omits fields, Draft details reveals them, local
values survive switches, Review keyboard/focus works at desktop/narrow, Apply
persists one audited revision, actor Undo/Redo works after switching to a block,
and notice Discard changes no saved state. Preserve original blocks/media and
unrelated shared dirty test. Run focused native acceptance and bun run check,
inspect runtime renders against Doop, clean exact owned fixtures and make small
local commits. Remote delivery remains restricted. Status: implemented and
verified locally in `6e572b4`; the complete application goal remains active.

## Verification

The distinct native regression first failed because selecting a Step still
showed the full metadata form. After the production change, root's full actual
editor suite passed4 tests/236 assertions, including the earlier all-seven
Duplicate, original-file503/Retry200 and removed-Member404 cases. The contextual
case verifies literal local values survive selection, keyboard Review focuses a
visible Language field at1280/390 widths, typing writes nothing, Apply persists
one exact History/Audit revision and reaches the real peer, block-selected
Undo/Redo persist their inverses, and Discard changes no saved state and returns
heading focus. Original Step and media bytes remain unchanged. Review/Discard
reject retired metadata scope before changing selection or global focus.

Root log: `/tmp/ossie-contextual-metadata-126-root-final.log`.
Evidence: `/tmp/ossie-block-duplicate-evidence-125-ZCeRRx` (the shared fixture's
historical125 prefix remains). Root inspected actual desktop/narrow selected-Step
proposal and narrow Draft-details proposal viewport renders, including visible
keyboard focus. These confirm contextual placement against the inspected Doop
frames; they do not establish the full canvas/inspector composition.

Focused metadata checks passed20 tests/112 assertions. `bun run check` passed
with the existing Vite chunk-size advisory; logs are
`/tmp/ossie-contextual-metadata-126-focused.log` and
`/tmp/ossie-contextual-metadata-126-check.log`. Intermediate acceptance failures
were harness assertions: the existing Audit operation is content.draft.edited,
and the generic metadata CSS class also matches the Icon/Cover panels. The final
test targets the actual Language field rather than their first input.

Owned browser, providers, server, schema and media root were closed/removed.
Independent read-only observation retains main72/latest072, collaboration lease0
and owned schemas0 (`/tmp/ossie-contextual-metadata-126-main-final.log`). Broader
three-column/narrow inspector composition, themes/zoom/touch and stale peer/race
acceptance remain separate. No schema, server, dependency or permission change;
no remote push or deployment is claimed.
