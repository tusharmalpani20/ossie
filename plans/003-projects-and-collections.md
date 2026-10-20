# 003 — Projects and collection navigation

Status: verified checkpoint. Project identity and collection path is implemented; membership and lifecycle follow.

## Purpose and scope

An Organization Member can create a Project, become its sole Owner, and find/open only Projects they can access. Admins inherit all Organization Project access. First useful path: create → authorized library → Project overview → revision-checked identity settings. No content/capture counts are fabricated. Membership transfer and Delete/Restore follow as separate bounded slices before capture.

## Implementation

- Database: ULID Projects with Organization, owner membership, readable Organization-unique slug, required name ≤120 characters and case-insensitive Organization uniqueness; optional description, settings revision. Atomic creation plus Owner assignment and audit. Add migration tracking so future migrations execute once under an advisory lock.
- Server: authenticated Organization-scoped search/pagination over name/description, deterministic sort and durable tie-breaker, 25/50/100 page sizes. Fresh Organization/Project permission checks on every read/write. Settings compare submitted revision atomically and return current state on stale proposal; rename never changes slug. Explicit slug editing has separate confirmation and conflicts.
- Client: shared Input/Textarea/Button/Dialog/Select, reusable windowed result viewport and pagination. Search/paging in URL state, stale request suppression, first-page reset, safe scope invalidation, keyboard focus/position metadata. Desktop results and narrow cards follow Doop. First empty differs from filtered empty; initial skeleton, updating, error/retry and generic permission states.
- Security: no tenant identity in unavailable Project responses; Members read/edit content later but identity changes require Owner/Admin. Successful mutations and audit commit together. A settings conflict never silently overwrites a newer proposal.
- Tests: real HTTP/PostgreSQL creation, name/slug conflicts, Admin/Owner/Member/outsider boundaries, full-collection search/pagination, settings conflict and audit rollback; synthetic >one-page browser fixture verifies windowed DOM and keyboard/zoom.

## Acceptance evidence to record

Actual desktop/narrow/empty/failure Doop screenshots, meaningful SQL/HTTP tests, browser create/search/page/open/save/stale state, keyboard/windowing and 200% reflow, `bun run check`, focused commits pushed to origin/main. Membership/lifecycle/content remain explicitly unimplemented until their own slices.

## Verified checkpoint

Implemented creation, authorized Project library/overview, identity settings and explicit slug changes. All mutations are revision-checked where applicable and persist audit atomically. Creation uses actor-scoped durable operation IDs and authoritative recovery reads. Settings permission refresh runs on focus/30 seconds; removed access clears private fields, role changes preserve proposals for explicit review. Browser Back and in-app navigation share discard confirmation. Organization switching/sign-out stay disabled within settings until the user returns.

Actual Doop screenshots inspected: library `bAhw9tDVCe`/`UmcHvWpQRh`, create `8oi9dqo9PL`/`SxDitG_nvu`, Organization empty `0E0ru_PBX0`/`JqMFjo_WIA`, overview populated `JRXt0SoRJx`, empty `RGb4npo-1A`/`oksQvZFZ6K`, failures `C3uzSw5ypj`/`jF9ZHtCEXz`; settings and recovery `CyNi3T4R31`, `3x8VkYawNC`, `KFXaXsSmWM`, `icmsh19G1j`, `PCo8miBBFz`, `lQF-ic66jC`, `rxKMNqIhnJ`, `YLv3V_96QG`, `Tp5AuvM6Zo`, `xlYWyJLH4D`. Overview deliberately contains actual access information and empty art until content features exist, rather than presenting nonfunctional target actions or fabricated counts.

Verification: 11 real PostgreSQL/HTTP tests, 185 assertions, four connections and disposable schema; `bun run check`; Chromium Member creates Project and becomes Owner, saves identity, handles a real concurrent revision without overwrite, changes slug with confirmation, cancels/confirms browser Back and in-app navigation. Local fixture has 121 Projects; full-collection search finds item outside current page, returning restores query/page-size; a 100-result page mounts six rows at 390px and keyboard End focuses position 100. Desktop 1280×800, narrow 390×844 and 640×400 zoom-equivalent viewport inspected; no horizontal overflow. Settings axe: zero violations/incomplete. Collection axe: zero violations, two contrast checks needed manual review; selected text uses the shared dark-ink/light-surface tokens and is legible in reviewed screenshots. True browser 200% zoom remains unverified.

