# Document screenshot annotation flow

Status: product-design contract for the new Ossie application. The [desktop and narrow Doop references](design-reference.md) are static screens, not evidence of shipped interaction. This flow refines the Document Step editor in [authoring-spec.md](authoring-spec.md).

Current implementation boundary: [slice 023](../plans/023-document-highlights.md) implements Highlight staged Save for existing Document screenshot Steps, accessible mark labels and explicit Informative/Decorative alt text. Geometry is source-relative; original bytes remain immutable. Target baseline/asset/generation guards preserve unrelated peer changes, and exact actor/UUID status resolves uncertain outcomes. Separate workbench Undo ends after confirmed Save; saved marks do not yet join the main editor chronology. Recovery is in-page memory only. [Slice 024](../plans/024-document-box-annotations.md) adds outlined Box marks, mixed mark order and readable kind comparisons to that same workbench and Save path. [Slice 025](../plans/025-document-arrow-annotations.md) adds directed Arrow endpoints, keyboard and named endpoint adjustments, and shared responsive heads in current/retained previews. [Slice 026](../plans/026-document-visual-blur.md) adds reversible visual Blur with clipped protected-image rendering and an explicit statement that original pixels remain. [Slice 027](../plans/027-document-source-relative-crop.md) adds a separate source/result Crop candidate, grouped candidate Undo, one-action Apply, explicit removal and cropped current/retained rendering. Original pixels and mark coordinates remain unchanged. Derivative redaction, replacement and publication/reader/export behavior remain design targets. The slice plan records observed desktop/narrow acceptance and coverage limits.

## Scope and data relationship

The annotation workbench opens from a selected Step with a Project Media Asset screenshot. The original capture and its stored binary remain unchanged. A Step references that asset and owns an ordered set of presentation marks plus screenshot alt text. Other Steps that reuse the asset do not inherit these marks unless the author explicitly copies them. Replacing the Step screenshot **removes that Step’s marks after an explicit consequence warning**; never map their coordinates onto a different image. An existing Publication continues to use its immutable saved state until a new Publication is made.

Store each mark's type, order, geometry relative to the source screenshot dimensions, presentation properties, and accessible label where applicable. Preserve source width/height and orientation so marks scale with zoom, reader width, export, and embeds. Clamp new and moved marks to image bounds. Crop changes the Step's presented viewport, not the original Project Media Asset, and must keep relevant marks aligned. Blur is a visual mark; it must never be described as secure removal of sensitive source material. True Redaction removes selected pixels in a new derivative Project Media Asset and changes only this Step's image reference. The original stays immutable, and existing Publications remain unchanged. Capture should avoid secrets before upload; review-time blur cannot undo an earlier upload.

## Open, edit, and save

1. **Open:** `Annotate image` on a Step opens the workbench with its exact screenshot and previously saved marks. Show Document/Step context and the original-asset relationship. If the Step has no screenshot, offer capture, upload, and Project Media Library selection before opening tools.
2. **Choose a tool:** Highlight, Arrow, Box, Blur, Crop, and True Redaction are explicit labeled choices. True Redaction includes a confirmation that creates a new derivative image; it must not masquerade as reversible Blur. The selected mode is visible. Drawing on the image creates one selected mark; selecting an existing mark switches the contextual controls to that mark. The image remains zoomable without changing stored geometry.
3. **Edit directly:** Drag the selected mark; resize with visible handles. Touch handles need practical hit targets. Keep the selected mark visually distinct from unselected marks, and show its accessible label/description. Provide actor-scoped Undo/Redo for up to 100 grouped editing actions in memory, plus a named Remove action for the selected mark. Removing one mark does not remove the screenshot. Concurrent collaborators remain visible through presence without including another actor's changes in this actor's Undo stack.
4. **Fine adjustment:** Arrow keys move the selected mark by a small increment; Shift + arrows use a larger increment. An explicit resize key combination and on-screen nudge buttons support people who cannot drag. An advanced disclosure may expose precise source-relative coordinates, but raw numbers are not the primary editing path.
5. **Save:** `Save annotations` commits the staged marks and alt text to the Working Draft. During the request, show pending state and prevent duplicate submission. On confirmed success, return to the same Step with the rendered annotations and updated saved status. The Document audit record identifies actor, time, Step, and concise mark/media changes. Cancel with unsaved changes asks whether to discard them. A failed save retains staged marks for retry.

## Workbench controls

