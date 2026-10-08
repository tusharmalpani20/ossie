# Retired Document image authority checks

Purpose: stop an old editor's delayed image authority result from closing a
newly reopened editor in the surviving ContentDraft parent. DraftEditor media
failure currently calls onAccessLost after await without a lifetime fence;
ContentDraft exits editing and reloads in that callback. Back/reopen retires the
old editor, but does not retire its pending promise. Actual different-content
keys already provide other disposal boundaries.

Extract only that Document media failure handler into a small hook. Keep the
existing protected Content GET, immediate401 and401/403/404/410 access-loss rules,
and ordinary delivery failure behavior. Bind callbacks to mounted lifetime and
actor/Project/Content/generation; check before starting work and after success/
failure. Retired callbacks must return false without launching another request,
calling access loss, or surfacing an obsolete error. No schema/server/permission,
media lifetime, UI control or dependency change. Publication media checks already
have unmount guards and remain separate; room replacement is not claimed here.

Relevant contracts: product.md/product-spec permission matrix, authoring-spec
protected media and editor recovery, distribution-spec private/public media,
architecture collaboration ownership. Existing failure renders were inspected
in125/129/130; no visual composition changes are planned. Preserve the real
missing-original and Member-removal cases rather than replacing them with mocks.

Native regression through actual DraftEditor in its existing isolated harness:
hold an authority response triggered by a failed original, leave/reopen the
editor, restore original, release the old controlled denial and ensure new editor
remains usable. A current denial must still dispose it. Controlled response proves
client lifetime behavior, not actual membership removal; earlier real route/SQL
checks supply separate authorization evidence. Run meaningful RED, implement,
affected native cases and bun run check. Verify exact owned cleanup and main
read-only; preserve unrelated shared test edits and small local commits.

Status: implementation and native regression pending.
