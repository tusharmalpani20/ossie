# Content metadata — slice108

Purpose: complete authored Document locale, tags, cover/icon and Demo cover while
preserving existing title/summary, same-Project protected media, actor history and
immutable Publications. Admins, Owners and Project Members retain ordinary edit
access; Publish/whole-Draft Restore permissions stay unchanged.

First focused checkpoint: strict saved Document locale/tag grammar and native
round-trip/copy boundaries. Existing defaults remain locale en/tags empty. Locale
is a canonical BCP47 language tag validated by the runtime Intl parser (maximum
80 ASCII characters); this describes content language, not automatic translation.
Tags are ordered literal strings, at most20 tags/80 UTF-16 units each, nonempty,
without surrounding whitespace, controls or malformed Unicode, and without exact
duplicates. Unicode and punctuation remain literal; no case folding or HTML.
These are bounded input constraints, not new privacy or permission rules.

Do not admit live metadata updates merely by broadening saved decoding. Existing
collaboration supported-structure comparison must still refuse locale/tag writes
until owned native causality, stale proposal review and actor Undo are integrated.
No database mutation, migration, fixture restart or SQL acceptance in this
checkpoint. Existing default saved bytes and duplication remain compatible.

Subsequent implementation must integrate reviewed metadata Save with exact source
values, peer-safe native admission, truthful Audit summaries and shared actor100
history; expose locale/tags plus same-Project cover/icon selection using existing
shared controls. Cover media must participate in Draft, retained history,
duplication, Restore, Publication and export reference protection before enabling
selection. Inspect actual matching Doop editor/inspector desktop/narrow and state
frames before UI work; record any missing metadata-specific reference rather than
claim an unrelated frame covers it. No UI change in the first contract checkpoint.

Verify meaningful failing-first saved-native tests: supported non-English locale
and Unicode tags, boundary/malformed inputs, preserved literal tags and independent
copy, and continued refusal of raw live writes. Run affected Draft/copy/publication
and collaboration checks plus required bun run check. Follow with actual desktop/
narrow editor validation, keyboard/focus, peer-stale/recovery/Undo and publication/
export proof when those paths are implemented. The full feature is not complete
from a decoding checkpoint. Keep unrelated work and existing restrictions intact;
small local commits, no push while restricted.

## First contract checkpoint

Saved-native decoding now accepts canonical content-language tags and bounded
literal ordered tags; defaults/schema version/field order remain unchanged. Actual
native encoded round trips and independent whole-Document copies pass. Local
malformed-Unicode validation is separate from wire decoding: Yjs UTF8 encoding
replaces lone surrogates, so wire bytes cannot establish their original spelling.

Changed locale/tag values remain unsupported raw structure. A meaningful failing
native test also exposed canonical-equal ownership changes. The existing raw record
boundary now freezes root locale/tag winning Items, tag container identity and
normalized live/deleted list runs. It rejects locale away/back, temporary tag
insert/delete and equal container replacement, while existing labels/body/clone
checks pass. This is not reviewed metadata Save admission or database persistence
acceptance. No UI/browser/SQL resources were started.

Initial new contracts failed0/3 for unsupported metadata; ownership regression
failed1/2 before its guard. Final isolated checks pass42tests/380assertions in
/tmp/ossie-metadata108-final-focused.log. An earlier broader command inadvertently
included the database-backed collaboration.test.ts: setup failed before database
access because DATABASE_URL was absent. It was not retried with environment or
application writes. Relevant isolated checks remain separate from that failure.

Required final bun run check exits0 in
/tmp/ossie-metadata108-final-workspace.log. Independent read-only review found no
material grammar/copy/ownership-fence issue. Existing large-bundle build warnings
remain. Full metadata authoring and its release acceptance are still required;
this checkpoint changes no browser-visible editor controls.

## Atomic local editing and inverse preflight

The shared metadata validator now also copies strict plain proposals. The local
expected-source setter rejects stale values, malformed proposals and Demo targets
without mutation; canonical-equal no-op changes emit no update. Locale and tags
change in one transaction. Existing tags container and unchanged prefix/suffix
Items survive. A gc:false scratch using the caller's client identity checks full
encoded/canonical bounds, including retained tombstones, before any live change.
The actor wrapper isolates one Save from adjacent history groups.

