# Capture into a Document's exact editor position

Purpose: implement the required Capture choice at every Document Add gap, including
an empty Section. Existing capture insertion supports exact Section/neighbors and
saved generation/revision, but the editor previously could not hand that position to
the extension. Preserve existing insertion/Undo/history and immutable originals.

Read authoring-spec's Add contract, product permissions, distribution preservation,
extension-spec and architecture broker/capture boundaries. Inspect current shared
atlas/themes and editor desktop/narrow plus existing capture destination ready,
loading, empty and failure Doop frames. Existing frames dictate shared controls;
a handoff is preparation, not permission to record or an insertion receipt.

Design direction: portal exposes a bounded inert hint only after explicit Capture
selection in the current saved editor. The user's explicit extension invocation
may read that hint from the exact connected instance's active main frame using
existing activeTab/scripting permissions. Page data is untrusted. Strictly validate
origin, selected Project, original Content, saved generation/revision and exact
neighbors; obtain fresh extension-authorized destination review. Never transfer
cookies, credentials, arbitrary URLs, page scripts or source prose. Keep existing
own-extension sender restriction and explicit Start; no external messaging listener,
automatic scope switching, new manifest permission, SQL mutation or migration.

The transfer must remain usable while moving from the editor to the recording tab.
Use one bounded trusted extension storage.session proposal containing only saved
IDs/fences and selected account scope, never credentials or captured activity.
This temporary preparation conveys no Start authority; durable storage.local
recovery remains limited to the existing unconfirmed-action protocol. Scope/capture changes retire transfer;
restart must not resume recording. Stale/denied/unavailable reads clear checked
state, offer explicit review and never silently select a different gap.

Implement small focused changes: shared hint grammar, broker read/lifetime, portal
exact-gap preparation and extension checked review. Use existing shared primitives.
Tests first for cross-origin/project/content mismatches, malformed/extra data,
stale fences, late scope/navigation/capture changes and no Start side effect.
Then mounted portal/extension tests at desktop/390/320, with actual HTTP/database
review and exact data/media conservation. Native installed activeTab is an existing
unavailable verification path: do not retry it or claim adapters prove native grants.
Run bun run check after final source, clean only owned fixtures, inspect actual
output against Doop and record limits. Small local commits; no remote push/assets.
Demo Crop integration and broader device/accessibility/release remain required.

## Preparation checkpoint (not mounted behavior)

Shared strict hint parsing now accepts only the original Document target and
exact saved fences/neighbors, owning copies and rejecting foreign scope, extra
fields, noncanonical origins and oversized JSON. The portal saved-state helper
uses a fresh revision and refuses changed generation, missing Section or moved
neighbors instead of silently finding another position. Session preparation owns
one bounded proposal, serializes read/write/clear and removes malformed or foreign
account scope. No authority, credentials, screenshot bytes or tab binding is kept.

These modules are not yet wired to the Document Add menu, background broker or
extension review. Next wire the explicit editor prepare dialog and fresh saved
read, isolated page read, session retirement and explicit target-tab destination
review. Verify composed capture insertion before claiming the required Capture
entry implemented. The current user-owned capture-destination-choices test edit
remains unstaged and untouched.

Shared grammar `e1b6fc1`, saved-gap helper `1135706`, temporary slot `f4900b0`
and original-document read adapter `d28ec8b` are separate reviewed local commits.
Combined hint/helper/slot tests pass16tests/133assertions; adapter8/76 passes after
fixing scope snapshotting before the first await. Shared hint/existing destination
regressions pass11/157. Initial requiredcheck36504 caught only test fixture literal
typing; corrected without assertion changes. Final requiredcheck62455 exits0;
portal/extension typechecks also pass. Logs are `/tmp/ossie-capture-handoff-preparation-157.log`,
`/tmp/ossie-capture-editor-page-157-green-final.log` and
`/tmp/ossie-capture-editor-handoff-157-check-final.log`. No database/browser fixture
or installed permission path was used.

Root inspected actual Doop populated editor HGF9FFFsKF/7U4aSl2lFF, empty narrow
bm8FgbAFrB, ready destinations Z-i5G2tDQV/XwYWqsQuhm and narrow failed read
B5jhoDagfB. These are references, not new mounted acceptance evidence. Native
ports are explicitly injected in adapter tests. Official activeTab documentation
confirms user-invoked temporary scripting access; no grant was exercised here:
https://developer.chrome.com/docs/extensions/develop/concepts/activeTab

For the next saved read, reuse content-recovery-api's bounded stream, independent
deadline and abort-at-every-await pattern, not the unbounded generic api helper.
Gate current save readiness and no unconfirmed changes both before and after
reading; also recheck actor, Content generation and room ownership. Fresh extension
review remains required even for a syntactically valid hint. Whole goal is active.

