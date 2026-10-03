# Text outcome recovery after Draft generation restore

Status: planned. Continue the full application goal after verification; work on existing main with focused commits.

## Purpose and scope

Slice049's actual two-user Section Restore probe exposed a comparable Text facade path during source review: generation checks unconditionally destroy the Text controller and reset its outcome view. A committed Text operation with a lost response must retain its original UUID and reachable Check until exact GET recovery, including after another user restores the Draft. The existing Text controller already rejects confirmed earlier-generation outcomes without merging returned bytes or registering old actor history. Fix the facade lifecycle only, retaining pending/unknown state and copied stale publication while retiring settled controllers normally.

Every authorized editor keeps existing Text create/delete/inverse permissions. Whole-Draft Restore stays Owner/Admin only. No database/server/protocol, retention, media, reload recovery, unrelated controller or new product decision changes. Shared controls and existing Text unknown/stale and Draft generation recovery Doop frames govern desktop/narrow presentation; inspect actual matching frames before changing browser-visible behavior.

## Implementation and tests

Read product/permission, authoring, distribution, architecture, theme/component and screen/reference contracts. Inspect the Text controller, its generation tests, facade stale/authority branches and global Check rendering. Reuse the existing Section generation-view helper only if its outcome-retirement contract is truly general; use a plain meaningful name for shared responsibility. Write a focused failing regression at this facade/controller boundary that demonstrates original operation survives retirement, exact onePOST/oneGET recovery after newer generation, no old-byte merge/history success, copied view and idle retirement. Preserve Section regression and under1,000-line source files. Root owns Git and main DB/service; delegated client work has no DB/Git/services.

Run focused Text/Section recovery and affected client checks plus required bun run check. Root actual two-user disposable fixture: lost successful Text POST, peer historical Restore, modal hidden/stale, global Check reachable and explicit discard disabled until original GET; verify restored state/revision unchanged, explicit fresh reopen, desktop/narrow captures, keyboard recovery and sanitized request counts. Record actual coverage limits, close owned QA sessions/server, push coherent checkpoint and verify exact origin/main SHA. Continue ordered Document/Demo authoring afterward.
