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
UI choice. Current dedicated Doop browser reaches sign-in; frame comparison and UI
implementation remain blocked until actual references can be inspected. This is not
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
