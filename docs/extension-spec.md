# Extension capture and multi-instance contract

Status: product and design target. The screens in Doop are visual references, not implemented behavior. This contract expands [authoring-spec.md](authoring-spec.md); it does not add AI features.

## Purpose and boundaries

The extension records a browser journey for a Document or screenshot Demo, then saves its captures into one Project Media Library. A user can connect the same extension to multiple Ossie deployments, including self-hosted deployments. One capture session belongs to **one instance, one Organization, and one Project** from start to save or discard. Switching the visible active instance must never change a session's destination or move its unsaved data.

The popup is for fast capture controls. The side panel keeps context, recent work, capture review, and recovery available while the user browses. The portal remains the place for full Document/Demo editing, publication, links, analytics, and Organization/Project administration.

## Local connection record

For each explicitly added deployment, keep a normalized origin, user label, connection/sign-in state, active Organization and Project choices, and the minimum authentication material necessary for that deployment. Instance origin is the identity key; a label can change. Do not combine Project lists or credentials from different origins. Do not render credentials, cookies, or access tokens in the UI, log, capture payload, export, or Doop fixtures.

Normalize an entered URL by trimming whitespace, removing a trailing slash, and accepting only an origin (scheme, host, optional port). Explain when a pasted path/query was removed before saving. Require HTTPS except an explicit localhost development exception. Reject unsupported protocols, credentials embedded in the URL, malformed domains, and duplicate normalized origins. Do not silently redirect to a different origin during verification.

Verification should confirm that the endpoint identifies itself as a compatible Ossie instance, is reachable, and advertises needed capture capabilities. The exact discovery endpoint and compatibility scheme remain an implementation decision. Verification alone does not sign the user in or request browser tab access. The UI distinguishes **URL validation**, **verifying**, **verified and ready to sign in**, **incompatible**, **unreachable**, and **signed in**.

| Action | Visible result | Recovery |
| --- | --- | --- |
| Add first instance | Empty connection state with URL field and reason to connect | Correct URL; retry verification |
| Add another instance | Existing instances stay listed; new URL starts unselected until verified/signed in | Cancel without changing active destination |
| Edit label | Label updates locally; origin and credentials remain tied to the same instance | Revert on invalid/blank label |
| Sign in | Only the selected instance's session becomes active | Retry; switch instance; avoid cross-instance token reuse |
| Switch active instance | Header, Organization list, Project list, recents, and capture target change together | Preserve unsaved session under its original instance |
| Remove instance | Name origin, sign-in loss, cached recents, and any unsaved session in confirmation | Cancel; only remove after explicit destructive confirmation |

An instance label can be edited locally after connection. This changes only the displayed name; its normalized origin, credentials, Organization and Project choices, and unsaved captures remain attached to the same instance. Changing the origin is not an edit: add and verify a new instance instead.

**Open:** authentication handoff and token storage mechanism, and verification endpoint/version policy. Any future migration between instance origins needs a separate security and capture-destination decision.

## Destination and permissions

The popup and side panel display the selected instance label/origin, Organization, and Project before Start. Organization choices show only memberships from that instance; Project choices show only authorized Projects in that Organization. A Project row should identify its name and, where needed to disambiguate, its Organization. No eligible Project yields a clear empty state and a portal path to create/request access. A removed membership or role change clears an invalid selection and explains why capture cannot start there.

Starting capture requires a signed-in instance, a selected authorized Project, a supported active tab, and the browser permission needed for that tab. Request tab/host permission at the moment it is needed and explain denial without losing destination choices. Browser internal pages, extension stores, restricted schemes, inaccessible frames, or policy-blocked tabs show a restricted-page state with a safe next action. A permission grant for one tab is not a blanket authorization to capture all sites.

The capture session freezes its instance, Organization, Project, content type, and starting tab identity. During capture, show that destination in the popup/side panel and a compact in-page recording indicator. If the user changes active instance in settings, the running session remains bound to its original destination; show the mismatch and require returning to it before save. Never offer a one-click cross-instance transfer of captured assets.

## Capture state machine

| State | Primary action | Secondary actions | Visible information |
| --- | --- | --- | --- |
| No instance | Add instance | Learn why connection is needed | No capture button |
| Needs sign-in | Sign in to selected instance | Switch/add instance | Origin and sign-in requirement |
| No eligible Project | Open portal or choose another Organization | Switch instance | Permission or empty Project explanation |
| Ready | Start Document capture or choose Demo capture | Change destination; open side panel | Instance, Organization, Project, tab title, capture type |
| Requesting permission | Wait for the browser prompt | Help with site access; dismiss the prompt in the browser | Which tab/site is requested; selected destination; no captured steps yet |
| Recording | Finish | Pause, cancel, review count | Step count, target, local unsaved status |
| Paused | Resume | Finish, cancel | Existing steps remain visible; no new events |
| Reviewing | Save to new/existing authorized draft | Reorder, delete, redact, retake where supported | Screenshots, candidate labels, warnings, destination |
| Saving | Wait | Retry after failure | Per-asset/document progress; avoid duplicate uploads |
| Saved | Open Document/Demo | Start new capture | Saved target and Media Library association |
| Interrupted/offline | Retry original instance | Review local steps, switch visible instance | Steps are unsaved and still belong to original instance |
| Discard confirmation | Discard local session | Keep reviewing | Named session, step count, irreversible local loss |

