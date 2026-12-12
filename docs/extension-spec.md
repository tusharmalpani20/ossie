# Extension capture and instance connection contract

Status: product and design target. The screens in Doop are visual references, not implemented behavior. This contract expands [authoring-spec.md](authoring-spec.md); it does not add AI features. One-instance verification, independent sign-in and authorized destination selection are implemented in [slice 009](../plans/009-extension-connection.md); the [slice 010 server screenshot/action persistence boundary](../plans/010-immediate-capture-persistence.md) is also implemented. [Slice 011](../plans/011-draft-bootstrap-and-capture-finish.md) adds server Finish into new typed Documents/Demos with read-only portal inspection. [Slice 012](../plans/012-browser-capture-runtime.md) implements bounded browser recording, local operation recovery and new-Draft review controls; native side-panel opening and the configured Pause/Resume shortcut are verified; discovery reports capture available for this subset. Existing-Draft insertion, recents, image editing and broader side-panel behavior below remain targets. See [implementation status](implementation-status.md) for actual evidence and limits.

[Slice088](../plans/088-existing-draft-capture.md) adds locally checked read-only existing-destination discovery and exact-gap review endpoints with protected extension broker actions. Collection results contain only scoped Content labels and authoring fences; explicit review binds the selected Section/Chapter and exact neighboring position against authoritative saved encoded state. Stale versions/gaps reject, late scope changes discard results and no capture state is written by these reads. Bounded25-row Section/Chapter and block/Screen choice reads are also mounted locally, with exact preceding-page boundaries and protected broker validation. The in-memory chooser requires explicit checked-row/gap selection, owns copied state and retires late results; same-fence descriptors must preserve checked labels and geometry. Document Start review now mounts its read-only existing mode with scoped server search, windowed Content results, paginated Section/exact-position choices and explicit destination review. Existing Start stays unavailable and cannot invoke legacy new Start; Demo keeps its new-only controls pending matching chooser references. Protected recovery records additionally prepare an immutable optional existing destination, require a matching server descriptor and prevent legacy new-Content fallback. Prepared server Start now composes original destination freezing with session/create/Audit writes, but explicit Start remains unmounted and migration058 is unverified. A fixed original-session destination-review GET additionally refreshes only saved authoring fences while preserving original Content/kind/parent/neighbors under current capture/Project/source authority. The protected `captureFinishDestinationReview` broker now reads only the original saved session, validates refreshed authoring fences with unchanged confirmed capture revision/count, and fences authentication plus the record together before disclosure without writing state. The Finish review client now owns copied original context, revalidates the receipt, retires changed/superseded reads, applies a20-second independent deadline and clears private details on denial, expiry, stale or malformed responses. The existing-capture review now mounts this read-only destination card, naming the current Content, Section/Chapter and original exact gap with explicit recheck and cleared loading/failure/access states. It hides new-title/summary controls and disables existing Finish pending atomic insertion. Old new-Draft confirmations are bound to capture and authentication context and cannot survive replacement. Demo parent/gap controls and actual existing-Draft Start/Finish remain incomplete; this read display does not enable that capture path. Native synthetic component acceptance passes; production extension and SQL acceptance are still required.

[Slice103](../plans/103-capture-source-link-review.md) adds per-action source-link
inclusion to new Document review, using the shared Checkbox. An unavailable URL has
a disabled choice with explanation. Selection, reorder and exclusion/restoration
retain choices; confirmation freezes them. Explicit choices survive protected Finish
recovery and enter its existing proposal digest; legacy omission remains byte-compatible.
The server uses only the original sanitized captured URL or null, leaving capture
events/media unchanged. Demo retains its existing shape because its model does not
render source links. Focused35tests/378assertions, required checks and bounded actual
component browser checks pass. Native extension-to-database acceptance, broader
image review/recents and existing-Draft Finish remain separate.

[Slice157](../plans/157-document-capture-handoff.md) locally wires a Document
editor's exact Capture gap to explicit extension review and Start. One temporary
trusted-context storage.session proposal contains only account scope and saved
IDs/fences; it survives popup closure while switching tabs and is cleared on
browser restart or retirement. It contains no captured activity, credential,
recording binding or checked authority. Durable captured-action recovery remains
under the existing storage.local rules. Pure/worker checks and the required build
pass; composed browser/database acceptance and installed Chrome grants remain
unverified. No external web Start listener or new manifest permission is added.

## Purpose and boundaries

