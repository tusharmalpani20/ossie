# Document Step source URL editing

Status: implementation in progress; no mounted source URL editor is claimed.

## Purpose and boundaries

Complete the selected-Step source URL requirement in `docs/authoring-spec.md`.
Organization Admins, Project Owners and Project Members edit through the existing
authorized collaboration room. Retain the schema-version-1 scalar `string | null`
field, native Step containers, screenshots and annotations. Reuse the existing
source URL grammar: HTTP(S), at most 2048 characters, no credentials, query or
fragment. Clearing explicitly writes null. Accepted literal strings are retained.
Immutable Publications and existing exports are unchanged by Draft edits.

## Small implementation steps

1. Add a shared validated atomic command for visible Steps, separate from Y.Text
   label paths. Verify no-op/rejected edits, clear, native container preservation
   and actor Undo/Redo around peer scalar changes.
2. Narrow native admission to permit visible Step source edits. Count changed
   source links in readable history without recording URL values in summaries.
   Preserve hidden record, structural, media and ownership checks. Verify scalar
   item causality for peer equal-value and away/back changes before enabling UI.
3. Inspect actual Doop populated, empty, narrow and invalid editor references.
   Reuse shared Input/Button/error treatment for a local input with explicit Apply
   and Clear. Avoid broadcasting incomplete URLs. Handle peer changes, denied or
   offline state, pending saves, disposal, focus and Undo chronology through the
   existing editor/session boundary.
4. Verify focused shared/server/client checks and `bun run check`; inspect actual
   desktop/narrow browser behavior against Doop. Record separate evidence for
   native coediting and durable authorized persistence before claiming acceptance.

## Persistence and exclusions

No new schema or endpoint is expected. Existing atomic Draft/history/Audit/media
reference/revision persistence and session/lease gates remain mandatory. No new
URL fetch, preview proxy, media copy or privacy policy is introduced. The denied
fixtures and pending capture/Crop decisions remain independent. Commits stay
small and local under the existing push restriction.

## Evidence

Read-only shared and server audits agree scalar storage avoids a migration and
preserves old Drafts. Source editing is currently frozen by canonical native
admission. Existing label-only Undo tests do not prove scalar peer behavior.
Implementation and runtime acceptance remain pending.

The first shared checkpoint adds a separate visible-Step scalar command and
isolated actor capture boundaries. Focused shared tests pass 22/161, covering
Apply/Clear, accepted literal values, validation and hidden/missing/Demo rejection,
native container preservation, screenshotless managed Steps, no-op history,
Clear Undo/Redo and later peer overwrite preservation. Independent review caught
a scratch-GC byte-budget defect; preflight now retains tombstones and matches
the native client allocation. A retained native overflow regression passes.
This conservative preflight counts retained bytes before touching caller state.

Raw Yjs Undo can skip superseded source groups and reach an earlier title group;
the focused test records that behavior rather than claiming production session
chronology acceptance. Server admission, causal-item ownership, readable history,
mounted UI, real persistence and browser verification remain pending.

Required `bun run check` exits 0 after the final shared/test edits, with the
existing Vite chunk-size warning. Evidence logs are
`/tmp/ossie-step-source-shared-tests-095.log` and
`/tmp/ossie-step-source-shared-check-095.log`. No database, migration, browser or
external write was performed for this checkpoint.
