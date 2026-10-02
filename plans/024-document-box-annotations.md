# Document Box annotations

Status: implementation plan, 2026-10-02. Starts from verified origin/main `1faf319`.

## Purpose and scope

Extend the existing screenshot workbench with an outlined Box mark. Authorized Document editors, including Project Members, can choose Highlight or Box, draw or add a selected mark without a pointer, label/move/resize/remove it, Undo grouped staged work, and Save through the existing target-baseline/asset/generation guards. Existing Highlights keep their exact values and digest serialization. Mixed marks share one ordered array with a total cap of 200. Original media, other Steps, unrelated peer edits, permissions and exact-outcome recovery remain unchanged. Arrow, visual Blur, crop, derivative redaction, screenshot replacement, and saved annotation editor Undo remain subsequent work.

Read governing product/product-spec, authoring/annotation/distribution, accepted decisions 12/13/17/18 and architecture. Existing semantic theme/control/layout requirements apply. Actual selected workbench frames `12lT_WbCNq` and `xiLk9j3Eh0` were screenshot inspected again for this slice; they expose Box alongside Highlight. The prior slice inspected the same workbench's loading, empty, missing, pending, failure, unknown, invalid, permission and leave states. Keep its verified narrow footer and inline inspector. Reuse shared Button/Input/Select/Dialog; no new general-purpose primitive or dependency is needed.

## Model, server and history

Add strict `DocumentBox` with the same finite positive source-relative rectangle and required label as Highlight, distinguished by `type:"box"`. `DocumentAnnotation` is a discriminated union; use one validator for mixed ordered marks, retaining stable ULIDs, duplicate-ID rejection, exact keys and aggregate limits. Do not reinterpret an old Highlight as a Box. Canonical existing Highlight baseline/proposal bytes stay stable. Unsupported types still reject in projection, Restore and raw collaboration. No migration or route is required: migration015 receipts and exact proposal hashes already bind types, order and fields.

Use the existing atomic annotation Save and protected original checks. Generalize readable operation/category names to screenshot annotations. Existing stored Highlight count audit fields must remain readable; new events may use mark counts with truthful labels, and typed comparisons name each mark's actual kind. A type change on the same ID is an edit, not a fabricated addition. Live, saved and retained-history previews distinguish filled Highlights from outlined Boxes, preserve array order, and expose labels without editor handles.

## Client and states

Tool choice changes drawing mode without creating a mark. A named Add action creates the chosen type for keyboard users. New marks have a blank label until corrected; validation identifies the mark's actual type. Selected names, resize/remove/nudge controls and instructions reflect the current type. Use the same geometry, source-pixel adjustments, 44px resize handle and grouped staged history. Box presentation has no fill and uses semantic high-contrast outline; selection remains visually distinct from the saved outline. Pending/unknown, peer conflict, loading/image failure, leave and permission clearing continue to cover mixed marks without a separate recovery mechanism.

## Verification

Observe a failing mixed-mark round-trip/Save contract before implementation, then verify legacy Highlight bytes, strict invalid Box schema/IDs/bounds, mixed cap, raw semantic bypass, real Member Save, exact replay/status and target conflict. Extend existing focused tests rather than duplicating the previous suite. Check readable old/new audit and typed kind differences. Run affected client/shared/server tests and `bun run check`. Real desktop/narrow browser checks cover choosing Box without creation, keyboard Add, direct placement, label correction, move/resize, staged Undo/Redo, mixed Save, saved/history rendering, re-entry and discard/leave; confirm the narrow footer and accessibility. Record evidence, deviations and gaps, then push/verify a coherent origin/main checkpoint and continue authoring.