Production native-history preflight is exercised against real two-document Yjs
peer updates. Valid peer locale/tag work survives own Undo/Redo. Restoring an own
deleted tag alongside a peer's identical tag, or restoring20 old tags beside a peer
addition, is refused without changing live bytes or consuming history. The shared
ActorDraftUndo manager itself still requires its caller's existing inverse
preflight; no safe direct-Undo claim is made. This source-value guard is not a
native ownership/room-generation review: the future mounted action must also
check those identities, readiness and unsynced operations.

Meaningful editing RED:1pass/3fail on unsupported editing, then GREEN. Final
focused shared editing/metadata/Step-source/history and server-gate checks pass
26tests/177assertions in /tmp/ossie-metadata108-edit-focused.log. Required
bun run check exits0 in /tmp/ossie-metadata108-edit-workspace.log; existing bundle
warnings remain. No live room, database, browser or UI was started/changed here.
Live metadata admission remains closed. Reviewed Save integration, native
ownership/peer round-trip guards, audit, UI, cover/icon/media and publication/
export language presentation remain required.

## Live source admission and reviewed Apply

The temporary blanket metadata freeze is now deliberately replaced by ordinary
native editing admission, consistent with existing title/summary and Step-source
coediting. Canonical comparison allows locale/string tag values while retaining
cover/icon/Section/block/media structure. Raw native comparison keeps the original
tags container. Authoritative scratch decoding rejects invalid merged duplicate
or21tag state before persistence. Locale/tag edit-away/back is a supported native
effect; it is no longer claimed to be refused at raw admission. Client review,
rather than a value-only comparison, detects those changes before Apply.

The action is mounted on the existing collaboration hook. Reviews copy Content,
generation, literal values, locale winning Item, tags field/container and normalized
live/deleted list runs. Apply compares that scope synchronously, requiring the
current ready authorized room, no unsynced updates/common pending/unknown action or
busy history, and dispatches through the isolated actor command plus existing
provider flush. Unrelated peer title edits do not stale metadata review. Actual
native Undo/Redo admission retains the list container; existing inverse preflight
continues to refuse duplicate/limit collisions. No separate semantic metadata
receipt or SQL watermark is added; existing structural causal barriers remain.

Existing atomic state/projection/history/Audit persistence now receives additive
documentLocale/documentTags booleans only for changed literal values. Legacy
unchanged summaries omit those keys; no locale/tag labels enter general summaries.
Canonical-equal native effects keep the existing generic Draft-edited summary.
Doop history populated desktop QTmmI37M0y and narrow vYM0kpx3Gk were actually
screenshot inspected; these are history anatomy references, not a new metadata
form or runtime browser acceptance.

Meaningful admission RED1pass/2fail precedes the new admission. Final focused
native admission/record guards/history/source/local editing and reviewed action
checks pass66tests/344assertions in /tmp/ossie-metadata108-live-focused.log.
Their real Yjs inverse/merge checks and provider-interface action checks are not
SQL, socket or HTTP persistence proof. No application/SQL/browser fixture was
started. Metadata form, native runtime acceptance, cover/icon/media and language
presentation in readers/exports still remain.

After the requested pause, the former process handle and /tmp logs were absent.
Fresh isolated checks on7October pass66tests/344assertions in
/tmp/ossie-metadata108-resume-focused.log, and required bun run check exits0 in
/tmp/ossie-metadata108-resume-workspace.log. No old fixture or SQL acceptance was
restarted. Independent read-only review found no material source gate/history/
identity issue; browser-visible metadata authoring is still pending.

## Packaged HTML language checkpoint

Packaged HTML now declares the saved Document locale in its escaped root lang
attribute rather than always en. Author text remains literal escaped content;
this does not translate content. The regression failed before the change and the
fresh HTML archive suite passes9tests/53assertions in
/tmp/ossie-metadata108-html-current.log. Required bun run check exits0 in
/tmp/ossie-metadata108-current-workspace.log (existing bundle warnings remain).
Reader/PDF/Markdown language presentation and cover/icon remain separate work.