| Control | Visible behavior | Keyboard and accessibility |
| --- | --- | --- |
| Screenshot stage | Show the complete source image by default with fit/zoom controls; never stretch the aspect ratio. Selected marks have high-contrast edges and handles. | The stage and each mark have accessible names. Zoom, selection, drag alternatives, and focus order work without a pointer. |
| Mark toolbar | Highlight, Arrow, Box, visual Blur, Crop, and pixel-removing True Redaction remain distinct. Tool choice does not itself create a mark. True Redaction requires confirmation before creating a derivative asset. | Every tool has text or an accessible name, a visible selected state, and focus treatment. |
| Mark inspector | Show contextual label, appearance, position controls, and Remove for the selected mark. Hide controls that do not affect that mark type. | Label fields are associated with errors. Nudge buttons have directional names; focus returns to the selected mark after an adjustment or removal. |
| Alt text | Edit the Step screenshot description in context with the visible image. | Give actionable validation next to the field without relying on placeholder text. A mark's label and the screenshot's alt text have distinct purposes. |
| Undo/Redo | Reflect actual available local history; disabled when there is no action in that direction. | Shortcuts and buttons agree. Announce the result without forcing focus away from the stage. |
| Save/Cancel | Keep one clear primary save action in each viewport and an explicit way to leave. | Announce pending, confirmed, and failed outcomes; guard against accidental loss of staged changes. |

## State and recovery matrix

| State | Required screen behavior |
| --- | --- |
| Initial loading | Keep authorized Document/Step context; show an image-sized skeleton and disabled tools until the screenshot and marks are known. Do not claim there are zero marks during loading. |
| Image failed or missing | Explain that the screenshot cannot load, keep Step text available, and offer Retry or select another Project Media Asset. Do not show a blank image as though it were editable. |
| No marks | Show the image and tool invitation, with Undo and Remove disabled. This is different from a missing screenshot. |
| Mark selected | Show type, high-contrast bounds/handles, contextual label, nudge, Remove, and available Undo/Redo. |
| Crop preview | Show the source-relative crop viewport and which existing marks remain visible inside it. Cropping changes presentation only, not the original Media Asset or mark coordinates. Cancel restores the previous viewport. |
| Replace screenshot confirmation | Name the selected new Project Media Asset, count the marks this Step will lose, and require an explicit Replace action. Cancel retains the current image and marks. Other uses of the original and existing Publications stay unchanged. |
| Invalid mark or alt text | Preserve the drawn work; identify the exact field/mark and explain the correction. Do not silently clip a mark into a misleading shape. |
| Save pending | Keep the staged image visible, announce progress, and prevent repeated Save or conflicting screenshot replacement. |
| Definite save failure | Keep all staged changes locally, show a persistent error and Retry, and do not claim the Draft or Publication changed. |
| Save outcome unknown | Do not assume success or failure. Refresh the authoritative Step/mark state before allowing another mutation; keep a safe local recovery copy until compared. |
| Access removed | Stop editing and withhold private screenshot/mark data after authorization fails; navigate to a generic restricted state without leaking Project metadata. |
| Leave with unsaved marks | Name the affected Step and offer Stay, Discard, and Save where possible. Do not collapse an unsaved edit silently. |

For an informative screenshot with blank alt text, keep the selected mark and other staged edits visible. Show a form-level summary linked to the alt-text field and an inline correction such as “Describe the screenshot and highlighted References entry.” Mark the field invalid and disable Save until corrected. Alternatively, permit an explicit **Decorative** choice when the screenshot conveys no information; do not infer Decorative from an empty field. Do not treat this as a network failure or discard the drawn work.

After a confirmed authorization failure, replace the workbench with a generic restricted screen. Remove the screenshot preview, Step title, Project name, mark fields, and editing actions from view; do not expose them in recovery copy or navigation. Offer a route to available Projects and explain that an Organization Admin can restore access. The UI cannot promise that a local save completed after access was removed.

While the image and saved annotations first load, use an image-sized skeleton and keep mark tools, Undo/Redo, and Save disabled. Keep authorized Step context and a route back to its editor. Show no mark count until the saved state is known. Once loading confirms an image with no marks, render that image normally, invite the first direct placement, and keep Undo, Remove, and Save disabled until the author changes something. A failed image load uses the separate recovery state above.

Leaving with unsaved marks opens a named confirmation for the affected Step. **Stay** returns to the staged work; **Discard marks** abandons only that session's unsaved annotation edits; **Save and leave** starts the save and navigates only after confirmed success. If saving fails or its outcome is unknown, keep the author in the recovery flow and do not imply that the Working Draft or any existing Publication changed.

## Viewports and reader effect

Desktop uses a large stage with a tool rail and contextual inspector. Narrow screens use a full-width image stage, a compact labeled tool row, and a reachable inspector sheet; its direct manipulation and keyboard/touch alternatives remain available. At 200% zoom the flow must reflow without hiding Save or the selected mark controls. Motion can explain mark selection and sheet entrance but honors reduced-motion settings.

Draft preview, published reader, embed, and export render the saved Step marks in the same relative locations at their own image sizes. The public reader exposes the result and alt text, never editing handles, original unmodified capture access, or private metadata. A draft annotation edit does not alter an existing Publication or the analytics of its links.

**Implementation boundary:** Blur remains a reversible presentation effect; True Redaction creates a pixel-removed derivative and switches this Step to it. Crop and marks retain source-relative geometry. Informative screenshots require alt text; Decorative is an explicit choice. Document editing uses authenticated live collaboration with presence and durable Working Draft state; the 100 grouped Undo actions are actor-scoped browser memory, separate from Audit history. Preserve source media and Publication immutability.