## Mounted local wiring, composed acceptance pending

`2662078` bounds the fresh saved read and retires unconfirmed/stale-gap proposals.
`33dab3e` exposes Capture at every Document gap and empty action, with a shared
preparation Dialog and one inert hint. Explicit Refresh reads the original gap
again; save readiness or peer gap changes remove the hint, and later autosave
cannot restore it without another check.

`1da6141` wires exact Prepare/Review/Clear broker actions. Trusted session setup
is lazy, rejects unsupported storage without a durable fallback and permits Retry
after setup failure. Private account/credential/expiry and capture fences surround
all awaits. Clear and signout remain responsive during a held native read; late
completion cannot resurrect the proposal. Scope retirement, Start, discard and
Clear Saved retire preparation. Own-extension sender restrictions remain unchanged.

`d00a227` adds the Document-only Position from editor review. Each popup rechecks
stored proposals; request deadlines, retirement, denied access and malformed replies
clear checked state. Start independently checks current expiry, context, dialog
mode and the exact reviewed destination. Preparation never calls Start itself.

Changed wiring suites pass33tests/142assertions in
`/tmp/ossie-capture-handoff-wiring-157-pure.log`; broader portal23/137 and
broker/slot/worker22/114 checks pass. Required production check16047 exits0 in
`/tmp/ossie-capture-editor-handoff157-wiring-check.log`. Review caught and corrected
temporary-clear serialization, session setup Retry and old-hint autosave recovery.
No browser/SQL fixture or installed Chrome grant was run for this checkpoint.

The sole runtime owner is preparing
`apps/portal/server/capture-editor-handoff-mounted.test.ts`. It still needs final
source review/check and actual full-App/Popup/HTTP/database acceptance, insertion,
actor Undo, failure and desktop/narrow verification with qualified native adapters.
Do not call this entire slice accepted yet. Commits remain local; whole goal active.

## Composed local acceptance

The final full-App/Popup test now passes the exact-position path1 test/146
assertions (89032, `/tmp/ossie-capture-editor-handoff157-native-final.log`). It
prepares empty and middle gaps at1280/390/320 with loaded fonts and whole focused
controls, then mounts the actual extension main entry at380/320. Actual popup-tab
closure/reopening retains the bounded proposal; fresh review on the recording
target does not read that target as an editor. One explicit native Enter on Start,
one synthetic screenshot acquisition, real authenticated HTTP/action persistence
and Finish insert exactly one Step between the reviewed original neighbors.
The still-open actual editor admits one guarded author Undo.

Saved Draft/history revisions are3→4→5 for baseline/Finish/Undo, assets1→2→2,
and exactly one finished Session/action is retained. Newest History rows name the
author and their actual insertion/inverse Audit Events. Original History/media/
reference rows, immutable Publication/Link and original/thumbnail bytes remain
intact; declared new restorable snapshots add protected media references.

The denied-credential and changed-selected-Project case passed77365 separately
in `/tmp/ossie-capture-editor-handoff157-native-settled.log`; its sibling main
case then failed an incorrect fixture reference expectation. Final main-only89032
does not repeat or sum that earlier case. Real signout denial and a qualified
selected-context adapter clear preparation and never call Start. Real saved peer
prose produces stale409; any surviving same-gap hint stays at its original fences,
and explicit Refresh/Retry obtains the new revision. Confirmed unrelated peer
prose need not retire a hint. Unconfirmed edits and changed gaps remain the
retirement contract; the source comment now says this precisely.

Required final workspace check1731 exits0, covering the final fixture/comment
and slice158 copy preparation. Log:
`/tmp/ossie-capture-editor-handoff157-workspace-final-check.log`. Root reviewed
actual final desktop/narrow dialogs and prior denied/scope states against Doop.
Final evidence is `/tmp/ossie-document-handoff157-evidence-ybaJxp`; denied/scope
evidence is `/tmp/ossie-document-handoff157-evidence-2FnMOv`. Exact fixture
schemas, browsers, listeners, collaboration services and private storage/harnesses
are closed/removed. Independent read-only root observation confirms main72,
latest072, zero collaboration leases and no handoff157 fixture schemas.

The page-read, runtime-message, session-storage and screenshot-acquisition ports
are explicit controlled adapters. This proves actual mounted App/Popup with
production preparation/broker/controller and real HTTP/SQL/live-room insertion;
it does not prove installed Chrome scripting grants, worker sender orchestration,
trusted storage.session or browser/worker restart. No denied native grant was
retried, no remote asset was uploaded, and commits remain local. Demo editor
Capture at a Chapter gap and empty-Step screenshot Capture are still missing
entry paths; broader Crop/design/device/accessibility/release acceptance remains.
