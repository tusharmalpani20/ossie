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

Status: production lifetime guard implemented locally in ea7e9cf; native
regression committed in b45fa64. The hook checks the render-bound actor/Project/
Content/generation owner before starting work and before handling a rejected
authority read. Layout cleanup retires the instance synchronously; an epoch
also rejects in-flight work across effect cleanup/setup. A permitted read still
returns false without side effects. Existing error codes/routes remain unchanged.

Intended native RED17962 reproduced actual missing-original503, held Content
read, same-parent native Leave/Reopen and original restoration, then controlled
old404 clearing the healthy reopened editor. Log:
/tmp/ossie-retired-document-media-131-red-final.log; evidence wA1J6i. Earlier
attempts were harness diagnostics: startup revalidation was intercepted, the
initial image variant was assumed, and missing originals return503 rather than
404. Those attempts are not product RED evidence. The final gate waits for an
actual failed read of the selected owned asset before controlling one Content
response; it does not simulate a Member removal.

Corrected GREEN65211 passes1/52 at1280/390 in7.03s:
/tmp/ossie-retired-document-media-131-controlled-green.log,
/tmp/ossie-block-duplicate-evidence-125-sm2hDQ. Each width verifies a surviving
reopened editor remains selectable/usable after the retired response; a separate
fresh current fixture confirms a current controlled404 clears private editor,
body and images. Fresh owned media URLs avoid fabricating cache behavior; an
earlier GREEN attempt survived the old response but its current stage reused a
healthy cached image and made no request. All four source snapshots and original
PNG/GIF bytes are conserved. The existing actual missing-original/Retry and real
Member-removal cases both pass separately in11736 (native Member Retry), log
/tmp/ossie-retired-document-media-131-green.log. That run contains the earlier
controlled-case cache setup failure and must not be reported as all3 passing.

Root inspected RED failure and final desktop/narrow survival/current denial
captures. Exact owned schema/storage/browser/service cleanup passes. Independent
/tmp/ossie-retired-document-media-131-main-final.log confirms main72/latest072,
lease0/schemas0. Production checks53876 pass. The final workspace check found a
test-only TypeScript narrowing error in repeated global cleanup; a shared exact
cleanup helper in41e5d90 preserves behavior and resolves that narrowing. Final
bun run check35956 passes on all final source, log
/tmp/ossie-retired-document-media-131-check-final-fixed.log, with only the existing
Vite chunk warning. Native assertions precede this equivalent cleanup factoring;
no redundant native rerun is claimed. Unrelated shared test edits remain preserved.

Source review covers scope replacement/ABA and immediate401/other failure
branches; the native case specifically proves unmount/reopen with delayed404,
not every same-mounted actor/Project/generation transition or full App routing.
Publication/room-replacement checks and broader authority races remain separate.
No visual composition changes are claimed. Compact Doop header, Demo Crop,
installed recording and release acceptance remain; the whole goal stays active.
