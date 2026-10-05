# Slice096: whole Document and Demo duplication

Status: shared clone, server and review UI implemented locally; scoped database
acceptance passes. Real portal/collaboration browser paths pass within the limits
below. This follows
slice095's verified source-link work and does not narrow the application goal.

## Purpose and contract

Project Admins, Owners and Members already create/edit content. Add Duplicate to
saved Document/Demo views using that same Project authority. Demo's explicit
contract is “Name a new Draft and copy references safely”; Document's library and
editor target also includes Duplicate. Governing sources: product.md,
product-spec.md permission/entity rules, authoring-spec.md Document library/editor,
demo-authoring-spec.md data/editing boundaries, distribution-spec.md immutable
Publications/Links, then architecture.md typed initial Draft/room persistence.

Routine implementation choices follow existing new-content and block/Screen copy
patterns: review the current saved Working Draft and an editable new title in the
same Project; copy its visible content, including empty Sections/Chapters, literal
accepted labels/bodies, formatting, source URLs, Crop, annotations and Guide
appearance. Allocate independent native containers and fresh authoring IDs. Remap
all copied Demo Screen/Chapter destinations, not only self-links. Missing targets
stay missing and require later authoring repair; do not silently convert to Next.
The original keeps all hidden units and retained history. New content starts at
generation/revision1 with its own initial History/Audit; old Publications, Links,
analytics, receipts, deleted units and actor Undo are not transplanted. This makes
no retention or publication-policy change and grants no new permission. Existing
missing/unreadable originals block confirmation with repair guidance, following
the reviewed block-copy pattern. No cross-Project copy or historical-source picker
is part of this increment. Preserve unresolved capture/Crop decisions.

## Implementation boundaries

- Shared foundation: validate full authoritative native source, clone visible
  values into a fresh Y.Doc without encoded-state/history transplant, retain rich
  XML formatting and immutable asset IDs, reserve collision-free IDs against
  active/hidden source identities, validate resulting canonical/encoded limits.
  Source bytes and nested objects must remain unchanged; malformed/oversize
  inputs fail atomically. Keep reusable native cloning in one implementation.
- Server/database: actor/UUID operation and exact read-only recovery, immutable
  reviewed source kind/generation/revision/digest/title, collaboration-room queue
  before SQL locks and fresh session/tenant/Project/source admission. Serialize
  loaded/cold source consistently. Verify every copied same-Project original.
  Atomically persist new Content/Draft, initial History/Audit, media claims,
  receipt and Project revision. Explicit duplicate creation provenance; integrate
  only its own receipt purge/scrub behavior with existing lifecycle boundaries.
- Client: explicit shared Dialog/Field/Input/Button review with saved source,
  counts, editable title and shared-original consequence. Preserve local input;
  stale source needs fresh review. Pending disables repeat/dismiss; unknown uses
  exact GET without resending. Success identifies the new private Draft with an
  explicit Open copy action. Unsaved editor proposals never become the source.
- States: populated/empty source, loading, invalid name, changed source, media
  unavailable, permission/offline, pending, definite rejection, unknown, success.
  Keyboard focus/return,44px targets,1280/390/320 widths and semantic themes.

## Design and verification

Root inspected actual populated Document library frames r7-vPdEbXe and
-uIw5vQCil in the preceding continuation. They establish entry context; the current
canvas has block/Screen and Shared Link duplication frames, not a matching whole
Document/Demo review family. Add separate adaptations with the existing brand and
control anatomy; inspect actual populated, empty, narrow and failure renders
before UI implementation. Preserve existing frames. Read themes/component atlas,
screen inventory/design reference and relevant canvas guidelines for that work.

