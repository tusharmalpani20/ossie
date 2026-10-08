# Inline Document title and summary

Purpose: fulfill authoring-spec's inline title/summary editing in the Document
canvas, rather than requiring Draft details in the contextual inspector. Actual
selected HGF9FFFsKF/7U4aSl2lFF and save-failure acToprI-fy/VBzrUZgPYU references
were inspected. Preserve the literal content, theme hierarchy and existing
controlled-field anatomy; empty references were inspected in128.

Project editors use the same parent-owned Draft label fields, current Y.Text,
proposal/error handling, authorization, autosave and actor Undo. Put one title/
summary field presentation in the canvas header, keep its DOM ownership across
selection and viewport changes, and remove its duplicate inspector presentation.
Reuse shared Input/Textarea via DraftLabelFields with semantic header styling.
Retain an accessible document heading and the icon. Other metadata remains in
Draft details; source/Step fields retain contextual placement. No schema/server/
dependency/security/privacy or validation-rule changes.

Title-required publication repair must select Draft while leaving the sheet
closed so its existing title target is reachable. Cover repair still opens Draft
details; required-content and screenshot repair stay on the canvas. Preserve
original target IDs, current-scope guards and unchanged semantic actions.

Native acceptance through real DraftEditor/peer/PostgreSQL: with a Step selected,
title/summary are uniquely in canvas header and editable without changing block
selection; literal saves/peer fanout/actor Undo conserve blocks/media/prior
History/Audit. At narrow widths closing/opening details and resizing cannot
duplicate or retire these controls/native body. Invalid title stays local,
exposes existing error and blocks unsafe actions without a durable mutation;
repair back to valid values uses existing behavior. Compare actual desktop/
narrow populated and invalid renders; do not claim unsupported saved-empty-title
or full App release acceptance. Run focused meaningful RED/green, affected
publication/metadata/canvas regressions and required workspace checks. Rebuild
before fixtures, remove exact owned resources and confirm main read-only. Keep
small local commits and preserve unrelated shared test work.

Status: implemented locally in f419846, with native regression in6bc082e and
focus correction in c06c16a. One inline owner remains mounted across selection
and width changes; the contextual inspector no longer duplicates Draft labels.

Native RED17117 failed for missing canvas fields. Initial GREEN73252 passed1/27.
Final broad87707 ran all10 and found two genuine regressions (8pass/2fail/420):
Escape returned focus to a selected heading below the viewport; empty-content
Fix raced the closing publication dialog and left focus on its trigger at390.
Assertions were retained. The inspector now scrolls its final-focus target into
view; publication repair resolves its scoped target at the closing Dialog's
actual final-focus boundary instead of racing two animation frames. Ordinary
Cancel/reentry clear prior repair intent. No shared Dialog behavior changed.

Final affected37562 passed5/205 in28.29s: canvas/creation, all three publication
repair cases and inline labels. This confirms visible Escape focus, empty and
supporting-only exact-gap actions, cover handoff with one narrow sheet, Step
repair without a sheet, literal title/summary saves and peer fanout, actor Undo/
Redo, unchanged control DOM across resize/selection, and local invalid-title
rejection without saved mutation. Earlier broad passing cases cover duplication,
image Retry, Member removal, metadata and reconnect before the bounded focus fix;
the full10 were not redundantly rerun after that fix.

Required bun run check33628 and final focus-check91136 pass, with only the existing
Vite chunk warning. Logs: /tmp/ossie-inline-document-130-check-final.log,
/tmp/ossie-inline-document-130-focus-check.log and
/tmp/ossie-inline-document-130-focus-affected.log. Final runtime evidence is
/tmp/ossie-block-duplicate-evidence-125-aUnySC; root inspected actual desktop,
narrow, invalid and cover-sheet images plus final-focus rectangles. Exact owned
schema/storage/browser/services were cleaned. Independent main observer confirms
72/latest072-demo-screen-crops.sql, lease0/schemas0 in
/tmp/ossie-inline-document-130-main-final.log. Unrelated shared test edits remain.

This fulfills inline editing, not full Doop composition. The generic header,
status/presence stack remains too tall at narrow widths; title/summary reuse the
visible shared field anatomy rather than the compact static reference. Full App
navigation, saved-empty-title repair, complete repair-to-Publish, broader themes/
zoom/touch/authority races, Demo Crop, installed recording and release remain.
The whole goal stays active; commits are local and no percentage is inferred.
