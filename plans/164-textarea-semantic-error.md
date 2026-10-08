# Textarea semantic invalid border

Status: locally implemented and bounded native color verification complete.

## Existing contract and reproduced source gap

The component atlas requires semantic tokens for invalid controls, and the six
themes define their own danger color. Actual162/163 screenshots show a pink
Midnight invalid Input and a bright-red Textarea. The owning Textarea includes
`aria-invalid:border-error` followed by `aria-invalid:border-red-500`; the existing
class merger retains the latter. This bypasses the theme token in every preset.
Independent source review confirmed the cause. Inspect the actual populated and
narrow atlas invalid frames before editing the shared control; no new design or
consequential product decision is needed.

## Smallest implementation

Remove only the competing hardcoded invalid-color utility from shared Textarea.
Preserve its border width, focus ring, body typography, dimensions, disabled
behavior and trailing caller overrides. No app-specific style, new component,
dependency, HTTP route, database migration or persistence behavior is introduced.

Extend the existing real shared-controls native fixture with a browser-resolved
`var(--error)` reference in each root/nested scope. Assert all four invalid Input
and Textarea border colors match that independently resolved token across the six
themes and explicit nested previews. Do not compare CSS strings or use Input as
the sole expected value; both controls could regress together. Retain the existing
width, keyboard, panel, caller-override and hit-area guards. Record an intended
Textarea mismatch before the one-class fix, then rerun the affected native case.

## Acceptance and limits

The sole runtime owner inspects actual atlas error frames, runs the native RED/
GREEN sequence and required `bun run check`, and closes owned resources. Root
reviews a Midnight and contrasting light-theme invalid render. Record exact
evidence and small local commits. The earlier162 actual first-invalid focus and
blank-alt rejection stay separate; this control-only color contract proves no
Organization appearance propagation, new contrast ratio, complete accessibility,
touch/zoom, database behavior or release. Remaining app geometry and Demo Crop
work continue independently.

## Verified checkpoint

Actual Doop atlas `e3GY5vueEQ` (1280×835) and `MUEFjDlK-F` (390×844) were rendered
and inspected before the production edit. Invalid Input borders, helpers and
summaries share danger treatment, with retained values and distinct focus. This
is a general invalid-control reference, not a Textarea-specific frame or measured
contrast proof. The earlier six-theme atlas remains the theme composition reference.

The native regression committed in `7701246` produced the intended RED: Midnight's
browser-resolved token and Input borders were `rgb(255, 114, 155)`, while all four
Textarea borders were the hardcoded `oklch(0.637 0.237 25.331)`. Evidence is
`/tmp/ossie-textarea164-red.log` (native62933) and
`/tmp/ossie-shared-theme163-evidence-ec5l2j/midnight-signal-1280-root-invalid-colors.json`.

Removing only the competing utility in `b3397f6` produces native GREEN1/1408 (native18311,
`/tmp/ossie-textarea164-green.log`). The28 scope diagnostics under
`/tmp/ossie-shared-theme163-evidence-rg3gkj/` independently match Input/Textarea's
four borders to the resolved error token in every root/nested case. All previous
163 geometry, override, keyboard, panel and hit guards also pass; counts overlap.
Root reviewed actual open Pop Select/nested Midnight and nested Citrus320px views:
Input and Textarea now share the intended pink/burgundy treatment. These remain
scrolled control-showcase views, not full App layout or appearance propagation.

Final required check3228 passes (`/tmp/ossie-textarea164-final-check.log`) with all
package types and both app builds. Only the existing chunk-size advisory remains.
The owned browser closed and harness `/tmp/ossie-shared-theme163-harness-B9Cuhw`
was removed. No DB or app capture fixture was started for this style-only change;
162's actual first-invalid focus/blank-alt validation remains separate evidence.
No new contrast ratio, installed extension, deployment or full accessibility claim
is made. App-local decoration and the remaining ordered build continue.