Focused shared tests must independently prove all block kinds, rich formatting,
empty containers, annotations/IDs, complete Demo destination remapping, hidden
source preservation and malformed/collision/budget rejection. Server checks cover
permission, stale source, room serialization, exact recovery/concurrency, asset
verification and transactional rollback. Client and actual desktop/narrow tests
cover review, unknown/stale/error focus, independent copy editing and original
conservation. Run bun run check for code changes. Any PostgreSQL/browser acceptance
gets a new exact bounded scope, never earlier denied resources or incidental
057/058 acceptance. Preserve original evidence and close only owned resources.
Small local commits; do not retry the rejected GitHub push.

## Shared foundation verification

`buildDuplicateDraft` validates the complete retained native source and creates
an independent visible initial Draft. It preserves all seven Document block
payloads, rich XML formatting, empty containers and immutable media references;
Demo destinations remap only to copied targets of the correct kind. Hidden and
missing identities stay reserved. New copies have no retained lifecycle flags,
old Yjs history or managed Guide ownership pair. Existing block duplication uses
the extracted native clone helper without a behavior change.

Focused shared verification passes35tests/495assertions, including the original
block/Screen/Draft regressions; shared typecheck passes. The wrong-kind Demo
destination test first reproduced an actual remapping error before the typed
target-set correction. Logs: `/tmp/ossie-draft-duplication-shared-green-096.log`
and `/tmp/ossie-draft-duplication-wrong-target-red-096.log`.
Root review additionally found that incomplete Yjs dependency updates could be
silently discarded despite a valid visible projection. Genuine pending structs
and delete-set fixtures failed before the fix; the builder now rejects both
before allocating any copy IDs. Final logs:
`/tmp/ossie-draft-duplication-pending-red-096.log` and
`/tmp/ossie-draft-duplication-pending-green-096.log`.

Creation History now recognizes explicit duplicate provenance in both shared
readers and both server search summaries, without displaying private source
metadata. The existing observable tests first failed because duplicates were
called blank;47tests/250assertions pass after correction. Logs:
`/tmp/ossie-duplicate-history-red-096.log` and
`/tmp/ossie-duplicate-history-green-096.log`. Required `bun run check` passes
(`/tmp/ossie-duplicate-foundation-check-096.log`), with the existing build chunk
warning. SQL search execution and full duplicate creation remain unverified;
these checks do not establish a shipped end-to-end Duplicate action.

## Server implementation checkpoint

Migration060 defines dedicated actor/UUID receipts, same-Project source/copy
foreign keys, initial History/Audit references, bounded immutable receipt JSON
and fully stripped tombstones. Creation records explicit duplicate provenance;
Project dependency review and purge include only the new receipts. This schema
was initially pending PostgreSQL acceptance; the scoped096b results below now
verify it in an owned synthetic schema.

The portal exposes saved-source review and Project-scoped GET/POST duplicate
operations. Request admission precedes bounded body reading. Source room tails
and loaded-document lifecycle pins precede SQL locks; cold saved sources are
supported. New operations compare kind/generation/revision/title/canonical digest,
build an independent initial Draft and verify its distinct originals, GIF MIME
and every Demo Screen's recorded dimensions before atomic creation. Session,
lease and cancellation are rechecked before commit. Exact recovery authorizes
the accessible copy and returns its immutable initial receipt, independently of
later source deletion or edits. UUID case variants use one canonical identity.

Read-only review caught and corrected two integration risks: foreign source
scope must reject before acquiring another Project's locks; recovered operations
must also require a current portal session. No additional actionable issue was
found by that review. At this checkpoint database rollback, concurrency,
receipt independence and media authority were pending; the scoped acceptance
below verifies those store boundaries. Real room integration remains pending.

Combined native/History/Request/proposal/source verification passes70tests and
607assertions (`/tmp/ossie-duplicate-combined-tests-096.log`). Injected Request
tests prove transport/admission only, not database persistence or authorization.
The ordinary `contents.test.ts` fixture could not initialize without its
PostgreSQL environment; no SQL ran and it was not retried using its unrestricted
migration set. Its companion capture-review tests passed5/213. A fresh explicitly
bounded fixture must use001–056+059+060, excluding057/058 and previously denied
resources. UI implementation and desktop/narrow live acceptance remain required.
Required `bun run check` passes after the final server edits
(`/tmp/ossie-duplicate-server-complete-check-096.log`), retaining the existing
chunk-size warning. Local foundation commit `1de2f26` is separate from server
integration; no production migration, deployment or push is claimed.

