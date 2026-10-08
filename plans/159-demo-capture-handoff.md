# Capture into a Demo's exact editor position

Status: local implementation and bounded composed browser/database acceptance
complete. Root reviewed and committed the plan before production work. Installed
native capture and broader release/device acceptance remain separate.

## Required behavior and existing boundary

`docs/demo-authoring-spec.md` requires Capture in the first-Screen and existing
Add Screen choices (lines31–36,82,142). The current `DemoScreenTypeDialog` offers
only Screenshot, Welcome and Finish. `DemoDraftEditor.openInsertionAt` already
freezes a canonical Chapter/previous Screen/next Screen gap, including empty
Chapters and explicit Chapter-end/Demo-end entries. Library/upload/card insertion
and plan088's extension existing-Demo chooser are implemented; neither transfers
the clicked editor gap into capture preparation.

Read `product.md`, product-spec's vocabulary/permissions, authoring-spec's capture
and Demo requirements, distribution-spec's immutable Publication rules,
architecture's capture/broker/persistence boundaries, extension-spec, and current
Demo authoring requirements. Accepted2026-10-01 decisions govern one connected
instance, independent extension credentials and immediate confirmed media writes.
Accepted2026-10-07 decisions govern inserted Demo navigation and guarded batch Undo.
Use current source and accepted decisions rather than historical pending labels.

Reuse plan157's explicit, prepare-only portal→extension boundary. Do not alter the
existing Document hint grammar, route validation, Add behavior or recording flow.
No new server endpoint, migration, permission, credential exchange, external
message listener, dependency, automatic scope switch or automatic Start is needed.
The empty-Step screenshot Capture attachment path is a separate feature.

## Strict Demo proposal and original editor checks

Add a strict Demo companion to the Document hint grammar, with an owned copied
payload containing only:

```
{version:1, origin, projectId, destination:{type:'existing', kind:'demo',
 contentId, expectedGeneration, expectedRevision,
 placement:{chapterId, previousScreenId:string|null, nextScreenId:string|null}}}
```

Reuse canonical origin/ID/generation/revision bounds and existing destination
validation. Reject extra keys, accessors, inherited descriptors, malformed JSON,
mixed Document placement fields and oversized input. Existing Document-specific
exports retain their contract; extend internal page/broker/session transport with
a strictly discriminated Document-or-Demo proposal, never an inferred conversion.

The actual Demo editor route is
`/projects/:projectId?view=demos&contentId=:contentId`. Browser-reported connected
origin, route/query Project/Content, top-frame document identity and hint kind
must agree before and after the read. Reuse the isolated read-only activeTab
adapter's two reads, second bound to original documentId. No page globals,
cookies, arbitrary source DOM, injected recording collector or page writes.

Portal Capture freezes the clicked canonical gap. Read current saved state with
the bounded content-recovery API and an independent deadline; confirm original
Project/Content/kind/generation and exact current Chapter/neighbors. The saved
revision is read fresh. Never silently relocate a missing/moved original gap.
Require current editor authority, room ownership, connected/synced saved readiness
and no unconfirmed native or local field proposals before and after each await.

Expose the inert hint only after a successful explicit preparation. Retire it
on actor/Project/Content/generation/room replacement, access loss, unsaved work,
unavailable original gap, explicit dismissal or editor unmount. Source retirement
does not erase an already transferred independent session proposal; its next use
still requires fresh server authorization and exact destination review.

## Portal and extension composition

Add Capture to the existing Add Screen type dialog, preserving all Screenshot,
upload and card choices and the original insertion return-focus owner. The same
path works through the empty first-Screen action, selection-relative Add Screen,
named Chapter ends and Demo end. Review names the Chapter and neighbors; Cancel
returns to the original available invoker or stable editor heading.

Use shared Buttons/Dialog/RadioGroup and semantic styles,44px targets and the
existing fixed-title/footer scrolling pattern. Do not add a new generic primitive
or remount the active editor/stage. Inspect `themes.md`, `component-atlas.md`,
`screen-inventory.md` and `design-reference.md` before implementation.

