# Mixed screenshot Overlay publication, Embed and analytics acceptance

Status: bounded acceptance in progress; no new Overlay or analytics behavior.

## Distinct gap

Current server publication/analytics cohorts mainly use captured Guides. Pure
mixed Overlay tests and authored-card native CTA completion do not prove a
screenshot with Guide, CTA, Highlight and Text note through the public Embed.
The current render/player/ingestion paths support these types; no production
defect is known. Governing Demo editing/navigation and explicit Finish rules are
in product.md, product-spec.md, authoring-spec.md, demo-authoring-spec.md,
distribution-spec.md and architecture.md, with details in plans099–102/109.

## Smallest useful path

Create one screenshot Demo through actual capture/API/collaboration in a guarded
disposable local schema. Add the three newer Overlay kinds through real existing
semantic operations, preserving the captured Guide and original media. Save,
Publish an immutable copy, create an active Link and configured public Embed.
Mount the unchanged real public reader/Embed and analytics client in a named
synthetic browser at desktop and narrow widths, with actual local HTTP services,
no modeled persisted Draft or analytics response. Inspect the actual matching
Doop Embed/player states before browser acceptance. Reuse shared controls/styles;
no UI redesign, dependency, migration, new permission or privacy rule.

Verify all four types survive immutable publication and media authorization.
Read/focus passive Highlight/Text note without completion; explicit screenshot
CTA Finish must produce exactly one matching completed event for the accepted
visit. Derive expected started/progress/completed events from the distribution
contract, not current output. Verify repeated Finish does not duplicate completion,
private Draft/current History/Publication/media remain unchanged, and unauthorized
private access refuses. Preserve exact original hashes and retained references.

## Verification and cleanup

Prefer extending a suitable existing actual mounted fixture or add one narrowly
scoped opt-in server test. Keep default native-test skip explicit. Use the exact
approved127.0.0.1:5432/ossie_rebuild preflight, only independently named schema/
media/browser resources, credentials in memory/private files and no public
external navigation. Retire providers/servers/pools/browser and owned fixtures on
every path. Report reproduced product failures before focused fixes; root reviews
source, reruns meaningful acceptance and bun run check, verifies cleanup and makes
small local commits. This does not establish all journeys, installed capture,
full App shell/accessibility/themes/zoom/touch, concurrent authority races,
TLS/proxy or supported release. Pending Crop rules remain outside this path.
