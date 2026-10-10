# 004 — Project membership and ownership

Status: verified checkpoint. Project membership and ownership implemented; Organization management follows.

## Purpose and boundary

Owner/Admin can add an existing eligible Organization Member, remove a direct Member, and transfer ownership to an active same-Organization member. Members can inspect their Project's direct roster. Admin access is inherited, separately explained; Admins are not redundant add choices. Exactly one Owner persists; former Owner remains a direct Member. Content/Links stay Project-owned. Organization role/removal management and Project lifecycle are separate following slices.

## Implementation and verification

- Server: authorized direct roster and eligible candidates, server-side name/email search, deterministic sorting and 25/50/100 pagination. Reuse Project authorization; mutations lock and freshly recheck actor, candidate Organization membership, owner and direct membership. Named owner expectation rejects a transfer proposal based on stale ownership. Atomic membership/owner mutation plus audit; no cross-tenant candidate disclosure. Transfer increments Project revision so open settings review authoritative access/owner changes.
- Client: shared windowed collection and pagination, responsive member cards, labeled candidate search/selection and named confirmations. Add/remove/transfer each keep pending context and definite errors; unknown results require authoritative roster/Owner checks before retry. Selected candidates survive request failure. Read-only Member and generic denied states refresh permissions on focus/30 seconds and clear private results when access ends.
- Controls: use existing shared components; inspect Neobrutalism then shadcn before a missing candidate control. Candidate selection must support keyboard and windowing; never fake combobox semantics.
- UI references: inspect actual Project Members populated `dJ85GZI57N`/`DMqHYfDcQ6`, add `dBlAz3HEfJ`, transfer `NSSejc_WHo`/`ii_BYnD2JH`, remove `I3_NUwBsdz`, and pending/error/unknown ownership frames before UI implementation. Record exact screenshots and any scope deviations.
- Tests: same-tenant add/remove and candidate exclusion; Owner protection; Admin inheritance; cross-tenant read/write; concurrent transfers and removed candidate; former Owner Member; stale actor authority; audit rollback; unknown recovery. Browser two-user add/remove/transfer, effective settings permissions, named dialog keyboard/cancel focus, desktop/narrow layout and collection states; `bun run check`.

## Verified checkpoint

Implemented Project roster/candidates, direct member add/remove and ownership transfer. Server checks fresh Organization/Project authority and active candidates; former Owner stays a direct Member, exactly one Owner persists, and Project revision/audit advance atomically. Mutation and recovery reads share Organization-before-membership-before-Project locks after the actor session lock. Review caught and fixed a cross-route lock inversion with invitation creation/acceptance/selection.

Actual Doop screenshots inspected: `dJ85GZI57N`, `DMqHYfDcQ6`, `dBlAz3HEfJ`, `NSSejc_WHo`, `ii_BYnD2JH`, `I3_NUwBsdz`, `f8lTJyUG9G`, `UC1DH7Y5pz`, `T48s9Lvp9c`, `63_XtXMEDs`, `4q8PXmi8Nd`, `u_VFKccZpV`, `VvqMxH9Eq4`, `TNVbm2hl_x`. Candidate choice uses labeled search, measured windowed selectable buttons and a separate named review instead of adding a combobox primitive. The roster shows its actual Project-role data; Organization Admin inherited access is explained separately.

Evidence: 17 real PostgreSQL/HTTP tests, 303 assertions, four connections; `bun run check`. Chromium two-account add → read-only Member roster → remove → focus refresh clears private roster; transfer to an Organization member without existing direct membership; recipient gains Owner settings; transfer back leaves recipient direct Member and refresh removes settings controls. A simulated lost response after the real successful transfer blocked duplicates and reconciled through Check current Owner. Desktop1280×800/narrow390×844 sheets inspected. Candidate fixture60: first-page search finds member60, End focuses item25 with eight mounted rows, Escape restores the Add trigger. Initial roster axe found zero violations and one Select contrast incomplete. After the shared Select layout fix, the final roster audit found zero violations and zero incomplete checks. Long Organization labels overflowing the shared Select were found and fixed centrally; final field44px/value24px, nowrap/hidden, full accessible text retained.

Local fixtures are synthetic and not production seed data. Organization role/removal administration, invitation pagination, Project deletion/restore, content and capture remain following slices. Six-theme and true browser200% zoom verification still belong to broader acceptance.

## Members presentation cleanup (2026-10-10)

Removed the repeated access banner and owner-only collaborator block; retained one small inherited-admin helper line and the header Add action. Shortened Add dialog guidance. Roster and Add/Transfer candidate pagination stays available for multiple pages and later-page recovery but is hidden for one-page and empty lists. Existing authorization, mutation review, ownership safeguards and uncertain-operation handling are unchanged. This user-directed cleanup supersedes the banner/promotion in older Doop frames.

Verification: `bun run check` passed. Compared populated, owner-only narrow, search-empty and failed-read Doop references. Live desktop/mobile checks on temporary port 4001 confirmed the owner row, management actions, compact helper, shorter dialog copy, and no pager for either empty Add or Transfer candidates. The mobile dialog fit without horizontal overflow, with no captured browser errors. No membership/ownership mutations were submitted. Test tab/server closed; port 4000 untouched. Multiple-page behavior was retained in code but not separately exercised with a large live roster.

## Pagination scope correction (2026-10-10)

Per clarified user intent, the roster always retains pagination, including one-member and filtered-empty results. Add/Transfer popups retain pagination when any candidates exist and hide it only for zero candidates. Removed the inherited-admin helper from the Members page; placement elsewhere is deferred.

Correction verification: `bun run check` passed. Live desktop/mobile checks confirmed roster pagination for the sole Owner and removal of the admin helper. Both zero-candidate dialogs had no pager. No horizontal overflow or captured browser errors. Positive candidate pagination is retained by the total > 0 condition; no live candidate data was added. Temporary server/tab closed; port 4000 unchanged.