[Slice111](../plans/111-capture-true-redaction.md) adds a server boundary for
confirmed-action True Redaction. Actor-owned exact receipts bind one original
Capture Session/action/source and a pixel-removing derivative. Private derivative
thumbnails and both new/existing Finish input resolution accept only that receipt,
with original action/media identities preserved. The extension can check and use
previously requested redactions. New redactions start in the portal after the
Draft is saved. Retake remains available in capture review.

The same slice now prepares strict optional capture-local redaction recovery,
frozen Finish references and fixed Create/Check/private-preview transport methods.
Modeled tests cover copied pending intent, bounded unique receipts, legacy bytes,
exact response scope and late credential changes. The production controller now
persists pending intent before Create, accepts only the exact digest-bound receipt,
recovers with GET-only Check and gates recording/Finish while pending. Stale Check
cannot stop a replacement recording. Production broker dispatch accepts only exact
popup/side-panel messages, pairs authority with protected capture reads before and
after work, and withholds results after credential or capture replacement. The
original capture Project remains authoritative even when the chooser changes.
Review selection freezes the optional exact operation reference for both kinds
and destinations; changing image choice invalidates prior Finish/destination
review. Pending outcomes lock the area and Finish; whole-capture Discard remains
available offline. Definite access loss masks private previews, and connection
expiry retires review without depending on polling. Actual-component browser
regressions and required workspace checks pass; composed controlled-transport
acceptance is recorded in plan111 separately from real SQL/live-service proof.
The server additionally serializes exact Check behind its
original streamed request body, with a reproduced real SQL regression and fix.

[Slice110](../plans/110-capture-review-annotations.md) carries ordered Document
Highlight/Box/Arrow/visual Blur annotations through strict Finish parsing,
verified original screenshot inputs, native Draft bootstrap and protected frozen
restart recovery. Legacy omission retains its receipt shape; Demo and unmounted
existing-Draft Finish refuse the field. Finish snapshots nested proposals before
queued reads and sends a separate copy of the durable proposal. Focused native,
server-input and recovery checks pass. Document review now mounts shared drawing
controls, local Undo/Redo, required mark labels and explicit Apply/Cancel; Finish
includes copied applied marks and confirms their count. Temporary review changes can survive popup closure in
Chrome session storage. Recovery requires the original instance, actor, organization,
project, capture, action set and retake choices. It uses freshly authorized action
data and stores no screenshot bytes or source URLs. Save before ending the browser
session. Confirmed review exit clears the temporary edits. Synthetic mounted browser
checks pass; authenticated HTTP/PostgreSQL annotation Finish/recovery and original
media conservation also pass in plan110. Capture True Redaction is mounted in
plan111. Installed-extension acceptance and Retake remain. This does not complete
extension image review.
The private thumbnail response additionally supplies bounded original image
dimensions for drawing controls. Transport preserves them separately
from resized WebP bytes; older-server omission remains view-compatible. Portal
drawing/overlay/geometry now use shared packages/ui implementations. Focused
checks and scoped synthetic shared-stage desktop/narrow keyboard checks pass;
CaptureReview checks loaded preview geometry separately and withholds editing
without verified source dimensions. Shared stage defaults preserve portal original
image checks; resized previews never change source-pixel keyboard increments.

The extension records a browser journey for a Document or screenshot Demo. Each accepted click/capture action is saved immediately to the connected instance and its Project Media Library; Finish finalizes the Draft. A user may point the extension at any compatible Ossie deployment, including a self-hosted one, but it holds **one connected instance at a time**. Sign out before connecting to another origin. One capture session belongs to **one instance, one Organization, and one Project** from start to finish or discard. Changing connection must never move pending capture data.

The popup is for fast capture controls. The side panel keeps context, recent work, capture review, and recovery available while the user browses. The portal remains the place for full Document/Demo editing, publication, links, analytics, and Organization/Project administration.

## Local connection record

Keep one normalized origin, a locally editable label, connection/sign-in state, active Organization and Project choices, and the minimum extension-owned authentication material for that connection. Instance origin is the identity key; a label can change without changing the connection. On sign-out clear its credential and scoped lists. Pending actions remain bound to their original origin until confirmed or explicitly discarded; they cannot be replayed into a new connection. Do not render credentials, cookies, or access tokens in the UI, log, capture payload, export, or Doop fixtures.

Normalize an entered URL by trimming whitespace, removing a trailing slash, and accepting only an origin (scheme, host, optional port). Explain when a pasted path/query was removed before saving. Require HTTPS except an explicit localhost development exception. Reject unsupported protocols, credentials embedded in the URL, and malformed domains. Do not silently redirect to a different origin during verification.

