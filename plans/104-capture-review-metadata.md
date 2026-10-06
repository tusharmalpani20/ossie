# Capture review event metadata

Purpose: show the confirmed event's captured time, original viewport and click
position in new-content review, as required by product/extension Step review.
Existing Project authorization and private broker reads remain authoritative.
No migrations, retention changes, SQL launches, existing-Draft Finish or original
capture edits are introduced. Capture time is the event time, not server receipt time.

The broker must validate and copy capturedAt from the existing authorized actions
response. Preserve the instant and reject malformed metadata before exposing it to
UI. Selected review displays explicit UTC time, viewport size, original sequence
and confirmed state. Show a passive click marker only on a loaded image, positioned
in its content area; provide an equivalent textual normalized click location.
Reordering must not rewrite the original event metadata. Loading/failure has no
marker. Use existing shared controls and semantic tokens; match existing actual
Doop popup/side-panel review references at wide/narrow widths. No new primitive.

Verification: extend the actual controller harness with timestamp/geometry
propagation and invalid-date refusal, first failing then passing. Inspect real
CaptureReview component in a fresh synthetic browser fixture at 420/320 widths,
including edge click, reorder, preview failure and keyboard reachability. This is
component evidence, not native-extension or database acceptance. Run bun run check
and commit bounded verified changes separately. Preserve unrelated work.

## Verified checkpoints

Broker tests first fail for dropped time and accepted malformed metadata, then
pass15tests/45 Bun assertions plus internal harness assertions. Strict canonical
UTC matches the existing server JSON timestamp; no receipt-time fallback. Root
reruns the focused tests successfully. Broker commit9a392ff is local.
Logs /tmp/ossie-capture-review-time-{red104,green104,types104}.log and
/tmp/ossie-metadata-104-root-tests.log.

Root freshly inspects actual side-panel Doop frames TwL6wYsiqf/ZnfBexRmB- through
MCP: purple shared controls, bounded middle scroll and persistent actions. These
frames have click annotations but no dedicated timestamp/viewport row. Metadata
follows the governing requirement with compact semantic text. Real component
screenshots /tmp/ossie-metadata104-{wide,narrow}.png show420x800/320x568 fit, no
horizontal overflow, wrapping controls and visible keyboard focus. Reorder changes
Step1 to Step2 while original event1/time12:00/viewport1200x750/click35%/40% remain.
Independent DOM geometry observes marker35%/40% within tolerance and2px border
inset; corner action2 remains exactly100%/0% at320 width. Text supplies an accessible
point equivalent; the passive marker is hidden from assistive technology.

Preview data and image callbacks bind to action/retry/request to avoid pairing an
old screenshot with a newly selected event. Delayed broker selection settles to
event3/time12:02/point50%/65%; this is not exhaustive late-image race acceptance.
Actual Demo image-decode failure leaves confirmed metadata and Retry, with zero
image/marker nodes. Initial preparatory build fails due to root node_modules Vite
resolution, then correct existing extension dependency linkage builds successfully.
No dependency is installed. Fresh final component build7041 succeeds.

Required workspace checks80592/49653 exit0; existing bundle-size warnings remain.
Bounded narrow axe:41passes/zero violations/one incomplete contrast category due
to scroll overlap; no full accessibility/theme/native chrome claim. Both owned
static/browser fixtures close normally; final static54170 exits0 before its fixed
ten-minute cutoff. No SQL/runtime capture/Finish or credentials are involved.

Final independent source review confirms selected-action/retry/request guards retire
stale image callbacks while preserving normal load/retry. Final formatting-only
required check23076 exits0, /tmp/ossie-metadata-104-final-format-workspace.log;
scoped diff check passes. Changes remain local; no push is claimed.