Offer Position from editor in the Demo Start dialog, with the explicit current
kind supplied to the UI review validator. Existing action-only Prepare/Review/Clear
commands remain: Prepare explicitly reads the editor; Review reads the temporary
proposal and performs fresh server review without inspecting the recording tab.
A Document proposal cannot enable Demo Start, nor a Demo proposal Document Start.
Do not auto-switch type, account, Project or origin to make a proposal fit.

Keep one bounded trusted-context `storage.session` proposal scoped to exact
instance/origin/user/Organization/Project. It contains no credentials, captured
activity, reviewed authority or tab binding. Retain it across popup closure so
the user can switch to the recording tab; browser restart, explicit Clear,
scope/session retirement and successful capture replacement clear it. Unsupported
session storage fails closed with no durable fallback. Clear/signout must not
wait for a pending native read; generation retirement prevents late resurrection.

Fresh review names the original Demo, Chapter and exact gap. Deadline, stale,
denied, expired or malformed replies withhold checked state and Start. Start is
a separate native extension action on the chosen supported recording tab and
rechecks live scope/expiry/exact descriptor. Changing tabs does not transfer the
portal activeTab grant or restore recording authority after restart.

## Persistence and navigation preservation

Reuse plan088's actual Start/action/Finish APIs and checked exact-gap admission.
Every accepted screenshot is confirmed as a same-Project Media Asset immediately.
Finish preserves existing Screens/Overlays and immutable Publications/originals.
The last inserted Guide continues to the following existing Screen; Finish is
used only at the end. The inserting actor receives one guarded batch Undo action,
with the existing peer-change/history/receipt guards. Do not rewrite other Guides,
Welcome/Finish cards, shared Links or existing destinations to accommodate capture.
Existing server placement/card constraints remain authoritative.

## Verification and evidence boundaries

First prove the missing native Add Screen Capture choice against current source.
Then focused pure tests cover strict Demo hints, wrong-kind rejection while
preserving Document behavior, exact saved first/middle/end/empty Chapter gaps,
source retirement, late scope/capture changes and deadline/late reply handling.
Reuse slot/broker tests for serialized writes, immediate Clear and fail-closed
trusted-session setup; add only distinct Demo route/kind regressions.

Use one composed mounted acceptance with actual App Demo editor, saved-state HTTP,
fresh extension Bearer review, collaboration and isolated authorized PostgreSQL.
Synthetic native ports may supply active-tab/script/pixel boundaries but must not
supply claimed server success. Prove popup closure/reopen, explicit Demo Start,
immediate action persistence and exact middle-gap Finish, next Guide destination,
guarded author Undo/Redo and durable source/media/history/Publication conservation.
Exercise empty/end preparation and a real stale gap without silent rebase. Inspect
desktop/390 portal and380/320 extension controls/focus/scrolling and failed review.

Read-only Doop references personally inspected while preparing this plan:
populated Demo desktop `w-6mmqzx3Q` and narrow `RCUXPbjq_w`; empty desktop
`J2uVMzYGvy` and narrow `6yfE-vtokJ`; checked Demo destination320 `fY5GwaG5JD`;
failed destination read320 `lHt19jYtJE`. They establish composition and truthful
checked/unchecked hierarchy, not implemented handoff, server authority or native
permission proof. Preserve original octopus branding and separate empty-state art.

Run required `bun run check` after final source with no fixture/build concurrency.
Only the authorized sole fixture owner runs SQL/browser resources; close owned
services/browser/schema on every outcome. Record small local commits/evidence and
limits. Do not retry the previously unavailable installed native permission path
or claim synthetic ports establish its grant. No remote push/deployment is implied.

