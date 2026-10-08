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
local commits. Remote delivery remains restricted. Status: planned.
