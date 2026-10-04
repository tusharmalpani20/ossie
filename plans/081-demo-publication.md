# Immutable Demo Publication — slice081

Status: source and design review in progress. No Demo Publish route, immutable Demo copy or public playback is claimed. The full goal retains remaining Overlay authoring, crop, existing-Draft capture, content lifecycle, Demo Links/Embed/analytics, Link management and verified self-host deployment.

## Purpose and source boundary

An Organization Admin or Project Owner explicitly publishes an exact reviewed saved Demo. Project Members may review and privately read published copies but cannot publish. Review identifies title, first Screen of the first Chapter, broken destinations, reachable Finish, accessibility labels and verified same-Project originals. Each blocker names its exact Chapter/Screen/Guide and repair field. Empty Chapters remain in the Draft; only invalid start or referenced empty destinations block navigation. Reuse the existing shared navigation resolver rather than inventing a second player model.

Read product/product-spec, authoring/Demo authoring, distribution/distribution-flows, architecture and accepted decisions15–16/19–27; inspect the existing Document Publication transaction, routes, receipt parsers, strict native Demo projection and private playback. Actual ready Doop desktop/narrow frames jHZwFWcjK8/IqUDOGRJ45 were inspected. They incorrectly say Appearance recorded; correct that wording before UI implementation because current Organization publication appearance remains mutable. Remaining blocker, pending, confirmed, media-failure and unknown pairs require actual inspection.

## Persistence and security

Add forward migration053 for immutable Demo publications and actor-scoped exact UUID operations, following Document Publication boundaries without changing migration049. Store exact visible canonical content, retained source History identity/generation/revision/digest, publisher/time, counts and atomic Audit identity. Protect every distinct visible original with a Publication claim. Never store theme/font snapshots. Hidden retained units stay in Draft/history and are excluded from the visible copy. No Draft, Undo, native state or History mutation occurs on Publish.

Authorize current portal session and Organization/Project access before disclosure or recovery. Acquire Organization/Project/Content locks in the existing order, serialize actor UUIDs, reject stale generation/revision/digest, verify exact retained source History and every original's claim/SHA/decode/dimensions, then recheck session/abort before commit/delivery. Publication, meaningful Audit, claims and operation receipt commit atomically. Same UUID/proposal reconciles one existing copy; different proposal conflicts. GET exact recovery remains available to the originating actor with current Project read permission after management-role loss or Draft Restore. Removed access clears private state. Project purge must scrub operation metadata and remove Demo copies before retained History/media; lifecycle counts include the new records.

The existing generic publication endpoint paths currently dispatch only Documents. Add kind-aware authorized dispatch so existing Document behavior stays intact and Demo routes use the same bounded origin/body/admission rules. Do not add a competing route that silently consumes Document paths. New Demo Links later share the Project's permanent public-slug reservation namespace with Documents; this slice creates no public URL or public analytics.

## Client and UI

Reuse shared Button/Dialog/Sheet and the existing reviewed Publish controller responsibilities: fresh saved review, explicit confirmation, frozen pending proposal, exact GET-only Check for unknown outcomes, no automatic resend or phantom success. Success names publish time and immutable copy; Link creation remains separate. Keep the editor selection and browser-memory Undo session while opening/dismissing review. Verified private immutable playback reuses the existing player, protected media and current publication appearance, separating recorded source from the current Draft. No enabled Demo Export path.

At desktop/narrow sizes, blockers link to exact editor targets, pending/unknown remains reachable and navigation guards preserve candidates. Authority-only loss retains authorized editing; complete access loss removes private title/screens/context. Verify keyboard/focus, status announcements and no horizontal overflow against corrected Doop states.

## Crop dependency and full-goal fidelity

Slice070 retains optional crop literally but crop cannot yet be authored and the shared stage currently renders uncropped. The pending excluded-Guide decision is still unresolved. Do not reinterpret, strip or silently publish a cropped copy as if it were correctly playable. Keep cropped readiness/player integration explicitly unfinished until the decision and shared renderer are settled. Uncropped validation/persistence preparation may proceed independently; this is not acceptance of the complete Demo path or a reduction of the full goal.

## Verification and small checkpoints

First demonstrate the missing real HTTP Demo review/Publish path with disposable synthetic fixtures, independently pinning source History/native bytes/originals. Add shared readiness/strict proposal and receipt tests for exact counts, locations, navigation and no source mutation. Check corrupt, foreign and hidden media; stale review; duplicate/conflicting UUID; concurrent authority/session/abort; transaction rollback; exact recovery after role loss/Restore; purge/accounting. Run existing Document Publication regressions after kind dispatch changes and `bun run check` for code checkpoints.

Commit plan, shared validation/contracts, persistence/HTTP, client recovery, reviewed UI/private playback and acceptance evidence separately. Actual browser desktop/narrow tests must cover repair, stale peers, definite failure, unknown committed recovery, role/access loss and immutable source/media protection. Clean owned services/schemas/media/auth/browsers. No production migration, deployed UI or GitHub push is claimed; the prior push approval rejection is not retried.

Preparation evidence: plan committed0f84255. Actual createApi HTTP review of an authorized saved empty Demo expected200 but returned404 (`/tmp/ossie-demo-publication-http-red-081.log`); the disposable suite completed teardown. Shared content/navigation readiness and strict immutable proposal/recovery metadata are now under root review; no server or UI acceptance is claimed.

Doop review inspected all12 publish-state screenshots independently. Ready jHZwFWcjK8/IqUDOGRJ45 now says Current publication appearance and explains that Links use the Organization's current theme/fonts. Confirmed JSuAFsBcgd/rFQ9h4-zT9 removes a saved-theme implication. Other eight blocker/pending/media-failure/unknown frames were unchanged. Root personally inspected corrected ready, exact blocker and unknown narrow frames; footer actions fit. No unresolved human feedback was encountered. Static frames still do not prove runtime recovery, authority or immutability.
