# Slice068: Demo editor stage zoom

Status: planned; not shipped. Slice067 is accepted locally. The complete-app goal continues.

## Purpose and scope

Project editors can inspect and place Guides on a magnified screenshot while retaining normalized source coordinates. Reuse shared Select/Button controls for Fit stage and explicit50/75/100/150/200% source-image scale, plus Fit reset. A labelled scroll viewport supports keyboard/native pointer scrolling when the image exceeds the available stage. Keep target hit areas44px and readable bubble text; resize layout rather than applying a transform to controls. Viewport zoom is browser-local view state, reset on selected Screen/media/generation changes. It creates no Draft edit, Audit Event, history, media reference or new asset. Private Preview, history and retained-operation review keep their current fitted presentation.

Root inspected actual selected desktop/narrow Doop frames w-6mmqzx3Q/RCUXPbjq_w, which show a stage zoom control, and the existing screenshot-failure family. Source-reference dimensions and layout are targets, not shipped interaction proof. Use the current editor's stacked narrow composition and semantic tokens. No new primitive/dependency or server/database change is needed. Empty/no-selected-Screen states have no zoom action; loading/failure retain their existing recovery and disable unavailable zoom. Existing private access clearing removes the entire stage.

## Implementation and guards

Add editor-only optional zoom controls in DemoScreenStage, leaving all other callers unchanged. Fit uses the available viewport and existing480px stage-height limit; explicit percentages use intrinsic source pixels. ResizeObserver measures the scroll viewport. Source-relative Guide pointer/keyboard/placement math remains unchanged and is checked at magnified/scrolled bounds. Zoom and viewport resize cancel an in-progress drag before stale cached geometry can commit. Guide selection and optional field proposals stay intact. Resetting Fit resets viewport scroll. Changing source/generation remounts the protected stage and resets view state.

## Verification

Use focused independent geometry checks for actual source scale, landscape/portrait fit and pointer/drag coordinate mapping after scroll. Run affected Guide geometry/bubble/controller checks and required bun run check. Real synthetic desktop/narrow browser acceptance must cover keyboard Select, scroll/pan, visible Guide point alignment, placement and existing-Guide drag at zoom, cancellation on resize/zoom, selection reset, missing-image recovery and real authentication loss. Declare meaningful synthetic edits and independently verify History/Audit/receipts/media; pure zoom/scroll must not cause revisions. Inspect actual browser renders against Doop at both widths. Record scoped accessibility/zoom/theme limits accurately. Small local commits on existing main; GitHub push remains pending the existing rejected-push authorization.

Other Overlay kinds, crop/fit content presentation, screenshot replacement, existing-Draft capture and distribution remain subsequent work. Editor zoom does not satisfy those separate requirements.
