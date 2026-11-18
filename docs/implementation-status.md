# Implemented behavior

[Plan216](../plans/216-ossie-mcp-release.md) adds the configured Ossie MCP
server and Agent Connections to the existing portal. Local acceptance covers
normal HTTPS startup, all 18 tools through Codex, all six portal themes,
private citations and export delivery. The
[completion ledger](../plans/216-ossie-mcp-completion.md) records the exact
client versions and remaining external acceptance.

[Slice184](../plans/184-content-lifecycle-app-acceptance.md) verifies actual built
App whole-Document and whole-Demo Delete/title/Done → Deleted collection →
Restore/Done → Active/editor reopening. Selected native checks pass1/249 and1/250;
required workspace67179 passes all types and both builds. Exactly two lifecycle
writes per kind produce sealed actor/UUID receipts, linked Audits, lifecycle1→2→3
and Project+1 per action. Full Draft/History/native identity, media bytes/claims
and earlier Publication/Link/operation rows remain exact. First peer close4004,
fresh post-Restore sync and anonymous Link/media200→404→identical200 pass. Root
reviews desktop/narrow confirmations against Doop and independently observes
exact schema/storage/profile/process cleanup. Native lifecycle actions are
separate from API capture/Publication/Link setup; no installed extension or
expiry/purge/race coverage is claimed. Narrow collection/editor content needs
normal scrolling. Fixture/setup oracle mistakes are corrected without production
changes, recorded in the plan and committed locally as `3e96123e`. Current release
verification and recorded installed-extension/PDF/remote-push boundaries remain;
the full goal stays active.

[Slice183](../plans/183-demo-crop-editor-playback.md) implements saved-Crop editor
rendering, private playback, protected original review, local Apply/proposals and
explicit Save/Clear with guarded actor Undo/Redo. Actual App acceptance verifies
six saved/inverse transitions, local-only Cancel/Apply/Discard, source-relative
clipping, preserved media/native identity and earlier immutable rows. Separate
actual-App checks verify distinct-Member stale review, real original-file503/Retry,
and qualified injected-response recovery: same-UUID GET confirms a committed
save without resending; confirmed absence requires fresh review, new Apply and a
new explicit Save. A genuine clipped Retry defect is corrected in `3deb08dd`;
recovery evidence is saved in `f463e961`. Final required workspace check80293
passes. Root reviews desktop/narrow renders, exact receipts and independent
schema/storage/profile/process cleanup. The plan qualifies dense synthetic
Overlays, scrolling and viewport captures. Valid cropped immutable publications
and private/public reading now pass focused client/shared78/730, real HTTP/SQL
23/497 and required workspace40544. Mounted public iframe acceptance1/106 verifies
literal crop geometry, keyboard Finish and earlier immutable/original conservation;
its narrow240px iframe requires normal scrolling to reach the stage. Exact cleanup
is independently checked. Actual-App Cancel/late original delivery and guarded
proposal Discard→Overview→Back now pass1/178 at desktop/narrow with zero saved
changes, independently checked cleanup and required workspace91006. Same-URL
image reads may coalesce; actor/generation replacement is not claimed. Actual App
Guide Fix at390/320, correction/Undo/Redo and Publish/private reading now pass1/362
with exact immutable source/receipt/Audit/claim pins, projected Guide geometry,
independent cleanup and required workspace24571. The Crop in that case is API
setup; public Link creation is separately verified. Broader initial-product native
integration and device/theme/touch/release acceptance remain. No whole-app
completion or remote push is claimed.

[Slice182](../plans/182-project-creation-owner-lifetime.md) fixes stale shared
Project creation callbacks in `bfe48369`. Actual App1280/390 acceptance1/302
verifies real delayed201/422, current route/focus/fields, first-invalid validation
and same-UUID recovery without duplicate creation. Four declared atomic Project/
Owner/Audit/receipt commits conserve prior rows. Existing API1/20 and final
required check67527 pass; root and independent reviews inspect actual renders/
receipts. Exact cleanup confirms main72/latest072, leases0 and isolated schemas0.
Separate Organization-switch/auth-loss, all-theme/zoom and full design acceptance
remain. Crop integration under the accepted clipping rule and the other full-goal
gates continue; commits remain local.

[Slice181](../plans/181-protected-demo-crop-review.md) verifies actual-hook Crop
review with protected originals1/509, correcting narrow focused-action clearance
in `18ca9b0a`. Local candidates/history/validation/Cancel, genuine initial image
failure/Retry and held-review disposal preserve SQL/peer/native/media/immutable
state. Existing43/1,535 regressions, required check30805 and independent exact
cleanup pass; root reviews actual renders and receipts. Failure viewport1280×577
and narrow painted-result limits are qualified. App Crop Save/player/Publish,
installed capture and broader application/release gates remain. The user accepted
the [rectangle clipping rule](accepted-decisions-2026-10-09.md); its implementation
and coherent Crop integration remain required.

[Slice180](../plans/180-rich-body-link-focus-and-zoom.md) corrects rich-body Link
validation focus in `0588dbee`. Actual desktop acceptance1/156 verifies repeated
rejection, full visible error/address, correction focus and Cancel return without
SQL/peer/native-body changes. Existing body-binding regressions4/56, required
workspace check and exact main72/lease0 cleanup pass. Root inspected actual output.
Six-theme actual200% rich-body acceptance now passes1/2,874 with18 exact saved
Apply/Undo/Redo transitions, live peer/native XML ownership, History/Audit and
immutable media/Publication conservation. Root inspected six validation renders
and receipts; final required check and exact cleanup pass. Preview anchor DOM is
verified, not full painted readability. Crop, installed capture, broader design/
device/accessibility and release gates remain. Tests `a28e8146`; commits local.

[Slice179](../plans/179-dialog-title-close-clearance.md) fixes narrow title/Close
overlap in shared DialogContent (`96418cf3`), using conditional immediate-title
margins that retain caller padding and exclude absent Close/nested slots. Shared
72 cases1/17,997 and actual six-theme200% Demo1/5,735 pass; root checks actual
renders/title receipts and retained178 fields/alignment/focus/18 saved transitions.
Original1491/504, required workspace check and exact cleanup pass; main72/lease0.
This supersedes178's title follow-up, not complete design/accessibility or rich-body
zoom acceptance. Crop, installed capture and supported release remain. Commits local.

[Slice178](../plans/178-demo-invalid-coordinate-visibility.md) corrects clipped
Guide coordinate labels in `31132a84`: natural label sizing and one post-commit
whole-field reveal retain first-invalid focus without repeated focus stealing.
Native1/3,904 verifies desktop, all-six actual200% and390/320CSS full field bounds,
alignment, retained Y focus, zero-write invalid input and the original18 saved
transitions. Original1491/504, required check and exact cleanup pass; main72/lease0.
Root actual render review identifies a separate narrow title/Close overlap to fix.
Complete design/device/accessibility, Crop, installed capture and release remain.
Tests `9e4c6c52` and all commits are local.

[Slice177](../plans/177-demo-editor-browser-zoom.md) verifies actual six-theme
Demo Guide-point editing at Settings200% (`19d3bb0c`). Native1/1,988 proves18
Apply/Undo/Redo transitions, live peer, linked History/Audit and immutable media/
Publication/Link conservation; original1491/504 and required workspace check pass.
Root inspected six invalid renders and54 action receipts; exact cleanup retains
main72/lease0. Native vertical scrolling is permitted. Visual review finds clipped
coordinate labels after invalid focus, requiring a product correction; associated
labels alone do not establish visible-label acceptance. Full design/devices/
accessibility, Crop, installed capture and release remain. All commits are local.

[Slice176](../plans/176-document-editor-browser-zoom.md) fixes foreign-presence
expiry forwarding in the shared Document/Demo client (`56fdc5f3`), retaining the
server's owned-client gate and remote presence rendering. Focused wire3/13 and
actual six-theme Document source editing at Settings200%1/2,245 pass, including18
exact Apply/Undo/Redo transitions, live peer, linked History/Audit and immutable
media/Publication/Link conservation. Root inspected six native validation renders,
640×400CSSpx/DPR2/scale1,44px action bounds and restored100%. Original1501/116,
affected1751/380, server presence3/48 and required workspace check pass; exact
cleanup confirms main72/lease0. This is bounded source-editing acceptance;
whole-app design/accessibility/devices, Demo Crop, installed capture and release
remain. Commits are local and the full goal stays active.

[Slice175](../plans/175-actual-browser-zoom.md) verifies real Chrome Settings200%
through actual Project filters/overview and Media detail in Midnight/Pop. Fixed
browser bounds produce640×400CSSpx/DPR2/scale1; native keyboard/new GETs, full
labels, Download focus and Escape return pass1/380 with unchanged data/bytes.
Keyboard scrolling clears a fractional nearest-focus clip without weakening
bounds. Required check and exact owned cleanup pass; main remains72/lease0.
Fixture `fbf68026` adds no production change; prior three cases are not rerun.
Whole-app zoom/themes/devices, Crop, installed capture and release remain.

[Slice174](../plans/174-fresh-https-invitation.md) composes fresh locked install/
build with production entry behind local nginx HTTPS and normal invitation-URL
signup/explicit acceptance. Actual1/23,917 verifies all73 migrations, exact served
artifact bytes, one Member/four Audits/no Project grants, scoped404s, authenticated
wss and immutable public media/Embed. Required check, source conservation and
exact owned cleanup pass; main remains72. HTTP/wss CA trust is distinct from
browser certificate bypass. Clipboard interaction, public certificate/platform
support, installed capture, actual200%zoom and full release remain unverified.

[Slice173](../plans/173-media-theme-panels.md) themes Media cards/state panels and
the explicit Download anchor, correcting the observed32px filename action and
retaining44px Download targets. Actual six-theme1280/320 populated/detail/empty,
native focus/retry and protected original HTTP acceptance passes1/895; earlier
collection/management cases passed separately. Exact media bytes/metadata and
tenant access are conserved; required check and owned cleanup pass. Native disk
downloads, full design/device/contrast, Crop and release acceptance remain.

[Slice172](../plans/172-project-role-badge-contrast.md) fixes Midnight settings
role text from1.47:1 to11.34:1 through two shared CSS foreground declarations
(`eb011365`), preserving the Organization-heading secondary-ground treatment.
Native2/4,743 verifies48 opaque role badges across six themes desktop/320px, all
at least7.94:1, retaining prior interaction/data checks. Root inspected actual
Doop/runtime evidence; required check35068 and cleanup/main72/lease0 pass. Broader theme contrast,
design/devices, Crop, installed capture and release remain; full goal continues.

[Slice171](../plans/171-project-management-theme-panels.md) applies theme widths
to outer Project settings/conflict and lifecycle danger/recovery/icon rules
(`d94014bd`), preserving thin insets and policy emphasis. Native2/4,359 retains
earlier checks and verifies six-theme desktop/320px settings, Delete/Restore
review Cancel, and one actual synthetic deletion with exact row/Audit changes.
Root inspected Doop/runtime evidence; required check83933 and owned
cleanup/main72/lease0 pass. Conflict/
denial are source-only; confirmed Restore, broader design/devices, Crop, installed
capture and release remain. All changes are local; full goal work continues.

[Slice170](../plans/170-project-overview-theme-panels.md) applies saved theme
widths to Project overview cards and loading/failure panels (`19aee514`). Native
1/3,300 verifies six-theme desktop/320px populated/empty, selected controlled
loading/failure/Retry, navigation and conservation, retaining168/169 checks.
Root inspected actual Doop/runtime renders; required check19450 and exact
cleanup/main72/lease0 pass.
Real denial, broader design/device/contrast, Crop, installed capture and release
remain. All changes are local; the full application goal continues.

[Slice169](../plans/169-phone-project-filter-widths.md) gives Project filters a
full-width row through420px (`34ddf508`), including embedded Overview Role/Sort.
Actual six-theme320/390 full-label, keyboard, genuine GET/count/order and saved-data
checks pass1/2,648;421–640px two-column and desktop flex remain. Original collection
state checks are retained. Root inspected actual Doop/runtime renders. Final
required check38781 and exact cleanup/main72/lease0 pass. Fixture `04432718` and
all commits are local. Wider option truncation, broader decoration/device/contrast,
Demo Crop, installed capture and release acceptance remain; goal stays active.

[Slice168](../plans/168-collection-theme-borders.md) corrects three existing
collection/Organization overview decorative rules to shared theme border geometry
in `2eb40044`. Intended native RED reproduces Midnight2px versus required1px;
GREEN1/811 verifies all six saved themes at1280/320 and Midnight/Pop loading,
refusal/Retry/empty states. Root inspected actual renders against Doop. Seeded work
is conserved; ten changed appearance operations are accounted separately. Final
required check7751 and exact cleanup/main72/lease0 pass. Shared member/recovery
collateral is source-reviewed only; full layout/contrast/device acceptance and
some truncated collection options remain. This adds no product authority or data
behavior, and the whole application goal continues.

[Slice167](../plans/167-fresh-source-cold-start.md) verifies the exact fresh
Linux x64/Bun1.4.0 install/build through actual cold startup against an empty
dedicated database. All73 migrations,51 served Portal resource byte/MIME receipts,
normal HTTP account/Organization creation and reciprocal Organization isolation
pass1/26,037. Extracted standalone166 regression passes1/23,568; counts largely
repeat file guards. Final original check10659 and exact independent cleanup pass;
main remains72/latest072 with zero leases. This closes the fresh-install/startup
composition gap, not browser/native-extension/TLS or supported release acceptance.
The provisioned158 default was reviewed but not rerun. Local commits
`023a6f3d`/`960e0d31` add test infrastructure only; whole-goal work continues.

[Slice166](../plans/166-fresh-source-dependency-install.md) verifies a fresh
Linux x64/Bun1.4.0 source install/build with an empty private cache and206 locked
packages, native Sharp pixel checks, four copied workspace typechecks and both
builds. Font/data notices and generated assets are checked; source digests remain
unchanged. Final original required check61496 passes and exact cleanup is verified.
This closes the copied-dependency gap excluded by158; it adds no application
feature, startup/TLS/native-extension or supported-release claim.

[Slice165](../plans/165-cropped-guide-repair-journey.md) verifies the composed
cropped-Guide repair through actual320px Apply and same-mounted1280px actor
Undo/Redo. Exact point/crop/source conservation, three saved revisions with
History/Audit/media claims and authoritative Publish refusal pass native1/97;
adjacent29/159 and HTTP1/21 pass. Required check34268 and exact cleanup pass.
This extends existing validation/repair-focus evidence, with no production change.
Cropped playback remains unavailable; rectangle policy and release work remain.

[Slice164](../plans/164-textarea-semantic-error.md) fixes the shared Textarea
invalid-color override in `b3397f6`. An intended native RED reproduces hardcoded
red instead of the Midnight error token; GREEN1/1408 proves the semantic colors
across six themes and nested scopes with all163 guards retained. Root reviewed
actual output, required check3228 passes and owned resources are cleaned. This
style-only control fixture adds no App propagation or complete accessibility claim.

[Slices162/163](../plans/162-dark-capture-attachment.md) locally correct shared
Dialog display typography and preset border geometry (`a0d4352`). Actual Midnight
App/Popup/HTTP/collaboration/SQL capture recovery and attachment pass1/398;
default Pop regression passes1/151. The separate control-only six-theme desktop/
320px and nested-scope fixture passes1/1212. Root reviewed actual renders; final
required check99961 and exact cleanup pass. Counts overlap existing contracts.
Broader application theme/layout/device/accessibility coverage and other app
borders remain. Textarea invalid color is subsequently corrected in164. See
[plan163](../plans/163-shared-theme-border-width.md) for scope and retained failures.

[Slice158](../plans/158-relocated-source-installation.md) verifies actual copied
Linux/Bun source startup, migrations, resource bytes/MIME and first normal HTTP
account/Organization/Admin creation. The owned test and independent cleanup/main72
observer pass; final required check47309 passes. This uses provisioned dependencies
and development loopback HTTP; clean installs, browser/native capture and supported
release acceptance remain separate.

[Slice159](../plans/159-demo-capture-handoff.md) locally implements Demo Add Screen
Capture at its original Chapter gap, with kind-bound extension preparation,
fresh review and explicit Start. Actual App/extension/HTTP/collaboration/SQL
insertion, next-Guide continuation and guarded Undo/Redo pass1/231; changed-gap,
real denial and selected-scope retirement pass separately. Root desktop/narrow
review and independent main72/lease0/schema/storage cleanup pass. Synthetic native
ports qualify acquisition/permission evidence; installed grants, restart and broad
visual/device acceptance remain. Final coordinated required check22593 passes.

[Slice160](../plans/160-empty-step-screenshot-capture.md) implements saved empty-Step
target reads and fresh pre-pixel Bearer review, a native one-screenshot adapter,
independent PNG save/status receipts and deletion/expiry/purge handling. Backend
HTTP/SQL cases pass across separate commands. Capture-only031 attachment now binds
the stored original receipt and causal fence; two actual SQL cases pass2/142 and
ordinary Library attachment passes11/138. Strict receipt validation, controller
reference freezing and bounded recovery storage pass focused tests. Root cleanup
confirms main72, zero leases and no owned schemas/known storage; migration073 ran
only in isolated schemas. Native/storage ports remain synthetic. The separate original-Document hint reader and fixed-route transport are implemented;
worker Workflow Start now blocks pending screenshot recovery through shared admission.
Focused native/transport/worker harness checks and required workspace check36949 pass.
Single-screenshot Take/Check/Retry/Discard/Return dispatch and recovery enforcement
are now implemented with attempted-before-pixels and durable-before-POST barriers.
Queued storage, account transitions and Return deadlines are guarded. Portal
empty-Step Capture preparation is implemented with native target retirement.
Focused broker/Portal checks pass35/188, plus worker harness assertions; final
required workspace check11706 passes. Extension Popup/SidePanel controls and Portal
Return-to-031 comparison are now implemented in6455b4e/d17ef6c/0e74228/32390e9.
The original-author cookie mapping passes actual HTTP/SQL2/138, including stale
target and deleted receipt refusal with no Draft mutation. Client/controller
checks pass25/122. Actual App/Popup/HTTP/collaboration/SQL acceptance passes1/143
after fixing Return's own redundant readiness refresh in67fbdcb. One pixel/POST,
lost-response Check, explicit Return/Cancel/Attach and native Undo/Redo preserve
the original Step, source/native bodies, media and immutable Publications/Links.
Root reviewed desktop/narrow output; exact cleanup confirms main72/zero leases.
Final required repository check14849 and fixture typecheck84700 pass. Chrome
native/storage ports remain controlled; installed grants/restart and broader
visual/device/accessibility acceptance remain. The plan records the final required
check, separate overlapping counts, retained failures and exact evidence.

[Slice157](../plans/157-document-capture-handoff.md) implements Document Add-gap Capture handoff with fresh
saved checks and explicit extension review/Start. Actual App/Popup/HTTP/SQL
insertion and guarded Undo pass1/146; real signout denial and changed-scope checks
pass separately. Final workspace check1731 and independent cleanup/main72/lease0
pass. Root reviewed desktop/narrow output against Doop. Page read, messages,
session storage and acquisition use explicit adapters; installed grants/worker
identity/storage/restart remain unverified.

[Slice156](../plans/156-public-document-copy-link.md) implements freshly authorized
public Document Copy Link, guarded deadlines and manual fallback (`7c889dd`,
`783e59d`, `498821a`). HTTP1/71, pure21/119, final mounted native1/98 and required
check32157 pass. Root reviewed desktop/narrow output against Doop; exact cleanup
and independent main72/latest072/lease0 checks pass. Clipboard outcomes use an
explicit adapter; compact public mode is not actual iframe verification.

[Slice155](../plans/155-extension-shell-capture-recovery.md) fixes supported narrow
popup overflow (`434b7d8`) and verifies actual Popup/SidePanel recovery (`c45cf58`).
Native1/303 proves retained focus, real ENOSPC and same-UUID recovery with protected
data/media conservation. Synthetic broker/bootstrap checks do not prove installed
Chrome permissions/acquisition/storage/restart. Final required check32157 passes.

Remaining build includes Demo Crop editor/Undo/playback/Publish integration.
Empty-Step and Demo Add Screen Capture have bounded
composed acceptance in160/159. Broader themes/device/accessibility, installed
capture/restart, export/physical storage capacity, self-hosted release and whole-spec
acceptance remain. These commits are local; the whole goal remains active.

[Slice154](../plans/154-real-capture-capacity.md) fixes capture recovery focus
hidden by sticky actions (`95c2c0e`) and verifies real media-full capture recovery
(`f3454b4`). Native1/148 proves whole-button focus survives resize before Tab at
380/320 widths, plus actual ENOSPC503 retention and same-UUID201/replay200 with
exactly one action/asset and conserved protected content/media. Failed reservations
are cleaned. HTTP10/186, controller/storage45/434, bounded retake Review1/4 and
final required check36168 pass. Root inspected actual output against Doop and
independently confirmed exact cleanup/main72/latest072/lease0. This mounts actual
CaptureControls/content CSS; full Popup/SidePanel composition, installed Chrome
permissions/storage/acquisition/restart, physical disks/export temp capacity,
mixed Crop and complete design/device/theme/accessibility/release remain. Small
commits are local; the whole goal stays active.

[Slice153](../plans/153-real-media-capacity.md) verifies real media-full upload
recovery in `0648263`, without a production change. An isolated 8MiB tmpfs reaches
kernel ENOSPC and zero available blocks; native App Check/Retry recovers the same
UUID to exactly one asset/receipt/audit/revision. Existing private/published media
and authoring/publication rows remain intact, and failed reservations are cleaned.
Native1/72, media regressions19/228 and final required check49115 pass. Root reviewed
actual desktop/narrow output against Doop and independently confirmed cleanup,
main72/latest072 and zero leases. This is local Linux upload proof; physical disk,
capture/export capacity, mixed Crop integration, installed recording/restart and
complete design/device/release acceptance remain. The whole goal stays active.

[Slice152](../plans/152-demo-caption-readability.md) corrects focused caption
action occlusion (`3702303`) and provides complete passive current-Screen Text
notes below uncropped screenshots (`cef8805`). Actual private Preview/public Link
native1/291 passes both saved Overlay orders at1280/390/320: Guide/CTA hit priority,
full rich prose/empty titles, native keyboard link visibility, Finish/Restart and
controlled image failure/loading retention. Exact saved data/media remain intact;
public3view/6reached/3finish and durable analytics reconcile separately. Pure17/103,
final required check10130 and independent cleanup/main72/latest072/lease0 pass.
Root inspected actual output and additive Doop frames. Mixed Crop rules remain
pending; direct other-context/device/theme/zoom/accessibility and installed capture/
storage/release checks remain. Small commits are local and the goal stays active.

[Slice151](../plans/151-export-source-link-contract.md) corrects source/body URL
validation in HTML/PDF (`3a38c87`) and Markdown (`c579acf`) exports. HTML retains
literal accepted source spelling; Markdown serializes an equivalent destination.
Body URL rules and immutable content/media remain unchanged. Focused48/249,
native PDF16/85 and required check96705 pass. Actual capture-bootstrap canonical
output at1280/390/320 and4-pagePDF verifies both links, visible keyboard focus,
exact input/media conservation and owned cleanup. Root reviewed actual outputs
against existing Doop direction. No new saved-Publication/HTTP authority claim
is made; neutral Markdown rendering is reader controlled. Demo caption readability,
mixed Crop, installed capture, complete design/device/theme/accessibility and
storage/release acceptance remain. Commits are local; the whole goal stays active.

[Slice150](../plans/150-current-document-source-editing.md) fixes DocumentReader
omitting accepted source URLs with surrounding spaces (`8160863`). Sources use
the existing source scalar validator; literal href/text and rich-body grammar
remain distinct. Current full-App native1/116 verifies390/320 proposal retention,
invalid no-save, Apply/Clear/Undo with three exact actor-linked durable/peer saves,
current preview/saved inspection and unchanged old Publication/Link (`62cc822`).
Public1view/1reached analytics are reconciled separately. Focused reader25/165,
required check25958 and exact cleanup/main72/latest072/lease0 pass; root inspected
actual narrow source states against Doop. HTML/Markdown/PDF source guard mismatch
is corrected in151. Complete themes/devices/design, Demo caption
readability, mixed Crop, installed capture and release remain; goal stays active.

[Slice149](../plans/149-six-theme-demo-composition.md) verifies current six-theme
Demo editor/public composition (`a03ec4d`). Actual App/HTTP/PostgreSQL native1/504
passes at1280/390/320, including loaded fonts, CTA proposal handles/Cancel/focus
and independent internal/current public choices on one immutable Publication/Link.
Saved content/history/media are conserved;12 explicit Admin appearance changes
and6view/6reached analytics writes are reconciled separately. Required check86622
and exact cleanup/main72/latest072/lease0 pass. Root inspected actual captures
against Doop direction. Narrow fitted CTA/note overlap remains observed; computed
colors are qualified diagnostics, not a complete accessibility audit. Document/
extension themes, broader states/devices, mixed Crop, installed capture and release
remain. Commits are local; the complete application goal stays active.

[Slice148](../plans/148-explicit-server-binding.md) locally validates
`SERVER_BIND_ADDRESS` before SQL and explicitly binds the upstream; default
127.0.0.1 suits the same-host HTTPS proxy (`f5b45c0`). Generic invalid configuration
refuses startup; canonical public origin remains independent. Actual final
config/entry36/315 proves owned default/explicit IPv4 and IPv6 loopback sockets
(`29a6b3c`). Real production PostgreSQL/nginx HTTPS/wss1/77 passes (`725b1ea`),
with secure sessions, canonical URLs and immutable public media. Required
check17593 passes; exact disposable database/private files/runtime cleanup
confirms main72/latest072/lease0. Wider/container/remote layouts, firewall,
supported platforms/package/OS failure, installed capture, mixed Crop and
complete design/application checks remain. Commits are local; goal stays active.

[Slice147](../plans/147-demo-overlay-stage-position.md) locally adds direct
saved CTA/Highlight/Text note stage position entry via selection-relative Edit
position, double-click or F2 (`7a14cce`, `42c290f`). Existing guarded settings,
review and author Undo own the proposal; public activation stays separate.
Cancel restores visible scoped focus; active handles render above saved captions
and buttons (`202c498`). Native full Demo10/705 passes; final affected2/376 proves
actual pointer/keyboard handles and cancellation at1280/390/320, with one real
Text note Save/Undo and declared history/audit conservation. Tests are saved in
`af82ca7`; required check54773 and exact cleanup/main72/latest072/lease0 pass.
Root inspected actual final desktop/narrow captures against Doop. Complete design,
all themes/devices/zoom/touch, actual retirement timing, mixed Crop, installed
capture and supported release remain. Commits are local; the whole goal stays active.

