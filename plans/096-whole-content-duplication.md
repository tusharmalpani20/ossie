# Slice096: whole Document and Demo duplication

Status: preparation. No whole-content duplicate action ships yet. This follows
slice095's verified source-link work and does not narrow the application goal.

## Purpose and contract

Project Admins, Owners and Members already create/edit content. Add Duplicate to
saved Document/Demo views using that same Project authority. Demo's explicit
contract is “Name a new Draft and copy references safely”; Document's library and
editor target also includes Duplicate. Governing sources: product.md,
product-spec.md permission/entity rules, authoring-spec.md Document library/editor,
demo-authoring-spec.md data/editing boundaries, distribution-spec.md immutable
Publications/Links, then architecture.md typed initial Draft/room persistence.

Routine implementation choices follow existing new-content and block/Screen copy
patterns: review the current saved Working Draft and an editable new title in the
same Project; copy its visible content, including empty Sections/Chapters, literal
accepted labels/bodies, formatting, source URLs, Crop, annotations and Guide
appearance. Allocate independent native containers and fresh authoring IDs. Remap
all copied Demo Screen/Chapter destinations, not only self-links. Missing targets
stay missing and require later authoring repair; do not silently convert to Next.
The original keeps all hidden units and retained history. New content starts at
generation/revision1 with its own initial History/Audit; old Publications, Links,
analytics, receipts, deleted units and actor Undo are not transplanted. This makes
no retention or publication-policy change and grants no new permission. Existing
missing/unreadable originals block confirmation with repair guidance, following
the reviewed block-copy pattern. No cross-Project copy or historical-source picker
is part of this increment. Preserve unresolved capture/Crop decisions.

## Implementation boundaries

- Shared foundation: validate full authoritative native source, clone visible
  values into a fresh Y.Doc without encoded-state/history transplant, retain rich
  XML formatting and immutable asset IDs, reserve collision-free IDs against
  active/hidden source identities, validate resulting canonical/encoded limits.
  Source bytes and nested objects must remain unchanged; malformed/oversize
  inputs fail atomically. Keep reusable native cloning in one implementation.
- Server/database: actor/UUID operation and exact read-only recovery, immutable
  reviewed source kind/generation/revision/digest/title, collaboration-room queue
  before SQL locks and fresh session/tenant/Project/source admission. Serialize
  loaded/cold source consistently. Verify every copied same-Project original.
  Atomically persist new Content/Draft, initial History/Audit, media claims,
  receipt and Project revision. Explicit duplicate creation provenance; integrate
  only its own receipt purge/scrub behavior with existing lifecycle boundaries.
- Client: explicit shared Dialog/Field/Input/Button review with saved source,
  counts, editable title and shared-original consequence. Preserve local input;
  stale source needs fresh review. Pending disables repeat/dismiss; unknown uses
  exact GET without resending. Success identifies the new private Draft with an
  explicit Open copy action. Unsaved editor proposals never become the source.
- States: populated/empty source, loading, invalid name, changed source, media
  unavailable, permission/offline, pending, definite rejection, unknown, success.
  Keyboard focus/return,44px targets,1280/390/320 widths and semantic themes.

## Design and verification

Root inspected actual populated Document library frames r7-vPdEbXe and
-uIw5vQCil in the preceding continuation. They establish entry context; the current
canvas has block/Screen and Shared Link duplication frames, not a matching whole
Document/Demo review family. Add separate adaptations with the existing brand and
control anatomy; inspect actual populated, empty, narrow and failure renders
before UI implementation. Preserve existing frames. Read themes/component atlas,
screen inventory/design reference and relevant canvas guidelines for that work.

Focused shared tests must independently prove all block kinds, rich formatting,
empty containers, annotations/IDs, complete Demo destination remapping, hidden
source preservation and malformed/collision/budget rejection. Server checks cover
permission, stale source, room serialization, exact recovery/concurrency, asset
verification and transactional rollback. Client and actual desktop/narrow tests
cover review, unknown/stale/error focus, independent copy editing and original
conservation. Run bun run check for code changes. Any PostgreSQL/browser acceptance
gets a new exact bounded scope, never earlier denied resources or incidental
057/058 acceptance. Preserve original evidence and close only owned resources.
Small local commits; do not retry the rejected GitHub push.
