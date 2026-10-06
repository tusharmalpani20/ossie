# Slice100: Demo CTA authoring and playback

Status: native model, mixed-Overlay compatibility and prepared playback verified;
CTA authoring commands and editor interactions remain incomplete.

## Purpose and contract

Authorized Project editors add a real call-to-action button to a screenshot,
position/resize it directly, edit its label/accessibility/style, choose existing
Next/Screen/Chapter/URL/Finish destinations and preview what viewers will do.
Admin/Owner alone publish/manage Links. Reuse existing permission, safe outbound
URL, immutable Publication, protected media, actor100 Undo and durable Audit rules.
Read product, permission matrix, Demo/authoring and distribution boundaries,
relevant collaboration/Guide architecture, themes, atlas and screen inventory.
Root inspected actual CTA Chapter desktop/narrow6NZ5lMhQw3/NG7kqoyXFn,
invalid URL5viLK8mchf/B4TQVAarPn, and Screen pickery7l5VcN3_f/0_VAKTnRaE.
CTA uses the existing shared Button, destination fields, Select/Radio/Input,
Dialog/narrow sheet and virtualized outline. No new primitive/dependency is needed.
Additional empty/loading/recovery/placement references must be inspected or added
before corresponding new UI acceptance; existing frames do not prove behavior.

## Native schema and compatibility first

Keep the existing shared overlays map and per-Screen overlayOrder. Add explicit
DemoCta and DemoOverlay union, preserving Guide materializer/JSON key order and
absent defaults byte-for-byte. CTA canonical fields: id,type:'cta',title (button
label),accessibleText,rect:{x,y,width,height},trigger:'click',enabled:true,
destination (existing destination grammar),style:'primary'|'neutral'. New CTAs
have native Y.Text labels, retained rect/destination maps and required native
screenId/deleted ownership. Positive finite normalized rectangle stays wholly
inside source bounds; no arbitrary CSS, colors, scripts or new triggers.

Dispatch strict visible AND hidden validation by type. Guide record scans and
lookup/edit helpers must filter/reject CTA IDs. Mixed Overlay duplication makes
fresh nested containers and IDs, remaps self-Screen destinations, and preserves
original media. Replacement/removal/restore retains full CTA membership/payloads.
History, playback, navigation/readiness and raw collaboration must discriminate
by type. Initially freeze all CTA native changes until the authorized edit path
and native actor preflight are implemented; canonical decoding is not permission.
Do not permit raw structural creation/lifecycle/destination/geometry writes.

## Durable commands and editor

Use bounded CTA-specific lifecycle/save/proposal/receipt/controller files,
following existing atomic semantic admission, room-tail/lease, authorization and
exact actor/UUID GET recovery. Do not widen the existing Guide wire grammar.
Create binds reviewed Screen/source image, revision and exact adjacent Overlay
gap; delete retains complete unit; inverses preserve original payload/actor/causal
anchor and latest-own UUID. Save freezes owned rectangle/style/destination fields,
preserves unrelated peer labels and uses fresh review after overlap/offline.
Atomic encoded state/projection/revisions, History/Audit, protected references,
receipt and causal watermark precede broadcast. Any schema migration/runtime
fixture requires separate reviewed scope; do not execute denied057/058 resources.

Reuse native label autosave/actor chronology with explicit CTA label targets and
strict retained-container guards. Add truthful CTA audit counts/history details.
CTA actions join pending/unresolved, generation retirement, exact unknown Check
and all existing editor preparation/publication/preview/navigation gates.
One stage mode handles placement/movement/resizing, with source-relative geometry
shared by stage/inspector, visible handles, keyboard Arrow nudge/Shift precision,
documented resize controls, numeric fallback, pointer cancellation and Escape.
A drag release groups one meaningful change; zoom only changes local view.
Desktop inspector and narrow sheet preserve focus, scroll and44px actions.

## Playback and validation

Render real themed Button/explicit safe outbound link, distinct from editor
selection. Reuse transitionDemoPlayback and actual-path Previous, explicit Finish,
existing public completion callbacks and immutable snapshot media. No CTA metric
or new visitor data. Readiness names exact CTA label/accessibility/navigation
issues. Both private current/historical and public/embed playback share rendering.
Keep current cropped-Screen presentation rejection; this slice does not resolve
Crop-excluded Guide/CTA behavior, capture admission or active capture batch Undo.
Highlight/Text/welcome/finish card authoring remains subsequent full-goal work.

## Verification and completion

Use tdd for mixed Overlay decoding/retained ownership, legacy canonical bytes,
Guide API rejection of CTA IDs, duplication/remapping and replacement restoration.
Check raw-update denial, native label ownership, causal foreign round trips,
semantic stale/unknown/recovery/actor inverses and atomic receipt/History/media.
Verify source rectangles at two aspect ratios, drag/resize/keyboard/zoom,
all destination paths, publication blockers and private/public playback in real
browsers at desktop/narrow widths against Doop. Run bun run check for code changes.
Initial schema/compatibility checkpoint remains preparation until full authoring,
server commands and actual acceptance are complete. Use small local commits,
preserve unrelated capture tests and every denied action; no push/deploy claim.

## Preparation checkpoint104 — 2026-10-06

Strict visible/hidden CTA decoding, source rectangle validation, native lifecycle
helpers, Guide-only edit guards, mixed copying/replacement, readiness and retained
history rendering are implemented. Raw CTA changes remain frozen; no CTA route,
migration, authoring tool, placement/resize interaction or durable receipt exists
yet. The full vertical feature above remains required.

The actual production player composed with synthetic landscape/portrait media
passed native Next, Chapter and Finish actions at1280×900 and390×844; narrow Next
also passed focused Enter activation. Explicit outbound anchor attributes were
inspected without opening an external destination. Browser QA exposed fragmented
labels in tiny source rectangles; display fitting now measures real label width
and Button padding, keeps44px targets within the stage, and leaves canonical
geometry untouched. Long labels wrap at stage width. Authored overlap can still
overlap another Overlay; this checkpoint does not define overlap avoidance.

Independent evidence checks21 assertions for bounds, horizontal overflow, safe
anchor attributes, unchanged source rectangles/Drafts and one exact Finish
callback per journey. Final stage-scoped axe4.12.1 reports19 passes, zero
violations and zero incomplete checks. This proves composed rendering/callbacks,
not actual API authorization, SQL History/Audit, publication or analytics writes.
Artifacts: `/tmp/ossie-demo-cta-composed-104/{verification.json,verify.ts,
desktop-fixed.png,narrow-fixed.png,*-fixed-geometry.json,*-fixed-finish.json,
axe-fixed.json,identity.json,terminal.json}`. The source was rebuilt once within
the same fixed ten-minute runtime after the label fix; the runtime was never
extended. Owned browser closed; identity-verified guarded runtime close ended
with exit0. Setup103 failed to bind under the sandbox and was not reused.

Final focused checks pass54 tests/221 assertions across eight model/server/client
files (`/tmp/ossie-cta-focused-final-100.log`). Removal at the retained canonical
limit and restore at the encoded-state limit reject without caller mutations.
The final required `bun run check` passed (terminal exit0), recorded at
`/tmp/ossie-cta-workspace-check-atomic-final-100.log`. No new dependency was added.
The existing build chunk-size advisory remains; it does not fail the check.
Local code checkpoints: f710342 (model/preflight),48655b2 (shared compatibility),
26ac664 (server guards),b425309 (player),450ab07 (retained/editor decoding).
