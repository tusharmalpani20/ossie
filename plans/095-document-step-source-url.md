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
preserves old Drafts. At the initial audit, canonical native admission froze
source editing. Existing label-only Undo tests did not prove scalar peer behavior.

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
chronology acceptance. The later session-boundary checks below separately verify
that the production chronology isolates one action rather than skipping it.

Required `bun run check` exits 0 after the final shared/test edits, with the
existing Vite chunk-size warning. Evidence logs are
`/tmp/ossie-step-source-shared-tests-095.log` and
`/tmp/ossie-step-source-shared-check-095.log`. No database, migration, browser or
external write was performed for this checkpoint.

## Native admission and history checkpoint

Visible Step source edits now pass the existing canonical and raw native checks.
Mixed asset, mark, Crop, role, identity, order and Section changes still reject.
Optional source-link counts produce readable history without URL values and leave
unchanged summary bytes compatible. Source map Item ownership now advances full
Step and containing-Section causality on equal-value or away/back writes. Hidden
Step and hidden-parent native inverse checks preserve that ownership. Screenshot
history remains independent of the source field.

Root reproduced three pre-fix failures in native causality/hidden Undo, then ran
combined shared, native admission, history and session tests: 90 pass, 511
assertions, no failures. Actual DraftSessionHistory checks preserve an unavailable
superseded source action without undoing an earlier title; Apply/Clear Undo/Redo
is verified one group at a time. Independent read-only review found no actionable
defect. Final `bun run check` exits 0 with the existing Vite chunk warning.
Logs: `/tmp/ossie-step-source-causality-red-095.log`,
`/tmp/ossie-step-source-combined-tests-095.log` and
`/tmp/ossie-step-source-server-check-095.log`.

Actual Doop desktop `HGF9FFFsKF` and narrow `7U4aSl2lFF` selected-Step references
were inspected. The desktop includes Source link; the narrow reference omits the
field. Dedicated source empty/invalid/peer states and narrow control placement
still need review before UI implementation. Mounted UI, real persistence,
native browser/coediting and full acceptance remain pending. No SQL, migration,
service or new public write was performed for this checkpoint.