No consequential unresolved rule was found for this bounded handoff. Existing
Capture permissions, insertion/navigation/Undo decisions apply unchanged. Demo
Crop policy/integration, installed capture permission acceptance, empty-Step
attachment implementation and broader device/release acceptance remain outside
scope. The empty-Step single screenshot choice is now accepted separately in
[`accepted-decisions-2026-10-08.md`](../docs/accepted-decisions-2026-10-08.md#empty-step-capture).

## Implemented source checkpoint

Strict Demo hints retain the existing Document-only public parser. Original
editor route/kind/document checks, temporary preparation and fresh broker review
now support Demo. The Add Screen chooser prepares its original Chapter gap;
the extension offers Position from editor for Demo with explicit Review and Start.
Shared saved Content reads retain byte bounds, independent deadlines and outer
abort checks. Local/unconfirmed proposals and independent confirmed room authority
fence admission and retained hints. A refused handoff preserves the chooser and
Cancel's return focus. Existing Screenshot/card dialogs were extracted along
their insertion responsibility; `DemoDraftEditor.tsx` remains below 1,000 lines.

Root reviewed and ran shared/native/session/worker tests: **44 tests, 335
assertions pass**. Final UI/helper/client and Document regressions pass **39 tests,
172 assertions**, recorded in `/tmp/ossie-demo-handoff159-focused-final.log`.
Independent review identified the missing `sourceReady` gate and refused-handoff
focus bug; both are corrected in `8da265a`. Final required workspace check
**47309 exits 0**, in `/tmp/ossie-demo-capture-handoff159-workspace-final-check.log`.
Existing Vite chunk advisories remain. The check also covers slice158's new live
fixture typing corrections, without claiming that fixture ran.

Focused local commits: `237446f` hint grammar, `50dfe65` original editor binding,
`2df9f4b` session/broker, `406041e` saved-gap preparation, `05cff8b` kind-bound
extension review, `7fc9be5` portal entry, and `8da265a` review corrections.
The prior Document mounted fixture changed only to assert its Document
discriminant after the internal transport became a union; its native acceptance
was not rerun here. User-owned destination-choice test edits remain untouched.

## Composed acceptance checkpoint — 2026-10-08

`apps/portal/server/demo-capture-editor-handoff-mounted.test.ts` mounts the actual
App and extension main entry, production broker/controller, HTTP/Bearer routes,
collaboration and isolated PostgreSQL. Active-tab/script identity, temporary
session storage and screenshot pixels use explicit synthetic native ports. No
installed grant, worker restart or real acquisition is established.

First-case final run82215 exits0: one test, 231 assertions; second case was filtered
out. `/tmp/ossie-demo-capture-handoff159-native-first-final.log` and evidence
`/tmp/ossie-demo-handoff159-evidence-ZMmRy7` record first-Screen, Chapter-end,
Demo-end and middle preparation at1280/390/320, refused Capture Cancel focus,
original saved target across popup closure/reopen, actual stale409 after remote
title edit, explicit refresh and native Tab/Enter Start. Real action persistence
and Finish insert exactly one Screen between retained neighbors. Its last Guide
continues to the following original Screen. Native actor Undo/Redo restores exact
before/after canonical Drafts, adding durable matching History/Audit while keeping
original media bytes/references, Publications, Links and analytics unchanged.

Second-case run43316 passed independently; its log
`/tmp/ossie-demo-capture-handoff159-native-ready.log` reports one pass/one fail
because the first case still had a narrow-outline fixture assertion. Evidence
`/tmp/ossie-demo-handoff159-evidence-oreCmY` proves real Member insertion breaking
the original gap,409 and hint retirement, explicit new gap preparation, actual
credential signout denial and selected-Project clearing without Start. The earlier
two setup/readiness failures are retained in the native and native-room logs;
corrections use a real editor room, bounded mounted-menu/input waits and explicit
per-tab viewport selection. No application guard or SQL assertion was weakened.
There is no claim of a single all-green two-case run or additive assertion total.

Root personally inspected actual desktop/narrow preparation, Start focus, stale
gap, saved extension result and inserted-outline images against the governing Doop
references. Whole Start focus/hit/font checks pass at320. The inserted row is
confirmed in the actual outline DOM, but its screenshot does not show that row
inside the scroll viewport; inserted-row visual reachability remains a broader
acceptance limitation. Existing editor-shell composition differs from the static
Doop targets; this slice does not claim full editor visual parity, six-theme,
zoom, assistive-technology or device acceptance.

All owned schemas, storage, harnesses, services and named browser sessions close.
Root's independent read-only observer confirms main72/latest072, lease0, no159
schemas and all four exact storage roots absent, recorded in
`/tmp/ossie-demo-handoff159-cleanup-observer.json`. Coordinated required check69979
passed before final fixture/160 additions. Final coordinated required check22593
exits0 (`/tmp/ossie-demo-capture-handoff159-workspace-native-final.log`), covering
the final639-line fixture and all160 preparation additions. Existing Vite chunk
advisories remain.
Installed native permission/storage/restart remain outside synthetic-port proof.