The popup closing must not quietly discard an active capture. If recording cannot continue without the popup, preserve a clear interrupted state and recoverable local steps. Pausing does not upload. Finishing recording does not publish or create a public link. A Demo cannot be converted into a Document by changing only its label; destination choice must create the corresponding content structure.

## Step review and data protection

For each captured event, display screenshot thumbnail, proposed instruction, page title, sanitized source URL, viewport, click marker, and timestamp as appropriate. Allow edit instruction, reorder, remove, annotate/redact, and choose whether to include a source link. Show the number of steps and approximate local storage impact. Capture screenshots and click locations, but never intentionally store typed field values, passwords, cookies, auth headers, or hidden DOM content. Warn users to inspect screenshots before save because visible personal information may still appear in an image; provide practical redaction.

The Project Media Library receives each saved screenshot as a Project Media Asset. A draft references those asset IDs. Failed upload retries must preserve association and avoid creating duplicate assets or duplicate draft steps. Original captures are immutable; edits are separate annotations or derived assets. Do not claim a save succeeded until the server confirms both content and media references.

**Open:** exact local encryption/retention policy for unsaved sessions, screenshot redaction defaults, and quota behavior. These choices affect privacy and deletion and need explicit decisions before implementation.

## Failure, recovery, and destructive states

| Failure | Screen copy must identify | Available actions |
| --- | --- | --- |
| Invalid URL | Specific field error and accepted URL shape | Correct URL; preserve label |
| Server unreachable | Instance label/origin and whether local steps exist | Retry same instance; inspect URL; switch active instance without moving capture |
| Incompatible server | Detected capability/version mismatch without exposing internals | Use compatible server; keep prior connections |
| Signed out/session expired | Selected instance and destination no longer authorized | Sign in again to that instance; preserve local steps |
| Host permission needed or denied | The selected site, with no steps falsely claimed as captured | Review browser site-access settings; request permission when supported; retry or choose another tab; retain instance and Project |
| Protected or restricted tab | Browser/internal page or policy restriction; host permission may not resolve it | Open a supported page; retain instance and Project; do not imply that granting site access can capture protected pages |
| Project permission removed | Original Project and unsaved capture count | Request access; discard; no silent alternate Project |
| Storage full/quota exceeded | Whether device or instance storage is affected | Free space; retry; safe local export only if designed |
| Network drops during save | Which assets/steps remain pending | Retry idempotently; review; do not show Published |
| Remove instance with unsaved capture | Instance, session, step count, credential/cache loss | Cancel or confirm discard then remove |

Use a non-destructive warning for disconnect/retry, an explicit destructive confirmation for discard/remove, and a visible success receipt after save. Error copy must not expose private source URLs or capture text in shared diagnostics. No automatic upload to another instance is a recovery option.

## Screen and layout inventory

Popup targets 380×600 and narrow 320×568. At both sizes, keep instance and Project context, primary action, status, and a path to recover errors visible without horizontal scrolling. Use a scrollable middle region when content exceeds height; keep the current destination and active capture state clear. The side panel can use a wider column but must remain usable at narrow browser widths.

- No instance; add URL pristine/focus/invalid/verifying/verified/incompatible/unreachable; sign-in required and success.
- Two-instance switcher expanded/collapsed; selected instance and destination; instance remove confirmation; no eligible Organization or Project.
- Ready Document and Demo capture; request permission; recording, paused, interrupted, review, save pending/failure/success; cancel/discard confirmation.
- Restricted tab, permission denied, instance disconnected, session expired, Project access removed, local/storage full.
- Side panel recents populated/empty/loading/error; ongoing capture; Project and instance switch; open portal.
- Original octopus in header and app icon; six Organization themes may affect chrome tokens, while the mascot stays recognizable. No AI control.

Reduced motion keeps progress/status readable without animation. Keyboard users can reach instance selection, Project selection, capture controls, review actions, and destructive confirmations in logical order. Status changes use accessible announcements, and color alone never indicates connection or recording state.

## Evidence before implementation is called complete

Use two synthetic local/test instances, two Organizations, and distinct Project lists. Verify that switching instances changes all scoped lists together, a running capture remains bound to its original instance, and no request is sent to another instance. Exercise restricted tab, denied permission, offline save retry, and instance removal with unsaved steps. Check 380×600, 320×568, keyboard operation, zoom/reflow, and screen-reader labels in a real extension; a Doop screenshot is only composition evidence.