Review found and fixed a details/slug conflict interaction: details must be saved/canceled before slug editing; untouched fields follow authoritative baseline when slug results arrive. No production seed fixtures were added. Membership management, ownership transfer, lifecycle and full overview content remain later slices; invitation collections still need the shared navigation pattern.

## Documents and Demos library presentation, 2026-10-20

User-approved library alignment supersedes the older empty-state placement of the creation action: Documents and Demos each keep one New action in the header, with a short page subtitle. Verified true-empty collections use a centered96px illustration,20px heading, brief explanation, and native expandable “How to capture” help in a compact card. The repeated zero-Draft badge is omitted. Main-list pagination remains available even at zero; the existing page-size/page callbacks and focus target are reused. Populated search/sort/results, Active/Deleted navigation, create dialogs and authority gates are retained.

Native frontend verification against the existing backend inspected both empty pages at desktop and390×844. Each had one correct New button, no zero-Draft badge, and visible main-list pagination. Both New dialogs opened without creating content; Cancel returned focus to the invoker. Capture help worked with Enter; expanded narrow text and controls remained reachable. Documents page size50 moved focus to its page heading; Deleted and Active navigation still worked. Narrow document width375px fit390px without horizontal scrolling. No console errors were recorded. The Project has no active content, so populated/failure branches were source-reviewed rather than newly exercised. Live Doop frame access still requires sign-in; indexed populated/empty/narrow/failure guidance was reviewed. Temporary frontend/tab were closed, and the user's server/tab were preserved; the built server needs restart after changed asset filenames.

Final required `bun run check` and `git diff --check` pass for these changes; existing bundle-size warnings remain.

## Create dialog clarity and action layout, 2026-10-20

Document/Demo creation uses “Create a private draft and start editing.” The form's field-grid rule no longer matches DialogFooter. A scoped creation action row keeps Cancel before Create side by side, including narrow screens, without changing the shared footer or adding a colored strip. Pending/unknown creation recovery, field validation, dismissal and operation identity remain unchanged.

Native checks confirmed the shorter copy and equal button top coordinates with Cancel left of Create at desktop,390px Demo and320px Document widths. The320px Document label wraps within its button without horizontal overflow. Empty-title validation still appears and focuses the field; cancelling returns to the header action. No Draft was created. Required `bun run check` and `git diff --check` pass; existing bundle-size warnings remain.

## Active and Deleted library consistency, 2026-10-20

Following the user's comparison, Active Documents/Demos keep search and sorting even for a confirmed empty collection. The compact empty content and existing pagination now live inside the same collection card as those controls. Deleted views use matching workspace title/subtitle, card, search icon and compact empty style. Redundant Project overview/header Project-name context is removed from recovery; the workspace navigation still identifies the Project. True-empty recovery copy is shortened while filtered no-match counts/deadline meaning, access guards, load/retry, Restore handling and pagination are retained.

Native checks inspected Active/Deleted Documents and Demos at desktop and390px, confirmed no extra recovery overview button/context, and verified Active Demo query entry through URL/summary, return to Active, and Deleted page-size50 focus on the Demos heading. The390px document width375px fits without horizontal overflow. Empty and filtered presentation branches remain distinct. There are no active/deleted rows in this Project, so populated/Restore/failure protocols were source-reviewed rather than exercised through new data. No content was created, deleted or restored. A temporary frontend process stopped during verification and caused access-read errors; restarting only that preview and reloading recovered the existing session. Temporary preview/tab were closed and the user's port4000 server/tab preserved. Fresh Doop frame comparison remains unavailable behind sign-in; existing indexed layout guidance and the user's annotated screenshots informed these corrections. Required `bun run check` and `git diff --check` pass, with existing bundle-size warnings.