Verification uses a well-known endpoint that returns instance identity, protocol major version, and capture capability. It confirms compatibility and reachability without signing the user in or requesting browser tab access. Sign-in uses a one-time code bound to this instance and yields an extension-owned session; no portal cookie is copied to content scripts. The UI distinguishes **URL validation**, **verifying**, **verified and ready to sign in**, **incompatible**, **unreachable**, and **signed in**.

The extension opens one exact approval tab and binds its tab ID, origin and
request proofs in trusted session storage. After explicit approval through the
portal's existing sign-in, an isolated main-frame watcher forwards only the
confirmed, matching one-time code to the worker. The worker checks that tab and
the current pending request before using the existing exchange endpoint. It
never reads browser cookies or starts capture. After confirmed activation, the worker returns to the initiating tab and closes only the still-matching extension-created approval page. If that tab is gone or the approval page was reused, the confirmation remains available. Return-tab metadata is trusted UI context, not authentication or capture authority. Reopening sign-in, cancellation,
closing the tab and browser restart retire the old tab binding. Unknown exchange
results use the existing session check rather than automatic resubmission.
The watcher follows the exact approval document rather than expiring while the
user is still signing in. Each code's five-minute validity still starts at
approval. Returning to a retired document can reattach its watcher; a document
that already forwarded a code never forwards it again.
Manual code entry remains available as a fallback, with unchanged expiry,
revocation, account and proof checks. Older manual approval URLs still work.
Automatic requests with revoked, expired or lost codes reopen sign-in from the
extension in a fresh bound tab; they do not offer same-document reapproval after
a possible handoff. Legacy manual requests retain their inline replacement flow.

| Action | Visible result | Recovery |
| --- | --- | --- |
| Add first instance | Empty connection state with URL field and reason to connect | Correct URL; retry verification |
| Change instance | Sign out of the current origin, resolve or explicitly discard pending actions, then enter and verify the new origin | Cancel and keep the current connection; no parallel connection list |
| Edit label | Label updates locally; origin and credentials remain tied to the same instance | Revert on invalid/blank label |
| Sign in | The one verified instance's extension session becomes active | Retry or sign out and reconnect; never reuse a credential across origins |
| Sign out | Session ends, scoped lists clear, and new-origin connection becomes available after pending capture is resolved or discarded | Cancel to keep the current instance; never move pending capture |

An instance label can be edited locally after connection. This changes only the displayed name; its normalized origin, credentials, Organization and Project choices, and pending captures remain attached to the same instance. Changing the origin is a sign-out and new verification flow, not a label edit.

The one-time-code handoff, extension-owned credential boundary, and discovery response are accepted directions. A later cross-origin migration would require a separate security and capture-destination decision.

## Destination and permissions

The popup and side panel display the selected instance label/origin, Organization, and Project before Start. Organization choices show only memberships from that instance; Project choices show only authorized Projects in that Organization. A Project row should identify its name and, where needed to disambiguate, its Organization. No eligible Project yields a clear empty state and a portal path to create/request access. A removed membership or role change clears an invalid selection and explains why capture cannot start there.

Starting capture requires a signed-in instance, a selected authorized Project, a supported active tab, and the browser permission needed for that tab. Request tab/host permission at the moment it is needed and explain denial without losing destination choices. Browser internal pages, extension stores, restricted schemes, inaccessible frames, or policy-blocked tabs show a restricted-page state with a safe next action. A permission grant for one tab is not a blanket authorization to capture all sites.

The capture session freezes its instance, Organization, Project and content type. A live recording is bound to one authorized tab. Switching tabs pauses recording. To use another tab in the same workflow, open Ossie on that tab and choose Continue on this tab. Establish fresh browser permission and main-frame identity before recording there. Resolve pending work before switching. During capture, show the fixed Project destination in the popup or side panel and a compact recording indicator on the active capture page. After signing out or changing the connected instance, reconcile pending actions with their original instance before retry or finalization, or explicitly discard them.

## Capture state machine

