# Slice066: private historical Demo playback

Status: planned; implementation and browser acceptance pending.

## Purpose and permission boundary

Complete selected-record historical preview from authoring-spec and the Document history precedent. Admins, Owners and Project Members can play the Demo immediately after a selected saved event. It is labeled historical/read-only with recorded title, actor/time and generation/revision, separate from current Draft and immutable Publications. Restore stays a separate Owner/Admin review. No public analytics, editor collaboration room or mutation is created by playback.

## Existing evidence and design

Root inspected current Demo history/detail, immutable source reader, private Preview/player, stage media identity/readiness and Document historical composition. Existing private Preview eligibility requires the mounted current editor and must not gate old retained generations. Source Doop renders WmgBv00eHE/xW2NKL9tlp and RmWB5776ji/8icsgUD9BU were personally inspected. Existing history frames deliberately exclude replay; new historical Demo populated, missing-media, empty-start and access-cleared desktop/narrow adaptations are being prepared and must be personally inspected before UI integration. Static data is illustrative, never runtime proof.

## Implementation

- No migration or durable model change. Add a strict read-only Demo selected-point preview endpoint at GET /api/contents/:contentId/history/:historyId/preview. Reuse current content/session/Organization/Project authorization and exact selected History/Audit linkage/schema/kind decoding. It does not depend on an unrelated predecessor; immutable selected bytes remain untouched. Return typed current content context, selected event and its decoded Demo draft, never encoded bytes or private storage paths. Reject wrong kinds, malformed scope/queries/method and expired authorization; no public/Bearer fallback. Recheck session after lock waits.
- Shared DemoHistoryPreview contract distinguishes current context from selected event. Historical generation differences are valid. Client owns an immutable copy, checks exact content/Project/event identity and supported kind/schema, fences stale/cancelled responses and clears private state on scope loss. No historical snapshot in browser storage.
- Extract existing fixed-snapshot playback presentation once, preserving current private Preview behavior. Historical mode uses selected recorded revision/actor/time, Back to saved change and existing path-based Previous, explicit Finish, chapter browsing and safe explicit outbound links. Current saves/Restore do not replace the selected snapshot.
- History route carries historyPreview=1 plus selected historyEvent; Back/Forward/reload preserve selected event and list filters. Closing returns focus to the preview trigger. Historical player unmounts on exit/event/content changes; unresolved Restore recovery continues to block unrelated navigation/editor entry.
- Use exact recorded same-Project asset IDs and geometry. Current media is never substituted. Missing metadata/image retains named Screen and Guide/body/destination context; target markers are withheld until the original loads. Retry and authorized Project Media Library recovery remain available. Refresh content/Project authority on image errors/focus/timer so Project-only media reads cannot retain a deleted Demo. Permission loss clears title, actor, history/player and images.
- Reuse shared Button/Select, stage geometry/bubbles and theme tokens. Full desktop/narrow context remains readable with vertical scrolling, keyboard focus,44px controls and reduced-motion support.

## Verification and acceptance

Focused real HTTP/PostgreSQL tests cover exact retained state despite different current generation/content, independent selected source when predecessor corrupt, same-Project/tenant/role/kind/session/linkage boundaries, no-store, expired lock waits and unchanged durable state. Pure client tests cover owned immutable response identity, old generations, cancelled/late/out-of-order reads and permission clearing. Existing playback/Preview/history/Restore regressions protect shared extraction. Run required bun run check.

Root owns actual service/DB/browser acceptance. Use existing declared synthetic fixtures read-only where sufficient; declare any new mutation before actions. Compare actual desktop1280×800/narrow390×844 against all inspected state references; test historical Guide navigation/Finish/Previous, old generation after Restore, exact source body/point/appearance/media, missing media/Retry, direct URL reload and Back/focus, rapid event switches and real access clearing. Independently prove no current/history/audit/receipt/media changes. Record simulated delivery boundaries separately from server/real browser observations and report accessibility/zoom/theme limits. Keep credentials/evidence outside Git and use small focused local commits. GitHub push remains pending direct destination/payload authorization.

Broader Overlay types, Screen replacement/crop/duplication, capture into existing Drafts, publication/distribution, exports, analytics and deployment remain required work in the full active goal.
