# Capture into a Document's exact editor position

Purpose: implement the required Capture choice at every Document Add gap, including
an empty Section. Existing capture insertion supports exact Section/neighbors and
saved generation/revision, but the editor currently cannot hand that position to
the extension. Preserve existing insertion/Undo/history and immutable originals.

Read authoring-spec's Add contract, product permissions, distribution preservation,
extension-spec and architecture broker/capture boundaries. Inspect current shared
atlas/themes and editor desktop/narrow plus existing capture destination ready,
loading, empty and failure Doop frames. Existing frames dictate shared controls;
a handoff is preparation, not permission to record or an insertion receipt.

Design direction: portal exposes a bounded inert hint only after explicit Capture
selection in the current saved editor. The user's explicit extension invocation
may read that hint from the exact connected instance's active main frame using
existing activeTab/scripting permissions. Page data is untrusted. Strictly validate
origin, selected Project, original Content, saved generation/revision and exact
neighbors; obtain fresh extension-authorized destination review. Never transfer
cookies, credentials, arbitrary URLs, page scripts or source prose. Keep existing
own-extension sender restriction and explicit Start; no external messaging listener,
automatic scope switching, new manifest permission, SQL mutation or migration.

The transfer must remain usable while moving from the editor to the recording tab.
Review the minimal temporary broker lifetime before implementing that state; do
not ship a popup-only proposal lost on close. Scope/capture changes retire transfer;
restart must not resume recording. Stale/denied/unavailable reads clear checked
state, offer explicit review and never silently select a different gap.

Implement small focused changes: shared hint grammar, broker read/lifetime, portal
exact-gap preparation and extension checked review. Use existing shared primitives.
Tests first for cross-origin/project/content mismatches, malformed/extra data,
stale fences, late scope/navigation/capture changes and no Start side effect.
Then mounted portal/extension tests at desktop/390/320, with actual HTTP/database
review and exact data/media conservation. Native installed activeTab is an existing
unavailable verification path: do not retry it or claim adapters prove native grants.
Run bun run check after final source, clean only owned fixtures, inspect actual
output against Doop and record limits. Small local commits; no remote push/assets.
Demo Crop integration and broader device/accessibility/release remain required.
