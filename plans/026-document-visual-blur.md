# Document visual Blur

Status: implementation plan, 2026-10-02. Starts from verified Arrow checkpoint `ab0aee4`.

## Purpose and boundaries

Authorized Document editors, including Members, add reversible visual Blur rectangles through the existing staged screenshot workbench. Accepted decision18 resolves the privacy boundary: Blur changes presentation only; original screenshot pixels remain available to authorized users. True Redaction remains a separate derivative operation. Use clear visible copy when choosing/editing Blur and in saved annotated captions; never imply secure pixel removal. Existing Step ownership, immutable originals, target/generation/asset guards, media admission, exact receipts, pending/unknown recovery and leave handling remain unchanged. No route, migration, dependency, asset generation or new publication/export behavior.

Read product, permission/model, authoring, distribution, annotation flow, architecture and accepted decisions17–18. Actual selected desktop `12lT_WbCNq` and narrow `xiLk9j3Eh0` frames were re-inspected and expose Blur separately from True Redaction. Existing inspected empty/loading/missing/invalid/permission/pending/unknown/leave workbench states remain applicable. No separate indexed Blur inspector; reuse rectangle anatomy, semantic tokens and reachable narrow footer.

## Model and server

Add strict `DocumentBlur` rectangle type with the same id/x/y/width/height/label keys and bounds as Highlight/Box. Accessible nonblank labels and existing aggregate limits apply. Preserve every existing canonical key order and exact byte fixture. Same generic annotation audit counts, raw integrated identity guards, retained validation and Save/Restore pipeline cover mixed Blur marks. Test real Member mixed Save, replay/status, conflicts, invalid geometry, raw bypass and retained restoration. Original bytes/reference remain unchanged.

## Client and rendering

Blur tool choice creates nothing; Add Blur/draw creates one labeled rectangle using existing source-relative geometry, move/resize handles, source-pixel keyboard alternatives and grouped local Undo. Keep required labels and same Save path. Shared overlay renders a clipped duplicate of the same authenticated image with an SVG Gaussian blur; clip after filtering so the effect stays inside the rectangle. IDs must be instance-unique across simultaneous previews, and rendering must preserve mark order. Blur radius is display-only, 0.008 times the displayed source width, with equal x/y pixel deviation; do not add a persisted strength setting. Image fetches use the same guarded source URL, preserve load/failure behavior, and do not add an original download affordance. Earlier Arrow heads and other rectangles retain their rendering.

Visible text: “Blur changes appearance only. The original screenshot still contains these pixels.” True Redaction remains a named subsequent operation; do not ship an inactive misleading control. Selected Blur gets actual-kind inspector/nudge/remove/error/history/caption names. Saved/current/history previews show the same bounded effect and statement, with no editing handles. Do not claim propagation to unpublished reader/export surfaces.

## Verification and completion

Observe missing schema/real Save and renderer/history regressions before implementation. Focused mixed schema/client/server tests, canonical compatibility and `bun run check`. Actual synthetic two-account desktop/narrow checks cover tool/Add/draw, visible explanation, label correction, rectangle adjustment/Undo, mixed Save/re-entry, Member Save, original reference preservation and retained blur rendering. Inspect effect at image edges and different viewport sizes, label reachability/footer/focus/axe; record untested surfaces honestly. Small commits, evidence/docs update, verified origin/main, then continue Crop/True Redaction and remaining authoring.