[Slice146](../plans/146-portal-build-readiness.md) locally withholds readiness
for incomplete manifest-declared portal builds (`19e58e5`, `d8453e1`). The
once-owned read-only probe binds actual index module/styles to bounded Vite
metadata and checks all declared files under the existing service deadline.
Real emitted-output loss/restoration10/148 and focused readiness/validation14/111
pass; final required check59582 passes with existing chunk warnings. Tests are
saved in `f4ef530` and `7419915`; all owned temp copies were removed and real build
bytes conserved. This proves availability, with explicit non-atomic pathname and
copied-public/integrity/OS failure limits; supported release and remaining whole
application work stay open. Commits are local; the goal remains active.

[Slice145](../plans/145-contextual-demo-editor-tools.md) locally composes
selection-relative Add Screen and contextual Guide/Highlight/Text note/CTA
controls with existing stage-owned zoom (`e354e45`, `7825821`). Selected Overlay
and placement labels derive from current state; one active tool is pressed.
Native1280/390/320 mode/Cancel/Escape/zoom/focus checks preserve exact saved data.
Affected Demo9/568, Cards1/170 and all12 full-App cases pass; actual media loss,
Member denial, peer insertion/Undo, card exclusions and original bytes are covered.
Root inspected actual desktop/narrow controls against Doop. Final required check
64533 passes with existing chunk warnings; cleanup confirms main72/latest072/
lease0/no owned schemas. Native checks are saved in `902195d` and `7fae896`.
Broader complete
design/themes/devices, direct rectangular-overlay manipulation, mixed Crop,
installed capture/restart and supported release remain; commits are local and the
whole goal stays active.

[Slice144](../plans/144-persistent-desktop-editor-header.md) locally keeps shared
Document/Demo desktop identity, actions and plain save summary visible while
scrolling (`5e789b8`, `1720d58`). Detailed status/recovery, presence and help remain
normal flow; narrow headers remain normal flow. Measured viewport clearance has
owned resize/breakpoint updates and route cleanup. Full-App12/516, actual Document
disconnect/reconnect1/115 and Demo header1/61 pass, with menus, Rename focus,
Preview/history retirement and retained saved state verified. Root inspected real
desktop/narrow/recovery results against Doop. Final required check51791 passes
with existing chunk warnings; cleanup confirms main72/latest072/lease0/no owned
schemas. Complete design/themes/devices,
mixed Crop, installed capture/restart and supported release remain; the full goal
stays active. Commits are local.

[Slice143](../plans/143-demo-chapter-insertion-boundaries.md) locally adds explicit
Chapter-end and Demo-end controls (`289b1ea`, `2454f1a`), including empty Chapters,
with scoped type/review focus return (`26c3992`). Selection cannot redirect the
clicked gap. Real peer creation invalidates review; explicit fresh review names
the new neighbor and author Undo restores peer state. Focused2/81, seven affected
Demo cases plus corrected numbering1/37, and Cards1/161 pass. Required final
check41430 passes with existing chunk warnings; exact cleanup confirms
main72/latest072/lease0/no owned schemas. Native checks are saved in `c1d7d17`,
`4be4262` and `92ddc66`; root inspected actual Doop/runtime controls and reviews.
All commits are local. Full design/themes/devices/zoom/touch/OS IME, mixed Crop,
installed capture/restart and supported release remain; the whole goal stays active.

[Slice142](../plans/142-demo-outline-thumbnails.md) locally adds canonical numbered
protected Screenshot previews and media-free Welcome/Finish previews to the
desktop rail and accessible narrow picker (`3e5575f`, `9501c57`). Explicit sibling
Retry keeps keyboard focus and uses the existing owned authority check. Native
numbering/recovery/real Member denial2/81, Cards1/161 and prior media-lifetime1/35
pass at1280/390/320 with conserved Content/history/media/analytics for navigation.
Tests are saved in `9c1b33f` and `100bfb4`. Required final check4773 passes with
existing chunk warnings; exact cleanup confirms main72/latest072/lease0/no owned
schemas. Root inspected Doop and actual numbering, failure, recovery and card
captures. Source-image thumbnails do not establish mixed Crop presentation.
Complete design/themes/devices/zoom/touch, genuine OS IME, mixed Crop, installed
capture/restart and supported release remain. Commits are local; the full goal
stays active.

Updated 2026-10-08. Specifications and Doop frames remain targets unless listed here with runtime evidence.

## Failed upgrade rollback acceptance — slice123

[Plan123](../plans/123-failed-upgrade-rollback.md) verifies actual startup
failure after pending migration DDL, complete pending-transaction rollback,
unchanged saved rows/media-directory identity and successful repaired retry
with authenticated Document/Demo reads. Actual1/118 and required checks pass;
owned schemas/temp roots/child listeners are removed and main72/lease0 remains.
This verifies existing behavior; it adds no runtime/UI migration or supported
release claim. Committed-upgrade downgrade and broader storage failures remain.

## Supported capture Retake — slice122

[Plan122](../plans/122-capture-retake.md) mounts one-shot Retake on the original
live capture tab with explicit comparison/choice, protected private recovery,
immutable source associations, original media retention and no restarted tab
authority. Candidate selection preserves reviewed position/instruction and
resets old-image marks/redaction/description for review before Finish. Root
focused117/985, real new/existing Document/Demo Finish8/220, mounted native
Review/Controls7/63 and required workspace checks pass. Cancellation, late Arm
authority loss and restored paused-choice defects are reproduced and fixed.
Doop420/320 frames and all final browser screenshots are inspected. Native
component receipts are synthetic; installed Chrome permission/recording/restart
composition remains required, along with Crop and broader release acceptance.
Owned SQL/media/browser fixtures are removed; main72/lease0 is unchanged.
Small commits through `17ca741` are local; the complete goal remains active.

## Actual App Document Share/download — slice121

[Plan121](../plans/121-mounted-document-share-download.md) verifies Project
Shared Links → Details → Share Export with actual compiled App/HTTP/PostgreSQL
and native explicit Download. Root3/529 verifies both-source/all-format artifacts,
read-only conservation, missing-media repair and revoked Member denial/clearing.
`1b03f9b` fixes native keyboard focus clipping beside the footer; desktop/narrow
Tab sequences and all PDF pages are inspected. This entry needs no editor lease;
editor entry, preparation Cancel/failure variants, full themes/device/accessibility,
Crop, installed capture and release remain separate. Owned fixtures are removed,
main72/lease0 remains. The full goal continues with local commits.

## Live private media readiness — slice120

[Plan120](../plans/120-live-media-readiness.md) withholds ready when the live
private media directory becomes missing, non-directory, symlinked, insecure or
inaccessible. The read-only probe shares the SQL/lease deadline and retains actual
pending filesystem ownership; it changes no media/SQL. Root35/234 and actual
fresh PostgreSQL entry1/29 verify safe status, real non-root permission loss,
independent liveness and restoration. Workspace checks and exact owned cleanup
pass; main72/lease0 remains. Disk capacity/full/readonly-mount/stalled-filesystem,
retained-file availability and broader release remain separate. No UI change,
remote push or deployment is claimed.

## Current Document export source integration — slice119

[Plan119](../plans/119-current-document-export-sources.md) verifies saved cover,
compound emoji and language through real immutable Publish/review/prepare in
PDF, packaged HTML and packaged Markdown. A later admitted native Draft update
clears cover and changes metadata without changing the exported Publication.
Root current-source1/125 and existing route11/213 pass; native PDFs and all six
pages are inspected. Complete94-table/four-file pins remain identical; missing
historical cover fails safely while current Draft still exports. Fresh removed-
Member denial, owned cleanup, main72/lease0 and required workspace check pass.
Production code/UI remain unchanged; current full App Share/download and wider
mixed-feature/platform acceptance remain separate. Commits are local.

## Compact Workspace shell — slice118

[Plan118](../plans/118-compact-workspace-shell.md) records the compact branded
header, desktop rail, narrow bottom navigation and searchable Workspace menu.
Existing shared controls/theme tokens and Organization/session/editor guards
remain central. A real double-guard defect is corrected: an accepted dirty
Appearance switch now leaves for Projects before its single session write.
Root actual App/SQL/browser4/266, creation/recovery3/107 and required workspace
checks pass. Normal session
refresh retires an open removed-Organization menu while preserving other
authorized Organizations. Desktop/390/320 and six scoped theme checks pass,
with zero axe violations and six retained narrow subtitle contrast incompletes
supplemented by opaque/visible11.49–16.71:1 checks. Shared narrow sheet and
collection-body differences, native zoom/touch and broader acceptance remain
qualified. Main72/lease0 and owned cleanup are verified; all commits are local.

## Capture True Redaction — slice111

Source-bound canonical proposals and strict receipt validation are implemented.
The extension-authenticated server creates an immutable pixel-removing capture
derivative, recovers the same actor/UUID outcome and serves its protected thumbnail.
New Document/Demo Finish selects only the exact original-action receipt; existing
Finish shares that guarded resolution. Original capture associations stay unchanged.
Discard/expiry, explicit asset deletion and Project purge include derivative claims,
private receipt scrubbing and minimal cleanup identities. Real HTTP/SQL pixel,
replay, retention and rollback evidence is recorded in [plan111](../plans/111-capture-true-redaction.md).
Protected storage/transport and controller restart recovery are implemented with
modeled tests: durable intent before POST, exact GET-only recovery, receipt/digest
acceptance, pending-work gates and selected Finish reference cleanup. The extension
broker now dispatches exact trusted Create/Check/derived-preview messages with
paired authority/record fences. Production review now mounts source-relative
area drawing, explicit Create/Check and separately verified derivative selection;
changing selection invalidates earlier Finish/destination review. Actual-component
browser regressions pass15/70 and required workspace checks pass. Controlled
composed browser checks are recorded separately in plan111. Installed-extension
and wider release acceptance remain. Real
existing-Draft Document/Demo HTTP/live-service checks now verify exact derivative
selection, retained media/history, replay and peer-preserving guarded batch inverses.
Migration071 has disposable-schema evidence and is applied to the approved local
database after a private validated backup; all90 original table rows remain
unchanged. No deployment or full-application completion is claimed. Earlier
unmounted statements describe previous checkpoints.

The [current requirement/code audit](implementation-audit-2026-10-06.md) separates
built paths, missing functionality and pending acceptance. It supersedes informal
completion percentages and stale intermediate status statements below.

## Whole-Content public recovery acceptance — slice087

Actual HTTP/PostgreSQL checks now verify populated Document/Demo Publish/Links
through managed Delete and Restore. Public copy and all media variants are denied
generically while deleted; Restore returns exact active copy/bytes while revoked
or expired Links remain unavailable. Original Draft/History/media/Publication/Link
rows and claims stay unchanged, and exact recovery adds no writes. Independent
root2/188, required workspace checks and cleanup audit pass. [Plan087](../plans/087-content-lifecycle.md)
records the disposable local scope and remaining race/purge/UI/release limits.

Mixed Project purge now additionally passes independent real HTTP/SQL1/224:
redacted Document/Demo Drafts, Publications/Links, analytics and lifecycle receipts
roll back completely on an injected future FK, then purge on retry with private
receipt scrubbing, retained slug reservations and drained file jobs. Another
Project's full rows/receipts/bytes/public copy stay unchanged. Deadline advancement
is explicit fixture setup. Required checks and independent cleanup pass; plan087
qualifies remaining semantic-family/socket/resource/release coverage.

## Actual configured startup acceptance — slice089

An opt-in test now starts the unchanged production-config entry against an entirely
separate local PostgreSQL database with documented ULID prerequisites. Real71
migrations, private media probe, health/readiness200, invalid media-root refusal
and child/backend cleanup pass (independent root1/21). Required workspace checks
pass; both exact disposable databases/private connection files are removed and
main071 is preserved. [Plan089](../plans/089-startup-configuration.md) distinguishes
this from TLS/proxy, full assets, ongoing storage, backup/restore and release proof.

## Demo Text note authoring — slice102

[Plan102](../plans/102-demo-text-notes.md) records implemented strict rich notes,
retained Create/Delete and inverses, native Name/body collaboration, actor history,
rectangle-only Save and mounted editor controls. Source/native and required
workspace checks pass. Twenty desktop/narrow Doop authoring/recovery references
are inspected. Terminal synthetic browsers116–119 establish passive rendering,
production controls and retained proposals within their documented limits.

Fresh isolated121 now passes9tests/812assertions through actual HTTP,
authenticated providers and PostgreSQL. It checks full rich payload/native
retention, peer prose through geometry inverses, actor recovery/current authority,
raw/hidden/stale refusals, foreign roundtrip fences, atomic History/Audit/receipts/
media and reached final lease/session rollback. Selected migrations065/066 ran
only in its fresh owned schema, with057/058 excluded. All501 sealed inputs remain
unchanged; matching terminal identities and exact owned cleanup completed before
the deadline.121 cannot be reused. Earlier source-only statements are historical.

Full two-account production-editor browser acceptance is still pending in fresh
122 source preparation. Multi-Chapter barriers, broader generation/access/media
failures and public integration remain unverified. This does not establish
application-schema migration, arbitrary-SQL privilege isolation, deployment or
complete-application acceptance. All commits remain local.

## Demo Highlight authoring — slice101

[Plan101](../plans/101-demo-highlight-overlays.md) records strict retained Highlight modeling, frozen native writes, parent causal ownership, mixed copying/navigation, readable history and passive themed rendering. Root focused89/467 and required workspace checks pass. Two populated desktop/narrow Doop targets are screenshot-reviewed. Retained lifecycle/full-settings Save helpers and exact server/room/route wiring are prepared; dedicated history names are checked. Synthetic production-renderer110 verifies desktop/narrow/320px fit,44px hit areas, tooltip scroll/Escape, semantic themes and overlap actions with scoped axe zero violations and qualified contrast incompletes. Fresh actual HTTP/provider/PostgreSQL112 passes7/312 for lifecycle/settings/inverses/recovery/foreign barriers/Unicode/final rollback; owned cleanup is complete. Mounted Create/Delete/Save controls, actor history and current-room gates are implemented and required checks pass. Actual two-account editor113 verifies literal settings Save, GET-only lost-ack recovery, sequential Undo/Redo, retained Delete/Undo, no-op/invalid/cancel focus and desktop/narrow layout. Independent full-payload declarations verify five commits with exact history/audit/receipts/native identities and unchanged protected media. Owned cleanup completed before the deadline. Fresh editor114 additionally verifies confirmed Create/insertion Undo/Redo with retained new native identity, peer-change proposal preservation, explicit fresh review with zero writes, and settings inverses restoring the freshly reviewed peer bundle. Its independent seven-action reconciliation and owned cleanup pass. Broader access/generation/media recovery, touch/zoom and public integration remain pending. No application-database migration or denied057/058 execution occurred. Checkpoints remain local; no push or full-application completion is claimed.

## Document Step source URL editing — slice095

[Plan095](../plans/095-document-step-source-url.md) implements the selected-Step source field, validated scalar command, native admission and causal History/Undo boundaries. Its final actual two-account editor acceptance reaches revision13, with nine actor-linked History/Audit changes, peer review and corrected reconnect readiness. Desktop1280/narrow390/320 screenshots and the corrected source-form accessibility audit were inspected; owned sessions/service are closed. Screenshotless acceptance does not prove image pixels, native touch/zoom or later editor composition. The detailed plan distinguishes the earlier preparation checks from final live verification.

## Project Shared Links collection — slice086

[Plan086](../plans/086-project-shared-links.md) implements mixed Project Links metadata/search/filter/sort/pagination, independent lifetime views, bounded private reads and typed analytics return context. Root focused33/381 and actual HTTP8/173 checks pass. Later [Plan121](../plans/121-mounted-document-share-download.md) verifies actual compiled App navigation through Shared Links → Details → Document Share/Export at1280/390/320, with three tests/529 assertions and exact fixture cleanup. That later acceptance covers this Document entry and download path; it does not establish every collection filter, Demo entry, theme or device state. No deployment, push or complete-application claim is made.

## Shared Link duplication — slice085

[Plan085](../plans/085-shared-link-duplicate.md) records local scoped retained-Publication discovery and mounted both-kind Duplicate review. The immutable chosen copy is verified before an independent Create; bounded requests retain exact UUID recovery and Share/Export/Embed state. Root focused43/332, final required workspace check and bounded native desktop/narrow recovery, real management/full-read loss and original/source/media/zero-visitor proofs pass. Prepared HTML bytes match the emitted Download Blob after fresh authority review. The plan qualifies filesystem-download, native Back, selected-target404, shorter collision screenshot and broader theme/accessibility limits. Owned browser/server are stopped; schema/media/private fixture cleanup remains awaiting explicit user authorization after automatic approval review rejected deletion. Closeout is pending; checkpoints are local.

## Shared Link Rename — slice084

[Plan084](../plans/084-shared-link-rename.md) records the local both-kind internal-name path in Share. Authorized Admins/Owners can rename active, expired or revoked Links without changing public URLs, immutable Publications, expiry/revocation, visitor history or source records. Link revision fences stale Rename/Revoke proposals; exact historical receipts remain separate from current labels. Migration056 preserves legacy facts while introducing bounded latest/immediate-previous Audit validation. Shared UI retains existing Share panels while Rename is open and uses explicit review and GET-only uncertain-outcome recovery.

Required workspace checks pass; root independent actual HTTP/migration26/597 and client35/430 checks pass, alongside delegated affected HTTP76/1,758 regressions. All12 actual Rename Doop frames and bounded native desktop/narrow success, exact unknown recovery, stale revisions, Member/full-access loss, offline gating and focus are reviewed. Confirmed Export bytes survive Cancel/completion and still require fresh Download authority; Embed options remain unchanged. Exact source/media/public payload/original receipt/visitor proofs and owned cleanup are verified. The plan qualifies controlled network cases and remaining full-theme/zoom/touch/accessibility scope. Rename is accepted locally; no production migration, deployment or push is claimed. Duplicate, Project Links collection and remaining complete-application work remain required.

## Per-Document analytics summary — slice079

[Plan079](../plans/079-document-analytics-summary.md) is implemented locally. Authorized Admins, Owners and Members can open a selected active Document summary from read-only details, Share or Project reporting. Existing UTC cohorts and current Link status produce full filtered totals with 25-Link pages: Views, Started, weighted Completion and Completed, plus matching active/total Link counts. Current Document identity and all rows are strictly scoped; unpublished Documents can return confirmed no-Link zero. Revoked history remains readable, while deleted Documents and lost authority disclose no private metadata. Loading/error withhold unverified titles/counts/rows and preserve filters for retry; contextual Project→Document→Link→Back navigation retains dates/status/page.

Required `bun run check` passes with the existing portal chunk warning. Focused shared/controller review passes 14 tests/115 assertions and combined real HTTP suites pass 18/342, including actual cancellation while waiting on a Content lock and retry. Native desktop/narrow checks verify entry, measured 1 view/1 started/1 completed/100% in the runtime fixture, 26-Link pagination, originating Project page recovery, Member entry/loss, unpublished 0/0/dash/0, real locked loading and failed-read retry. Follow-up checks verify narrow empty/error receipts without overflow, Editor Share→summary dialog closure, Enter-submitted invalid dates focusing To while preserving confirmed counts, and keyboard Revoked filtering returning one retained Link with zero visits. Date values used native input setters/events; native date-picker typing is not claimed. Independent source baselines and SQL 1/1/1 activity remain unchanged by private reads.