| State | Primary action | Secondary actions | Visible information |
| --- | --- | --- | --- |
| No instance | Add instance | Learn why connection is needed | No capture button |
| Needs sign-in | Sign in to connected instance | Sign out and change instance | Origin and sign-in requirement |
| No eligible Project | Open portal or choose another Organization | Sign out and change instance | Permission or empty Project explanation |
| Ready | Start Document capture or choose Demo capture | Change destination; open side panel | Instance, Organization, Project, tab title, capture type |
| Requesting permission | Wait for the browser prompt | Help with site access; dismiss the prompt in the browser | Which tab/site is requested; selected destination; no captured steps yet |
| Recording | Finish | Dedicated Pause/Resume button and shortcut, cancel, review count | Confirmed saved count, saving action, pending action, fixed target |
| Paused | Resume or Continue on this tab | Finish, cancel | Existing steps remain visible; no new events |
| Reviewing | Finish into new/existing authorized draft | Reorder, delete, annotate, retake where supported | Server-confirmed steps, any pending action, warnings, destination |
| Finalizing | Wait | Check uncertain result | Captured assets already stored; Draft finalization progress |
| Saved | Open Document/Demo | Start new capture | Saved target and Media Library association |
| Interrupted/offline | Check and retry original instance | Review pending action; sign out/change instance only after resolving or discarding it | Confirmed steps versus unconfirmed actions, original destination |
| Discard confirmation | Discard pending local recovery | Keep reviewing | Named session, pending count, effect on already saved server source |

The popup closing must not quietly discard an active capture. Preserve only unconfirmed actions in bounded durable extension storage with a stable operation identity across popup closure and browser restart. On reconnect, check the original instance for the result before retrying the same operation; a lost response must not duplicate a step. Pausing stops new capture actions; a dedicated button and discoverable keyboard shortcut are required, while a general Skip control is not. Finishing recording does not perform the first bulk upload, publish, or create a public link. A Demo cannot be converted into a Document by changing only its label; destination choice must create the corresponding content structure.

## Step review and data protection

For each captured event, display the screenshot, instruction, click marker and confirmed or pending state as appropriate. Keep the captured page and time available for reference. Allow editing the instruction, reordering, removing, annotating and choosing whether to include a source link. Show the saved count and pending recovery. Capture screenshots and click locations, but never intentionally store typed field values, passwords, cookies, auth headers, or hidden DOM content as structured event data. Screenshot pixels reach the instance on each accepted capture. Explain this before Start so users can pause before opening sensitive content. Redaction in the portal creates a protected edited copy while keeping the original upload available to authorized users.

Capture saves a new private Draft as Untitled Document or Untitled Demo. Edit its title and summary in the portal. Capture details offers an optional screenshot description. Finish uses the reviewed instruction when this description is empty. Retake recovery preserves any previously entered text.

For a native same-document section link, capture the page with the clicked link still in view, then follow its fragment and keep recording. Ordinary workflow recording can continue on the same active tab after same-origin navigation, including a reload, when Chrome can authorize a fresh main-frame binding. An unverifiable screenshot is skipped with a brief notice. Earlier confirmed actions and any retained upload stay in their original session. Losing tab or site access pauses capture. A retake still requires proof of its original document. Hide the Ossie badge during the screenshot and restore it afterward. Remove it after confirmed Finish or local Discard. Suggest instructions from short rendered labels on clicked links, buttons, disclosure summaries, and headings when available. Keep field interactions generic and leave every suggestion editable in review.

The Project Media Library receives each confirmed screenshot as a Project Media Asset during recording. A draft references those asset IDs. Failed action retries must preserve association and avoid creating duplicate assets or duplicate draft steps. Original captures are immutable; edits are separate annotations or derived assets. Do not claim an action saved until the instance confirms both event and media association; do not claim Finish succeeded until Draft finalization is confirmed.

**Accepted:** local retention exists only for bounded unconfirmed-action recovery and survives browser restart until confirmation or explicit discard. The implementation must choose a safe storage quota and protect extension-owned credentials; no browser-side screenshot masking is promised initially.

## Failure, recovery, and destructive states

| Failure | Screen copy must identify | Available actions |
| --- | --- | --- |
| Invalid URL | Specific field error and accepted URL shape | Correct URL; preserve label |
| Server unreachable | Instance label/origin and whether pending actions exist | Retry same instance; inspect URL; sign out/change instance only after pending work is resolved or discarded |
| Incompatible server | Detected capability/version mismatch without exposing internals | Correct URL or connect to a compatible server |
| Signed out/session expired | Selected instance and destination no longer authorized | Sign in again to that instance; preserve local steps |
| Host permission needed or denied | The selected site, with no steps falsely claimed as captured | Review browser site-access settings; request permission when supported; retry or choose another tab; retain instance and Project |
| Protected or restricted tab | Browser/internal page or policy restriction; host permission may not resolve it | Open a supported page; retain instance and Project; do not imply that granting site access can capture protected pages |
| Project permission removed | Original Project and unsaved capture count | Request access; discard; no silent alternate Project |
| Storage full/quota exceeded | Whether device or instance storage is affected | Free space; retry; safe local export only if designed |
| Network drops during a click/capture save | Which actions are confirmed versus pending | Check original outcome, retry idempotently, review; do not show pending actions as saved |
| Sign out/change instance with pending capture | Original instance, pending count, credential loss, and inability to move capture | Cancel, reconcile, or confirm discard before changing origin |