## Scoped database acceptance and client checkpoint

The first `/tmp/ossie-content-duplicate-store-096` attempt stopped at module
compilation before creating ownership metadata or executing SQL. Root's progress
helper collided with a receipt variable; its failed source/log are preserved.
The new096b fixture passed offline native identity and module checks before its
separately authorized run. It used a fresh private schema with literal
001–056+059+060, excluding057/058 and all earlier denied resources.

Actual PostgreSQL acceptance passes10 groups: both-kind blank creation; all seven
Document payloads, rich content, Crop, marks and fresh identities; Demo global
Screen/Chapter remapping and empty Chapter; full saved-source row/encoded byte,
History/Audit/reference conservation; exact immutable recovery after copy edits
and source deletion; same-actor concurrent UUID deduplication across separate
portal sessions and other-actor independence; stale/scope/session/permission and
extension denial; original MIME/dimension/file validation; reached-final-guard
lease/cancellation rollback; real060 receipt FK/JSON/tombstone constraints.
This is direct-store verification, not Hocuspocus, lifecycle-policy, broad purge
or browser proof. `/tmp/ossie-content-duplicate-store-096b/acceptance.json` records
the cases. Handle33425 exited0; awaited cleanup left identity `passed-terminal`,
with only its own schema and registered synthetic originals removed.

Strict shared review/receipt validators and frozen-proposal matching are committed
in `0efaf1a`; one-attempt client recovery in `161d97c`. The client saves the exact
proposal/UUID before POST and restores uncertainty after refresh using GET only.
Definite absence/rejection requires explicit new review. Wrong/current-state
receipts, unavailable storage, expired requests and lost actors cannot confirm or
start another copy. Transient authority failure retains local title/source while
pausing confirmation. Malformed recovery blocks creation without trapping the
person in an undismissable review. Focused client/shared checks pass14tests and
143assertions (`/tmp/ossie-duplicate-client-final-tests-096.log`); a synchronous
deadline first reproduced a real unwanted transport call before correction.

The shared themed dialog and library/saved/editor entry points use the same
controller for Documents and Demos, including Project Members. Editor entry
requires settled saves and no local proposals; opening pauses original editing.
The source remains a separately reviewed saved Draft. Confirmed Open copy is an
explicit action. Full browser validation of navigation, focus, actual layouts,
media pixels and reconnect remains required; no UI acceptance is inferred from
models or typechecks. A new bounded live fixture is being prepared separately.

Eighteen matching Doop references cover Document review/empty/invalid/stale/
pending/unknown/confirmed pairs and Demo populated/empty pairs. Root inspected
actual selected populated, empty, failure, recovery, confirmed and narrow PNGs,
and required correction of a clipped stale narrow frame before implementation.
The final long states use a scrolling review middle with fixed header/footer.
`/tmp/ossie-content-duplicate-design-096/manifest.json` records IDs, hashes and
dimensions; these static references do not prove runtime behavior.

Final focused client/shared/server checks pass27tests with353assertions
(`/tmp/ossie-duplicate-client-server-final-tests-096.log`). Required
`bun run check` passes after the final UI integration changes
(`/tmp/ossie-duplicate-ui-final-check-096.log`), with the existing chunk warning.

The dialog/wrapper is committed locally as `0f59b82`; settled library/editor
entry points separately as `be62e8d`. The first live fixture exited1 during
artifact setup before browser acceptance. Its baseline and terminal identity
are retained under `/tmp/ossie-content-duplicate-live-096`; teardown reported no
incomplete cleanup. It is not restarted. A fresh fixture will correct the
ArrayBuffer hashing call after offline verification; live acceptance remains
pending.

