# Textarea semantic invalid border

Status: proposed bounded correction following162/163; not implemented or verified.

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
