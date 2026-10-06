# Capture review source-link inclusion

Purpose: let a captured Document Step omit its sanitized source link without altering
its immutable captured event or screenshot. Governing extension-spec Step review,
authoring-spec capture/media and accepted initial distribution remain authoritative.
Project Members/Owners/Admins retain current capture/edit authority; no new access,
retention, existing-Draft Finish, Publication or migration behavior is introduced.

For new Document Finish, implement one optional boolean `includeSourceLink` in each reviewed Finish action.
Absent preserves existing inclusion and exact legacy proposal bytes/digests. Explicit
false maps the trusted server action URL to null for Draft construction; explicit
true keeps that URL. The client cannot supply a substitute URL. Strict parsing and
protected recovery storage reject malformed flags, preserve the original proposal,
and bind the flag to the existing UUID/digest/retry path. No database migration:
existing Finish receipt digest and atomic Draft/history/media transaction suffice.

First checkpoint implements/tests server inputs and extension recovery contracts.
Then inspect the matching actual Doop review frames before mounting a shared-control
UI choice. The initial dedicated Doop browser reaches sign-in; subsequent connector reads
resolve frame inspection as recorded below. This is not
permission to call the complete feature shipped. Relevant refs must be selected from
design-reference/doop-screen-map, with popup380x600/320x568 and side-panel states.

Verification: focused server tests compare legacy, true/false, no URL substitution,
immutable source/media, actual typed Document bootstrap and proposal digests; storage
save/restart/unknown proposal immutability; controller original POST/status/retry.
Required bun run check after code changes. No actual database/app launch or prior
denied057/058/equivalent acceptance. Browser UI acceptance follows only after frame
inspection; pending/unknown choices lock with original Finish recovery.

## Contract checkpoint

Focused tests first fail because the field is unsupported, then pass35tests/378
assertions across server Finish inputs, protected storage and controller recovery.
Legacy omission stays absent; explicit true/false survive restart; unknown operation
cannot replace the choice; exact status precedes same-proposal retry. Document
bootstrap produces null for excluded source and the trusted URL for included source,
without changing original event/media. Demo explicit flags reject because its model
has no source-link presentation. No SQL/runtime acceptance is claimed.

Required bun run check exits0 (handle88856); existing bundle-size warnings remain.
Logs /tmp/ossie-source-link-103-{red,green,focused,workspace}.log and independent
storage logs /tmp/ossie-finish-source-storage-*.log.

The browser sign-in limitation is resolved for reference reads through the available
Doop connector. Root actually inspects popup review ZTLKWEFSp5/5VlQMJKoPx, side-panel
TwL6wYsiqf/ZnfBexRmB-, and shared choice atlas tyVs5A8fgw/PqLU6UK1WF screenshots.
They establish purple shared controls, bounded middle scroll and persistent actions;
they contain no dedicated source-link choice, which follows the governing review
requirement and atlas Checkbox anatomy. The UI control and browser acceptance follow.

## Mounted choice and bounded component browser acceptance

New Document review now uses the existing shared Checkbox beside its captured URL.
Default inclusion preserves current behavior; missing URLs show unchecked disabled
choice and explanation. Per-action state survives selection/edit/reorder/exclusion
and restoration, and confirmation reports/fixes copied inclusion flags. Demo hides
the unsupported choice and emits legacy action shape. Existing-Draft Finish remains
disabled. Parent pending/unknown gates disable review controls.

Fresh synthetic component103 imports actual CaptureReview/theme/shared controls/CSS;
only confirmed action/preview broker reads are mocked. Root corrects Vite plugin
imports after a preparation-only build fails, then build60580 succeeds. Actual
keyboard Space excludes a URL, reorder/exclude/keyboard restore preserve it, and
confirmed local Document proposal has independently expected order02/03/01 and
flags true/false/false. Missing-source and parent-lock controls are disabled. Demo
local confirmation omits flags. No actual native capture or SQL Finish is performed.

Mouse restoration initially hits sticky-footer coverage. A source reviewer confirms
production has the same scroll topology; scoped control scroll clearance is added
with extra space below340px for the two-row footer. A fresh final fixture imports
updated production code and fixes only its wrapper h1. Build84147 passes; actual
mouse restoration succeeds at320x568 and420x800. Root inspects final choice/help/
action screenshots and earlier frozen confirmation against inspected Doop review/
atlas anatomy. No horizontal overflow at320px. This is scoped component alignment,
not complete popup/side-panel shell or six-theme acceptance.

Initial axe findings include the synthetic wrapper's missing h1 and one transient
Document button contrast finding. Settled final scans report Document41passes/
zero violations/one incomplete and Demo40/zero/one incomplete (image-overlap contrast
manual checks remain). Do not claim complete accessibility clearance. Browser
observations/screenshots are /tmp/ossie-source103-*. Both owned browser sessions and
static servers68956/85696 close normally with exit0. No credentials or SQL resources
are involved. Required workspace checks77880/49162 pass with existing bundle warnings;
the final cleanup of an ineffective CSS override is followed by another check below.
Native extension/background/current database Finish acceptance remains separate.

Final required bun run check11441 exits0; /tmp/ossie-source-link-103-final-workspace-2.log.
Existing bundle-size warnings remain. Final diff check passes; changes stay local.
