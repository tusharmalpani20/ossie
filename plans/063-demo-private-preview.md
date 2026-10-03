# Slice063: private saved-Draft Demo Preview

Status: planned; no Preview behavior is shipped by this plan.

## Purpose and boundary

Let authorized Project editors test the current saved Demo as a viewer and return to their selected editor Screen/Guide. This is the next bounded path in build-order step4. Other Overlay kinds, readable Demo History/whole-Draft Restore, Publications, public Links/embed and analytics remain separate work.

Organization Admin, Project Owner and Project Member retain the existing content/media read boundary. Preview does not elevate permissions, create a Publication or public address, or emit public analytics. Reuse the existing authorized content GET and protected Project media endpoints; no database migration or new write route is needed. Keep all retained history, receipts, original media and native containers unchanged.

## Implementation

1. Add a pure playback state model using the existing `resolveDemoGuideDestination` contract. Enter at the first Screen of the first Chapter; never silently substitute a later Chapter for an empty start. Support Guide Next/specific Screen/Chapter/HTTPS-or-approved-localhost URL/Finish, actual-path Previous, restart and explicit sequential Skip. A terminal Next remains broken and only explicit Finish reaches completion; Skip must not silently rewrite a Guide or fabricate completion. Track progress with truthful current Screen/total text, not a claim that a jump visited every Screen.
2. Open from a confirmed, synced editor with no pending/unknown actions or unapplied proposals. Flush its boundary, fetch an authorized saved snapshot and check content/Project/kind/generation identity. Preserve the mounted editor collaboration runtime, selected item and actor Undo/Redo. Preview uses the fetched snapshot consistently; peer changes do not silently replace the test journey. Clearly explain when the saved Draft changes and offer an explicit fresh Preview.
3. Add a clearly labelled private Preview view/URL state within the authenticated portal. Return restores the existing editor selection and focus. Browser Back/Forward, reload and entry failure must preserve the usual navigation and authority safeguards. Keep editor inputs unmounted while previewing without destroying its provider/history.
4. Reuse shared Button/Select/empty-state components and the existing Guide bubble geometry where suitable. Screenshot targets stay source-relative; desktop instructions anchor beside the point, while narrow instructions have a readable separate surface. Show all Guide actions through accessible names and indicate outbound host/destination with an explicit safe link, `target=_blank` and `rel=noopener noreferrer`; never automatically navigate on load or keyboard Next.
5. Handle snapshot loading/error Retry, empty/missing start, broken Guide destinations, missing/loading protected media, completion/restart, disconnected authority and access loss. Existing collaboration authority checks remain mounted. Denied/deleted content clears the snapshot, image, labels and private Project context through the existing parent boundary; transport failure must not be mistaken for successful fresh authority. Retry only reads.

## Actual reference inspection

Root inspected the actual renders in this turn: private Preview desktop `WmgBv00eHE` and narrow `xW2NKL9tlp`; playback `7kLrK0qqke` / `V_P_Ui8sU0`; completion `HUhquYwZaT` / `3hF_pd6RKF`; empty editor `J2uVMzYGvy` / `6yfE-vtokJ`; media failure `jgR2wEgIuU` / `gigdG3XG1l`; safe denied Draft `A_bvnn4E7x` / `XnIjlOgH-h`.

Private Preview frames establish the status banner, no-public-analytics explanation, return selection, source-target attachment, progress and Previous/Skip controls. Narrow instructions move below the stage. Supporting editor error references establish retained Screenshot identity and retry, but are not dedicated Preview failure compositions. Public completion references must be adapted to private Draft copy; illustrative full-completion counts cannot be used after a branch jump. No new branding or general-purpose primitive is needed. Inspect the actual loading reference and any additional state frames before UI implementation; record specific reference gaps and runtime deviations in closeout.

## Verification and acceptance

- Test pure transitions through production interfaces: initial start/empty first Chapter, actual-path Back after nonadjacent/repeated/cyclic jumps, every Guide destination, broken/deleted target, external link without state advance, explicit Finish/restart, sequential Skip and terminal behavior. Independently declare expected journeys; do not duplicate resolver implementation in tests.
- Test snapshot identity/stale-response/authority handling at the smallest meaningful read boundary. Confirm no edit, publication or analytics request is made by Preview entry/navigation/exit.
- Run focused shared/client tests and required `bun run check`; inspect two-account desktop/narrow real browser behavior, keyboard focus, long instructions, source aspect ratios, loading/missing media, fresh peer snapshot review, offline/reconnect and permission loss. Scope accessibility checks to the visible Preview, with manual keyboard/scroll review.
- Pin synthetic database state before browser QA and compare afterward: exact current revision/generation, encoded/canonical state, History/Audit/operation receipt prefixes, media reference claims and original metadata/bytes. Preview reads/navigation must leave all unchanged. Declare any fixture edits separately before making them.
- Commit small logical chunks. Push only a verified coherent checkpoint and update owning docs with actual evidence, differences and remaining work.

## Reviewed implementation approach

The independent read-only audit agrees this is the smallest useful next slice and found no new consequential permission/privacy decision. Use `contentEdit=1` plus a dedicated private Preview query flag consumed by the mounted Demo editor. Reuse `navigate`/`useBrowserLocation`, preserving the existing navigation index; clear the Preview flag when content identity changes. The parent must retain its editing branch and provider during Preview transitions. Back/Forward change the view; direct entry/reload/Forward fetch a fresh authorized snapshot rather than resurrecting an old React snapshot. A generation mismatch invalidates the old editor runtime instead of mounting a newer snapshot over it.

Actual-path Previous, non-advancing explicit outbound links, and terminal-Next failure follow the existing resolver. Sequential Skip is explicitly viewer browsing; it does not validate authored routes or prove a reachable Finish. Keep a captured Preview stable through peer edits, explain that newer saved content is available, and require explicit reload/restart to test it. Remaining checks concern implementation/testing of these accepted rules, not user approval.