Use a non-destructive warning for disconnect/retry, an explicit destructive confirmation for discard/remove, and a visible success receipt after each saved action and after finalization. Error copy must not expose private source URLs or capture text in shared diagnostics. No automatic upload to another instance is a recovery option.

## Screen and layout inventory

Popup targets 380×600 and narrow 320×568. At both sizes, keep instance and Project context, primary action, status, and a path to recover errors visible without horizontal scrolling. Use a scrollable middle region when content exceeds height; keep the current destination and active capture state clear. The side panel can use a wider column but must remain usable at narrow browser widths.

- No instance; add URL pristine/focus/invalid/verifying/verified/incompatible/unreachable; sign-in required and success.
- Connected instance and destination; sign-out/change-instance confirmation with pending capture; no eligible Organization or Project.
- Ready Document and Demo capture; request permission; recording, paused, interrupted, review, save pending/failure/success; cancel/discard confirmation.
- Restricted tab, permission denied, instance disconnected, session expired, Project access removed, local/storage full.
- Side panel recents populated/empty/loading/error; ongoing capture; Project selection within the connected instance; open portal.
- Original octopus in header and app icon; six Organization themes may affect chrome tokens, while the mascot stays recognizable. No AI control.

Reduced motion keeps progress/status readable without animation. Keyboard users can reach instance selection, Project selection, capture controls, review actions, and destructive confirmations in logical order. Status changes use accessible announcements, and color alone never indicates connection or recording state.

## Evidence before implementation is called complete

Use two synthetic local/test instances sequentially, two Organizations, and distinct Project lists. Verify sign-out then connection to another instance clears the first instance's scoped lists and credentials, while unconfirmed actions cannot move or be sent to the second. Exercise restricted tab, denied permission, immediate server capture with an interrupted upload retry, and sign-out with an unconfirmed action. Check 380×600, 320×568, keyboard operation, zoom/reflow, and screen-reader labels in a real extension; a Doop screenshot is only composition evidence.


## Current bounded implementation

Slice 012 freezes the starting tab/window as well as server scope, checks the actual document and a per-binding nonce, and invalidates recording immediately on Pause or ambiguous navigation/pixels. It retains one unconfirmed PNG only (6 MiB decoded; 9 MiB total durable record), checks the original operation before exact replay, and restarts paused without numeric tab authority. Confirmed screenshots remain server-owned; the local copy is removed. Review edits instructions/alt text and selects/reorders confirmed actions before a new same-kind typed Draft Finish. Annotation/redaction, retake, existing-Draft insertion and recents are not supplied by this subset.

Actual native temporary-grant recording, Document/Demo creation, interrupted-action and Finish recovery, Pause/Resume and navigation interruption have browser evidence recorded in the [extension README](../apps/extension/README.md). Actual native side-panel opening and the configured Pause/Resume shortcut are verified. Discovery reports `capture: true` for the new-Draft subset; the broader design targets above remain deferred.

[Slice104](../plans/104-capture-review-metadata.md) displays confirmed event time
in explicit UTC, original viewport/sequence and textual click position. A passive
marker appears only on the loaded matching screenshot; decode failure removes it
and offers the existing Retry. These are bounded component/controller checks, not
complete native extension acceptance.

[Slice105](../plans/105-extension-project-recents.md) mounts selected-Project recents
in the side panel. A Bearer-only fixed read returns at most six active Documents/
Demos with minimal labels/counts and Publication existence, under current Project
access. The protected broker copies validated scope and retires changed authority;
the UI clears changed/failed reads, offers independent Retry and keeps capture
controls available on list failure. Item links open the current instance's portal
Draft; View all opens its Project. Focused tests, workspace checks and bounded
actual Popup component browser checks pass. Native extension/database integration
and the broader deferred features remain separate.


### Existing Draft capture admission — slice088

The checked existing Document/Demo destination controls, protected worker and Bearer Start/Finish routes are now connected. Finish uses a freshly checked original gap, persists one exact proposal before submission and resolves uncertain outcomes through exact GET without automatic reposting. The complete collaboration service serializes Start/Finish with status checks before streamed bodies; existing capture requires that service. Legacy new capture remains compatible. Real HTTP/PostgreSQL/socket tests, extension tests, workspace checks and desktop/narrow component browser checks pass. Installed extension recording-to-existing-Finish acceptance remains pending; see [plan088](../plans/088-existing-draft-capture.md) for evidence and limits. Earlier new-only descriptions record historical checkpoints.