## Real portal and collaboration acceptance

The fresh096b fixture corrected the original setup hash TypeError using
`Buffer.from(ArrayBuffer)`; its offline preflight reproduced that failure and
verified the correction before the separate authorized launch. It used real
built portal/API/Hocuspocus, its own new schema and literal001–056+059+060,
loopback-only port33783, private synthetic Owner/Member browser sessions and a
fixed15minute expiry. No lifecycle, public Link, capture or denied fixture work
was performed. Original096 remained terminal.

Actual browser paths cover saved and library entry, settled Document editor
entry, populated and empty both-kind creation, Member Demo creation, explicit
Open copy and independent Document-title/Demo-Screen-title saves. A Document
source-link proposal disabled whole-content duplication; discarding it restored
entry without saving that proposal. Editor review made the source inert. A peer
saved source-title edit caused the frozen older POST to reject as stale; explicit
fresh review retained the proposed copy title and displayed revision2.

Offline review preserves input and requires reconnect/review. Network-aborted
creation locks source/title, Cancel and Escape. Reload and reopening the same
source restores the original UUID and title, then checks by GET only. This
exercise verifies confirmed absence, not a lost response after durable commit;
the latter remains covered by controller/store tests rather than this browser
run. Filtered method/URL/status evidence is retained without headers or cookies.

Live checks led to two minimal controller corrections in local `d5d526b`:
suggest the title only on the first review, preserving a deliberately cleared
field across refresh; require explicit fresh review after failure/confirmed
absence, preventing passive authority refresh from enabling another attempt.
Both regressions failed before correction. Focused controller checks pass10/67;
required `bun run check` passes after the final changes. Logs are
`/tmp/ossie-duplicate-{blank-title,explicit-review}-{red,green,check}-096.log`.
Native keyboard clearing shows the invalid field/error and submits no copy;
CLI empty-fill observations are not treated as proof of native input delivery.
Before/after periodic-refresh snapshots show creation remains disabled after
confirmed absence until Retry review is clicked.

Root inspected actual desktop1280×800, narrow390×844 and recovery320×568
screenshots against the matching Doop references. Source panels, literal titles,
counts, empty illustrations, invalid/recovery treatment and actions retain the
shared theme/control anatomy. Production follows the shared narrow bottom-sheet
placement; long review content scrolls between a reachable header/footer.
Read-only DOM bounds confirm no page horizontal overflow and44px-or-larger
actions; saved/library dismissal returns focus to its invoker after settling.
Scoped actual review/recovery axe audits have0violations and1incomplete check
each. This is default-theme/browser-width evidence, not six-theme, native zoom,
touch, full-page accessibility or every media/permission failure acceptance.

Offline independent inspection of actual observer artifacts verifies final
9Contents,5receipt-backed copies,12linked History/Audit pairs,21exact media
claims and Project revision5→13, matching5creations+3declared native edits.
The original Document was intentionally renamed by Member; the first Document
copy title and Member Demo copy's first Screen title were edited independently.
All other content and both original PNG/GIF hashes remain unchanged. Fresh
authoring IDs, all seven Document canonical payloads/rich marks/Crop/source,
Demo destination remapping and empty containers match initial source records.
Immutable initial receipts retain their original titles/revision1, with exact
receipt/proposal digests. No additional durable copies resulted from aborted or
stale attempts. Canonical rich structures and encoded hashes do not independently
prove every copied native container identity; shared native tests cover that
boundary. Reports are in
`/tmp/ossie-content-duplicate-live-096b/artifacts/offline-verification-{first-three,final}.json`.

Both owned browsers closed. The matching owned PID40912 received SIGTERM;
handle39897 exited0 after its cleanup. Retained identity is terminal with no
cleanup-incomplete reason; its own schema and registered media were removed.
No restart/extension is authorized for096/096b. Broader application features,
remaining acceptance and deployment/push boundaries remain required.