Scoped narrow populated/empty axe checks report zero violations, 28 passes and one incomplete contrast check; a one-day revoked view reports zero violations, 27 passes and no incomplete checks. Manual inspection confirms daily-table caption/header/cell ink `rgb(31,15,77)` on white at 17.02:1, addressing the reported table contrast uncertainty without claiming all-theme accessibility. Touch, native zoom and all-theme audits remain unverified. Both079 and fresh079b owned fixtures are independently verified cleaned up; the plan records final local acceptance. Eight [screenshot-reviewed Doop summary frames](doop-screen-map.md#per-document-analytics-summary-references--slice079) use separate synthetic 4/4/2/50% data, not runtime fixture measurements. Demo summaries/analytics/distribution, remaining authoring, Link rename/duplicate, appearance and verified deployment remain required. Commits are local; the earlier automatic GitHub push approval rejection remains unresolved.

## Project Document analytics — slice078

[Plan078](../plans/078-project-document-analytics.md) is accepted locally. The Project overview sums independent Document Link UTC cohorts across the full status-filtered set and provides stable25-Link pages with measured per-Link drilldown. Admin/Owner/Member access, revoked/expired history, existing deleted-Document exclusion, weighted completion and exact current-session checks are verified. Loading/error/denial withhold private counts/rows; filters survive retry and drilldown, and external Link URL dates remain coherent. Shared Select controls fit narrow grid fields.

Required `bun run check` passes with the existing portal chunk warning; focused contracts/controllers17/160 and actual HTTP15/283 tests pass. Native desktop/narrow checks cover measured totals, pagination/focus, status/date validation, true zero versus no matching Links, transient failure/retry, actual loading/filter supersession, Member entry/loss and same-Link history traversal. Scoped desktop/populated narrow/invalid narrow axe reports27 passes/zero violations/zero incomplete checks. Immutable source records/originals and owned process/schema/media/authentication/browser cleanup are independently verified. The plan records workspace-chrome, date-picker, touch/zoom and all-theme limits. Demo summaries and analytics remain required with unfinished authoring/distribution, Link rename/duplicate, appearance and deployment. Commits remain local; no push/deployment is claimed.

## Reviewed Document PDF export — slice076

[Plan076](../plans/076-document-pdf-export.md) is accepted locally. Share offers PDF, HTML and Markdown with reviewed immutable Publication or visibly Unpublished saved Draft identity, frozen format options and explicit authority-checked Download. PDF adds shared page/orientation/cover/background/quality controls, safe shared reader materialization, bounded sandboxed Chromium printing and awaited process/profile cleanup. Native tests12/70, focused contracts/controller/HTML27/220, real HTTP10/201 and required workspace checks pass. Actual desktop/narrow keyboard, format/configuration changes, downloads, cancellation/retry, Member loss and unchanged-source proofs pass; all relevant Poppler pages and six theme/font samples are inspected. Paper-mode pixel verification reproduces and fixes dark backgrounds while preserving screenshots. Owned browser/service/schema/media cleanup is independently verified. The plan records reflow, annotation contrast, browser/platform and accessibility limits; [runtime requirements](self-hosting-spec.md#implemented-document-export-runtime) are documented. Analytics, remaining Demo/distribution work and verified deployment remain required. Commits are local pending push authorization.

## Foundation and entry

Shipped in this checkout: Bun workspace/server, React portal/extension scaffold, shared themed controls/fonts/brand assets, local PostgreSQL ULIDs, local sign-up/sign-in/sign-out, digest-backed opaque sessions, Organization creation and selection, and Admin-created copied invitations with explicit acceptance and revocation. Server-side Organization isolation and invitation permissions are enforced. Successful account, session, Organization, membership creation, and invitation changes persist their audit events in the same transaction.

Passwords currently require 8–128 characters; sessions have a 30-day absolute lifetime. Production cookies require HTTPS; local loopback development can use HTTP. Invitation links are role-fixed, single-use, seven-day credentials shown only at creation; accepting as an existing member consumes the credential without changing their role. Uncertain entry/invitation results offer authoritative checks before another mutation. Organization setup includes an editable URL slug as required by the accepted decision.

Evidence: six real HTTP/PostgreSQL tests, 69 assertions, using a disposable isolated schema and four connections; `bun run check`; actual Chromium account → Organization → invitation → new recipient sign-up → explicit acceptance → restricted Member view; server-confirmed revoke; 1280×800 and 390×844 screenshots; keyboard role Select and confirmation focus return; 640×400 reflow (equivalent CSS viewport to 200% desktop zoom). Accessibility checks found no violations on final account invalid, workspace, and unavailable-invitation states. A clipped confirmation sheet and missing invitation main landmark were found and fixed in shared/UI code.

## Projects and collections

Implemented: Organization-scoped Project creation with sole Owner assignment, actor-idempotent creation recovery, authorized search/pagination, measured windowed rows, overview access context, revision-checked name/description settings and independently confirmed slug changes. Owner/Admin identity permission is enforced on every request; Member settings are read-only. Conflicts preserve local proposals; focus/30-second permission refresh and navigation discard guards protect open settings. Mutations and audit commit atomically.

Evidence: 11 HTTP/PostgreSQL tests and 185 assertions; `bun run check`; browser creation, save, real stale conflict, slug confirmation and canceled/confirmed navigation; 121 local synthetic Projects, full-collection search, restored query/page size, six mounted rows on a 100-result narrow page and keyboard End at item 100. Desktop/narrow screenshots and 640×400 reflow were inspected. Settings and collection accessibility audits found zero violations; collection Select contrast required manual screenshot review. See [slice 003](../plans/003-projects-and-collections.md) for frames, scope and limitations.

## Project membership and ownership

Implemented: searchable/paginated/windowed direct roster and eligible candidates; Owner/Admin add/remove and one-Owner transfer, former Owner retained as Member; atomic audit/revision updates, same-tenant checks, fresh authority and serialized uncertain-result recovery. Members inspect a read-only roster. Access refresh clears revoked Project data and removes management controls after role changes.

Evidence: 17 PostgreSQL/HTTP tests, 303 assertions, `bun run check`; two-account browser add/remove/access refresh and transfer/settings authority, including a deliberately lost successful response reconciled from the server; candidate search beyond page one and keyboard windowing using 60 synthetic people; desktop/narrow screenshots. See [slice 004](../plans/004-project-membership.md).

## Organization member administration

Implemented: Admin-only searchable, role-filtered, sorted, paginated/windowed Organization roster; named promote/demote/removal confirmations; stale-role review; serialized uncertain-result checks; last-Admin protection and all-owned-Projects removal guard with searchable/paginated transfer links. Demotion retains direct Project membership/ownership. Removal atomically deletes Organization/direct Project memberships and records audit, retaining content and other-Organization account access. Self-access changes clear private management data. Ordinary Members get a restricted state without private roster identities/counts.

Evidence: 27 real HTTP/PostgreSQL tests, 526 assertions; `bun run check`; actual two-account Chromium promotion, ownership blocker/transfer, self-demotion, removal after deliberately lost successful response, retained other Organization, stale proposal, full collection search and keyboard windowing. Desktop/narrow and 640×400 reflow inspected. Roster audits found zero violations/incomplete checks; dialog audits had zero violations and two manual-review categories. Long Organization labels and shared option-panel overflow were found and fixed. See [slice 005](../plans/005-organization-members.md) for exact frames and limits.

## Invitation collections and recovery

Implemented: Admin-only full-collection ID/creator search, role/status filters, deterministic sort, exact counts, 25/50/100 pagination and windowed rows. Creation operations persist actor-scoped identity without a raw credential; authoritative lookup resolves an uncertain result across reloads. Recovered ready invitations require explicit revoke before replacement. Revoke recovery reads the exact target independently of collection filters. Permission refresh clears private data, URLs and pending operations. Session expiry is rechecked after Organization lock waits across administration and Project routes.

Evidence: 40 real HTTP/PostgreSQL tests, 746 assertions; `bun run check`; real Chromium lost-response creation/revoke recovery, stale acceptance, two-Admin permission loss, copy/hide, full search, query/Back, skeleton/error/Retry and empty states. With 119 synthetic invitations, a narrow 100-result page mounts five rows and keyboard End reaches item 100. Desktop/narrow and 640×400 reflow were inspected; final populated and empty accessibility checks reported zero violations/incomplete checks. See [slice 006](../plans/006-invitation-collections.md) for references, deviations and limits.

## Project deletion and restoration

Implemented: Owner/Admin-only dependency review, exact typed-name and stale revision/count checks, atomic 30-day soft deletion and restoration, management-only searchable/paginated deleted discovery, authoritative status recovery and active-route blocking. Ownership/memberships and unique identity remain during recovery. A bounded maintenance scan purges current owned rows after the deadline and retains only stripped actor/operation tombstones to prevent delayed creation retries recreating purged content. Unhandled foreign references roll back cleanup safely.

Evidence: all four HTTP/PostgreSQL suites pass, 55 tests / 1,046 assertions; the lifecycle suite contributes 11 tests / 271 assertions. `bun run check` passes. Two-account browser deletion/restore, true successful lost responses, stale review, ordinary Member clearing, Owner recovery after Organization demotion and restored Member access were exercised. With 31 synthetic deleted Projects, full search, page two, windowed End navigation and owned-Project recovery links work. Desktop/narrow confirmations and reflow were inspected; audit limits are recorded in [slice 007](../plans/007-project-lifecycle.md).

Document Publications now contribute real dependency counts and retain their claims through soft deletion; Project purge removes immutable copies/claims and scrubs actor receipts before source History/media. Public Links and embeds remain unimplemented, so their dependency counts remain zero. No runtime public-Link resumption claim is made. See slice071 below for isolated publication/lifecycle verification.

## Project Media Library

Implemented: Project-scoped PNG/JPEG/WebP/GIF uploads, immutable private originals, bounded static previews, actual format/decode/size validation, Project-local duplicate reuse, searchable/paginated/windowed collection, title/alt-text revision checks, original download, and Owner/Admin deletion of unused assets. Members may upload/read/edit. Every metadata/byte/operation route freshly authorizes access; removed access clears open private UI. Upload identities reconcile lost responses across reloads without persisting filenames or bytes. A durable cleanup queue handles rollback, deletion and Project purge; storage startup verifies actual write/sync/removal. The internal reference ledger protects future Draft/history/Publication assets, with no fabricated authoring references.

Evidence: five real HTTP/PostgreSQL suites pass, 69 tests / 1,246 assertions; Media adds 14 tests / 200 assertions with real filesystem cleanup, decoder, concurrent upload, expiry, role, reference and lifecycle checks. `bun run check` passes. Real Chromium checks cover four formats, invalid and oversized files, duplicate reuse, 34 synthetic assets, full search/page two, keyboard windowing, stale metadata, lost upload/save/delete acknowledgements, reload recovery, role demotion and removal, authority failure and list Retry. Desktop, 390×844 and 640×400 layouts were inspected. Final populated and empty accessibility checks found zero violations; upload dialogs also require manual review of inert guards/offscreen contrast. See [slice 008](../plans/008-project-media.md) for inspected frames, deviations and limits.

## Extension connection and destinations

Implemented: one verified deployment at a time, independent portal-approved extension sign-in, five-minute proof-bound one-time codes, digest-only server credentials, separate 30-day extension sessions and independent sign-out. A trusted Manifest V3 broker owns fixed-origin requests and restricts local credential storage to trusted contexts. Serialized recovery resolves uncertain approval/exchange/sign-out results; confirmed authority loss clears private display state even on storage-write failure. Authorized Organization/Project collections provide full search, pagination and windowed keyboard navigation. Discovery now exposes the bounded slice 012 capture capability.

Evidence: 81 real HTTP/PostgreSQL tests / 1,415 assertions and 11 extension tests / 43 Bun assertions. Real unpacked Chromium checks cover recovered lost portal approval acknowledgement, independent sign-in, sequential isolated origins on ports 4000/4001, and Project pagination/search/keyboard navigation at 320 pixels. Localhost host permission was granted in extension settings. Final rebuilt-extension checks cover signed-out and signed-in worker reload with refreshed destination, local label editing, approval reload/revoke recovery, canceled-change focus return, real unreachable/incompatible responses, 320-pixel invalid-URL reflow and the inspected 380-pixel layout. The final accessibility check found zero violations/incomplete checks; `bun run check` passed. Native permission-prompt acceptance/denial and lost exchange-acknowledgement UI browser checks remain outstanding. The portal approval page composes inspected shared controls because no dedicated Doop frame exists. See [slice 009](../plans/009-extension-connection.md) and the [extension runtime guide](../apps/extension/README.md).

## Immediate capture persistence boundary

Implemented: Bearer-only Capture Session creation/status and ordered screenshot/action save, exact actor-scoped recovery across independent extension logins, paged action reads and revision-checked Pause/Resume/Discard routes. Frozen deployment/account/Organization/Project/kind scope and fresh access/deadline checks protect every operation. Strict bounded multipart/metadata validation and shared full-frame image decoding commit the event, private immutable asset, capture protection and audit together. Persistent screenshot provenance survives duplicate reuse and discard; discard preserves confirmed Library assets.

Thirty-day cleanup immediately strips private event metadata, removes unprotected capture-origin assets in bounded batches, preserves manual reuse and other protected references, and commits automatic retention audit atomically. File cleanup and stripped operation tombstones prevent orphaned files/retry resurrection. Project lifecycle reviews and purge include real Capture Sessions and operations.

Evidence: eight real server test files pass, 95 tests / 1,932 assertions; capture contributes 10 / 186 and retention four / 332 (affected suites 39 / 989). Strict server TypeScript and `bun run check` pass. Trusted installed extension-origin HTTP in real Chromium saved a synthetic 800×600 PNG, recovered the exact action and replayed without another identity; source query/fragment were removed. Actual portal Screenshots/protected deletion and one-asset/one-capture lifecycle review were checked at desktop 1280 and narrow 390. Narrow collection accessibility found zero violations/incomplete checks; detail found zero violations and one Base UI inert-guard manual category. Clean-detail Escape focus loss was fixed and verified to return to the asset button. See [slice 010](../plans/010-immediate-capture-persistence.md).

At the slice 010 checkpoint discovery remained false. Slice 010 HTTP fixtures verify immediate persistence; slice 011 below adds server Finish without claiming toolbar recording or local pending-action recovery.

## Typed Draft bootstrap and server Finish

Implemented: actual shared Yjs Document/Demo structures, blank creation, authorized title-search/paginated/windowed collections and explicitly read-only saved Draft inspection. Server Finish creates new content only from reviewed, selected/reordered confirmed capture actions, with actual screenshots, accessible text and Demo Next/Complete configuration. Draft state/projection, retained initial history, content-targeted audit, permanent media references, operation receipt and finished capture commit atomically. Request gates prevent status checks reporting absence during streamed creation/Finish bodies. Finished receipts survive staging expiry; Project lifecycle counts and purge include content/history/tombstones.

Evidence: nine real server files pass 111 tests / 2,241 assertions, including 16 new content tests / 309 assertions; shared Yjs tests pass seven / 64. Strict server TypeScript and latest `bun run check` pass. Real Chromium 152 extension-origin HTTP finished one-Step Document/two-Screen Demo fixtures and recovered/replayed the same identities. Actual portal checks cover blank creation/validation, lost successful Demo creation acknowledgement plus UUID-only reload recovery, saved blank/captured Drafts, private image Retry, full search and windowing with 28 Documents/two Demos, desktop 1280×800 and narrow 390×844. Narrow lifecycle review showed real counts and canceled without deletion. A held fresh narrow collection GET verified skeletons without counts, pagination or false empty, then returned 28 matching Documents when released. A later controlled 503 recovered through the actual manual Retry button with 28 matches and the error cleared.

Controlled denial/management-role responses verified private shell clearing, safe Back focus and Member read-only fallback; actual membership loss is covered by server tests. Five inspected library/Draft/denied surfaces had zero accessibility violations/incomplete checks; no modal audit claim is made. Existing app shell and shared controls are reused; read-only Draft inspection is an explicit composition deviation. See [slice 011](../plans/011-draft-bootstrap-and-capture-finish.md) for exact frames, scenarios and limits.

Slice 011 established server Finish; slice 012 below adds browser recording and review. Labels and Document bodies/Text insertion are delivered by slices 013–014 below; capture insertion into existing Drafts, playback and Publication remain unimplemented.

## Browser capture, recovery and new-Draft review

Implemented: native activeTab main-frame recording, immediate screenshot upload, in-page and configured keyboard Pause/Resume, protected bounded pending recovery, exact operation checks, and human-reviewed new Document/Demo Finish. Frozen scope and document/nonce/screenshot fences protect recording. Worker restart stays paused; unresolved action/Finish retains its exact proposal. The Bearer-only private action thumbnail route freshly authorizes the original actor, instance, Project and live capture. Native popup and side panel share controls; discovery reports capture available for this subset.

Evidence: 117 real server tests / 2,346 assertions, 36 extension tests / 149 Bun assertions and `bun run check`. Actual Chromium native capture without a persistent capture-site host grant created a two-Step Document and one-Screen Demo with 1920×1080 originals. Lost action and Finish acknowledgements survived actual worker termination and recovered the original operations without duplicated uploads/content. In-page Pause, explicit/native shortcut Resume, navigation interruption, actual side-panel opening and private thumbnails were verified. Portal Document/Demo axe checks had zero violations/incomplete checks; narrow idle extension had zero violations and one offscreen contrast manual category. See [slice 012](../plans/012-browser-capture-runtime.md) for actual frame inspection, dimensions and coverage limits.

Restart does not restore recording authority: Finish/review or discard and start again. Review is bounded to 200 actions; instructions are generic and alt text requires human input. Cached false connections need sign-out and re-verification. Capture insertion into existing Drafts, recents, retake/annotation/redaction and broader editor/player behavior remain later work.

## Authenticated live Draft labels

Implemented: shared title/summary and existing section/Step/Chapter/Screen/Guide label editing, server-stamped presence, actor-scoped 100-group Undo/Redo, commit-before-ACK persistence, explicit reconnect and in-page proposal recovery. Full-state validation freezes unsupported structure. Atomic actor-attributed audit/history and protected media references accompany each meaningful update. Exact-origin portal cookies alone enter rooms; outgoing frames reauthorize recipients under permission locks. A pinned PostgreSQL advisory lease enforces one collaboration owner; queues, native backpressure and concurrent connection capacity are bounded.

Evidence: full server suite passed 136 / 2,527 before the final resource regression; final transport suite passes 10 / 89, store 10 / 102, shared 12 / 95 and extension 36 / 149. Final `bun run check` passes. Real two-account Chromium checks cover convergence, own Undo/Redo, required-label validation, captured Step/Guide labels, real server interruption and explicit recovery, visible correction of a 260-character merged title, and private editor clearing after actual membership removal. Inspected desktop/narrow layouts and three axe audits found zero violations; Document had zero incomplete checks, while Demo had one manual contrast category for clipped outline rows. See [slice 013](../plans/013-authenticated-draft-collaboration.md) for exact Doop references and limits.

At the slice 013 checkpoint, only labels shipped and each meaningful network update persisted separately. Slice 014 below adds bounded Document bodies, Text insertion and grouped provider saves. Local proposals/Undo remain in memory; browser-process recovery and multi-worker synchronization remain unimplemented.

## Collaborative Document bodies and Text insertion

Implemented: rich explanatory bodies in captured Steps and Text blocks, explicit anchored Text insertion including a blank Document's first block, safe saved-body rendering, and grouped provider saves. Pinned Tiptap 3.31.4/y-tiptap 3.0.9 binds each existing nested Y.XmlFragment directly. Supported content is paragraphs, headings 2/3, hard breaks, bold/italic, bullet/decimal ordered lists and deliberate absolute HTTP/HTTPS links without credentials. Unknown nodes/attributes/marks, embedded data, NUL/unpaired UTF-16 and excessive bodies reject. Each body is bounded to 100,000 UTF-16 characters, 2,000 nodes and depth 12 within the existing 2 MiB state/1 MiB canonical limits.

The provider batches local proposals in fixed 500 ms windows; discrete/focus/navigation boundaries flush explicitly. Buffered changes remain unsaved until server commit/ACK. Existing room authentication, fresh permission/session checks, revision/generation fences and atomic actor-attributed audit/history/media protection remain in force. Audit summaries count body changes and added/removed Text identities/positions without private prose. At this checkpoint, existing captured Step identities, relative order, sources, assets and annotations stayed frozen, as did sections and moves of common Text blocks; Demo structure is unchanged. Missing or stale insertion anchors reject without relocating the insertion. One root actor Undo manager covers labels, bodies and own Text insertion through a non-owning binding adapter; editor switches do not discard that history, and binding initialization is excluded.

Evidence: affected suites pass 46 tests / 487 assertions and `bun run check`. Real two-account Chromium checks at 1440×1000 and 390×844 cover first Text, body editing, safe-link validation/error, keyboard heading/Bold actions, Undo surviving editor switches, convergence and a real server stop retaining the local proposal until explicit Retry. A captured Step body saved beside its complete 1920×1080 screenshot; inserting Text between two Steps preserved displayed Step numbers 1/2. Document width checks measured 1425≤1440 at desktop and 390=390 at narrow. Desktop and narrow axe checks found zero violations and zero incomplete checks. At this checkpoint, browser body-limit overflow, authority loss during body editing and paste safety were not yet claimed; slice 015 verifies actual membership loss below. See [slice 014](../plans/014-document-bodies-and-text-blocks.md) for the bounded scope and ongoing evidence.

## Document collaborator carets

Implemented: named carets and range selections in the currently mounted Document body using the existing y-tiptap yCursorPlugin. Exact bounded nested Yjs relative positions are validated; malformed positions close the writer without forwarding. The server stamps the authenticated name/id and deterministic fixed six-digit hex color, discarding client identity/style claims. Unresolved positions are permitted for typing ahead of a grouped save. Awareness remains ephemeral and creates no revision, audit or history.

Named listeners and per-view WeakMap ownership isolate repeated body switches; sibling-body positions are excluded. Caret labels use textContent, fixed classes and clamped safe DOM placement. Disconnect clears carets even after null awareness has reappeared, using public awareness APIs and raw-validated gate ownership; delayed cleanup preserves another live connection's claim. Existing room/session/permission checks, actor Undo and atomic durable edits remain unchanged.

Evidence: transport/presence checks pass 15 tests / 177 assertions; native caret/body checks pass eight / 66; final `bun run check` passes. Actual two-account Chromium 152 checks at 1440×1000 and 390×844 verify named carets and ranges in the same body, coediting and own Undo preserving peer text, body switching with zero stale/sibling carets, and zero carets in both editors after a real server stop followed by new-build restart/reconnect. A literal HTML-shaped synthetic name renders as text with no child/image and stays outside body getText. Actual membership removal returned HTTP 200, cleared the private editor to “Project unavailable” and removed its peer caret; membership and the synthetic name were restored. A narrow linked-selection contrast violation was found and fixed with semantic foreground; final desktop/narrow axe checks report zero violations and zero incomplete checks.

Actual Doop coedit frames XWrd0eJBqx / AXakZPZbik were inspected. They have no inline-caret detail, recorded as a static-reference gap; frames were not changed. Demo stage pointers, all-theme verification and browser zoom are not claimed. See [slice 015](../plans/015-document-collaborator-carets.md).

## Guarded Document block ordering

Implemented: named Step/Text moves within a Section or into another existing Section, including empty destinations, through shared Move up/down and an exact-position Dialog. Stable identity, body, source, annotations and media remain attached; displayed Step numbers derive from order. Raw client array moves remain disabled. Server scratch moves serialize through the existing room tail and owner lease, with fresh authority/generation, exact source/destination neighbors and a forward revision guard. State, audit/history/media protection and actor-scoped UUID receipt commit together before fan-out. Status recovery returns the original receipt alongside current durable Draft/state; purge strips private receipt fields into tombstones.

One chronological actor history combines native label/body/Text insertion and guarded semantic move Undo/Redo within 100 in-memory groups. Inverses require the latest move identity and exact placements, so peer away/back conflicts while unrelated body edits survive. Native insertion Undo after a semantic move can be unavailable: scratch preflight retains the action and offers explicit Skip. Unconfirmed moves retain their exact proposal/UUID until status recovery; client history/proposals do not survive browser-process restart. Section creation/moves, drag, duplication/deletion and broader structural controls remain unimplemented.

Evidence: full server regression passes 155 tests / 2,802 assertions, shared/client checks 38 / 321 and focused client checks 15 / 115; `bun run check` passes. Actual two-account Chromium at 1440×1000 and 390×844 verifies moves, an empty cross-section destination, Step numbering, peer-body-preserving Undo/keyboard Redo and peer-away/back inverse rejection. A dropped successful response recovered by exact GET with one receipt and one move audit. During a real server stop, a 100,001-character local body proposal was undone; restart reached All changes saved with peer text/order preserved. This verifies interrupted local recovery, without claiming online overflow or paste behavior. Inspected actual Doop references are recorded in [slice 016](../plans/016-document-block-ordering.md).

Desktop/narrow axe checks found zero violations and two/one incomplete manual-review categories respectively. Forward/reverse Tab wraps within both Dialog layouts; narrow Escape closes a clean Dialog and restores trigger focus. Narrow page width is 390/390 and keyboard focus reaches the scrolling footer. Latest-build explicit Skip clears the rejected inverse error and returns to All changes saved. No all-theme or zoom claim is made.

## Stable Text insertion history

Implemented: new Text insertion uses a server-owned create/remove/restore lifecycle within the existing 100-group actor chronology. Undo/Redo of an insertion after own body edits and moves preserves the actual nested Text map and XML fragment, so native body Redo still reaches the same body. This is the inverse of the actor's own insertion, not a general Delete-block control. The optional schema-version-1 `deleted` flag hides inactive Texts from order/projection while retaining their validated bodies; inactive records count toward the existing 200-record and encoded/canonical limits. Legacy unflagged Text states remain compatible.

Migration 010 stores exact actor UUID lifecycle receipts. Create guards the refreshed revision and destination gap; inverse actions verify the original creation actor/body digest, latest structural receipt across moves and lifecycle operations, exact placement and active state. Peer prose and move-away/back reject rather than erase work. State, receipt, audit/history and media protection commit together before room apply/fan-out through the shared admission/room-tail/pin/lease boundary. Raw updates cannot change managed flags, remove managed records or mutate hidden bodies. Exact status recovery returns the receipt with current durable state; purge retains only actor/UUID tombstones.

Evidence: full server checks pass 160 tests / 2,881 assertions across 16 files before the final native Undo fix; all six affected server files pass 43 / 536 afterward. All shared/client checks pass 50 / 411 across 12 files and required `bun run check` passes. Actual desktop browser checks verify creation/body focus, typing, own move/body/create Undo and same-fragment create/body/move Redo. Two-account QA found and fixed native container Undo erasing peer text: the repeat now leaves the peer contribution in both replicas, insertion Undo refuses its removal, and explicit Skip clears the conflict. Live history and scratch preflight share the peer-preserving deletion filter.

Narrow first-Text QA dropped one successful POST response after commit, retained the human insertion proposal, recovered it with one exact GET and no repeat POST, then verified same-fragment Undo/Redo and body focus. SQL confirms one create receipt for that UUID, seven lifecycle receipts/seven audits and unchanged captured Step metadata/protected assets. A real server stop leaves a 100,031-character proposal locally correctable by keyboard Undo; eventual reconnect saves the corrected body after the previous owner lease expires. This is not an immediate-failover claim. Visually inspected desktop/narrow screenshots and six actual Doop references are recorded in [slice 017](../plans/017-text-insertion-history.md). Axe reports zero violations on both layouts, one incomplete desktop contrast category and none narrow; narrow drawer Tab wrapping/Escape focus and 390/390 page width pass.

Recovery/history remain in-page only. Legacy native insertion entries can still require explicit Skip after a semantic move. General deletion, Section creation/moves, drag, duplication, all-theme/zoom checks, online overflow and actual paste safety remain outstanding.

## Guarded Document Section ordering

Implemented in [slice 018](../plans/018-document-section-ordering.md): existing Sections move as units, including empty Sections, through named moves and exact-position shared controls. Nested bodies, child membership and metadata retain identity; Step numbers derive from the confirmed order. Migration 011 receipts share the authenticated room/lease boundary and atomic state/audit/history/media transaction. Raw client Section order writes remain denied. One 100-group history now combines native editing with Text, block and Section semantic actions, using separate latest own Section guards for chronological repeated moves. Peer move-away/back refuses an older inverse; exact UUID recovery retains the original proposal.

Evidence: full server **169 tests / 2,987 assertions**, client/shared **57 / 489**, and required `bun run check` pass. Actual two-account desktop/narrow checks cover two own moves and chronological Undo/Redo, stable body identity, peer prose, peer ordering refusal/Skip, single-Section and empty-Section boundaries, and successful lost-response recovery through exact status without duplicate POST. The final narrow recovery footer fits at 390 pixels and is keyboard reachable. Final SQL confirms unchanged captured Step metadata/protected assets. Dialog Tab wrapping and Escape focus return pass. Axe has zero violations with two desktop/one narrow incomplete manual categories. Exact artifacts, inspected Doop frames, recovery identities and coverage limits are recorded in slice 018.

## Repeated block move history

[Slice 019](../plans/019-repeated-block-move-history.md) corrects chronological Undo/Redo after multiple own moves of one Step/Text. The server requires the latest own move UUID and exact current source/destination gaps; the client advances a separate latest own move guard, distinct from Text lifecycle receipts. Peer away/back still refuses an older inverse. Block history conflicts now show one persistent message and Skip.

Evidence: affected real server **38 tests / 480 assertions**, client/shared **58 / 515**, and required `bun run check` pass. Actual two-account desktop/narrow checks verify repeated moves, peer prose preservation, original-gap peer conflict, keyboard Undo/Redo and full managed Text insertion/prose/move Undo/Redo with stable fragment identity. Read-only SQL confirms matching 22 block receipts/audits and unchanged captured Step metadata/two protected assets. Narrow width is 390/390. Axe reports zero violations, one incomplete desktop contrast category and none narrow. Scope and exact artifacts are recorded in slice 019.

## Guarded Document Section creation

[Slice 020](../plans/020-document-section-creation.md) adds named empty Sections at a reviewed exact gap after a selected Section or at Draft end. Shared title validation, confirmed selection/title focus and selected-empty first Text insertion reuse the existing editor controls. Migration 012 receipts guard own insertion Undo/Redo with original creation ownership/title digest, latest structural actor/UUID, empty state and exact placement. Hide/restore retains the Section map/title/order, excludes hidden records from projection and counts them toward existing record/byte limits. This is own insertion history; a general Delete Section control remains unimplemented.

Actual desktop/narrow two-account checks verify blank validation, confirmed title focus, five-action Section/title/Text/body/move Undo/Redo with original nested identities, peer-title refusal/Skip, stale-gap review and lost successful response recovery with one POST/one exact GET. Final SQL confirms revision/history 55, two lifecycle receipts/two audits, one recovered UUID receipt, 17 Section moves/17 audits, unchanged captured Step metadata and two protected assets. Widths are 1425≤1440 and 390=390. Axe reports zero violations on both editors and invalid/recovery Dialogs; narrow editor has no incomplete checks, desktop editor has clipped-outline contrast checks and Dialogs retain manual background/focus-guard and contrast checks. Exact artifacts are in the slice plan.

Shared/client checks pass **68 tests / 598 assertions**. Full server checks pass **177 / 3,107** before the final identity fix; all nine affected server files pass **71 / 932** afterward, and final `bun run check` passes. Raw value-identical Section map/title/order and common Text/Step map/body replacement now rejects by stable integrated Yjs IDs without changing durable bytes or audit/history. Ordinary native editing and legacy Text changes remain valid; final-browser Section title/body edit and Undo save and restore their original values.

## Document saved history inspection

Slice 021 adds authorized searchable Document saved history, before/after inspection and read-only historical preview. Owner/Admin/Member reads enforce current Project access and no-store responses; selected and immediately preceding retained snapshots remain linked to their original audit scope. History does not enter a live room or change Draft revisions. Actor choices are server-paginated and history rows are windowed. Whole-Document restoration follows in slice 022 below.

Full server regression passes **200 / 3,443**, client/shared **72 / 613** and required `bun run check`; focused history server tests pass **12 / 165** and rich diff tests **3 / 10**. Actual desktop/narrow browser checks cover all 55 saved events, oldest-event search/keyboard End, two actor filters, meaningful body differences, original versus current Section/Step order, real protected historical images and Retry, loading/failure recovery, browser Back, guarded editor navigation and actual membership-removal clearing. Read-only SQL confirms unchanged revision/history 55, two protected assets and captured Step metadata. Axe reports zero violations on five inspected states; clipped contrast and Dialog background/focus-guard checks remain manual. Exact artifacts, deviations and remaining cases are in [slice 021](../plans/021-document-history-inspection.md). The overall application build remains active.

## Whole-Document Working Draft Restore

[Slice 022](../plans/022-document-draft-restore.md) adds Owner/Admin review and explicit whole-Document Restore. Every retained original is checked by historical protection, durable size and SHA-256 during review and commit. Strict current generation/revision guards prevent stale confirmation. A dedicated transaction replaces supported Draft state, increments generation/revision, retains history, updates exact media references and records source-naming audit plus actor/UUID receipt before retiring old editor gates. Exact status/replay checks recover a confirmed receipt before the old-generation fence, while current permission remains required. Purge strips private receipt linkage into tombstones.

The client compares current/requested Drafts, names media blockers, distinguishes failure from unknown outcome, and stores only exact identity/guards before POST. Reload recovery prevents editor mount until status resolves. Success distinguishes the immutable receipt from newer current changes and opens a fresh editor or recorded event. Existing native proposals remain in the old page after generation loss until explicit discard; semantic controller/history preservation across rollover is not implemented. The ordinary Save/Discard/Cancel entry shortcut, Demo Restore and Publications/Links behavior remain targets. The first screenshot Highlight save boundary follows in slice 023 below.

Evidence: affected server **91 / 1,289**, full server **217 / 3,631**, client/shared **76 / 629**, and final `bun run check` pass. Actual desktop/narrow two-account checks cover stale peer review, real original-file loss/recovery, role demotion, complete access removal, two durable Restores, pending/lost response, exact reload recovery, older receipt/newer current state, fresh editor, recorded history, retained invalid native title and explicit discard. SQL confirms the final Draft matches retained pre-test revision 55, current generation/revision 3/58, two Restore receipts/audits and unchanged Step metadata/media/semantic receipts. Browser-discovered narrow recovery overflow and modal focus transitions were corrected; final narrow peer width is 390/390. Three final axe states have zero violations; Dialog background/focus-guard and clipped contrast checks remain manual. Exact artifacts and coverage limits are in the slice plan.

## Screenshot Highlight implementation boundary

[Slice 023](../plans/023-document-highlights.md) implements strict saved Document Step Highlights, explicit Informative/Decorative screenshot alt text and guarded staged Save. Ordinary authorized editors, including Project Members, can review a protected screenshot and submit normalized rectangles with stable mark ULIDs and accessible labels. Marks belong to the Step; immutable source bytes and other Steps remain unchanged. Optional saved `decorative:true` permits blank native alt text; absent remains informative for legacy Drafts. Existing 200-mark and aggregate Draft bounds apply.

Migration 015 receipts and fixed-key SHA-256 baseline/proposal guards support exact actor/UUID recovery. New Saves require a synchronized loaded room and compare only target annotation/alt/role baseline, asset and generation, preserving unrelated peer prose, title and order. Status/replay works cold and after Restore, returning the immutable receipt with current durable state. State, actor/Step audit, retained history, media protection, Project revision and receipt commit atomically; no-op receipts do not invent revisions or audit/history. Retained original size/SHA checks run during review and Save. Raw mark/role changes and identical screenshot container/item replacement are rejected. Purge strips private receipt linkage into tombstones.

The workbench stages private proposals in page memory with separate grouped Undo/Redo; saved annotation actions do not yet join main editor Undo. Arrow, Box, Blur, Crop, True Redaction, screenshot replacement, reader/export/Publications propagation and reload recovery remain outside this slice. Test-first shared/schema and raw-identity regressions plus the missing HTTP review route were observed before implementation. Focused real HTTP/provider checks pass **13 / 140**; the affected five-file run passed **59 / 671** before final expiry precision/access-wait additions, and shared checks pass **45 / 354**. Client/shared checks pass **89 / 700** and final `bun run check` passes. Actual two-account desktop/narrow checks verify validation, drawing/nudge/Undo, target conflicts, Decorative alt, exact lost-response recovery without resend, missing original retry, permission clearing, leave choices and history preview. Narrow action visibility and stage semantics were corrected; final desktop/narrow axe each report zero violations and incomplete checks. The broad server run passed 230 tests with one existing invitation collection timeout; its isolated file rerun passed **7 / 168**. See the slice plan for exact evidence and untested physical touch, actual browser zoom, six-theme contrast and live old-generation cases.

## Outlined Box annotations

[Slice 024](../plans/024-document-box-annotations.md) adds Box drawing and keyboard Add to the guarded screenshot workbench. Highlights and Boxes share one strict ordered array, source-relative rectangle rules, accessible labels, staged Undo and exact recovery. Choosing a tool creates no mark. Mixed live/current/history rendering distinguishes fill from outline, and actual-kind labels/controls/typed comparisons avoid calling Boxes Highlights. New audit summaries use annotation counts while existing Highlight events remain readable. No route, migration, permission or immutable-media boundary changed.

Affected server checks pass **49 / 548**, client/shared **94 / 724**. Actual desktop/narrow checks confirm tool choice/Add, validation retention, direct drawing/move, keyboard nudge/resize, grouped Undo, mixed Save, Member label Save, stale peer retention/review/discard, re-entry and readable retained preview. Both axe states have zero violations/incomplete findings. Browser review found touching nudge controls; their shared workbench spacing was corrected. Final build and corrected-spacing browser verification are recorded in the slice plan. Arrow, Blur, crop/redaction/replacement and saved annotation editor Undo remain targets.

## Directed Arrow annotations

[Slice 025](../plans/025-document-arrow-annotations.md) adds strict directed start/end points, horizontal/vertical/reverse drawing, bounded whole-line movement, independent endpoint controls, source-pixel keyboard alternatives and shared measured SVG heads. Existing rectangle canonical bytes and guarded Save/Restore/recovery boundaries remain unchanged. Current and retained views name actual Arrow kinds and show accessible labels.

Affected server checks pass **50 / 562**, final annotation HTTP **15 / 174**, integrated client/shared **100 / 775**, and final `bun run check` passes. Actual desktop/narrow two-account checks verify required labels, reverse drawing, grouped Undo/Redo, movement/end adjustment, mixed Save/re-entry, Member endpoint Save and retained revision65. Read-only SQL confirms revision66, original marks and unrelated content preserved, and atomic receipts/audit/history. Narrow workbench axe has zero violations/incomplete checks; retained desktop preview has zero violations and one incomplete contrast check on clipped existing Contents labels. Very short endpoint hit areas can overlap; independent inspector controls remain reachable. The plan records remaining browser coverage limits. Blur, crop/redaction/replacement and saved annotation editor Undo remain targets.

## Reversible visual Blur

[Slice 026](../plans/026-document-visual-blur.md) adds bounded labeled Blur rectangles to the guarded staged workbench, with move/resize/Undo and mixed Save. Shared current/retained previews use post-filter clipping and unique per-instance IDs; visible copy states that original pixels remain. This is presentation only, with no derivative asset or source replacement.

Affected server51/586, shared10/88, integrated client/shared104/811 and `bun run check` pass. Actual desktop/narrow two-account checks verify label validation, keyboard adjustments, bounded direct drawing/Undo, Save/re-entry and Member Save. Controlled screenshots show zero sampled image changes outside the clip. Both selected workbench axe audits have zero violations/incomplete findings. Read-only SQL verifies revision68 with six marks and ten receipts/audits/history changes, unchanged earlier marks/unrelated content/original reference. The plan records coverage limits. Crop, True Redaction and broader authoring/distribution remain unimplemented.

## Source-relative Crop

[Slice 027](../plans/027-document-source-relative-crop.md) adds strict optional Step Crop geometry to the guarded annotation Save, exact recovery and Restore paths. A separate source/result dialog supports drawing, keyboard adjustments, candidate Undo, Cancel, one-action Apply and explicit removal. Current and retained previews clip image and marks together; source pixels, mark coordinates and the asset reference remain unchanged. Older-client proposal omission preserves an existing Crop; explicit null removes it.

Affected server checks pass **53 / 634**, shared **17 / 119**, integrated client/shared **112 / 858**, and `bun run check` passes. Actual desktop/narrow two-account checks verify drawing, candidate/parent Undo/Redo, stable preview layout, keyboard adjustment, Save/re-entry, retained revision69 and Member update/removal. Browser findings led to reserved preview space and footer scroll clearance. Read-only SQL confirms revision 71, six unchanged marks, thirteen receipts/audits/history changes and unchanged unrelated content/original reference. Dialog axe reports zero violations with incomplete hidden-background focus and contrast checks; observed keyboard focus remains inside the modal. The plan records precise coverage limits. True Redaction and broader authoring/distribution remain targets.

## True Redaction

[Slice 028](../plans/028-document-true-redaction.md) adds explicit reviewed pixel removal into a separate Project Media Asset. The bounded all-frame renderer preserves oriented dimensions and visible animation timing/loop, strips metadata and creates its thumbnail from redacted bytes. Only the reviewed Step switches; its annotations clear, Crop stays, and originals/history remain protected. Separate candidate Undo, source-change guards and exact receipts support definite and uncertain recovery without automatic resend. Media Library exposes authorized provenance, download and protected deletion.

Affected server checks pass **92 / 1,145** before the final orientation-only fix; final pixel/shared **16 / 84**, client **64 / 451**, and final `bun run check` pass. Actual desktop/narrow two-account checks verify candidate editing/Cancel, alt validation, Member Save, missing-source recovery, exact lost-response confirmation with one POST/one GET, retained original preview and final-build Media detail. Read-only pixel checks found zero outside changes for both saved regions, immutable sources and exact current references. Narrow modal axe reports zero violations with an incomplete hidden-background focus check. The plan records precise evidence and coverage limits. This is no global-erasure, reload-recovery or public-distribution claim.

## Remaining ordered work

Capture insertion into existing Drafts, GIF payload editing/replacement, broader Document structural controls and rich Demo editing, Demo history inspection/Restore, Publications/Links/readers/embeds, Document exports, minimal analytics, appearance settings and verified self-host deployment remain unimplemented. Slice042 verifies native supported rich/plain paste, mounted-handler hostile HTML normalization and online character-limit correction, and fixes reproduced editor/saved-body overflow; its plan records the remaining coverage limits. Document carets, guarded block/Section moves and stable new Text/Section insertion history are implemented in slices 015–020; all five saved screenshot inverse families are implemented in slices 032–036, named Step insertion in037, Tip/Alert insertion in038, standalone Header insertion in039, Divider insertion in040 and fixed GIF insertion in041. Ordinary selected Divider/GIF/Header/Tip/Alert/Text/Step deletion is implemented in043–048; Section deletion is implemented in049; drag, duplication and Demo stage pointers remain later work. No production-readiness claim is made.

The current Organization/invitation landing is an entry slice, not the full Organization overview. Its invitation administration now uses the shared server-paginated/windowed collection pattern. Only the default theme is exercised in these browser checks; six-preset appearance verification remains outstanding. Synthetic browser fixtures remain only in the local development database, never as production seed data.

## Guarded screenshot replacement

[Slice 029](../plans/029-document-screenshot-replacement.md) implements existing Document Step replacement with a different existing Project Library image for ordinary authorized editors, including Members. The paginated/windowed picker leads to explicit comparison, mark/Crop reset warning and resulting Informative/Decorative review. Missing old originals can be repaired; the chosen original must pass same-Project size/hash/all-frame/oriented-dimension verification and load in the preview. Step text/source URL, nested Yjs containers, original files, other Steps, retained history and existing Publications remain unchanged. No inline upload, screenshot removal or derivative rendering is added.

Migration 017 receipts provide actor/UUID exact status/replay before old-generation and loaded-room fences, under fresh current authorization. The guarded Step patch, state/projection/revision, targeted audit/readable history, exact current references plus retained protection, Project revision and receipt commit together. Pending/unknown states prevent repeated mutation and navigation; unknown only checks status, and absence requires fresh review. Same-revision acceptance validates the actual reset/destination digest; newer receipts/current generations remain distinct. Recovery stays in-page memory and purge retains private-field-free operation tombstones.

Verified affected server checks pass **89 tests / 1,055 assertions across seven files**; client checks pass **71 / 479**, and final `bun run check` passes. Independent read-only review found no concrete blocker. Actual desktop/narrow two-account checks cover 35-image picker search/paging/windowing/keyboard, stable selection, no matches, required alt, cancellation/focus, Member replacement, missing-old repair, definite destination failure and exact lost-response recovery with one POST/one GET. SQL confirms generation 3/revision 77, three replacements, cleared marks/Crop, exact references, unchanged unrelated content and immutable media. Browser findings corrected saved-preview keyboard access and stale image failure after repair. Final saved desktop axe reports zero violations; narrow review also reports zero, with hidden-background focus and one clipped contrast incomplete check. The plan records precise coverage limits. Slice 030 below adds screenshot removal; saved screenshot editor Undo and reader/export/Publications propagation remain targets.

## Guarded screenshot removal

[Slice 030](../plans/030-document-screenshot-removal.md) implements ordinary authorized Document screenshot removal with a required null `assetId` key. Marks, Crop and Decorative clear; Step title/body/source URL/order, nested containers and hidden bounded alt Y.Text remain. Native alt Undo survives without reattaching an image. Demo Screens do not permit null. Removal needs no old file and does not delete media: current claims update while other Steps and retained history/Publications retain protection. Restore verification and reference loops exclude null IDs.

Migration 018 stores actor/UUID receipts and purge tombstones. Removal guards source/baseline/generation, commits state/projection/revision, targeted audit/readable history, references, Project revision and receipt atomically, with final lease/session checks before fanout. Current-authorized exact recovery precedes old-generation/room fences. A reviewed defect was corrected: no-receipt status validates an existing Step independently of image presence, allowing authoritative absence after peer removal; image-required review/new operations remain strict. The same correction covers annotation/redaction/replacement status.

Initial core checks pass **133 tests / 1,482 assertions across 13 files**; the subsequent four-family status gate passes **52 / 625**. Shared schema/canonical checks pass **11 / 84**, shared history **8 / 13**, client history differences **9 / 25**, and isolated HTTP history **1 / 6** with 15 filtered tests. Final client checks pass **81 / 520 across 21 files**, and final `bun run check` passes. Actual desktop/narrow two-account checks verify named mark/Crop consequences, stale comparison rejection, Member missing-file removal, exact lost-response recovery with one POST/one GET, retained native alt Undo and screenshot-less controls. Read-only SQL confirms revision81, one removal receipt/audit, exact references, protected unchanged original and unchanged unrelated content. Browser Cancel focus was corrected and rerun on the rebuilt UI; it returns to Remove screenshot. Final narrow empty editor axe reports **41 passes, zero violations/incomplete checks**. Confirmation scans report zero violations with hidden-background focus and clipped contrast incomplete checks; the plan records limits. Slice 031 below adds Library attachment to the empty Step; saved screenshot editor Undo and public propagation remain unimplemented.


## Library screenshot attachment

[Slice 031](../plans/031-document-screenshot-attachment.md) implements reviewed same-Project Library attachment to an existing screenshot-less Document Step, including ordinary Members. The null/hidden-alt baseline rejects competing image or hidden-alt edits while preserving unrelated prose/order. Destination originals pass retained-size/SHA/all-frame/oriented-dimension verification and must load for confirmation. Existing Step and nested Yjs identities/native alt history remain; marks/Crop stay absent, resulting alt/Decorative is explicitly reviewed, and no new Step, file or capture is created. Migration 019 receipts, Draft/projection/revision, targeted audit/readable history, exact references, Project revision and final authority/lease guards commit atomically. Unknown outcomes only exact GET; current/earlier receipts and generations remain distinct.

Intended shared failures **0 / 2 / 9** became **2 / 12**; missing HTTP review **404 vs 200 (0 / 1 / 3)** preceded implementation. Focused server checks pass **13 / 150 across two files**, affected server **106 / 1,265 across nine files**, real-Yjs native history **6 / 48**, and all client checks **93 / 579 across 22 files**. Root's final `bun run check` passes (`/tmp/ossie-check-attachment-031.log`). Independent review found no concrete blocker.

Actual desktop 1440×1000 and Member narrow 390×844 checks cover 35-image paging/search/End/no-match, Cancel focus and 390/390 fit, peer attachment rejection without overwrite, definite original-file failure after review and restored-file comparison, Informative validation and explicit Decorative choice. A real Member attachment committed revision84 with its successful response withheld: Escape/Cancel stayed locked, exact recovery used one POST/one GET, and Done focused Screenshot with one image and enabled actions. Read-only state checks confirm exact references, screenshot-less retained history and immutable bytes; authorized history search/detail returns two attachment events with Before null/After image. Root inspected picker/review desktop/narrow, saved narrow and final image/action-centered editor desktop/narrow screenshots. Narrow review axe reports **35 passes, zero violations and two incomplete categories** (hidden-background focus and contrast); final narrow editor reports **41 / 0 / 0**.

Browser native alt Undo after attachment, Restore, access removal, cold recovery and destination deletion were not exercised; automated tests cover their distinct guards. Physical touch, 200% zoom and all six themes remain unverified. Saved annotation/screenshot editor Undo is the next slice and remains unimplemented; recovery stays page memory and public propagation remains a target.

## Saved annotation main history

[Slice 032](../plans/032-saved-annotation-history.md) adds confirmed changed annotation Saves to the same100-group main actor chronology as native prose and structural actions. Marks, Crop and reviewed alt/Decorative reverse through server-owned before/after snapshots. Current-target/latest-operation guards plus immutable per-Step foreign causal watermarks refuse peer edits, including away/back and canonical-equal character rewrites masked by later own actions. No-op/legacy receipts recover without new history eligibility. Native alt groups whose surviving characters were rewritten remain explicitly unavailable until Skip; unrelated native history stays usable.

Unknown inverses freeze editing/navigation until exact GET status, with no automatic resend and no old-generation state merge. Receipt validation binds immutable outcome digests independently of newer state; dedupe remains bounded. State/audit/history/references/Project revision/receipt and causal metadata persist atomically with existing authorization/lease boundaries. Purge scrubs both receipt families and removes watermarks.

Affected server checks pass151tests/1,805assertions/11files; shared focused13/119/2; client113/713/24; required `bun run check` passes with the existing portal chunk-size warning. Actual desktop/narrow two-account checks verify chronology, peer Summary preservation, Member Save/Undo, one-POST/one-GET lost inverse recovery, an older causal conflict after peer round trip and newer own action, explicit Skip and keyboard controls. Read-only revision 102 verification binds6inverse receipts to original directions and atomic records, exact media references and unchanged original bytes. Final axe reports desktop46passes/0violations/1incomplete contrast category and narrow43/0/0. The plan records exact artifacts and unverified live generation/access/byte-rewrite/touch/zoom/theme coverage. Saved screenshot-asset Undo, broader Document/Demo authoring and distribution remain targets; recovery is page memory.


## Screenshot replacement main history

[Slice 033](../plans/033-screenshot-replacement-history.md) adds confirmed non-null screenshot replacement to the main100-group actor chronology. Undo restores the original image, ordered marks, Crop and reviewed alt/Decorative; Redo reapplies the original result. New immutable snapshot receipts, current-side/latest-UUID checks and the original foreign causal anchor guard both inverse families. Destination-only original verification permits missing-current repair while refusing unavailable destinations. Native containers, protected original files and unrelated peer work remain intact. Exact uncertain recovery uses GET without reposting, and legacy receipts remain ineligible for new Undo registration.

Affected server checks pass **166 tests / 2,016 assertions / 12 files**, shared focused **18 / 147 / 4**, client **126 / 799 / 26**; required `bun run check` passes with the existing portal chunk-size warning. Independent read-only review found no concrete blocker. Actual desktop/narrow Author/Member checks cover mixed native/annotation/replacement chronology, peer Summary preservation, missing destination refusal and missing-current repair, one-POST/one-GET lost inverse recovery, peer replacement and native alt round-trip refusal, explicit Skip and keyboard controls. Final read-only revision 123 checks bind five inverses to immutable original directions and atomic records, exact references, retained protection, unchanged unrelated bodies/source/order and unchanged bytes for both disposable originals. Final axe reports desktop44 passes / 0 violations / 1 incomplete contrast category and narrow 41 / 0 / 0. The plan records automation corrections, an observed local SIGTERM/restart and exact coverage limits. Removal/attachment/redaction history and broader authoring/distribution remain targets; recovery stays page memory.


## Screenshot removal main history

[Slice 034](../plans/034-screenshot-removal-history.md) adds confirmed screenshot removal to the main 100-group actor chronology. Undo restores the original image, ordered marks, Crop and alt/Decorative; Redo restores a required null asset, empty marks and absent Crop/Decorative, preserving bounded hidden alt including blank text. Immutable snapshots and original causal anchors, current-side checks and shared latest screenshot UUIDs guard annotation/replacement/removal inverses. Undo verifies the restored original; Redo to null reads no original file. Nullable source/destination receipts remain distinct from purged tombstones. Native containers, unrelated work and protected originals remain intact.

Affected server checks pass **183 tests / 2,255 assertions / 13 files**, client **140 / 918 / 28**; required `bun run check` passes with the existing portal chunk-size warning. Independent read-only review found no concrete blocker. Actual desktop/narrow Author/Member checks cover full image/mark/Crop restoration, mixed native/annotation/replacement/removal chronology, peer Summary preservation, missing destination refusal, missing-current file-independent Redo, Decorative blank-alt removal/inverses, one-POST/one-GET lost response recovery, peer semantic and equal-value native round-trip refusal, explicit Skip and keyboard native Undo. Final read-only revision 153 checks bind eleven inverses to original directions and atomic records, exact references, retained protection, unchanged unrelated bodies/source/order and unchanged bytes for both disposable originals. Final axe reports desktop44 passes / 0 violations / 1 incomplete contrast category and narrow 41 / 0 / 0. The plan records inspected captures, human test-tab interference resolved with explicit discard authorization, and coverage limits. Attachment/redaction history and broader authoring/distribution remain targets; recovery stays page memory.


## Screenshot attachment actor history — slice 035

[Slice 035](../plans/035-screenshot-attachment-history.md) adds confirmed Library attachments to the main 100-group actor chronology. Undo returns an existing Step to its exact strict-null state and prior hidden alt, including blank text; Redo restores the reviewed image and Informative/Decorative result. New eligible receipts retain immutable before/after snapshots and original causal anchors; legacy recovery does not backfill eligibility. All four screenshot inverse families share latest UUID guards and foreign target watermarks. Undo to null reads no original; Redo verifies only its derived destination. Nullable orientation, current authority, room/session/lease guards, atomic audit/history and exact references preserve unrelated work and protected originals. Receipt acceptance validates the static proposed-result digest independently of current revision, including legacy receipts.

Affected server checks pass **200 tests / 2,477 assertions / 14 files**, client **149 / 1,045 / 30**; required `bun run check` passes with the existing portal chunk-size warning. Independent source review found no concrete blocker. Actual Author/Member desktop1440×1000 and narrow390×844 checks cover mixed native/removal/attachment/annotation/replacement chronology, empty/restored image and Crop/mark states, differing blank prior alt, unrelated peer Summary preservation, missing-current file-independent Undo, missing-destination Redo refusal/retry, one-POST/one-GET lost inverse recovery, semantic and native equal-value peer round-trip refusal, explicit Skip and keyboard native Undo. Final read-only revision 182/gen3 binds nine inverses to original directions and atomic records, exact references, retained protection, unchanged unrelated bodies/source/order and two immutable originals. Final axe reports desktop44 passes / 0 violations / 1 incomplete contrast category and narrow 41 / 0 / 0. The plan records inspected captures and automation corrections. Redaction history and broader authoring/distribution remain targets; recovery stays page memory.


## Confirmed True Redaction actor history — slice 036

[Slice 036](../plans/036-redaction-history.md) completes the five implemented screenshot mutation families in the main 100-group actor chronology. Undo restores the prior source image, ordered marks, Crop and alt/Decorative; Redo reuses the confirmed derivative with empty marks and retained Crop. No inverse renders or creates media. Newly eligible original receipts retain immutable source/derivative snapshots and causal anchors; legacy recovery does not backfill eligibility. Latest screenshot UUIDs and immutable foreign target watermarks span all five families, preserving peer work even after equal-value round trips. Ordinary authorized Members may reverse their own actions; whole-Draft Restore authority remains separate. Destination-only verification, atomic current references/audit/history and final session/lease checks preserve protected originals. Strict original receipt validation covers static legacy/newer/old-generation results and malformed actual optional fields. Typed clean-workbench redaction/replacement handoffs retain original receipts before Done.

Affected server checks pass **218 tests / 2,705 assertions / 15 files**, client **166 / 1,182 / 33**; final `bun run check` passes with the existing portal chunk-size warning. Independent source review found no remaining concrete blocker after a strict optional-field regression was fixed. Actual Author/Member desktop1440×1000 and narrow390×844 acceptance covers all five-family/native Undo/Redo, exact source/mark/Crop restoration, derivative reuse, Decorative blank-alt results, peer Summary preservation, both missing destination refusals and both missing-current repairs, one-POST/one-GET lost inverse recovery, semantic and native equal-value peer conflict/Skip and keyboard native Undo. Final read-only generation3/revision215 binds eleven inverse receipts to original directions and atomic records, exact references, unchanged unrelated content and four immutable retained images. Exactly two explicit forward redactions created two derivatives. Pixel comparison found147,456/144,272 opaque removed pixels and82,944/86,128 unchanged pixels respectively, with source provenance bound. Final axe: desktop44 passes / 0 violations / 1 incomplete contrast category; narrow 41 / 0 / 0. Full capture, setup corrections and coverage limits are recorded in the plan. Broader structural authoring, Demo authoring/playback and distribution remain targets; recovery stays page memory.


## Guarded manual Document Steps — slice 037

[Slice 037](../plans/037-document-step-creation.md) adds named screenshot-less Step creation at a reviewed exact Section gap, including a blank Document and selected empty Section. Confirmed creation selects/focuses the title. Existing body, move and Library attachment controls work on the new Step. Own insertion Undo/Redo retains its nested identities within the shared 100-group chronology; this is not general Delete. Dedicated full-Step foreign-effect and native-ownership watermarks prevent hiding peer target changes, including identical-value round trips and moves masked by later own moves, while preserving the narrower screenshot-history rules. Immutable original server receipt orientation, strict initial digest, latest own structural guards, atomic audit/history/references and ordinary Member authorization protect every lifecycle mutation. Exact unknown recovery uses GET without resending or registering earlier-generation state.

Affected server checks pass **277 tests / 3,471 assertions / 21 files**, client **177 / 1,266 / 35**, and required `bun run check` passes with the existing portal chunk-size warning. Independent source review found no remaining blocker. Actual two-account desktop/narrow checks cover blank/selected-empty creation, validation/focus/keyboard, one-POST/one-GET lost creation recovery, five-group creation/prose/move/attachment Undo/Redo with unrelated peer Summary, stale-gap review, peer title round-trip conflict/Skip and usable native history afterward. Read-only main generation3/revision 241 confirms four lifecycle receipts/two new Steps, immutable original linkage, atomic records, exact references and unchanged original files; excluding the two new Steps exactly matches baseline215. Fresh blank Document generation1/revision4 confirms three receipts/one Step and unchanged initial blank content outside that insertion. Widths are1425≤1440 and390=390. Final axe: desktop44 passes / 0 violations / 1 incomplete contrast; narrow 41 / 0 / 0; invalid/unknown Dialogs35/0/2 manual categories. The plan records artifacts, setup corrections and coverage limits. Broader structural authoring, Demo authoring/playback and distribution remain targets.

## Tip and Alert Document blocks — slice 038

[Slice 038](../plans/038-document-callout-blocks.md) implements fixed-kind body-only Tip and Alert insertion at explicit reviewed Section gaps, including blank Documents and selected empty Sections. The editor, outline, saved Draft and historical preview distinguish their fixed labels without changing Step numbering. Rich bodies use the existing native editor and move controls. Own confirmed insertion joins the shared 100-group chronology; Undo/Redo preserves the original map/body fragment and restores only the original initial payload at the guarded gap.

Dedicated actor/UUID receipts, immutable creation anchors and callout body/native-ownership watermarks protect ordinary Member mutations and reject foreign target or move round trips masked by later own actions. Hidden records remain fully validated and bounded outside visible order; raw membership, kind, lifecycle and container changes are denied. Existing authority, admission, loaded-room serialization, final session/lease checks and atomic state/audit/history/reference persistence apply. Exact uncertain recovery uses GET without reposting and remains in page memory. Purge scrubs private receipts and causal metadata; no media or retention category is added.

Required `bun run check` passes; server 297 tests / 3,722 assertions / 23 files, shared 55 / 408 / 9 and client 192 / 1,371 / 38 pass with typechecks. Independent source review found no blocker. Actual two-account desktop/narrow acceptance covers empty-Section Alert, first-action blank Tip, body focus/keyboard, formatting/links, mixed native/move/insertion Undo–Redo with unrelated peer Summary, one-POST/one-GET lost-response recovery, peer body round-trip conflict/Skip, explicit stale-gap review, unavailable-anchor cancellation, saved/history labels and unchanged Step numbering. Main generation 3 / revision 265 read-only verification confirms10 receipts/4 managed callouts (2 hidden), original linkage and atomic records; projection excluding inserted callouts exactly matches baseline 241, with exact media references and unchanged immutable files. Fresh blank generation 1 / revision 7 confirms3 receipts / 1 Tip and unchanged original content outside insertion. Desktop axe44 passes / 0 violations / 1 incomplete contrast; narrow 41 / 0 / 0, width 390=390. The plan records inspected captures, setup corrections and coverage limits. Header/GIF/Divider blocks, conversion, general deletion/duplication, drag and existing-Draft capture insertion remain outside this slice.


## Standalone Document Header blocks — slice 039

[Slice 039](../plans/039-document-header-blocks.md) adds strict title-only Headers at reviewed existing Section gaps, including a blank Document's first action. Required initial text is trimmed and bounded; native text editing and block moves use existing shared controls. Selected, saved and historical views show fixed H2 text without a fabricated rich body or screenshot controls, and Step numbering is unchanged. Own insertion joins the100-group actor chronology with retained map/title identity. Immutable original title/digest/creation anchors, foreign surviving-title ownership and independent peer moves protect inverses; exact uncertain outcome recovery uses GET without reposting. Hidden Headers remain validated/bounded outside visible projection, and purge scrubs private receipts/causality. No media, dependency or retention category was introduced.

Final shared64tests/443assertions/10files and client207/1457/41 pass with typechecks. Broad server313/3908 passes had one older exact-summary fixture failure, corrected and covered by final targeted48/497/4 green including all16 Header cases. Final required bun run check passes with the existing portal chunk warning. Independent source review found and verified the fixed shared identity guard; no remaining concrete blocker was found. Actual two-account desktop/narrow acceptance covers validation/trim/native title focus, three-group title/move/insertion Undo–Redo preserving peer Summary, one-POST/one-GET lost response, peer title round-trip refusal/Skip and same-controller unrelated native history afterward, stale-gap review and unavailable-anchor cancellation, saved/history H2/title-only comparison, unchanged four-Step numbering and blank first Header. Invalid input-buffer title recovers through focused browser Ctrl+Z without an actor group or invalid shared write.

Read-only main generation3/revision283 confirms6 receipts/3 managed Headers (1 hidden), immutable original linkage and atomic records. Projection excluding inserted Headers exactly matches baseline265, with exact media references and unchanged immutable files. Fresh blank generation1/revision4 confirms3 receipts/1 Header and original blank content outside insertion. Actual axe desktop43passes/0violations/1incomplete contrast category, narrow40/0/0 and width390=390. The plan records captures, overlapping gates, the overwritten original red-log limitation, corrected automation setup and coverage limits. GIF/Divider, general deletion/duplication, drag, existing-Draft capture insertion, Demo authoring and distribution remain targets.


## Standalone Document Divider blocks — slice 040

[Slice 040](../plans/040-document-divider-blocks.md) adds strict payload-free Dividers at reviewed Section gaps and as a blank Document's first action. Shared validation retains hidden map identity without public lifecycle flags; dedicated guarded persistence atomically saves receipts, Draft/history/audit and unchanged media references. Actor insertion Undo/Redo composes with moves and native groups. Immutable original creation linkage and an independent foreign-move barrier prevent hiding peer work; exact uncertain recovery uses GET without reposting. Selected, saved and historical views render a labelled horizontal rule with no invented title/body/media fields or Step numbering.

Final shared74tests/474assertions/11files, client221/1565/43 and affected server328/4078/25 pass with typechecks. Required `bun run check` passes after the shared Dialog spacing fix; existing portal chunk warning remains. Independent source review and regression checks cover adjacent native Text history and synchronous old-generation fencing. Actual two-account desktop/narrow acceptance covers empty/blank insertion, keyboard focus/Cancel, repeated move/insertion inverses preserving unrelated Summary, one-POST/one-GET lost-response recovery, original peer-move conflict after later own moves, explicit Skip with usable unrelated native history, stale/unavailable gap recovery, saved/historical rules and6-event lifecycle filtering.

Read-only main generation3/revision300 verifies6 receipts/3 managed Dividers (1 hidden), original linkage and atomic records; projection excluding new Dividers equals baseline283 with exact unchanged media references and immutable files. Fresh blank generation1/revision4 verifies3 receipts/1 Divider and unchanged original blank content with no assets. Selected inspector axe desktop25/0/0 and narrow23/0/0; historical narrow23/0/0; desktop historical and modal have incomplete contrast/background-focus checks recorded in the plan. Width390=390. GIF payload editing/replacement, broader structural editing, capture insertion, Demo authoring and distribution remain targets; fixed GIF insertion is implemented in041 below. The complete application goal continues.


## Standalone fixed Document GIF blocks — slice 041

[Slice 041](../plans/041-document-gif-blocks.md) adds reviewed insertion of existing same-Project image/gif assets, including valid single-frame GIFs and a blank Document's first action. Informative alt or explicit Decorative purpose stays fixed after creation. Selected/saved/historical views use shared initially paused presentation with explicit Play/Pause, restart and protected-media failure/Retry. GIFs consume no Step number. Actor insertion Undo/Redo composes with native edits and moves, with immutable original payload/latest own structure and independent foreign-move guards. Unknown results require explicit GET-only recovery. Strict native primitive/map/lifecycle boundaries and exact active/hidden GIF media claims protect persistence and whole-Draft Restore; original bytes/timing/loop remain unchanged.

Final `bun run check` passes (`/tmp/ossie-check-gif-final-041.log`). Affected server344tests/4,317assertions/26files, client275/2,141/47 and shared80/464/11 pass; these are overlapping gates, not additive totals. Independent source review found no concrete blocker. Actual desktop1440×1000/narrow390×844 two-account checks cover genuine empty/filtered GIF counts, Library upload, Informative validation/focus, Decorative blank alt, first insertion, explicit playback/Pause, missing original/preview Retry, Undo/Redo, peer away/back conflict/Skip, usable unrelated native history, explicit stale-gap review, unavailable-anchor cancellation, exact one-POST/one-GET discarded-success recovery and saved/historical rendering. The final build confirms the scoped GIF search caption.

Read-only main generation3/revision313 verifies7lifecycle receipts/3managedGIFs, immutable linkage/payload, atomic history/Audit, exact retained Draft/history media claims and unchanged referenced files. Projection excluding new GIFs equals baseline300. Hidden reference checks pass at312. Fresh blank generation1/revision2 verifies one first GIF and preservation of original blank content outside insertion. Four Steps remain numbered in historical rendering. Empty narrow modal axe36passes/0violations/1incomplete background-focus check (manual containment verified); desktop selected43/0/1incomplete contrast category for clipped virtualized rows. Actual widths390=390 and1440=1440. The plan records capture and fault-injection details and coverage limits. GIF payload editing, replacement/general deletion, capture insertion, rich Demo authoring and distribution remain future work; no production-readiness claim is made.


## Document body input acceptance — slice 042

[Slice 042](../plans/042-document-body-input-acceptance.md) fixes reproduced horizontal overflow in the nested editor field grid and saved body presentation without changing typed grammar or limits. Actual accepted100,000-character bodies fit desktop1440px and narrow390px in editor and saved views. A100,001-character online proposal remains local and unsaved; actor Undo plus explicit reconnect confirms the unchanged valid durable body, preserving independent peer Summary edits.

Native rich/plain paste, keyboard Undo/Redo and saved reload pass; hostile synthetic ClipboardEvent input through the mounted handler strips unsupported executable/media content and unsafe links. Final generation1/revision12 has valid contiguous history, matching atomic audits, retained Text identity and zero media references. Final `bun run check` passes with the existing chunk-size warning; editor axe reports desktop43/0/0 and narrow40/0/0. Raw hostile system clipboard, remote-fetch experiments and actual browser node/depth/byte limit boundaries were not exercised. Broader authoring and distribution remain unfinished.


## Ordinary Document Divider deletion — slice 043

[Slice 043](../plans/043-document-divider-deletion.md) implements Member-capable deletion of a selected existing Divider regardless of creator, distinct from whole-Document lifecycle permissions. Fresh confirmation binds the authoritative reviewed revision and exact neighbors. Retained maps, immutable original receipts/digests, actor-owned Undo/Redo and independent foreign movement/lifecycle barriers preserve peer work. Unknown results remain locked for explicit GET-only recovery; stale review requires an explicit fresh read. No other block gains Delete in this slice.

Required build/types and282client tests/2,196assertions/47files pass; affected server85/996/5, shared36/129/3 and history HTTP28/304 pass (overlapping gates). Actual two-account desktop/narrow checks cover creator-independent deletion, Escape/focus, Undo/Redo, peer Summary, stale review, onePOST/oneGET discarded-success recovery, occupied Undo gap/Skip, peer lifecycle round-trip Redo conflict/Skip and saved/historical rendering. Final generation1/revision26 verifies17receipts/4retainedDividers/3hidden, fixed payloads, actor linkage, contiguous history/Audit, unchanged original Text and zero media references. A reproduced shared virtual-list responsive zero-height loop is fixed; repeated viewport switches and keyboard End work. Final editor axe desktop42/0/0 and narrow40/0/0; modal manual categories and other coverage limits are recorded in the plan. General deletion, duplication/conversion, capture insertion, Demo authoring and distribution remain unfinished.


## Ordinary fixed Document GIF deletion — slice 044

[Slice 044](../plans/044-document-gif-deletion.md) implements reviewed Member-capable Delete of an existing GIF regardless of creator. Fixed snapshot/description and exact revision/gap bind confirmation. Static review stops playback; unavailable preview keeps the saved role/description and allows hiding. The managed GIF and all retained media claims survive deletion. Actor deletion Undo/Redo restores the same map/payload with verified original media, protects foreign effects and composes with native history. Unknown results remain locked for explicit GET-only recovery; stale review requires fresh review. GIF payload editing/replacement and other block deletion remain unfinished.

Final required types/build and290client tests/2257assertions/47files pass. Affected server125/1604/7, shared50/171/4 and history HTTP29/318/1 pass; counts overlap. Actual two-account desktop/narrow checks cover static review/playback reset, Escape/focus, creator-independent Delete, Undo/Redo, stale rereview, onePOST/oneGET lost-success recovery, occupied restoration gap, peer lifecycle round-trip Redo conflict/Skip, unavailable preview deletion, saved GIF and desktop historical preview. Final generation1/revision19 verifies9GIFreceipts/one retained active map, fixed snapshots/digests and integrated identity, actor linkage, exact gaps, atomic history/Audit, unchanged Text/Section/peer Summary, every retained media claim and pinned1144-byte original hash. Editor axe desktop43/0/0 and narrow41/0/0; modal incomplete categories and remaining coverage limits are recorded in the plan. Owned fixtures/QA services are closed. Full application work continues.


## Ordinary Document Header deletion — slice 045

[Slice 045](../plans/045-document-header-deletion.md) implements Member-capable Delete of an existing Header regardless of creator. Frozen authoritative title/revision/gap, explicit stale rereview and locked GET-only unknown recovery compose with the existing actor chronology. Exact native whitespace, map/title identity and immutable original causal guards survive deletion Undo/Redo; later peer title/ownership, lifecycle or movement effects prevent an older inverse from erasing peer work. No body/media or new retention behavior is added.

Verified automated gates pass shared 48 tests / 181 assertions / 4 files, client 298 / 2,321 / 47 and affected server 142 / 1,781 / 7 including history HTTP. Required `bun run check` passes with the existing portal chunk-size warning. Independent client/UI/shared/server source review found no concrete blocker. Actual two-account desktop 1440×1000 and narrow 390×844 checks cover Member deletion of an Author Header with padded native title, onePOST/oneGET withheld-success recovery with dismissal/repeat locking and following-Text focus, Undo/Redo/Undo, changed native-title comparison with explicit fresh review, and refusal/Skip of an older inverse after a peer title edit/Undo round trip. Saved reader revision 16 renders the selected Header as H2 at desktop; historical Undo revision 14 renders it at desktop/narrow widths; the Header deletion filter shows six deletion/inverse results, and the read-only Member has no Restore control. The settled narrow stale capture fits width 390 without horizontal overflow and has readable buttons. Final disposable generation 1/revision 18, after a temporary Author title edit/Undo for the retake, passes strict integrity checks at revision 18: seven receipts (two deletions/four inverses), retained map/title identities, unchanged unrelated prose, zero media and matching atomic history/Audit. Editor axe reports desktop 42 passes / 0 violations / 0 incomplete and narrow 40 / 0 / 0; the dialog reports 32 / 0 / 2 incomplete background-focus/contrast manual categories. These results do not establish complete accessibility. The plan records captures and limits. No physical touch, zoom, six-theme or browser foreign-move claim is made. Full application work continues.


## Ordinary Document Tip and Alert deletion — slice 046

[Slice 046](../plans/046-document-callout-deletion.md) implements Member-capable selected Tip/Alert Delete regardless of creator. Exact reviewed rich body, fixed kind, revision and gap bind confirmation; valid empty bodies remain deletable. Actor-owned inverses preserve retained map/body identity and original orientation while rejecting later foreign body/ownership/lifecycle/movement effects. Explicit stale review, GET-only uncertain recovery and surviving-item focus reuse existing controls without media/retention changes. Text/Step/Section deletion and broader authoring/distribution remain unfinished.

Verified gates pass shared **47 tests / 206 assertions / 4 files**, all client **304 / 2,379 / 47**, affected server **173 / 2,174 / 8**, and focused client **18 / 150 / 2**; counts overlap. Required `bun run check` passes after the narrow action-stack fix, with the existing portal chunk-size warning. Independent shared/server/client/UI source review found no concrete blocker. Actual two-account desktop/narrow acceptance covers creator-independent populated bold Tip and valid empty Alert Delete/Undo, Tip Redo/Undo, real successful POST200 response withholding followed by one exact GET200, unknown Escape/dismissal locking and following-Text focus at both widths. Frozen peer body changes show original/current separately and require explicit Review before Delete/Undo; peer body edit/Undo blocks the older Redo and explicit Skip works. Final revision24 passes strict integrity checks:12 receipts (four original deletes/six inverses), exact raw snapshots/digests, source actors/anchors/gaps, retained map/XML identities, unchanged unrelated prose/Summary, atomic history/Audit and no media. Long narrow stale review scrolls to reachable actions. Saved revision24 shows the selected bold Tip at desktop1440×1000 and narrow390×844. Historical Tip deletion Undo revision18 shows its selected bold body at both widths, without Restore for the read-only Member; narrow horizontal width stays within390. The loaded Tip/Alert deletion filter contains both kinds and only deletion/inverse events, with no edit rows. Editor axe reports desktop44 passes/0 violations/0 incomplete and narrow41/0/0. Unknown Alert dialog reports32 passes/0 violations/2 incomplete aria-hidden-focus/color-contrast categories; focus locking and readable states were manually checked. No complete accessibility, physical touch, zoom, six-theme or browser foreign-move claim is made.


## Ordinary Document Text deletion — slice 047

[Slice 047](../plans/047-document-text-deletion.md) implements Member-capable selected Text Delete regardless of creator, including legacy unflagged Text. Exact copied rich/empty body, revision and gap bind review. Managed adoption retains map/body XML identity; modern original/inverse causality protects peer work while legacy receipt compatibility stays distinct. Unknown recovery uses exact GET only, stale comparison requires explicit fresh review, and confirmed deletion focuses a surviving item. No media or retention-policy change is added. Section Delete and broader authoring/distribution remain unfinished; Step Delete is implemented by slice048 below.

Verified automated gates pass shared **37 tests / 168 assertions / 4 files**, all client **317 / 2,455 / 49**, affected server **152 / 1,819 / 8**, and final Text **20 / 293 / 1**; counts overlap. Required `bun run check` passes. Root personally inspected six actual populated/unknown/stale runtime captures at desktop1280 and narrow390 (`/tmp/ossie-text-delete-047/runtime-*.png`). Actual two-account checks cover Member deletion of rich legacy-unflagged Author Text, Undo/Redo/Undo, modern empty Author UI creation at baseline revision2, a real successful Member POST200 response deliberately lost followed by exactly one GET200, locked Escape/Cancel/Delete, following-Text focus and Undo. Peer append during frozen review disables Delete and shows old/current body separately; explicit Review then Delete/Undo preserves the new bold body. Peer body edit/native Undo blocks the older Redo; explicit Skip succeeds without a new revision. Final strict read-only revision13 verification confirms nine modern receipts including the baseline creation, three original deletes/five inverses, exact snapshots/digests/source actors/anchors/gaps, retained map/XML identities, unchanged unrelated title/Summary/prose, no media and contiguous atomic history/Audit. Saved Draft revision13 retains the reviewed bold peer body at desktop/narrow widths. The loaded Text deletion filter shows eight matching results of13 total (three original deletes/five inverses), excluding baseline creation and native editing. Historical Undo revision11 renders the read-only bold body at both widths, with no Member Restore action. The final strict helper remains PASS at revision13 (`/tmp/ossie-text-delete-047/final-state.json`). Axe reports saved desktop42 passes/0 violations/0 incomplete, narrow43/0/1 incomplete color-contrast category covering six clipped virtual-outline nodes, and dialog32/0/2 incomplete focus-guard/background and contrast categories. Visible colors were manually readable; Tab traversed Cancel/Delete/Close through the BaseUI inert guard back to dialog actions without reaching background controls, and Escape restored Delete Text focus. This is not a complete accessibility claim. Narrow stale review fits width390 without horizontal overflow (dialog top42/bottom844, actions bottom821). No physical touch, zoom or all-theme claim is made.


## Ordinary Document Step deletion — slice 048

[Slice 048](../plans/048-document-step-deletion.md) is implemented and verified. Member-capable selected Delete supports captured legacy and modern screenshot-less Steps regardless of creator. Frozen full-Step snapshot/revision/gap, separate stale original/current comparison, explicit fresh review and locked exact GET-only unknown recovery compose with actor chronology. Retained nested identities and immutable original causal guards protect peer work. Hiding requires no original bytes; ordinary Undo verifies a screenshot original through complete decode/oriented dimensions/size/SHA. Whole-Draft Restore retains its existing history-claim/size/SHA Step checks, now including hidden originals; these are distinct verification paths. Section deletion is implemented by049 below; broader authoring/distribution remains unfinished and the full application goal remains active.

Verified gates pass all client **330 tests / 2,534 assertions / 51 files**, focused client **24 / 163 / 4**, shared **42 / 195 / 3** and final affected server **245 / 2,999 / 16**; counts overlap. Required `bun run check` passes. A final constraint-timeout test issue came from a lazy Bun SQL assertion, was fixed without production changes and passed targeted **1 / 30** before the final server gate. Dedicated `project-media.test.ts` was not rerun; relevant reference/file behavior is covered by the affected suites. Independent source review found no concrete blocker.

Root personally inspected the six actual Doop frames before implementation and runtime confirmation, empty unknown and stale states at desktop1280 and narrow390. Actual two-account checks cover Member deletion of a captured legacy Author Step with Undo/Redo/Undo, modern empty Author UI creation at baseline2, and a real committed POST200 deliberately lost followed by exactly one GET200. Unknown Escape/Cancel/Delete remain locked with no Close control; confirmation focuses Finish and Undo succeeds. Peer bold body append during frozen review shows old/current separately in desktop columns/narrow stacking, disables Delete and requires explicit Review; Delete/Undo preserves the updated full payload. A later peer append/native Undo blocks the older Member Redo; explicit Skip adds no revision. Long-image review scrolls internally with reachable narrow actions and no horizontal overflow. Aborting only the original-image browser request shows informative fallback while Delete remains enabled at both widths; cancellation makes no mutation.

Strict final read-only revision13 verification confirms nine Step receipts including baseline creation, three original deletes/five inverses, exact full snapshots/digests/source actors/anchors/gaps, retained map/title/alt/body/annotation identities, unchanged unrelated title/Summary/before/after, exact current and every historical retained Step/GIF media claim, and unchanged pinned PNG size/hash/bytes. Saved revision13 and historical Undo revision11 show rich body and annotated image at both widths, with no Member Restore. The Step deletion filter shows eight matching results of13 total, excluding creation/native edits. Artifacts are `/tmp/ossie-step-delete-048/runtime-*.png` and `final-state.json`.

Axe reports dialog38 passes/0 violations/2 incomplete categories (background/focus guards, seven nodes; overlapping-caption contrast, one), saved desktop44/0/1 overlapping-caption category and narrow45/0/1 clipped virtual-outline contrast category, six nodes. Manual Tab through Cancel/Delete/Close and the inert guard returns to Cancel without focusing background controls; Escape returns to Delete Step. No complete accessibility, physical touch, zoom or all-theme claim is made. Both named QA browser sessions and the owned QA server were closed; the user's Vite/IAB were preserved.


## Ordinary Document Section deletion — slice 049

[Slice049](../plans/049-document-section-deletion.md) implements the accepted whole-unit behavior for every Project editor, regardless of creator. Delete retains the Section and its ordered visible blocks for Undo/history, preserving full payloads, native identities and protected media; independently hidden children stay unchanged. At least one active Section remains. Frozen complete review, explicit stale rereview, GET-only uncertain recovery, actor-owned inverses and foreign-work protection compose with existing history. Migration036 preserves legacy insertion compatibility and strict modern original/source metadata. Ordinary whole-unit Undo verifies every distinct destination original before committing.

Final affected server422/5,456/25, shared155/908/25, all client349/2,693/55 and required `bun run check` pass; counts overlap. Actual Author/Member desktop/narrow acceptance covers seven-kind populated and empty Sections, Undo/Redo, rich/media retention, peer review and persistent Redo conflict/Skip, onePOST/oneGET lost-success recovery, last-Section refusal, saved/historical rendering/filter, unavailable-preview deletion and keyboard/focus. A reproduced generation rollover bug was fixed and retested: global Check survives while old deletion outcome is unknown, then explicit reopen leaves the restored generation unchanged. Rich finalrevision10 and empty finalgeneration3/revision8 readonly checks bind retained identities/receipts/atomic records; the plan records exact evidence and coverage limits. Scoped axe finds zero violations with incomplete clipped/overlap contrast checks requiring manual review.

The existing block-move protocol has a latest-receipt chronology limit, described in the plan; it does not carry separate immutable original source identity. Broader Document/Demo authoring, Publications/Links/readers/exports/analytics and verified deployment remain unfinished. The full goal continues.


## Text recovery across Draft restores — slice 050

[Slice050](../plans/050-document-text-generation-recovery.md) fixes the reproduced Text facade lifecycle bug during generation rollover: pending/unknown outcomes retain their original Check action and prevent premature discard. Exact older receipt recovery rejects old-state merging/history registration; explicit reopen mounts the current Draft. Section recovery retains its existing regression coverage through the shared outcome-view helper. No server, permission, media, protocol or reload-recovery change is included.

Focused23/216/4, all client352/2,729/56 and required `bun run check` pass. Actual two-account lost-success/Restore reproduces the prior failure, then verifies fixed desktop/narrow Check, disabled discard, keyboard Tab/Enter recovery, exactly onePOST/oneGET and intact bold Text after fresh reopen. Readonly finalgeneration3/revision8 matches original source bytes/native XML identities and verifies three immutable Text receipts, two Restore receipts and eight atomic History/Audit points. Narrow current editor axe41/0/0; full coverage limits are in the plan. The full application goal continues.

## Demo Screens from the Project Media Library — slice 051

[Slice051](../plans/051-demo-screen-library-insertion.md) implements existing same-Project image insertion into existing Chapters for authorized Project editors, with frozen named-gap review, protected aspect-ratio stage, responsive Contents/inspector, native labels and actor100-action mixed Undo/Redo. New Screens have no Overlays; existing captured Guide points remain read-only context and GIFs display as stills. Migration037 and the strict source-linked protocol retain hidden native containers/media, reject foreign ownership round trips and persist atomic History/Audit/references/receipts. Unknown recovery uses exact GET without resend, including retained controller behavior across generation retirement.

Final shared164/944/26, affected server235/3,171/14, all client374/2,839/59 and required `bun run check` pass; counts overlap. Actual two-account desktop1280/narrow390 acceptance covers validation/focus, native/insertion chronology, peer Summary, stale picker/review, peer label round-trip conflict/Skip, two separate onePOST/oneGET discarded-success recoveries, GIF still, image failure/Retry, real server interruption/native proposal persistence and real authentication-loss clearing. Final readonly generation1/revision17 binds five retained Screens, eight structural receipts, seventeen atomic History/Audit points and forty-five exact retained media claims; original file hashes/dimensions and baseline/native identities pass. Scoped editor axe desktop24/0/0 and narrow22/0/0; the plan records layout deviations and coverage limits. Broader Demo structural/Overlay authoring, Preview/history/Restore and the ordered distribution/export/deployment work remain unfinished. The full goal continues.


## Empty Demo Chapter creation — slice052

[Plan052](../plans/052-demo-chapter-creation.md) records verified named empty Chapter insertion after the selected Chapter or at Demo end, fresh adjacent-gap review, native title focus and mixed actor Chapter/Screen/label Undo/Redo. Pending/unknown retains exact title/gap and resolves one actor UUID through GET; peer changes require explicit review. Original full empty payload/gap/actor/anchor is immutable, hidden Chapters retain native containers, and foreign title/Screen round trips remain inverse barriers. Atomic receipts/history/Audit/causality and purge tombstones use migration038; no new dependencies.

Required build/types pass; client391/2956/63, shared172/982/27 and217 affected server tests/2883assertions/12files pass (gates overlap). Actual two-account desktop/narrow creation, native chronology, peer Summary/conflicts/Skip, stale review, clean onePOST/oneGET response-loss recovery, real disconnect and401 clearing pass. Strict readonly generation1/revision28 verifies11Chapter receipts,5Screen receipts,28atomic History/Audit points, retained native identities,25exact media claims and unchanged fully decoded original. Ten actual Doop references and final browser captures were inspected. Shared narrow bottom-sheet and axe incomplete contrast categories are recorded accurately in the plan. Broader Chapter/Screen structural controls, overlays, Preview/Publish and distribution remain unfinished; the complete application goal continues.


## Retained Demo Screen moves — slice053

[Plan053](../plans/053-demo-screen-moves.md) implements explicit within/cross-Chapter moves of captured and Library Screens with exact fresh named gaps, Next/start consequences, retained native identity/media/Guide payloads and mixed actor100 move/insertion/native history. Strict nine-key source-linked receipts, target Item ownership and immutable foreign-effect anchors use migration039; unknown outcomes reconcile one UUID through GET without resend and remain recoverable across generation retirement. Structural Draft validation permits broken navigation with named missing-start/terminal-Next issues; no destination is automatically rewritten.

Shared 178/client 404/affected server 180 tests and required check pass; counts overlap. Actual keyboard/focus, within/cross moves, discarded committed POST200→one exact GET200, stale peer Library insertion/fresh review, own native/move chronology, foreign target round-trip conflict/Skip, real server stop/offline Guide recovery and 401 private clearing were verified. Final readonly generation 1/revision 24 verifies 8 original moves/2 Undo/2 Redo, one peer Library Screen/one Chapter, 24 atomic History/Audit points, 50 exact hidden-inclusive Draft/History claims, preserved full native containers/captured flag absence, pinned sources/anchors, 50 original metadata rows and two unchanged fully decoded originals. Empty first Workflow plus Explore retains the ordered Screens and named broken navigation.

All 18 actual Doop reference screenshots (nine pairs) were inspected. Runtime uses the shared scrolling narrow sheet and existing presence header rather than static inset composition. A 640×400 viewport equivalent to 200% reflow has no horizontal overflow; reduced motion has no active animations; two scoped Dialog axe scans report 0 violations/0 incomplete. Modal isolation and focus passed: background Sign out has aria-hidden and the BaseUI inert marker, eight Tab presses remain in Select/Cancel/Close, and Escape returns to Move Screen. The final narrow footer is fully contained. A DOM-only 1,000-character unbroken-label probe exposed implicit grid overflow. The scoped `minmax(0, 1fr)`/wrapping correction passes with the rebuilt stylesheet and no override: dialog scroll/client width is 386 at narrow 390 and 716 at desktop 1280; Select widths are 338 and 326 respectively. The final required check passes. No database changes followed revision 24. Both owned browser sessions and the QA server are closed, Doop review status is cleared, and the main database lease is returned. The plan records private gate/proof/runtime evidence paths. These results do not claim physical touch, all themes or full accessibility. Chapter moves and ordinary Screen/Chapter deletion now ship in slices054–056; new Overlays, Demo Preview/playback/history/Restore, publishing and distribution remain unfinished. The full goal continues.


## Retained Demo Chapter ordering — slice054

[Plan054](../plans/054-demo-chapter-moves.md) implements explicit ordering of visible populated/captured and empty Chapters. The shared chooser reviews ordinals/named neighbors, first child/count, changed Next/start and persistent navigation issues. Confirmation retains current selected Chapter/Screen/Guide and focus; strict unknown uses Check without resend, and stale review separates actual current position from requested gap. Migration040 retains immutable original snapshots/digests/source orientation with atomic History/Audit/references/receipts. Inverses preserve current peer titles and child membership, while foreign target Chapter move/lifecycle round trips block older Undo. Chapter position alone leaves051/053 Screen sources usable.

Required final check, shared183/1086/29, client418/3251/69 and affected server195/2520/14 pass (gates overlap). Actual two-account desktop/narrow verification covers peer title/child retention through mixed ordering inverses, selected Guide preservation after its Screen changes parent, exact lost POST200→GET200, foreign away/back conflict/Skip, empty-first and boundary Next consequences, fresh stale review, real service interruption/local-title save/native Undo, and private clearing during expired-session review. Live review ambiguity and spacing were corrected in focused commits and re-inspected with the rebuilt assets. Equivalent200% reflow and reduced motion pass; narrow scoped axe0/0, reflow0violations/one incomplete partly clipped-label contrast check. Physical touch/all themes/full accessibility remain unverified.

Strict READ ONLY generation1/revision48 proof binds5 originals/5Undo/4Redo Chapter moves,48 contiguous History/Audit points,98 exact hidden-inclusive retained claims, native maps/containers/captured flag absence, pinned051–054 immutable sources and unchanged50 asset metadata rows/two fully decoded original files. The plan records private proof/gate/runtime paths and synthetic fixture limitations. Both owned test browsers and QA server are closed; database lease returned. Ordinary Screen/Chapter deletion now ships in slices055/056; new Overlays/destinations, Demo Preview/playback/history/Restore and ordered publishing/distribution/export/analytics/deployment remain unfinished. The complete application goal continues.


## Ordinary Demo Screen deletion — slice055

[Plan055](../plans/055-demo-screen-deletion.md) implements reviewed deletion of captured and Library Screens for Project editors, retaining their complete native Guide payloads and originals for actor Undo/history. Empty Chapters survive. Full snapshot/revision/gap review, fresh peer review and GET-only unknown recovery share existing collaboration boundaries. Undo/Redo retain native identity and refuse foreign effects after immutable original anchors. Required check and shared187/client436/affected server192 tests pass; actual two-account desktop/narrow and read-only revision60 proof verify60 atomic History/Audit points,122 exact claims and unchanged original media. The plan records evidence and coverage limits. Chapter deletion ships in slice056 below; broader Overlay/destination authoring, Preview/playback, whole-Demo history/Restore and publishing remain future.


## Ordinary Demo Chapter deletion — slice056

[Plan056](../plans/056-demo-chapter-deletion.md) implements creator-independent populated/empty Chapter deletion for Project editors, retaining the exact visible ordered Screen/Guide unit, originals/native identities and actor100 source-linked Undo/Redo. At least one active Chapter remains. Independently hidden Screens stay excluded; current destinations and existing creation/move source rules remain intact. Fresh full-unit review, strict hidden receipts, explicit stale re-review and exact GET-only recovery preserve existing authority/generation/serialization boundaries. Migration042 stores immutable original snapshots/anchors with strict tombstones; hide reads no file, restoration fully verifies distinct retained originals and persistence remains atomic.

Final shared192/1132/29, client459/3620/75, affected server203/2433/14 and required `bun run check` pass (gates overlap); client focused18/204/2 passes. Actual two-account desktop/narrow QA verifies empty and populated deletion, portrait/full Guide retention, peer title change/native Undo and explicit fresh stale review, locked committed-response loss resolved by onePOST/oneGET, and deletion Undo/Redo. Ten Doop renders were inspected. Narrow390×844 has no horizontal overflow and reachable sheet actions. Read-only generation1/revision70 proof binds three original deletes/one Redo/four Undo restorations,70 atomic History/Audit points,142 exact hidden-inclusive claims, unchanged50 metadata rows/two fully decoded originals, full retained payloads/native containers/order Items and prior051–055 sources/anchors. The plan records private evidence paths and scope limits. Both owned browsers and QA server are closed; DB/service lease returned.

No fresh access-loss/offline browser test, new accessibility audit, physical touch, zoom or all-theme coverage is claimed. New Overlay/destination authoring, Demo Preview/playback/history/Restore, whole-Demo deletion and ordered publishing/distribution/export/analytics/deployment remain unfinished. The complete application goal continues.


## Captured Guide position editing — slice057

[Plan057](../plans/057-demo-guide-position.md) implements normalized point movement for existing visible captured Guides using drag, Arrow/Shift+Arrow and explicit percentage Apply. Native actor100 Undo preserves peer coordinates; stale numeric proposals require fresh review, and offline applied edits use existing autosave recovery. Point containers, labels, destinations, Screen/Chapter order and protected originals remain intact. Required checks and two-account desktop/narrow tests pass; the final generation1/revision95 proof verifies95 atomic History/Audit entries and192 media claims with all test coordinates restored. New Overlays, body/style/destination authoring, Preview/playback and publishing remain targets. The plan records precise coverage and limitations.

## Guide destinations and navigation repair — slice058

[Plan058](../plans/058-demo-guide-destinations.md) implements Next, specific Screen, Chapter, external URL and Finish for existing visible Guides, with named current resolution, explicit local proposals and repairable missing targets. Serialized actor operations retain native containers, original media and peer point edits; source-linked Undo/Redo, fresh stale/offline review and exact GET-only unknown recovery are verified. Required checks and actual two-account desktop/narrow acceptance pass. Read-only revision117 proof verifies117 atomic History/Audit rows,236 retained media claims, restored routes/points/order and unchanged protected originals. New Overlays/body/style editing, Preview/playback/history/Restore and publication remain future; the full application goal continues.


## Optional Guide body editing — slice059

[Plan059](../plans/059-demo-guide-bodies.md) implements plain optional multiline bodies on existing visible Guides with native autosave and actor Undo/Redo. Trusted initial room preparation preserves old empty canonical payloads and immutable history; raw container adoption/replacement and hidden ownership edits reject. Peer body text survives own native Undo and destination Undo. Required checks and actual two-account desktop/narrow acceptance pass, including local validation, offline recovery and private access clearing. Read-only revision130 proof verifies130 atomic History/Audit points,262 retained media claims, restored bodies/routes and unchanged earlier receipts, native containers and protected originals. New Guide creation/style, Preview/playback/history/Restore and publishing remain targets.


## Point Guide creation — slice060

[Plan060](../plans/060-demo-guide-creation.md) implements local pointer/keyboard placement on a loaded visible Screen and explicit required title/accessibility review with named initial Next/Finish destination. Managed Guides retain owner/lifecycle metadata and full native containers when creation Undo hides them; Redo restores the same identity. Atomic actor receipts, peer causality, stale/offline fresh review and GET-only uncertain recovery are verified. Required checks, two-account desktop/narrow QA and read-only revision150 proof pass:150 History/Audit entries,302 image claims, two new Guides hidden, earlier sources and protected originals preserved. Ordinary Guide deletion controls, appearance/other Overlay kinds, Preview/playback/history/Restore and publication remain future; the full application goal continues.


## Ordinary Guide deletion — slice061

[Plan061](../plans/061-demo-guide-deletion.md) implements full captured/managed Guide review and retained deletion for Project editors. Undo restores the same Guide, including padded labels, body, point and destination; native edits and creation/deletion retain independent actor chronology. Frozen stale/offline review requires explicit refresh, and unknown outcomes use exact GET without resending Delete. Foreign delete/restore round trips fence older history. Required checks, two-account desktop/narrow QA and scoped accessibility audits pass. Independent read-only revision196 proof verifies196 atomic History/Audit entries,394 retained media claims, preserved native containers, earlier receipts and protected originals. Appearance, Preview/playback, readable history/Restore and distribution remain targets; the complete application goal continues.


## Guide bubble appearance — slice062

[Plan062](../plans/062-demo-guide-appearance.md) implements preferred Automatic/Above/Right/Below/Left placement and pointer visibility on existing visible point Guides. Optional nondefault scalars preserve legacy canonical bytes and retained containers. Copied per-field review preserves independent peer edits; overlap and offline reconnect require explicit review. Native actor history composes with full Guide creation/deletion, while whole-unit source guards include appearance tombstones. Desktop/narrow browser acceptance, keyboard reading, private access clearing and required checks pass. Independent read-only revision238 proof verifies42 declared actions,238 atomic History/Audit entries,478 exact media claims and unchanged original history, receipts and media. The private editor preview adapts and scrolls long instructions without moving the selected target. Preview/playback, readable history/Restore, other Overlay kinds and distribution remain targets; the full application goal continues.


## Private saved-Draft Demo Preview — slice063

[Plan063](../plans/063-demo-private-preview.md) implements authorized private Preview while preserving the mounted editor selection and actor Undo/Redo. Playback starts at the first Chapter, supports explicit Guide destinations and actual-path Previous, and completes only through Finish. Peer edits leave the loaded snapshot stable until explicit Reload. Desktop/narrow browser checks verify multiple Guides, portrait source-fit, long desktop instructions, outbound and broken routes, loading/Retry, offline/access loss and simulated stale-response cancellation. Required checks and565 client tests pass; final scoped axe reports0 violations/0 incomplete findings. Independent unchanged-state and separately declared mutation proofs preserve original history, receipts and media through revision254. Native200% zoom and all-theme coverage remain unverified. Readable Demo history/Restore, other Overlays and public distribution remain targets; the complete application goal continues.

## Private Demo saved-history inspection — slice064

[Plan064](../plans/064-demo-history-inspection.md) implements authorized searchable/paginated events, actor/type filters and immutable identity-based before/after Chapter, Screen and Guide details. Admins, Owners and Members can inspect saved records; editor entry uses the existing leave guard and explains session Undo retirement. Required check,57 HTTP regression tests/658 assertions and49 pure tests/250 assertions pass. Actual desktop/narrow checks cover254 events, keyboard virtualization, page100, browser Back, full2257-character retained Unicode text, transport Retry, late-read disposal and real session-loss clearing. Strict unchanged proofs preserve generation1/revision254,254 atomic History/Audit points,38 receipt families,510 media claims and original bytes. Scoped axe found0 violations and one incomplete contrast rule on clipped virtualized rows; native zoom/all-theme coverage remains unverified. Whole-Demo Restore, historical playback, other Overlay kinds and distribution remain targets.


## Whole-Demo Working Draft Restore — slice065

[Plan065](../plans/065-demo-draft-restore.md) accepts Owner/Admin whole-Demo Restore with exact retained Yjs bytes, fully verified hidden-inclusive originals, atomic generation/history/audit/receipt replacement and Member read-only history. Fresh revision guards reject unreviewed peer edits. Actual desktop/narrow checks verify confirmation, generation retirement, two discarded successful-response recoveries, GET-only reload before editor entry, older receipt versus newer Draft, cancelled/invalid review handling and real authentication clearing. Required and focused checks pass. Independent read-only proof verifies the disposable generation5/revision7 Demo, seven History/Audit entries, four receipts and16 exact claims; the prior revision254 fixture remains unchanged. Media-blocker UI uses an explicitly simulated delivery response; server rejection is tested. Accessibility, zoom/theme and push limits are recorded in the plan. Historical playback, other Overlay kinds and distribution remain subsequent work.


## Private historical Demo playback — slice066

[Plan066](../plans/066-demo-historical-playback.md) accepts read-only playback of an exact selected saved Demo for Admins, Owners and Members. Recorded title, Summary, actor/time and generation/revision remain separate from the current Draft; Restore stays a separate authorized review. Real desktop/narrow checks cover older peer-edited state, Guide/Finish navigation, URL reload/Back/Forward and return focus, real empty creation history, delayed-response disposal and authentication clearing. Exact local metadata/image delivery failures retain context; Retry restores the original, and Media Library preserves the historical return route. Current Preview regression, required code checks and focused HTTP/controller tests pass. Full before/after proof preserves current generation5/revision7, all seven History/Audit records, four receipts,16 claims and original bytes. Settled selected/recovery/empty accessibility audits report zero violations; one transient Button contrast finding after Retry and zoom/theme/touch/live multi-event limits are recorded in the plan. Broader Overlay/Screen authoring and distribution remain required; the full goal continues. Commits remain local pending GitHub push approval.


## Retained Demo Screen duplication — slice067

[Plan067](../plans/067-demo-screen-duplication.md) accepts independent copies of visible Screens and their complete visible Guide payloads into explicitly reviewed Chapter gaps. Fresh native IDs/containers preserve exact titles and shared immutable originals; self-Screen links remap to the copy. Actor Undo/Redo retains the full copied unit. Required checks and actual two-editor desktop/narrow acceptance cover stale source/gap, independent edits, GET-only uncertain recovery, media failure/Retry, disconnect, generation retirement and authentication clearing. Final scoped proof verifies12 linked History/Audit points,6 Screen receipts,1 Restore receipt and26 media claims. The plan records GC normalization and accessibility/zoom/theme limits. Other Overlay kinds, crop/fit, screenshot replacement, capture into existing Drafts and distribution remain targets.


## Demo editor stage zoom — slice068

[Plan068](../plans/068-demo-editor-stage-zoom.md) accepts browser-local Fit and50/75/100/150/200% source-image zoom in the private editor, with a keyboard-scrollable viewport and readable44px Guide targets/bubbles. Actual landscape/portrait desktop/narrow checks verify source-relative drag/keyboard movement, unapplied proposal preservation, drag cancellation on zoom/resize, placement Escape, image Retry, real disconnect and authentication clearing. Required and focused checks pass; scoped stage axe reports zero violations/incomplete checks. Independent final generation2/revision18 proof preserves all earlier History/Audit/receipts/media and restores exact baseline payload after six declared point actions/inverses. Preview remains fitted. Generation, native browser zoom, theme/touch and capture limits are recorded in the plan. Other Overlay/Screen authoring and distribution remain required; commits are local pending push authorization.


## Demo screenshot replacement — slice069

[Plan069](../plans/069-demo-screenshot-replacement.md) accepts reviewed replacement of a visible Screen image with a verified existing same-Project original. Keep visible Guides is the default; explicit removal retains their full native content for actor Undo/history and preserves independently hidden Guides. Full source/destination dimensions, alt text, Guide payloads and coordinate comparisons precede confirmation. Exact GET-only recovery, sequential Undo/Redo, stale peer review, real offline reconnect, failed-image repair/Retry and private access clearing pass desktop/narrow acceptance. Required checks and focused client40/server14 tests pass. Independent final generation2/revision32 proof verifies32 History/Audit rows,12 replacement receipts,60 exact media claims, unchanged earlier evidence/originals and restored visible content. The plan records browser/retirement/theme limits. Other Overlay kinds, crop/fit, existing-Draft capture and distribution remain required; the complete goal continues. Commits remain local pending push approval.

## Demo Screen crop preparation — slice070, not accepted

[Plan070](../plans/070-demo-screen-crop.md) records verified internal optional crop validation, native collaborative guards, source/viewport coordinate helpers and crop-preserving image replacement/inverses. Legacy crop-free bytes and receipt envelopes remain unchanged; isolated HTTP tests verify cropped retained snapshots, Undo/Redo, exact media claims and a populated legacy receipt-table upgrade. Required workspace checks pass. No user-facing crop control, semantic crop-save endpoint or cropped player presentation ships. Excluded Guide handling awaits the user decision; Doop adaptations, shared stage integration and actual desktop/narrow acceptance remain required.

## Immutable Document Publication and private reader — slice071

[Plan071](../plans/071-document-publication.md) accepts Owner/Admin review and explicit publication of the exact saved visible Document. The transaction freezes canonical content, publisher/time and source generation/revision/digest; verified same-Project originals, immutable media claims, Audit and actor UUID receipt commit together. Publishing changes no Draft or actor Undo. Member review/read remains authorized and read-only. Exact GET recovery works after newer edits, loss of Publish authority and whole-Draft Restore; full access loss clears private content. Public Link creation remains separate.

Saved Draft preview and immutable private copies share Scroll/Slides, ordered supporting blocks, grouped Contents/focus, local progress, safe source links, crop/annotation rendering, protected-image Retry, keyboard/pointer zoom and explicitly controlled GIF playback. Actual desktop/narrow Owner/Member checks cover successful/lost-response publication, exact issue repair, unavailable-media retry, stale peer edits, Undo preservation, offline preparation/reconnect, real role/full-access transitions and unknown outcome after generation retirement. Independent declared proofs verify3 exact Publications/receipts/publish Audit/claims, unchanged older copies/original and the explicitly restored generation2/revision4/History4 source.

Affected isolated server/lifecycle checks pass20 tests/364 assertions; final shared/controller/source/navigation checks pass42/294. Required workspace check passes with the existing chunk-size warning. Reader-scoped axe reports zero violations; desktop has one incomplete contrast check, narrow none.200%-equivalent CSS viewport reflow passes after wrapping/growing controls; native browser zoom, all-theme and mobile-touch coverage remain limitations. The plan names Doop references, runtime artifacts and automation corrections. No application database migration, deployed endpoint or pushed commit is claimed; public Links/embed, Demo publication/player, exports, analytics, appearance settings and verified self-host deployment remain required for the full goal.

## Packaged Markdown Document exports — slice075

[Plan075](../plans/075-document-markdown-export.md) is accepted locally. Share offers reviewed HTML and Markdown ZIPs with explicit Download, frozen Publication or Unpublished saved Draft identity and fresh authority checks. Markdown includes safe rich text, local exact originals and bounded cropped/annotated presentation derivatives with lossless animated timelines. Reader fonts/page appearance remain reader-controlled. Required workspace checks pass; focused tests pass50/322 and isolated HTTP tests6/121. Actual Owner/Member desktop/narrow checks verify format selection, downloaded packages, safe local CommonMark reading/media fidelity, failure/cancel/retry, access clearing and unchanged sources. Fixture schema/media/browsers are cleaned. The plan records reader/rendering limits. PDF, analytics, Demo distribution and verified deployment remain required; commits are local pending push authorization.

## Reviewed PDF Document export — slice076

[Plan076](../plans/076-document-pdf-export.md) is accepted locally. Frozen-source/fresh-authority PDF preparation and explicit Download include strict print settings, sandboxed Chromium, bounded media/resources/native output, required fonts, paper backgrounds and owned process/profile cleanup. Its recorded workspace, focused27/220, native12/70 and HTTP10/201 checks pass; actual Owner/Member desktop/narrow controls, downloads, cancellation/retry, access loss, immutable-source and Poppler theme/page proofs pass. Runtime and accessibility/pagination limits remain documented. This records the previously accepted slice, not a new deployment claim.

## Minimal per-Link Document analytics — slice077

[Plan077](../plans/077-document-link-analytics.md) is accepted locally. Successful visible public reader/HTTP embed loads produce memory-only anonymous visits, qualified Scroll/Slides Step progress and server-derived final-Step completion. Strict same-origin ingress, fixed expiry, exact scope FKs, final authority/expiry/abort checks, zero authoring mutation, retained revoked history and Project purge are verified. Members can open per-Link analytics through Share independently of management rights. UTC cohorts, cumulative furthest progress, numerator/denominator, daily Views, previous-period comparison, loading/zero/failure/retry and explicit privacy help use shared controls and semantic tokens.

Required workspace checks pass with the existing portal chunk warning; final focused client25/145, analytics HTTP9/143 and lifecycle11/271 checks pass. Actual direct/iframe/private-preview, continuous Scroll, Member entry/loss, date/zero/retry, revoked history and desktop/narrow checks pass. Independent source invariants and owned schema/media/authentication/browser cleanup are verified. Scoped axe has zero violations: narrow no incomplete checks, desktop one incomplete contrast check for clipped daily-table rows. The existing workspace chrome is reused; native date-picker typing, prerender activation, touch/zoom and all-theme accessibility are not claimed. Demo summaries/analytics/authoring/distribution, Link rename/duplicate, appearance settings and verified self-host deployment remain required. Commits are local; earlier push approval rejection remains unresolved.

## Organization appearance — slice080

Separate Organization-wide internal and current publication presets/font pairs are implemented locally in [plan080](../plans/080-organization-appearance.md). Admin Save uses explicit saved revision, atomic Audit and exact actor-operation recovery; Members read saved choices without Save. Local previews, Cancel/leave guards, font failure/Retry, concurrency, definite/uncertain failures and access clearing are verified. Public/private Embed appearance and frozen export font behavior share the registry; actual extension sign-in confirms selected Citrus typography after a shared Chrome body-font correction.

All six internal settings presets pass desktop/narrow scoped audits. Native200% Citrus reflow and keyboard focus pass; this does not certify every open-menu rule or all-six native zoom combinations. The plan distinguishes API/controller/source proofs from browser evidence. Private Publish-review/immutable-reader appearance is now scoped across reader, Contents and zoom without changing workspace appearance; actual distinct-font desktop/narrow, Retry preserving Slides and session-loss checks pass. Safe reader evidence and complete owned cleanup are recorded in the plan. Native visibility refresh, all-six native zoom/open-picker coverage and full application verification remain explicit work. No deployed settings, production migration or GitHub push is claimed.

## Immutable Demo publication preparation — slice081

Local backend implementationb7a3aac adds exact saved-source review, immutable Demo publications, actor/UUID recovery and lifecycle counts/purge through migration053. Existing Document correction0ac6e40 denies privately deleted content and binds operation recovery to its exact source/publisher. Shared readiness/contracts9140fb5 use existing navigation semantics and strict counts. Actual Demo/Document/lifecycle HTTP checks pass34 tests/534 assertions and shared checks9/53, with guarded disposable teardown. The stable workspace check passes. Cropped Screens remain explicitly unplayable for new publication; the unresolved crop decision is retained.

Shared saved-source preparation, the actor-bound Demo recovery controller and mounted editor review/private player are implemented locally. Root focused source/controller checks pass57 tests/557 assertions, detail/controller checks42/442 and existing playback checks8/40; final required workspace check passes. Bounded preparation, actual operation abort/deadline, strict immutable detail validation and exact GET-only unknown reconciliation are covered. The mounted reader uses current scoped publication appearance and explicitly blocks unsupported retained crops. Native desktop/narrow review/Publish/private playback, real Member read-only/403, session-revocation clearing, first-Chapter/Guide/media repair and appearance Retry retaining Screen2 pass. Additional actual peer edits invalidate frozen review; real History Restore retires the room without losing exact GET recovery or old-generation immutable reading. Commit15c1528 guards stale Discard/reopen during unknown publication and reuses shared wrapping for the long narrow control. A fresh pinned fixture proves Project revision5→11 for one edit/two Publishes/three Restores, unchanged repair sources and protected originals, exact immutable History hashes and zero analytics. The plan retains browser-helper qualifications and native visibility/all-theme/crop coverage limits. Public Links/Embed/analytics and remaining full authoring/deployment acceptance are not claimed. No application migration, deployed service or GitHub push is claimed.

## Public Demo sharing backend — slice082

Shared contractsf80201d and private Link checkpoint4db14b7 add strict Demo receipts/events, migration054, Owner/Admin create/revoke, Member inspection, exact actor UUID recovery, permanent shared Document/Demo slug reservations and Project purge/counts. Public checkpoint0ed1c28 adds an additive neutral kind-tagged endpoint with reduced Demo image metadata and protected original/thumbnail delivery. Existing Document public DTO remains unchanged. Root HTTP checks pass30 tests/609 assertions, shared regressions19/228 and required workspace check passes. The plan distinguishes actual HTTP late-session checks from direct transaction cancellation coverage and records owned fixture teardown/source invariants.

Public Demo routing/playback is not mounted in the portal yet. Mandatory ingestion, Share/Embed, full public lifecycle/corruption/native coverage and broader Demo analytics remain required. These backend checkpoints do not accept live Demo distribution or the full application. No application migration, deployment or GitHub push is claimed.

Migration055 and public ingestion are now implemented locally: fixed30-minute Link-scoped visits, deduplicated Screen reach, explicit immutable Finish-Guide completion, final expiry/abort rollback, privacy/exclusions and purge/count integration. Root HTTP checks pass31 tests/595 assertions including existing Document analytics/lifecycle, and required final workspace check passes. Authoring/source invariants remain intact; disposable fixtures complete teardown. The server validates event targets/order; mounted collector/image-ready behavior, private preview exclusion, public player, Share/Embed and Demo reporting remain unverified or unfinished. No production migration/deployment is claimed.

Additional preparation implements authorized no-analytics Demo Embed preview routes/framing, explicit public screenshot metadata/stage scope, expanded lifecycle/media gates and a serialized public Demo event collector. Root public/preview HTTP checks pass19/510, stage/shell/reader/playback checks30/262 and collector regressions9/30. An explicit private controller policy clears confirmed content on read-authority loss; controller/Document regressions pass21/145. Required workspace checks pass. These helpers are not yet mounted as the public/private Demo Link player or Share/Embed controls; native collection, responsive design and reporting acceptance remain required. Details and verification qualifications are in plan082; commits remain local.

Public/private Demo Link playback is now mounted locally in86f8bba using the shared verified readiness/Finish callbacks83cb6a8 and explicit private image scope03e321c. Current fonts/appearance, immutable journey retention, local Close/Reopen, anonymous image-ready collection and private preview exclusion are integrated. Root focused47/312 and required workspace checks pass. Actual desktop/narrow and different-origin iframe checks verify branches/Skip versus Finish, failed-image Retry exclusion, actual expiry clearing, real session-loss clearing and unchanged Document reader behavior. Pinned proofs retain all original sources/media; only the declared expiry-Link creation and sign-out change administrative rows. Plan082 records exact counts, automation corrections and limitations. Share/Embed controls, private iframe readiness integration, reporting and broader native/full application verification remain in progress; this does not accept the complete distribution slice or deployment.

Fresh-browser public font failure adds no view/event while withholding playback. Actual font Retry qualifies exactly one visit/one Screen reach after fonts and image load; source/media proofs remain intact. Active current-appearance player audits pass at desktop/narrow with zero violations/incomplete checks,44px controls and no narrow horizontal overflow. Open menus, all-theme/native zoom and broader keyboard/touch checks are not inferred from those scoped audits.

Owned native browsers/services/schema/media/private authentication are cleaned, with original process handles observed terminal before private cleanup. Safe proofs/screenshots remain. Shared Link operation recovery71112a2 and strict Demo client8d53cf1 pass root31/324 plus the required workspace check, preserving existing Document behavior. Demo Share review/hooks and visible Share/Embed/reporting remain unfinished.

Demo Share review/hooks and visible Link/Embed controls are now implemented locally in fdb4007/95c3485/7ec5f9a/3985d06, mounted in24b97c9. Strict fixed-kind wrappers share review, operation lifecycle and control implementations with Documents. The editor and confirmed/latest Publication review expose exact-copy sharing; Demo Export and unfinished reporting navigation are absent. Root77/798 focused checks and final required workspace check pass. Fresh mounted Share/Embed browser acceptance and per-Link Demo reporting remain in progress; the earlier player evidence does not verify these newly mounted controls. Full slice/application completion and deployment are not claimed.

Per-Link Demo reporting is now implemented and mounted in b014ce5/4bec0ff/fe5845b/d4d1bc9. Exact Publication metadata, current read authority, retained revoked/expired history, UTC cohorts, cumulative Screen progress and independent explicit Finish counts are verified by root15/260 real HTTP and16/170 client/receipt checks; required final workspace check passes. Shared controls display estimates, measured zero versus unavailable, immutable Publication/time and per-Link Share navigation. A reviewed stale route hint was fixed. Actual Share creation, unknown committed-result GET recovery, private iframe playback/error/Retry, Member denial clearing and Document regression evidence are recorded in plan082. Reporting native acceptance and cleanup are still running; elapsed transport timeout hardening, Demo content/Project rollups, broader UI and full application/deployment work remain required.

Reporting timeout checkpoint b0aa3c6 now supplies a30-second settling deadline for fetch/stream reads, ignored abort and hanging cancellation, with root20/195 focused tests and required workspace check passing. Bounded native Share/report acceptance verifies one actual public branch/Finish visit, zero private-preview events, Member read/loss, loading/error/Retry/date focus, historical expiry/revocation and Document/Back compatibility. Root reviewed safe screenshots and unchanged source/media proofs with explicitly declared Project7→12 and Audit14→23 fixture mutations. Final native timeout recovery passes after30.1 seconds and actual Retry restores the confirmed report; owned fixture cleanup is verified; Demo content/Project summaries, broader authoring/UI and deployment remain required. See plan082 for exact qualifications.

## Demo summaries and complete Project analytics — slice083

Strict neutral Project/fixed Demo summary contracts and bounded shared read lifecycle are implemented locally in df46653/a02789a/7a4a34b. API c67b21e aggregates independent Document and Demo cohorts with weighted completion and25-Link pages; the existing Document endpoint/DTO and interruption error remain compatible. Shared UI2fb9be2/navigation4de6ac9 expose complete Project reporting and Demo details/Share summaries with kind/status/date/page return context. Root independently passes22 actual HTTP tests/508 assertions and41 focused tests/313 assertions; final required workspace check passes. Root inspected all18 relevant Project/Demo Doop state frames. Bounded native desktop/narrow drilldown/filter/Retry/Member-loss, both-kind details/Share entry and unpublished zero checks pass; exact source/media proofs and owned fixture cleanup are verified. The plan records unexpected fixture shutdowns and excludes transient images, with broader shell/theme/zoom/accessibility and inherited Share action-label limits still required. No migration, new visitor data, production deployment or GitHub push is claimed; remaining full-scope work continues. See plan083 for boundary and evidence qualifications.

## Whole Content lifecycle prerequisites — slice087

Shared review/Delete/Restore validation is checked locally in90f9fba; private active-Content gates are implemented in8c85b6c. Actual isolated tests reproduce the prior private-access gap, then pass4/101 with both-kind Admin/Member library, detail/history, own creation recovery/replay, collaboration store and historical Draft Restore denial while preserving retained source. Required `bun run check` passes. Direct SQL test markers are not real Delete/Restore or live room retirement. Fourteen root-inspected Doop lifecycle renders are indexed in7e9d234. Migration, lifecycle mutation API/UI, exact operation recovery, queued socket/race and public pause/reactivation acceptance remain required; retained test fixtures await authorized closeout. [Plan087](../plans/087-content-lifecycle.md) records the boundaries. No complete lifecycle/application, push or deployment claim is made.

Later local checkpoints add strict lifecycle/recovery HTTP boundaries, the typed lifecycle controller, management library Delete/Restore entries and the bounded recovery collection reader. Adjacent contract/route/controller/transport checks pass 69 tests with 897 assertions; mounted memory-only browser fixtures verify exact unknown-operation GET recovery without repost, latest-state outcomes, immediate private fact clearing and focus return. The 256KiB reader admits a valid 100-row escaped-title page while rejecting oversized or mismatched responses. Local `7669284` preserves the recovery page-size chooser during refresh and focuses the heading after deliberate paging; `0239f18` defers composing search text until composition ends. Their required workspace checks pass. These client/boundary checks do not verify real lifecycle mutations or SQL recovery pagination. Management-only editor Delete entries and their stable lifecycle parent are now implemented locally in `de41d52`, `ac8ebb6` and `a2732ad`. Fresh mounted memory-model checks exercise four actual4004 WebSocket closes, four unique modeled Delete requests and three exact GET recoveries without repost, management loss and latest Active fresh Content reads. Root focused59/561 and the final required workspace check pass. These do not prove actual server lifecycle mutations. Prepared migration/store/room work, remaining editor preparation/native-buffer checks, source-conservation/race/public acceptance and the full application audit remain required. Detailed evidence and explicit limits are in plan087.

Historical receiptc4ba97f, Audit/source proposal bindings9d228a5 and separate current-result validation66ebee6 pass root26/477 focused checks and the required workspace check. Eight further inspected loading/failure/stale/confirmed references in3e53cd7 bring the total to22. Metadata/mutation stores and migration057 are prepared but unmounted; their actual PostgreSQL tests await explicit authorization after automatic approval review rejected that exact database test target. No retry, fixture creation or SQL runtime verification is claimed. Collaboration retirement, portal routes/UI and full acceptance remain required.


The lifecycle schema/stores/room service preparation is now saved locally in `2a49981`, `37e8e18`, `8491cea`, `40db50c`, `e8e3ebe` and `9f10117`. Required typecheck/build and selected parser/record/stubbed Request tests34/584 pass. PostgreSQL migration/constraints, transactional mutation and actual room/public/source-conservation acceptance remain unexecuted; these commits are prepared code, not accepted lifecycle behavior. The fixed private database fixture request remains pending after automatic approval review rejection and was not retried. See plan087 for the exact boundary and retained evidence.


Fresh populated editor client guard evidence closes narrow Document header, native title/summary and screenshot preparation timing gaps. Local `2b919c3` explains the preparation wait while Delete remains disabled. Actual held Section pending/unknown also disables lifecycle entry and blocks navigation; required workspace check and retained offline assertions pass. This fixture intentionally performs one in-memory native authoring group and models semantic503, without SQL or lifecycle POSTs. Missing synthetic screenshot bytes and stale copied font URLs exclude media/font acceptance. Plan087 records terminal fixture identity, causal captured evidence and remaining full runtime/a11y gaps.


## Existing-Draft capture preparation — slice088

Current checkpoint: original-target Start/Finish, strict retained batch source,
atomic guarded whole-batch Undo/Redo and serialized live room delivery are locally
implemented and verified with synthetic PostgreSQL and authenticated sockets.
Actor-owned receipt reads and fresh actor-only notifications now prepare editor
intake; peers receive the shared Draft delta without another author's receipt or
notification. Exact retry and cold reconnect do not create duplicate notifications.
Portal receipt/inverse HTTP now passes composed real database/socket acceptance.
One-entry chronology and exact GET-only inverse recovery are implemented and tested
with real Yjs/modelled transport. Private intake now validates actor/baseline/scope and preserves chronology while
its GET waits. Actual provider/HTTP/SQL composition verifies receipt intake, native
and batch history order, and GET-only recovery after committed response loss.
React hook receipt intake and recovery controls are still unmounted; existing capture HTTP/extension admission and actual portal/
installed-extension acceptance remain pending. [Plan088](../plans/088-existing-draft-capture.md)
records bounded evidence; earlier preparation statements below are historical.

Local `d9b4841` implements only shared Document batch preparation at an exact visible Section gap. It uses scratch encoded state, preserves existing native containers and payloads, counts retained hidden records and rejects final size overflow as a whole batch. Focused insertion/original Draft tests17/122 and required typecheck/build pass; independent source review finds no concrete defect. No extension/server Finish or database mutation is wired, and generated identities must be frozen by the eventual operation receipt. Demo continuation and active-editor batch Undo questions remain pending. Both-kind capture delivery, matching design states, live collaboration/extension acceptance and source/media proofs remain required; see [plan088](../plans/088-existing-draft-capture.md).

Local `c8c1171` additionally prepares exact shared JSON destination validation for both kinds, preserving the legacy new-destination contract and copying fixed Content/version/gap fields. Combined destination/insertion/Draft checks21/212 and the final required workspace check pass; independent review finds no consequential JSON-wire defect. No existing server/extension consumer is changed, and this grammar does not authorize a destination or establish runtime Finish behavior. Plan088 records evidence and pending choices.

Local `f3df521` prepares a separate unmounted existing-target server review parser, binding the server-held original Content/kind/parent/gap and excluding identity overwrite or caller media claims. Extracted action review grammar preserves the live new-Draft parser. Real parser/shared tests26/330 and the final required workspace check pass; independent source review finds no actionable defect. Frozen target storage, fresh authorization/review, atomic insertion, exact recovery and extension integration remain unimplemented; plan088 distinguishes parser evidence from runtime acceptance.

Local `8f22b5a` validates minimal same-Project/kind destination pages within the256KiB broker bound. `8786f5f` mounts a fixed Bearer-only GET discovery adapter to the existing active Content collection reader; it strips prose/people and rejects malformed counts/scope rather than inventing an empty result. Combined real parser/Request/shared tests34/455 and final required workspace check pass; independent source review finds no actionable defect. Injected-reader Request tests establish dispatch/projection, not actual SQL/Bearer authority. Native extension collection controls, target freezing/current gap review and Finish remain required; SQL lock-wait cancellation is unverified. See plan088.

Local `1de9fb6` wires fixed discovery through the protected background broker with selected scope binding, strict inputs/results, diagnostic stripping, response bounds and late-scope disposal. Root corrected a reproduced whitespace-only query/totals mismatch; surrounding whitespace now matches server normalization while wildcard characters remain literal. Actual-worker modeled-Chrome tests conserve connection/paused capture storage. Root combined focused54/515 and final required workspace check pass. Native Chrome/SQL acceptance, popup controls and durable target selection/Finish remain required; plan088 records precise evidence.

Local `aa02602` prepares an unmounted in-memory existing-destination chooser over the checked discovery/parent/entry/review broker reads. Explicit current-row/gap selection, exact preceding-page geometry, copied state and retired late replies preserve the selected context. Current denial clears private facts; stale data requires fresh discovery. Root reproduces/fixes contradictory same-fence metadata acceptance and immediate deadline handling. Focused controller/worker/shared checks62/510 and final required workspace check pass; final independent review finds no further defect. No popup/side-panel control, durable freeze or existing-Draft Finish is enabled. SQL/native UI and full insertion/room/media/history acceptance remain pending; [plan088](../plans/088-existing-draft-capture.md) records limits and retained evidence.

Local `b09e38d` prepares exact optional existing destinations in protected capture scope/receipt records. Legacy new records remain compatible. Serialized saves preserve Content/parent/neighbors/initial fences; existing receipts and confirmed Content must match, while new-only Finish fallback rejects. Root reproduces/fixes legacy create replay after an absent original operation and blocks existing Start before tab/storage/network until server admission is ready. Focused71/485 and final required workspace checks pass; independent review finds no concrete defect. Storage/browser/network are modeled in these tests. Actual Chrome persistence, durable server freezing, existing Finish and UI delivery remain required; [plan088](../plans/088-existing-draft-capture.md) records evidence and limits.

Local `b468bb9` prepares canonical existing-target Start grammar and operation digests while the mounted route reuses only its exact legacy new contract. UUID spelling and prior new-capture digest bytes remain compatible; explicit destination bodies still reject before database access. Scope/Content/kind/fences/anchors bind independently of JSON key order. Focused40/502 and required workspace checks pass; independent source review finds no defect. Actual Request rejection is checked with a database trap, without SQL or persistence claims. Existing server freezing, Finish and native delivery remain incomplete; [plan088](../plans/088-existing-draft-capture.md) records the boundary.

Local `87576f9` prepares reuse of the active destination reader inside an already authenticated transaction, preserving Project/Content/session checks and the existing outer wrapper. `046a836` shares copied exact saved destination/geometry preparation with the mounted review endpoint, retaining malformed/stale/corrupt failure distinctions and minimal labels. Final focused50/723 and required workspace checks pass; independent review finds no drift. These are actual encoded/Request plus modeled-worker checks, not SQL locking/authority acceptance. No destination is durably frozen or capture inserted. Server persistence/receipts/retention, existing Finish and native delivery remain required; see [plan088](../plans/088-existing-draft-capture.md).


## Startup configuration — slice089

Startup configuration in [plan089](../plans/089-startup-configuration.md) now rejects missing production requirements and invalid public root origins before database construction/migration. Pure and actual-entry tests pass19/154, and `bun run check` passes. Verification uses synthetic configuration/unsupported SQL constructor and an owned no-database development listener; no PostgreSQL, migration or release/proxy/media readiness is claimed. Existing-Draft capture and its pending decisions remain incomplete. The listener port is also validated before database work, preserving default4000 and port0 while rejecting invalid values without echoing inputs. Five real entry regressions failed before the fix; selected negative-entry/pure checks and the combined workspace check pass. This follow-up starts no listener or SQL connection. Readiness also now refuses a missing, empty, nonregular or unreadable portal shell after a successful database probe; the shell path is shared with page serving. Direct-response tests use owned files and synthetic database probes, with focused and required workspace checks passing. This is service readiness; actual SQL/listener, complete assets and release readiness remain unverified.


## Font notices — slice090

[Plan090](../plans/090-font-notices.md) adds one shared build hook that retains all ten installed font notices unchanged in both app distributions. Focused tests pass2/25, required `bun run check` exits0, and both output indexes and all twenty license copies match the installed packages. A dedicated portal route now serves generated notice bytes as plain text with nosniff and GET/HEAD support; missing or invalid notice paths return a generic404 rather than portal HTML. Direct Request tests pass2/38 and the final combined workspace check passes. Live HTTP delivery and deployment remain unverified; the complete application goal remains active.


## Share validation summary — slice091

Local `15611f8` adds linked multi-field validation to the shared Document/Demo Share form and focuses the first invalid field in visible order. [Plan091](../plans/091-share-validation-summary.md) records actual Doop inspection, reproduced pre-fix behavior,40 native desktop/narrow checks, four unavailable-target states, six scoped theme audits and required workspace check exit0. Values and inline errors remain; no API/schema/public write changes. Synthetic memory verification does not establish SQL or complete distribution acceptance; the full goal remains active.


## Upload recovery lifecycle — slice092

Local `62e82da` rechecks uploader lifetime immediately after a pending Project permission check, preventing status dispatch after unmount. [Plan092](../plans/092-upload-recovery-lifecycle.md) records actual pre-fix reproduction,14 native checks across seven component scenarios, required workspace check exit0 and precise modeled-transport limits. Direct image upload in Step attachment and Screen insertion remains required; this prerequisite does not claim that integration.

## Retained Document block duplication — slice094

[Plan094](../plans/094-document-block-duplication.md) locally implements exact reviewed copies of all seven block kinds, independent native content/mark identities, strict recovery and retained actor history. Focused152/1,612 checks, separately authorized PostgreSQL13/452 acceptance and required workspace checks pass. Composed native checks cover all kinds, empty/changed gaps, uncertainty/rejection/retirement, focus and six themed review audits. Tinted-panel link contrast and failed-preview annotation text were corrected in separate local commits. Actual Retry recovery, full editor/live browser, native zoom/touch, real failed-media authority and migration057-dependent purge remain unverified. This is a bounded implementation checkpoint, not deployment or full-project completion.


## Step source-link editing — slice095

The local source command/admission/history checkpoints and live-ready adapter
are committed (`8362bc6`, `4ac9ae5`, `0330edf`). The selected-Step shared control
and proposal/navigation/history guards are committed locally as `fbe04ad`.
Focused action/shared/session checks pass13/141; required workspace check exits0
with the existing chunk warning. Eight actual desktop/narrow Doop renders were
inspected before UI implementation, and independent source review found no
remaining concrete defect. A temporary approval-review model-capacity failure was resolved through fresh
required review. Composed native checks now cover Apply/Clear/Undo/Redo, peer
review, proposals/guards, keyboard/focus and desktop/narrow source anatomy. Six
themed scoped populated audits and settled peer/invalid audits pass; initial
harness heading failure and one transition contrast result are retained with
qualifications. The owned browser/service are closed/terminal. SQL, live provider
ACK, full-editor placement and native zoom/touch acceptance remain required; see
[plan095](../plans/095-document-step-source-url.md). The full goal remains active.


Slice095 now also has separately authorized actual PostgreSQL source-store
acceptance:3 tests/88 assertions pass under the exact001–056+059 migration list,
with no057/058 or previous denied resource. Owner Apply/Member Clear, replay,
revision/History/Audit/native preservation and reached-final-guard rollback are
verified. Its independently created schema/API teardown completes with suite
exit0. The subsequent final live editor pass recorded in plan095 reaches
revision13, including peer changes and corrected reconnect writes; its15 retained
snapshots pass271 assertions. Both named browser sessions and the owned service
are closed. These final results supersede the earlier pending live-editor
statements above. Screenshotless acceptance makes no media-pixel or native
touch/zoom claim; later editor composition still needs its own evidence. See
plan095 for precise logs and boundaries.

## Direct Document drag ordering — slice098

[Plan098](../plans/098-document-direct-ordering.md) implements dedicated block and
Section handles selecting reviewed exact gaps before explicit Move confirmation.
Stable heading/footer, narrow outline sheet, visible clipped-gap markers and
virtualized edge scrolling reuse the existing shared controls and semantic move
controllers. No schema, server command or dependency changed. Required workspace
check passes; focused geometry/controller/history checks pass13/116.

Actual two-account desktop/narrow checks verify block and populated Section drag,
actor Undo/Redo, empty-Section destination, derived Step numbering, independent
peer Summary preservation, peer placement cancellation during pointer capture and
Escape without submission. Independent proof verifies nine move receipts and one
peer commit, exact inverse guards, atomic History/Audit accounting, unchanged rich
payloads/source URLs and original/thumbnail bytes, and retained media claims.
Scoped Section-review axe reports22 passes/zero violations/zero incomplete. Owned
test browsers closed and registered runtime/cleanup ended successfully. Native
touch, drag-specific actual offline/unknown/generation retirement, all themes/
native zoom and full accessibility remain unverified. The full goal continues;
commits are local and no deployment or GitHub push is claimed.

## Direct Demo drag ordering — slice099

[Plan099](../plans/099-demo-direct-ordering.md) adds Screen/Chapter drag handles
that choose exact reviewed gaps before explicit confirmation, Move up/down
alternatives, editor readiness checks and an ordering-only fixed heading/footer.
Existing authoritative preparation, viewer consequences, actor history and exact
unknown recovery remain in their semantic controllers. No server/schema or
dependency changed. Focused checks and required `bun run check` pass.

Actual composed desktop/narrow production dialogs verify Screen, populated and
empty Chapter drag, zero modeled dispatch before confirmation, exact callback
neighbors, peer-order cancellation, failed preparation and unknown review.
Short320×422 bounds retain both full-size footer actions without horizontal
overflow. Scoped Chapter-review axe has24 passes/zero violations/one incomplete
clipped contrast check. Fixture QA event isolation and modeled authority/revision/
callbacks are documented; this does not establish full-editor readiness, SQL
receipts/history/media, actual provider recovery or actor Undo. Cross-Chapter and
broader long-list/theme/touch/zoom/accessibility coverage remains required. Owned
101 browser closed and the original runtime handle ended with exit0. All commits
remain local; the full application goal continues.


Actual two-account Demo ordering checkpoint102 additionally proves six Screen
move/Undo/Redo commands (within and cross to empty Chapter), three populated
Chapter commands at narrow width, one peer Summary and definite stale-revision
rejection with explicit fresh review.156 independent checks verify exact payloads,
placements, inverse guards/digests, ten atomic History/Audit pairs and protected
original/thumbnail conservation with exact History claims. Proposal-only Screen
selection leaves all ten authoritative fields unchanged. Both editors converge.
Actual scoped Chapter-review axe reports24 passes/zero violations/one incomplete
contrast check. Owned sessions/runtime ended successfully; no app code changed
since the prior required check. Publication immutability, native input/zoom/themes,
long lists and actual provider recovery remain outside this checkpoint's proof.

## Demo CTA preparation — slice100 (authoring incomplete)

[Plan100](../plans/100-demo-cta-overlays.md) adds a strict native CTA model and
mixed-Overlay compatibility for copying, replacement, retained reviews, readiness
and player rendering. Existing Guide edits reject CTA IDs. Structural native CTA
writes remain frozen; visible title/accessibility contents have guarded native
autosave/actor Undo in source. CTA Create/Delete/inverse commands, exact recovery routes,
causality and migration061 are implemented. Isolated cohort105 passes seven
actual HTTP/provider/SQL tests with179 assertions for durable receipts, atomic
rollback, actor/Project authority and retained inverses. Its owned schema/media
and listeners closed successfully;057/058 were excluded. Client controller,
room gates and actor history pass coordinator regressions37/297; required check
passes. Create/Delete placement, responsive review dialogs and label controls are
verified in actual two-account desktop/narrow editor106: final13 matching
History/Audit rows, seven CTA receipts and28 claims, retained native identities
and unchanged originals/thumbnails. Owned runtime closed before its fixed deadline
with successful cleanup. Full purge and existing CTA rectangle/style/destination
Save remain required. Browser recovery/theme/touch/axe limits are in the plan. Native-label
compatibility102/268 and root combined tests72/278 pass; required check passes.
Raw denial transport and thumbnail-byte limits are in the plan.
Existing CTA Save now has strict coupled settings/native scratch preflight,
separate label-independent causality, migration062 source, atomic server
Save/inverses and exact GET recovery. Combined134/437 and required check pass;
fresh isolated107 database acceptance passes seven actual HTTP/provider/SQL
cases with279 assertions, including peer labels, foreign round-trip barriers and
final lease/session rollback. Only owned001–056+059–062 schema executed and
cleaned before its fixed deadline. Client/UI acceptance and full purge remain
pending; this is separate from applying migrations to the application database.
The subsequent settings client/review UI is implemented and passes focused25/140
and required checks. Fresh two-account editor108 verifies desktop keyboard and
numeric Save, invalid/no-op/cancel, peer native labels through settings Undo/Redo,
explicit stale rereview and narrow lost-acknowledgement GET-only recovery. Final
revision9 has nine matching History/Audit points and five Save receipts; originals
and thumbnails remain unchanged. Owned108 cleanup completed before its deadline.
Scoped desktop Dialog/narrow-editor axe reports zero violations, with two
desktop incomplete checks. Portrait Redo, unknown inverses, disconnect/access/
generation changes, touch/zoom/all themes, publication integration and full purge
remain outside108 acceptance; the plan records the exact limits. The complete
application goal continues. Earlier Save-pending statements describe prior
checkpoints and are superseded by this increment.
Scratch preflight rejects oversized create/remove/restore without changing the
caller's Draft. No new dependency or permission rule.

The composed production player at desktop/narrow widths and two image aspect
ratios verifies Next/Chapter/Finish, keyboard Enter, safe explicit URL attributes,
readable label fitting and unchanged canonical rectangles.21 independent checks
pass; final scoped stage axe reports19 passes/zero violations/zero incomplete.
Owned browser and bounded104 runtime ended successfully. This is synthetic
rendering/callback evidence, not actual persisted CTA authoring, publication or
analytics acceptance. Full-goal work continues and commits remain local.

Outbound CTA destination copy is now readable alongside the button in shared
Demo playback (localf23f25b). Fresh production-player/synthetic-media browser120
checks desktop1280×900/narrow390×844, complete long URL wrapping without horizontal
overflow, actual image failure disabling href, successful Retry and keyboard focus.
Scoped narrow axe22/0/0; input hashes and owned terminal cleanup match. Existing
playback10/49 and required workspace check pass. This verifies client presentation,
not authenticated/publication/server/analytics or release behavior. Plan100 records
long-page, narrow overlap and other proof limits. Full goal remains active.

### Mounted existing-capture actor history checkpoint

Local `52abd44`/`2addbe2` mount actor-specific capture batch intake, one guarded chronological Undo/Redo action and explicit source/exact-inverse recovery in both actual editors. Source reads allow typing; uncertain inverses block overlapping edits; removed selection repairs to a visible entry. Local `3cd4736` verifies both kinds through real React, Chromium, authenticated collaboration and disposable PostgreSQL:4 tests/126 assertions pass, including lost-response recovery without repost, native chronology, peer/durable equality and desktop/narrow controls. Required workspace checks pass and owned fixtures are independently confirmed removed. These editor-only checks exclude the App shell, full theme/keyboard audit and installed extension. Existing capture Start/Finish admission remains gated; [plan088](../plans/088-existing-draft-capture.md) records evidence and the remaining vertical path. All commits remain local under the recorded remote-write boundary.


### Existing Draft capture admission — slice088

The checked existing Document/Demo destination controls, protected worker and Bearer Start/Finish routes are now connected. Finish uses a freshly checked original gap, persists one exact proposal before submission and resolves uncertain outcomes through exact GET without automatic reposting. The complete collaboration service serializes Start/Finish with status checks before streamed bodies; existing capture requires that service. Legacy new capture remains compatible. Real HTTP/PostgreSQL/socket tests, extension tests, workspace checks and desktop/narrow component browser checks pass. Installed extension recording-to-existing-Finish acceptance remains pending; see [plan088](../plans/088-existing-draft-capture.md) for evidence and limits. Earlier new-only descriptions record historical checkpoints.


Local integration readiness: the configured populated `ossie_rebuild` database is now upgraded from migration047 to069 through the explicit transactional runner after private archive validation and prospective CHECK validation. Read-only postflight confirms the exact current ledger and existing-capture schema; original Contents/Drafts/History/Audit/Capture Session/Action/Finish-operation row hashes match the backup. The previously missing Content deletion/recovery columns are present. No application maintenance or deployment ran. Installed capture acceptance remains limited by unavailable native Chrome permission interaction; real server/socket and component checks are separately verified. See plan088 for exact evidence.


### Authenticated metadata checkpoint

Local `bcd5596` fixes reproduced stale cover/icon callbacks across editor scope replacement. `c4117b4` verifies real SQL/HTTP media and immutable Publication protection (8/191); `e692d24` verifies actual full editor/cookies/socket/database Apply, peer rereview, actor history, failed-original Retry, Clear, keyboard chooser return and desktop/narrow rendering (2/102). Root affected83/574 and required workspace checks pass. Final retained History/media/original hashes match, and owned fixtures are independently removed. Plan108 records exact scope: App shell, full themes/accessibility/native zoom/touch and broader release integration remain outside this checkpoint. Earlier metadata SQL-unverified statements describe previous preparation and are superseded here; no complete-application or push claim.

### Authenticated authored Demo cards

Local `7be70f2` corrects the demonstrated card-only Publish schema/receipt zero-media
bounds; approved local database is now at070 with original rows unchanged.
`def99ba` verifies real card creation/history/inverses/media-free Publish/public
read/Restore (5/154); `8d9625d` blocks reproduced retired card/action callbacks
with mounted regression7/15. Actual full-editor/public-reader acceptance passes
1/76, including exact GET-only lost-response recovery, peer-safe history, narrow
keyboard Cancel return and explicit Finish analytics. Required workspace checks
pass; fixtures are independently removed. [Plan109](../plans/109-demo-authored-cards.md)
records remaining Private Preview/Welcome-settings/App-shell/theme/zoom/touch
and wider release checks. All commits remain local; the complete goal continues.

Private Preview/Welcome follow-on: local `7014fbe` validates saved Demo structure,
existing counts/revisions and safe card bodies while retaining repairable private
Drafts (real/modeled7/64, focused18/114). `661ea91` retires held Preview callbacks
(mounted6/17). Authenticated Welcome/native Preview1/71 verifies five destinations,
validation focus, peer rereview, exact recovery, style/history inverses, private
completion/reload, selection/Undo preservation and zero public requests/events.
Required settled workspace checks pass; owned fixtures are independently removed.
These checks supersede pending private card Preview/Welcome settings above.
App-shell/all-theme/accessibility/native zoom/touch and wider release remain;
all checkpoints are local. See plan109 for exact evidence.

Stopped-source restore acceptance now passes [plan112](../plans/112-local-backup-restore-acceptance.md):
local `3a3f20a`, independently repeated actual PostgreSQL/API/collaboration1/153,
exact whole-table and six media hashes before restored writes, protected Draft/
History/Publications/Links/analytics and preserved extension server identity.
Required workspace checks pass; all four disposable databases, private env files
and archive/media roots are removed, with main ledger71 unchanged. This is local
synthetic restore evidence; TLS/proxy, clean installation/upgrade/rollback and
installed extension/browser release acceptance remain separate. No backup UI or
online-backup capability was added. The complete goal continues with local commits.

Home/recents actual database follow-on [plan113](../plans/113-overview-recents-database-acceptance.md)
now passes real Organization/Project overview and bearer extension recents queries:
local `a73bd98`, root10/231, required workspace checks and independent cleanup.
Inherited Admin/direct Member/Organization-only access, active-only totals,
mixed canonical counts, publication truth, minimal six-row millisecond/ID ordering,
generic tenant/lifecycle/member/session denials and19-table read-only pins pass.
The old missing lifecycle-column/actual SQL gate in105–107 is superseded. Full
App-shell creation/recovery, native extension and broader design/release acceptance
remain separate; main stays071 and all owned schemas/media are absent.

Demo Crop remains a prepared format, but literal retained Crop History is now
truthful: local `a6d5579`, root27/133, required workspace check and actual
desktop/narrow History component checks pass. Crop changes no longer disappear
from the diff or claim contain means uncropped. [Plan070](../plans/070-demo-screen-crop.md)
records the synthetic browser limits. The user now accepts preserving excluded
Guide points and requiring correction before Publish; rectangle consequences and
Crop editor/player implementation remain separate. Local `103c6ff` now mounts
semantic server Save/Clear/guarded inverses and exact recovery, with migration072/
receipt contracts in `e1e4203`/`a2a5946` and actual acceptance `2a9ea78`. Root
real14/483, shared/helper/routes20/333, migration1/77 and required workspace checks
pass; original geometry/bytes and native containers are retained, foreign peer
round trips refuse older inverses, and failed final guards/receipts roll back all
durable changes. Fixtures are independently removed; main stays071. Actor browser
chronology, Crop controls/Doop adaptation, rendering and Guide Publish repair
checks remain required, with rectangle clipping still pending. See plan070.


Crop client checkpoint `5f20eaa`/`6ac5a22` now implements strict controller/actions,
actor Undo/Redo receipts, exact recovery and collaboration lifecycle/common gates.
Root85/541 and required workspace checks pass. Six actual desktop/narrow Doop
candidate/failure/stale frames are reviewed. Controls, real client/server/browser
chronology, cropped rendering and Guide Publish repair remain unfinished; rectangle
policy stays pending and main stays071. Plan070 records evidence and limitations.


## Approved populated local migration072 upgrade

Root acquired the database-wide collaboration lease before preparing a fresh
private custom-format backup and validating its archive listing. The exact ledger
preflight allowed only072; the application migration runner applied it in its
advisory-locked transaction. All92 pre-existing application tables retain identical
complete sorted-row SHA256 snapshots. The new Crop receipt table is empty.
Independent read-only postflight confirms72 entries, the six explicit migration
constraints and zero collaboration lease holders. PostgreSQL18 separately catalogs
three NOT NULL constraints; the initial observer incorrectly counted them together,
then was corrected without changing database data. Main is now072, superseding
prior main071 readiness statements. No application service or media change ran.

Evidence: `/tmp/ossie-local-upgrade-072.log` and
`/tmp/ossie-local-upgrade-postflight-072.log`. Backup retained with0600 file/0700
parent permissions at `/tmp/ossie-local-upgrade-072-hn0SAO/before-migration.dump`;
credentials remain outside Git. This is local development schema readiness,
not a fresh restore proof or production deployment. Crop UI/player/Publish and
browser acceptance remain unfinished; the complete goal continues.


Crop follow-on `e6a4fd3` implements the accepted excluded-Guide Publish issue and
exact position repair; shared/client25/300, real publication SQL13/164 and required
workspace checks pass. `1f1c9d1` adds fresh actual client/controller/history/HTTP/SQL
live-room acceptance3/136, including native interleave, GET-only lost-response
recovery and peer inverse refusal. Owned fixtures/lease are retired and main072
remains unchanged. Crop controls/player, full mounted editor/browser acceptance
and rectangular Overlay policy remain pending. Plan070 records exact limitations.


Crop review continuation adds precise candidate fields (`cd9995b`), shared four
corner controls/native gesture fix (`468c902`/`5c61fc2`) and production local
DemoCropDialog (`144f4f3`). Root18/1393 and required workspace checks pass; native
component desktop/narrow/portrait, Apply/Cancel, keyboard/pointer/history, Retry,
stale review and existing Document regression pass. Plan070 records actual Doop
comparison, two native defects/fixes, cleanup and limits. The Dialog remains
unmounted in the saved editor; Crop renderer/player, full browser journey and
rectangular Overlay policy remain required. No SQL or app data changed.

Current full App creation/recovery is verified locally in plan115. New Document
and Demo creation opens the corresponding connected editor with heading focus;
stale History/Preview/deleted-library flags clear. Cold UUID-only absence offers
Create, while in-page retained proposals retry the same UUID after exact absence.
Root's real HTTP/PostgreSQL/collaboration/native suite passes3 tests/107 assertions
plus bun run check. Actual membership removal denies a committed lost-response
receipt, clears private context/storage and preserves committed records. Desktop/
narrow renders and fixture cleanup are verified; main remains72, lease0. Existing
Recent inspection, shell composition and broader theme/device/release limits are
recorded separately. Crop editor/player integration remains pending.

Plan116 now verifies the actual production entry through real local nginx TLS:
root1 test/82 assertions and required workspace checks pass. Secure sign-in,
explicit Organization selection, canonical URLs, authenticated wss persistence,
tenant denial, immutable Publish/Link/Embed/media and built assets/notices are
verified. Root inspected desktop/narrow App and public Demo renders against
actual Doop; existing tall navigation/player composition remains a design gap.
The isolated database, credentials, media, certificates and services are removed;
main72/lease0 remains. See the local HTTPS reference for explicit CA trust,
separate browser bypass and unverified upstream network isolation. No supported
release or native installed-extension recording/reconnect is claimed.

Plan117 now corrects false readiness after actual database recovery. Production
readiness verifies its existing collaboration owner under the same bounded SQL/
lease deadline; lost/missing/closed ownership stays generic503 until a fresh Bun
restart. Root actual1/39 and focused32/247 checks pass, including second-owner
exclusion, unchanged saved rows, no failed-edit persistence and fresh-provider
durable editing. Owned cluster/password/media/processes are removed; independent
main observation remains72/lease0 with no outage databases there. Controlled
shutdown/recovery does not establish network-blackhole, disk-full or failed
migration/rollback behavior. The full build and design/device gates remain.

Plan124 closes the successful full-editor duplication gap for Step, Text, Header,
Divider, Tip, Alert and GIF. Root1/119 runs actual DraftEditor/native browser,
authenticated HTTP/providers and current PostgreSQL, verifies reviewed payloads,
fresh marks/provenance, independent native Text editing, peer Undo/durable Redo,
inverse History/Audit writes and unchanged originals/earlier history/media.
Desktop/narrow Doop comparison and native keyboard reach pass within the bounded
isolated editor. Required checks and exact owned cleanup pass; main72/lease0 is
unchanged. Flush narrow dialog width and scrollable full source cards differ from
static references; real image Retry/access loss, broader stale peer/theme/zoom/
touch, installed extension, Crop and release acceptance remain separate.

Plan125 now verifies duplicate image recovery against real original-file failure
and repaired delivery, plus real removed Member media/Content denial. Root3/189
includes the all-seven124 regression. Failed review retains accepted content and
ordered mark text without saved writes; repaired native Retry enables one exact
copy. The real access-loss callback causes bounded React parent disposal while
saved rows/media stay unchanged. Root inspected desktop/narrow states; exact
cleanup/main72/lease0 pass. Full App routing, broader design/device/races and
release remain separate. No production source change was required.

Plan126 now confines Document Language/Tags to Draft details, matching the
contextual placement in actual selected-Step Doop frames. Unapplied values remain
in the mounted parent hook; a compact block-selected notice offers guarded
Review and Discard with native focus. Root actual editor4/236 verifies literal
retention, desktop/narrow keyboard Review, audited Apply, block-selected Undo/Redo,
write-free Discard and the earlier duplication/repair/access-loss regressions.
Focused20/112 and required workspace checks pass; owned cleanup and independent
main72/latest072/lease0 pass. Full three-column/narrow inspector composition,
broader themes/zoom/touch, Crop, installed-extension and release work remain.

Plan127 groups existing Document header/History/publication actions with narrow
wrapping and shows Reconnect only for disconnected/error state. Real native Enter
recovery exposed BODY focus loss; a current-scope body-only focus restore fixes it
without stealing focus from another control. Final affected1/56 and required
workspace checks pass; earlier broad5/290 precedes that bounded focus addition.
Root inspected actual desktop/narrow and service interruption/recovery renders;
exact cleanup/main72/latest072/lease0 pass. Header composition is improved, while
Doop title/status navigation, overflow, canvas and narrow inspector sheet remain
separate. Pending-edit outage, wider devices/races and full release remain.

Plan128 now mounts the full ordered Document canvas with desktop Contents and
contextual inspector, plus one narrow details sheet. One live native body stays
in the selected canvas card across resize; other blocks reuse read-only protected
media/body presentation. Shared Base UI Menu inserts at a reviewed exact gap.
Local proposals survive sheet closure/resizing, and confirmed Step/Header/Section
creation opens and focuses its actual mounted title. Publication Draft repair
opens details while screenshot repair keeps its canvas action reachable.
Local production commits are243ecfa/77393fc/33b6e19; native acceptance is76dbcc0.
Final actual browser6/371 verifies earlier duplication/repair/access clearing,
metadata/reconnect and new canvas/empty/creation behavior with real SQL/peer
fanout, audited Undo and unchanged originals/earlier history. Root inspected
desktop/narrow/failure/empty/created-title renders against actual Doop references.
Owned cleanup and independent main72/latest072/lease0/schemas0 pass. The plan
records required workspace checks and limits: full App composition, compact
header/inline Draft title/summary/overflow, publication repair portal focus,
broader themes/zoom/touch/authority races and release remain unfinished. This
increment does not establish a whole-project completion percentage or deployment.

Plan129 now verifies real publication review's cover/image repair handoff and
fixes required-content navigation: an empty Document focuses Add first Text,
while a supporting-only Draft focuses its first exact-gap Add control without a
blocking details sheet. Local productionb5f891e and native1404847 pass focused
3/99 plus earlier editor6/371 and required workspace checks. Real HTTP readiness,
native visible focus, literal cover retention and write-free SQL conservation
pass at1280/390; owned cleanup/main72/latest072/lease0/schemas0 pass. Root inspected
actual Doop and runtime renders. Saved-empty-title/crop repair, full App routing,
complete repair-to-Publish and broader design/device/authority/release acceptance
remain separate; these fixtures contain no existing public copies. The full goal
continues with local commits and no invented completion percentage.

Plan130 now edits Document title/summary inline in one stable canvas field owner,
using existing shared controls, save/validation and actor Undo. Selection and
resizing preserve those controls and unapplied invalid input. Local production
f419846 and focus correction c06c16a are verified by native6bc082e: initial
focused1/27, broad8pass/2fail/420, then final affected5/205 after fixing both real
focus regressions. Inspector closure scrolls its selected heading into view;
publication repair uses Dialog finalFocus with scope guards instead of racing
animation frames. Cover/image/empty/supporting repair and creation regressions
pass. Required checks, exact cleanup and main72/latest072/lease0/schemas0 pass.
Root inspected actual desktop/narrow/invalid/sheet images. The narrow generic
header/status/presence stack still needs compact Doop alignment; full App,
saved-title/repair-to-Publish, wider design/device/authority, Crop, installed
recording and release remain. No overall percentage or deployment is established.

Plan131 prevents a retired Document image authority check from closing a reopened
editor. Local ea7e9cf and native b45fa64 prove delayed controlled404 after real
missing-original delivery and native Leave/Reopen, with current-denial clearing
checked separately on fresh fixtures. Final controlled1/52 at both widths passes;
existing actual image Retry and Member-removal cases also pass separately. Saved
snapshots/original bytes and main72/latest072/lease0/schemas0 remain unchanged.
Production and final workspace checks pass after an equivalent test cleanup
helper corrected TypeScript narrowing.
This is bounded editor lifetime proof, not full App routing or all same-mounted
scope/room races. Compact Doop alignment, Crop, installed recording and release
remain unfinished; the full goal continues with local commits.

Plan132 now uses the authored Document title and one header for save status,
presence and actor history, removing the generic writing banner and separate
presence card. Local28d7292, centered focus210ae42 and native e5d529d pass final
all11/575 and required checks. Full editor regression covers prior duplication,
media/access, metadata, recovery, canvas/creation, publication repair, inline
labels and retired authority checks together. Actual populated header measures
129px desktop/383px narrow in its five-action fixture. Strict focus visibility
exposed fractional edge clipping; centering fixes it. Root inspected Doop and
actual desktop/narrow/outage/recovery/invalid/empty/sheet renders; exact cleanup
and main72/latest072/lease0/schemas0 pass. Full App, optional permission-dependent
actions, overflow/compact fields and broader theme/device/authority/release work
remain. This is local verified progress, not full visual alignment or deployment.

Plan133 puts Document history, saved duplication and deletion in shared More,
keeping fresh action guards and direct Preview/publication/Share/recovery. Local
385ed66 and d09ba6a preserve the persistent invoker through real lifecycle reviews
and correct cancellation focus after the editor's paused guards clear. Final
editor11/602, visual1/109 and affected metadata2/102 pass. Real Duplicate/Delete
Cancel/Escape at1280/390 return visible enabled More and preserve SQL/media;
these checks do not commit a copy/deletion. Root inspected actual menu/dialog/
focus layouts against populated/empty/failure Doop. Header measures129px desktop,
331px narrow; full branding/navigation/compact fields remain. Required checks
and main72/latest072/lease0/fixture-schema0 pass, with exact owned cleanup. Earlier
metadata fixture failures are recorded with explicit current-sheet/readiness
adaptations. Member visibility/full App History routing, wider device/theme/
authority, Crop, installed recording and release acceptance remain separate.

Plan134 shares owned media authority checks between Document and Demo editors in
86f3ade. Native RED proves an old Demo controlled404 can close a healthy reopened
editor. Final Demo1/34 and preserved Document1/52 pass at1280/390, including loaded
new original before old response release, native usability, fresh current private
clearing and unchanged SQL/media. Required checks and exact cleanup/main72/
latest072/lease0/owned-schema0 pass. Root inspected actual Doop and runtime states.
The fixture excludes full App/ContentDraft routing and real membership removal;
same-mounted room/scope/device coverage remains. Crop mixed-overlay rendering/
Publish depends on the unanswered rectangle rule; no Crop delivery is inferred.
Installed recording, complete design and supported release remain unfinished.


Plan135 shares the authored Draft header with Demo in451c2cd, retaining every
recovery/action guard and the linked History Undo-session explanation. Actual
full App screenshot review exposed a desktop grid conflict;58c240a centralizes
the editor override and fixes both Document and Demo overlap. Final Demo2/95,
affected Document1/109 and full App3/111 pass on final assets. Required checks,
exact owned cleanup and independent main72/latest072/lease0/no fixture schemas
pass. Native tests retain SQL/media, authored focus, creation recovery and actual
membership-loss assertions. The plan records the earlier layout failure and a
menu-focus synchronization correction. Root inspected actual desktop/narrow
and empty App captures against Doop. Simultaneous recovery buttons, private
preview shell integration, complete design, mixed Crop, installed recording and
supported release remain. All changes are local; full goal remains active.


Plan136 fixes the full-App private Demo Preview grid conflict in a7c43de;
native af80f7b proves protected image,1180px desktop/358px narrow layout,
Finish/restart/return selection/focus and unchanged SQL/media/analytics. Final
App4/145 and required workspace check pass, with exact owned cleanup and main72/
latest072/lease0/no fixture schemas. Root inspected actual Doop and failed/final
runtime captures. Historical Preview shares the selector and is source-reviewed;
its native journey, missing-image Retry, complete design, mixed Crop, installed
recording and supported release remain outside this proof. No push is claimed.


[Slice137](../plans/137-demo-secondary-actions.md) shares the guarded Draft More
menu with Demo in856865c; native e5c0a36 verifies actual full-App History/Back,
keyboard menus, Duplicate/Delete cancellation focus and competing Guide reviews.
Final App5/203, Demo2/95 and Document1/109 pass with required checks and exact
cleanup/main72/latest072/lease0/no fixture schemas. Actual desktop/narrow menu
and dialog captures were inspected against Doop. Menu Rename and fixed-footer
focus clearance remain targets, alongside full design, mixed Crop, installed
capture and supported release. Commits are local; the whole goal remains active.


[Slice138](../plans/138-draft-menu-rename.md) adds Rename to the shared Draft More
menu in `5c89353`, focusing the existing title field after menu closure. Actual
full-App keyboard checks at desktop/narrow preserve Document selection, select
Demo Draft details, clear bottom navigation and conserve saved SQL/media/analytics.
Final App 6/246, Demo 2/95 and Document 1/109 pass; required check and exact cleanup
confirm main 72/latest072, zero leases and no fixture schemas. Actual menu/focus
captures were inspected against Doop. General fixed-footer focus clearance, full
design/themes/devices, mixed Crop, installed capture and supported release remain.
All commits are local and the whole goal stays active.


[Slice139](../plans/139-workspace-footer-scroll-clearance.md) fixes native narrow
scrolling behind the fixed workspace navigation in `a7d7c10`. Actual 390/320 focus,
ShiftTab/Tab, pointer activation and Escape return now expose the Chapter/Screen
picker; prior Preview/Menu/Rename scrolling workarounds are removed. Final App
7/265 and required check pass, with conserved saved data and exact cleanup/main
72/latest072/lease0/no fixture schemas. Root inspected failure and final captures
against Doop. All-field, theme/device/zoom/safe-area acceptance, complete design,
mixed Crop, installed capture and supported release remain. Commits are local;
the whole goal remains active.


[Slice140](../plans/140-demo-narrow-inspector.md) locally implements the Demo
focused narrow details sheet in `465db55`, following the destination ownership
prerequisite in `160da34`. Shared responsive inspector, repair focus, overlay
click/drag separation, Preview entry and rich-interaction boundaries are saved
in separate focused commits. Native App12/444, Demo2/96, Document6/314, Cards1/88
and final Note1/70 checks pass. Close/reopen, resize, destination and local Link
retention, native prose/history, creation/drag, Publication Fix and390/320
position Cancel/Review are verified with conserved saved data for navigation.
Final required check24855 passes with existing chunk-size warnings; exact cleanup
confirms main72/latest072/lease0 and no owned schemas. Root inspected actual
runtime against Doop. Acceptance sources are in `9d6c7e6` and `c8dea5d`.
Complete design/themes/devices/zoom/touch, genuine OS IME, mixed Crop, installed
capture/restart and supported install/upgrade/release remain. Commits are local;
the whole goal remains active.

[Slice141](../plans/141-demo-stage-secondary-actions.md) locally groups secondary
Demo Screen/Chapter operations in the shared Menu (`7c5a428`, `cc9729d`), preserving
primary creation, applicable selection and existing save/recovery guards. Native
checks found and fixed offscreen review return focus (`2892130`) and cached-image
Publication repair (`ac58135`). Full Demo4/199, Cards1/152, App footer1/19 and final
focused visual1/73 pass at1280/390/320; SQL/media/history/analytics remain unchanged
for navigation and Cancel. Final required check61219 passes with existing chunk
warnings, main72/latest072/lease0 and exact fixture cleanup. Tests are saved in
`1b9f591` and `f66be31`; root inspected actual settled captures against Doop.
All changes are local. Complete design/themes/devices/zoom/touch, genuine OS IME,
mixed Crop, installed capture/restart and supported release remain; the full
application goal stays active.
