# Guarded Document screenshot replacement

Status: implementation plan, 2026-10-02. Starts from verified origin/main `53cce9151d4fcfa785b9e9f80ee71fe16f318d33`.

## Purpose and boundaries

Members, Owners and Organization Admins replace an existing Document Step screenshot with a different existing Project Media Asset after explicit review. Accepted decisions 12–18, product/authoring/distribution/architecture and annotation-flow contracts govern. Clear old marks and Crop because their source geometry belongs to the old image; warning names both consequences. Preserve title/body/order/source URL and nested Yjs containers. Original files, other Steps, retained history and existing Publications remain unchanged. This ordinary coordinate-reset choice adds no security/privacy or retention rule.

Existing-Step replacement is this slice. No nullable screenshot schema, removal, new capture insertion, inline upload, saved main-editor annotation Undo, public distribution, AI, video or new dependencies. Users may upload through the existing Library first. Replacement repairs a missing old image: it guards the old Step state without requiring its old file. A chosen destination must pass protected same-Project original verification.

## References and current code

Actual Doop replacement desktop `PddWINR0n9` and narrow `krlgxS2q_N` inspected. Root also inspected Library populated `8Q-MkYMGRh`/`Aer-dXKHI9`, empty `ZBv_P1wJ7h`/`cUWBgCLlpG`, filtered empty `7W6tciBU2U`, loading `91jsEgnCXY`, failure `w0aRjw7SJ6`, denied `sI0R7hu9hY`; UI review inspected corresponding additional loading/no-match/failure counterparts. Compose Crop consequence and alt-role review into these static confirmations; they are missing there but required for a correct replacement. Reuse packages/ui Dialog, Field, Button, Select, pagination, VirtualList and empty SVG; no new generic primitive needed.

Inspected DraftEditor (896 lines), annotation/redaction controllers and room methods, screenshot helper, Step schema, media image validation and Library collection. Isolate picker/dialog/controller responsibilities rather than expanding the editor beyond 1,000 lines or embedding Library's unrelated URL/detail/upload flows.

## Contract and persistence

Shared strict proposal: `{generation,stepId,assetId,replacementAssetId,baselineDigest,altText,decorative,confirmation:true}` plus content ID in canonical digest. Reject extra fields, invalid IDs/alt-role, missing confirmation and same-asset replacement. `assetId` is the reviewed old screenshot; baseline binds marks/Crop/alt-role. Result digest binds the new asset, cleared marks/Crop and reviewed alt-role. Receipt parallels redaction: `{operationId,stepId,sourceAssetId,assetId,generation,revision,stateDigest,createdAt}`.

GET `/api/contents/:id/steps/:stepId/replacement-review?generation=N&replacementAssetId=ID` returns content, current Step/baseline and verified destination identity/title/dimensions/MIME/suggested alt. POST `/api/contents/:id/replacement-operations/:UUID` commits. Exact GET uses generation, Step ID and proposal digest and returns `{operation|null,content,draft,stateBase64}`; POST adds recovered status. Suggested Library alt does not silently replace authored Step alt; confirmation lets the user explicitly review it. Immutable destination bytes matter, not concurrent Library title/alt metadata edits.

Migration 017 adds scoped actor/UUID operation receipts and nullable private fields for Project purge tombstones; no new media files or provenance rows. Route actor/content admission precedes body parse; room tail, lifecycle/lease pins and shared authority precede SQL locks. New mutations need a loaded room; cold exact status/replay may resolve a prior receipt before generation fences. Guard target generation/asset/baseline, then lock the unused-or-used same-Project destination row, verify durable size/hash and fully decode all accepted frames via the existing image validator to confirm oriented stored dimensions. Today's upload byte cap does not invalidate retained media. Never read the old file as a replacement precondition.

One atomic transaction patches only asset/alt-role, clears existing annotation-array contents and deletes Crop, persists encoded state/projection/revision, separate `content.draft.screenshot-replaced` audit/readable history, exact current Draft references plus retained protection, Project revision and receipt. Final session/lease checks occur before commit; broadcast only after success. Existing old source protection remains if another Step or history uses it. No side effects on rejected/unknown/same-asset attempts. Purge removes receipt private data while preserving actor/UUID tombstone semantics.

## Client flow and states

Step editor Replace screenshot stays reachable when the image fails; entry prepares/flushes native changes and waits for confirmed persistence, blocks invalid/unresolved edits and pauses main Undo while open. A clean workbench may expose the same dialog; dirty staged marks/Crop require Save/discard first. One Dialog switches picker→review→result phases, avoiding nested focus traps.

Picker searches the full authorized Project media collection through existing server filters/sort/pages 25/50/100 and windowed rows. Keep selection stable across paging, announce ranges/position, provide Up/Down/Home/End/Enter/Tab and non-color selection. Distinguish true empty, no matches, updating, loading, error and denied; no invented counts. Frozen candidate retains selected identity but explicit confirmation requires fresh target/destination review and a loaded original-image preview. Keep Copy/meta paths and uploads outside this candidate flow.

Confirmation names Step, chosen asset/dimensions, removed mark count and Crop reset, with resulting alt/Decorative review and explicit Replace action. Cancel leaves Draft unchanged and returns focus to the named entry. Pending/unknown blocks close/navigation/selection/repeated mutation. Definite failure keeps proposal but requires fresh review before another explicit Replace. Unknown only exact GETs, never automatically resends; exact absence returns review-before-retry. Validate current state before applying a same-revision receipt; distinguish earlier saved receipt/newer target and never apply old-generation bytes. Confirmed success returns to the same Step with actual current image and focused entry. Authority loss clears private context. In-page memory only.

## Verification and closeout

Observe intended missing-route/strict-proposal/current-state and controller failures before implementation. Tests cover real Member mutation, unused destination, missing-old-source repair, corrupt/missing/foreign/deleted destination, retained asset above today's upload cap, same-asset rejection, raw switching denial, mark/Crop reset with peer/container preservation, other-Step/history protection, exact refs/replay/status/old generations/Restore, final authority/lease rollback and purge. Root adds readable/searchable replacement history evidence. Focused affected checks plus `bun run check`; no unjustified broad repeats.

Actual desktop/narrow synthetic QA: picker larger than one page, search/no-match/keyboard/windowing, cancellation/focus, mark/Crop consequences, alt validation, different destination and Member save, original/history protection, missing-old repair, definite failure and exact lost-response recovery where distinct from common proof. Inspect rendered source/result/footer spacing and axe; record untested physical touch/zoom/themes and recovery boundaries. Small ownership commits, docs shipped boundaries, coherent push and origin/main verification, then continue screenshot removal/saved annotation Undo and remaining ordered build.
