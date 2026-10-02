# Document Arrow annotations

Status: implementation plan, 2026-10-02. Starts from verified origin/main `8315482`.

## Purpose and boundary

Extend the same guarded screenshot workbench with directed Arrow marks. Ordinary authorized editors, including Members, choose Arrow, draw from start to end in any direction, or use Add Arrow, then label/move/adjust endpoints/remove/Undo and Save with existing Highlights/Boxes. Same Step ownership, original immutability, aggregate limits, permission checks, baseline/asset/generation conflict handling and exact outcome recovery apply. No new route, migration, dependency or persisted recovery copy. Blur, crop, derivative redaction, screenshot replacement, saved annotation editor Undo and publication/reader/export rendering remain subsequent work.

The product, permission matrix, authoring/annotation/distribution contract, architecture and accepted source-relative geometry decisions govern this slice. Actual selected workbench frames `12lT_WbCNq` / `xiLk9j3Eh0`, inspected in slices023/024, expose Arrow beside Highlight/Box. The same inspected workbench loading/empty/missing/pending/error/unknown/invalid/permission/leave family applies. There is no separately indexed Arrow inspector frame; use the established inspector/control anatomy and document the endpoint interaction. Keep semantic tokens, named shared Buttons and the verified narrow footer/control spacing.

## Shared model and server

Add `DocumentArrow {id,type:"arrow",x,y,endX,endY,label}` to the discriminated annotation union. Each coordinate is finite in [0,1]; start and end must differ, while horizontal/vertical lines are valid. Strict flat keys, stable ULID, required nonblank well-formed Unicode label and total200/aggregate limits apply. Preserve existing Highlight/Box key order and exact canonical baseline/proposal bytes. Existing raw item/container identity guards, retained Draft/Restore validation and semantic Save accept the typed union without weakening ownership or geometry. Generic audit annotation counts already cover new marks and edits; typed history comparison shows actual Arrow start/end values rather than fabricated rectangle width/height.

## Client geometry and rendering

Tool choice creates no mark. Add Arrow supplies distinct bounded default points, selects it and focuses its required label. Pointer drawing preserves start-to-end direction even when drawing left/up; a click/zero-length gesture creates nothing. Dragging the line moves both points by one bounded delta. Visible 44px endpoint handles adjust start/end independently; named inspector buttons provide equivalent endpoint adjustment. Arrows move both points by one source pixel, Shift ten; Alt+arrows adjusts the end point. Keep the previous valid mark if an endpoint would coincide exactly with the other point, and do not silently change a submitted invalid line. Group each gesture in staged Undo; preserve other mark types and exact persisted points through zoom/fit.

Share SVG mark rendering between workbench and saved/current/history images. Filled rectangles remain Highlights, outlined rectangles remain Boxes, and Arrow is a directed line with a visible head. Arrowheads must retain direction on non-square screenshots and remain legible at narrow sizes. Measure the SVG's actual rendered dimensions (ResizeObserver) and use that pixel viewport for display-only line/head geometry; stored endpoints stay normalized and unchanged. Keep non-scaling stroke and semantic colors. Labels identify the mark's actual type and order; retained previews contain no editing handles. Pure geometry helpers support independently known direction/movement/clamping/head cases, without persisting measured viewport state.

## Verification

Observe intended missing Arrow schema/real HTTP Save and typed history/geometry/renderer regressions before implementation. Verify horizontal/vertical/reverse endpoints, zero/out-of-bounds/unknown-key rejection, duplicate IDs/mixed limits, legacy canonical bytes, raw bypass, real Member Save, exact replay/status, target conflicts and retained mixed Restore. Focused checks reuse existing boundaries; client tests independently assert directional head geometry on non-square display and source-pixel changes with grouped Undo. Run affected server/client/shared checks and `bun run check`.

Actual desktop/narrow browser acceptance covers choice/Add, direct reverse drawing, line move, both endpoint handles and named alternatives, label validation, keyboard nudge/Alt end adjustment, staged Undo/Redo, mixed Save/re-entry, Member update, saved/history directed rendering and resize/fit without geometry mutation. Verify footer, control reachability, focus and axe. Record evidence and coverage gaps, make small commits, verify origin/main and continue authoring.
