# Accepted Demo Crop clarification — 2026-10-08

Status: accepted rule; local Crop server Save/inverses preserve the point. Exact excluded-Guide Publish issues and position-field repair focus are locally verified; Crop controls/player and full editor acceptance remain required.

The user explicitly chose: if a Demo crop excludes a Guide's target point, keep
the original point and require correction before Publish. Do not move it to the
nearest crop edge or silently remove the Guide. A repairable Draft may retain the
excluded point; a new Publication must reject that unresolved Guide target.

This supersedes the older general statement that Guide points are clamped on crop
changes. Coordinates remain relative to the immutable source screenshot. Crop
does not mutate original pixels, existing Publications, Guide text/destinations
or other retained source fields. Own Undo/history retains the original values.

This answer resolves the pending Guide-point choice in
[plan070](../plans/070-demo-screen-crop.md). It does not claim Crop ships, or settle
unmentioned rectangle visibility/clipping rules for other Overlay kinds.

## Empty-Step Capture

Status: locally implemented with bounded composed acceptance in
[slice160](../plans/160-empty-step-screenshot-capture.md) and the Midnight/default
theme follow-up in [slice162](../plans/162-dark-capture-attachment.md). Actual
App/extension controls, HTTP, collaboration and isolated PostgreSQL verify one
screenshot, explicit reviewed attachment to the existing Step and guarded
Undo/Redo. Chrome acquisition/storage ports are controlled fixture adapters;
installed permissions and restart remain unverified. Migration073 was exercised
only in isolated fixtures, not applied to the main local database.

The user explicitly selected **“Take one screenshot and attach it to the
existing Step”** for Capture in an empty Step's screenshot area. Take one
screenshot of the chosen browser tab; this action does not record a workflow or
create additional Steps.

This resolves the Capture option in `authoring-spec.md`'s empty screenshot area.
Preserve the existing Step and reuse the reviewed screenshot attachment rules,
Project media boundary, and guarded Undo/history. This choice does not authorize
overwriting a Step that acquired an image while Capture was being prepared,
changing its prose or source link, or bypassing native capture permission.
