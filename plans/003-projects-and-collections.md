# 003 — Projects and collection navigation

Status: in progress. Entry checkpoint is verified; Projects are not shipped yet.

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
