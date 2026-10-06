# Slice100: Demo CTA authoring and playback

Status: planned; source/design audit completed. CTA does not ship yet.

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
