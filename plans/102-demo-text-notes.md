# Demo Text notes

Purpose: readable rich captions on a screenshot, without a Demo navigation action.
This follows checked Highlight101; the complete application goal remains active.

## Governing behavior and implementation choices

Read product/product-spec, authoring-spec/Demo authoring, distribution-spec,
architecture, themes/component atlas/screen inventory/design reference. The target
specifies rich text, placement, contrast and accessible text. Reuse the established
Document rich-body grammar and installed Tiptap/Yjs integration: paragraphs,
headings2/3, hard breaks, bold/italic, lists and existing safe absolute body links.
No arbitrary HTML, scripts, new fonts/colors, forms or analytics are introduced.
No explicit Open security/privacy/retention decision is resolved by this slice.

Canonical `DemoTextNote`: id, type=text, title, body=DraftBody, rect, enabled=true.
A required visible Name supplies rail/selection/region identity; rich body remains
readable to assistive technology rather than being replaced by an aria label.
Use existing Highlight scalar-name validation and CTA finite positive bounded
source rectangle rules. Native records retain title Y.Text, body Y.XmlFragment,
rect Y.Map, permanent Screen owner and managed deleted flag. Hidden records remain
strictly validated and count toward existing record/encoded/canonical budgets.
A new note starts with the standard empty paragraph and a visible Name; authoring
prose then follows existing independent native rich-body collaboration, preserving
peer text through actor Undo. Geometry settings remain separate reviewed semantic
commands; they do not rewrite or couple peer prose. Initial foundation freezes all
raw note writes until those exact admission/history paths are implemented.

An opaque themed surface/foreground/border preserves text contrast. Render the Name
and safe body in a named, keyboard-reachable scroll region when content overflows;
never shrink prose into unreadable text or discard overflow. Exact source-relative
geometry stays canonical across stage zoom/viewport changes. Any stage-fit minimum
for readable controls must be explicit presentation, not stored geometry repair.
Dedicated populated/long/empty/loading/failure desktop/narrow Doop references are
required before corresponding UI implementation. Reuse existing shared controls,
body toolbar and rectangle handles; no new dependency/general primitive planned.

## Small checkpoints

1. Strict visible/retained model, trusted bounded empty-body insertion, raw/native
freeze and full parent causal ownership. Preserve Guide/CTA/Highlight canonical
bytes, mixed order, parent lifecycle and copied independent containers. Update
readiness/navigation/history/private/current/historical/public renderer branches
explicitly; notes add no Next/Finish edge or completion metric.
2. Safe passive stage caption and editor selection after actual Doop inspection.
Verify long rich text, safe links, small rectangles, two source aspect ratios,
all themes, keyboard overflow, overlap and desktop/narrow layouts. This is renderer
proof, not persisted authoring.
3. Dedicated Create/Delete/retained inverses, exact actor UUID GET recovery,
authority/revision/source/latest/foreign-effect fences and atomic Draft/History/
Audit/media/receipt persistence. New migrations are source only until a fresh
owned acceptance cohort is reviewed; no production migration or denied057/058.
4. Visible-only native title/rich-body admission with retained XML/text identity,
hidden/tombstone freeze, own native history and peer-preserving Undo; separate
rectangle Save/inverses. Shared root chronology stays100 grouped actor actions.
5. Mounted Create/body/Delete/settings UI: local placement, Cancel focus, exact
current review, stale/failure proposal retention, locked pending/unknown and Check,
private clearing on lost access, source media readiness and generation retirement.
Fresh actual two-account acceptance reconciles independently declared state and
exact history/audit/receipts/native identities/media claims. Close owned resources
before their immutable deadline and retain evidence outside Git.

## Verification and exclusions

Use the tdd skill for meaningful strict model/raw boundary/parent/copy regressions;
confirm realistic RED before implementing. Run focused affected tests and required
bun run check after code edits. Inspect actual browser desktop1280×800 and
narrow390×844/320 layouts against actual Doop references. Record static/source/
synthetic/SQL/mounted proof separately and leave qualified gaps truthful.

Excludes welcome/finish cards, crop Open semantics, AI, timed actions, new media,
public Link behavior changes, purge acceptance under denied057, capture admission
under denied058, push/deployment. Keep changes in small focused local commits and
preserve unrelated capture-destination test work.

## Preparation

The minimal contract and reuse boundaries above are implementation choices derived
from existing rich-body and Overlay contracts, not shipped behavior. Dedicated
Root inspected actual Doop desktop `4ds0u2_3JY` (1280×800) and narrow
`ped6mZ5HuG` (390×844), after correcting the distinction between caption autosave
and separate position proposals. Both use the original octopus, existing typography,
readable opaque captions, rich-body controls and fixed 44px position actions. Long
caption/settings content scrolls internally; narrow precision fields are below the
fold. Fit, spacing, hierarchy, contrast, alignment, realistic content and branding
were visually reviewed. These populated/long frames are static design evidence;
empty/loading/failure states and actual application behavior remain unverified.
The model and compatibility implementation is now underway; no Text note runtime
acceptance has executed.
