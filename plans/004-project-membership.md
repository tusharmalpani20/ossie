# 004 — Project membership and ownership

Status: in progress. Prior Project identity checkpoint is pushed and verified.

## Purpose and boundary

Owner/Admin can add an existing eligible Organization Member, remove a direct Member, and transfer ownership to an active same-Organization member. Members can inspect their Project's direct roster. Admin access is inherited, separately explained; Admins are not redundant add choices. Exactly one Owner persists; former Owner remains a direct Member. Content/Links stay Project-owned. Organization role/removal management and Project lifecycle are separate following slices.

## Implementation and verification

- Server: authorized direct roster and eligible candidates, server-side name/email search, deterministic sorting and 25/50/100 pagination. Reuse Project authorization; mutations lock and freshly recheck actor, candidate Organization membership, owner and direct membership. Named owner expectation rejects a transfer proposal based on stale ownership. Atomic membership/owner mutation plus audit; no cross-tenant candidate disclosure. Transfer increments Project revision so open settings review authoritative access/owner changes.
- Client: shared windowed collection and pagination, responsive member cards, labeled candidate search/selection and named confirmations. Add/remove/transfer each keep pending context and definite errors; unknown results require authoritative roster/Owner checks before retry. Selected candidates survive request failure. Read-only Member and generic denied states refresh permissions on focus/30 seconds and clear private results when access ends.
- Controls: use existing shared components; inspect Neobrutalism then shadcn before a missing candidate control. Candidate selection must support keyboard and windowing; never fake combobox semantics.
- UI references: inspect actual Project Members populated `dJ85GZI57N`/`DMqHYfDcQ6`, add `dBlAz3HEfJ`, transfer `NSSejc_WHo`/`ii_BYnD2JH`, remove `I3_NUwBsdz`, and pending/error/unknown ownership frames before UI implementation. Record exact screenshots and any scope deviations.
- Tests: same-tenant add/remove and candidate exclusion; Owner protection; Admin inheritance; cross-tenant read/write; concurrent transfers and removed candidate; former Owner Member; stale actor authority; audit rollback; unknown recovery. Browser two-user add/remove/transfer, effective settings permissions, named dialog keyboard/cancel focus, desktop/narrow layout and collection states; `bun run check`.
