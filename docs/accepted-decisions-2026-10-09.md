# Accepted Demo Crop Overlay clarification — 2026-10-09

Status: accepted product rule, not implementation or verification evidence.

The user accepted the recommendation to clip CTA buttons, Highlights and Text
notes at the Demo crop boundary. Show only the portion inside the crop; hide an
Overlay entirely outside it. Preserve its original source-relative geometry so
expanding or clearing the crop restores its presentation. These rectangles do
not require correction before Publish solely because the crop clips or hides them.

The [Guide-point rule](accepted-decisions-2026-10-08.md) remains: retain an excluded
Guide target in the repairable Draft and require correction before Publish.
Other existing Publish validation, destinations, actor Undo/history, protected
originals and immutable Publications remain governed by their existing contracts.

This resolves the rectangular-Overlay question recorded in
[slice181](../plans/181-protected-demo-crop-review.md). Coherent App Crop Save,
stage/player presentation and Publish integration still require implementation
and runtime verification.
