# Demo Highlight overlays

Purpose: explain a screenshot target with a bounded outline or scrim without
creating a navigation action. This is the next small Demo authoring vertical
slice after CTA100; the complete application goal remains active.

## Governing contract and design

Read product/product-spec, authoring-spec and Demo authoring, distribution-spec,
architecture, themes/component atlas/screen inventory/design reference. Highlight
is explicitly a visual target with geometry, semantic color/intensity and optional
tooltip. Chapter/URL jumps already use Guide/CTA destinations. No trigger or
destination is invented for Highlight. Screen crop Open decisions remain open.

New actual Doop references, derived in separate frames from the existing CTA
stage/inspector: desktopJYkZjSPN4_, narrowxqws2o6d6_. Root streamed and reviewed both,
corrected the clipped desktop help and narrow display-font fallback. Fit: all
fields and44px footer actions fit. Spacing: grouped fields/help are distinct.
Hierarchy: Screen/Highlight/name/geometry readable. Contrast: purple/gold theme
tokens and explicit Not saved state. Alignment: repeated fields share edges.
Realism: Website redesign target and specific tooltip. Brand: original octopus.
These static populated references prove no runtime behavior. Reuse existing
Screen empty/loading/failure, stale/unknown review anatomy; inspect those actual
frames and add Highlight-specific variants before corresponding UI implementation.

## Data and source boundary

Canonical Highlight: id, type=highlight, title, tooltip, rect, style=outline|scrim,
intensity=low|medium|high, color=primary|highlight, enabled=true. Required title is
its accessible name (1–1000 Unicode characters, nonblank); optional plain tooltip
is0–4000 characters. Native title/tooltip use retained unformatted Y.Text and rect
uses a retained normalized four-field Y.Map. Permanent Screen owner/deleted flag
remain native metadata, omitted from canonical visible payload. Source geometry
is finite, positive-size and within bounds; decoding never repairs it. Tooltip
renders as text and is readable by keyboard focus as well as pointer, with safe
stage fitting; no HTML or script injection. Semantic theme tokens determine
color; three named emphasis values map to restrained border/scrim presentation.

Legacy Guide/CTA canonical ordering, absent defaults and native identities stay
exact. Hidden Highlights receive the same strict retained validation. All copying,
parent deletion/restore/replacement, readable history and current/historical/public
rendering preserve this visual payload. Navigation/readiness resolve only Guide
and CTA; Highlight contributes no Next/Finish edge. Highlight-only Screens remain
browsable. Existing Guide/CTA APIs explicitly reject Highlight IDs.

Implement the coherent mixed-overlay foundation first: native decoding and trusted
insertion helper, explicit copy/retained/navigation/history/player branches, raw
freeze and parent causal signatures before accepting the new union. No general
native write permission is opened merely by adding a type. Then add dedicated
Create/Delete/Save and retained inverses using existing serialized authoring/audit/
actor100 history patterns. A focused new migration owns receipts/sequences/fences;
do not apply it to the application database or reuse terminal acceptance cohorts.
Full purge integration remains source-only under the existing denied057 boundary.

## Server/client and UI

Project editors may author Highlights under existing Organization/Project/session
authority. Atomic authoring/history/audit/media-reference/receipt writes, current
generation/revision review, foreign-effect barriers and final lease/session checks
must match existing overlays. Actor UUID exact GET recovery never resends an
unknown write; retired rooms cannot merge/register history. Peer label edits and
native containers must survive own semantic Undo/Redo. Native label support, if
added, requires explicit visible-only guards, tombstone/container identity fences
and meaningful native Undo preflight before admission.

Reuse shared Button/Dialog/Field/Input/Select and existing rectangle stage keyboard/
pointer controls; no dependency or new general primitive needed. Loaded Screen
placement is local until named content/style/geometry review. Cancel restores
focus, confirmed creation selects/focuses its name. Selected Highlight offers only
effective fields. Numeric invalid/no-op proposals stay local; peer changes need
fresh review retaining proposals. Pending/unknown locks repeat/dismissal with Check;
offline/stale/media/permission failures keep truthful recovery/clearing behavior.
Desktop inspector and narrow sheet have fixed44px actions and internal scrolling.

## Verification and acceptance

Use focused RED tests for strict visible/hidden model, legacy byte compatibility,
independent copied containers, retained parent operations, actionable navigation,
raw/tombstone denial and parent causality. Implement/recheck one boundary at a
time; run bun run check before code checkpoints. Source tests are not SQL/browser
acceptance. Review any fresh disposable acceptance source and exact migrations
before one bounded root-only runtime; denied057/058 and terminal105–108 remain
excluded. Actual desktop/narrow keyboard/pointer, tooltip focus, invalid/error,
Save/Delete/Undo/Redo, peer/stale/unknown, media immutability and scoped accessibility
must have retained evidence. Record gaps and distinguish source, synthetic composed
rendering and actual persisted behavior. Use very small local focused commits.

Initial exclusions: Text notes, welcome/finish cards, new crop semantics, arbitrary
color/HTML, timed actions, AI, broad release/deployment claims. Continue subsequent
ordered build after this vertical slice; do not mark the application goal complete.


## Initial source checkpoint

The strict visible/hidden Highlight model, trusted bounded insertion helper, mixed-overlay copying, parent lifecycle preservation, navigation exclusion, publication readiness, readable history and passive themed renderer are implemented locally. Raw updates freeze every Highlight field, native container, scalar ownership and deleted text run; parent Screen causality includes equal-value visual round trips. The raw guard regression exposed a parent signature crash and now verifies the real admission boundary. Guide/CTA canonical bytes remain exact.

Replacement snapshots reconstruct literal Highlight labels/geometry without normalizing retained data. Saved-source duplication reviews count only visible Highlights and preserve original media dimensions; the regression first failed because the review omitted its Highlight count, then passed after the optional nonzero field was added. Existing server fixtures narrow to actual Guides before using Guide-only fields; no assertions or database checks were removed.

Root focused verification:89 tests/467 assertions across10 files, covering strict model, raw/native parent fences, mixed duplication, escaped readable rendering, playback/history, inbound replacement review and analytics exclusion. Portal compatibility review additionally reports122 tests/983 assertions and a successful typecheck. The required final workspace check is recorded after completion below. No Highlight authoring API, receipt migration, editor mutation or SQL/browser acceptance is claimed. Tooltip interaction, tiny target reachability and actual desktop/narrow renderer inspection are the next checks; separate fresh synthetic cohort109 preparation has begun. All terminal105–108 cohorts remain closed.

Required `bun run check` completed with exit0 after the final duplication-review change; existing bundle-size warnings remain. Logs: `/tmp/ossie-highlight-foundation-final-check-101.log` and `/tmp/ossie-highlight-foundation-root-final-101.log`. Local focused checkpoints: model `1bf6a28`, native/parent guards `215748d`, shared compatibility `22e5b5f`, saved reviews `8cc3d22`, passive renderer `ee45bf9`, editor/history `4c9b5f6`, parent reviews `888c88b`, explicit Guide boundaries `46da7fe`. The unrelated capture-destination test remains uncommitted. No push, migration or application completion is claimed.
