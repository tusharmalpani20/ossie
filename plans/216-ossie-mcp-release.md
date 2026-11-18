# Complete Ossie MCP release — implementation plan

Status: implemented in the main worktree. See the [implementation ledger](216-ossie-mcp-completion.md) for local verification and external client acceptance.
Created: 2026-11-17.
Updated: 2026-11-18, following explicit approval of Agent Connections,
multiple named connections, tool selection, existing-role limits and optional
personal access tokens.
Working location: the existing main worktree, as explicitly requested.
Release boundary: all 18 tools and connection infrastructure ship together.
Internal steps below are implementation checkpoints, not separate public releases.

## 1. Authority, reading order, and working rules

The user approved one generic Ossie MCP integration, the complete tool catalogue,
an internal workspace package, existing-account browser sign-in, and development
in the current worktree. Exports, history and existing images are required release
scope, not optional follow-ups. This plan does not authorize deployment, external
publication, unrelated cleanup, or changing product permissions.
The same release also includes the account-menu Agent Connections page,
multiple independently configured named connections, advanced per-tool selection
and optional user-owned MCP personal access tokens. OAuth is the primary path;
manual token use is optional for users, not deferred implementation.
The detailed UI/access contract is [Agent Connections](216-agent-connections-spec.md).

The narrow new scope is external assistant access to explicitly authorized Ossie
data/actions. Earlier documentation excluding AI/agent features still excludes
in-app generation, model hosting, voice, automatic analysis and AI subscriptions.
Implementation must record this narrow exception in the product documentation;
it must not reinterpret it as permission to add other AI functionality.

Read before implementation:

- [Product direction](../docs/product.md) and [product permissions](../docs/product-spec.md).
- [Authoring](../docs/authoring-spec.md), especially native Markdown bodies,
  collaboration, history, media ownership and publication invariants.
- [Distribution](../docs/distribution-spec.md), [distribution flows](../docs/distribution-flows.md)
  and [architecture](../docs/architecture.md).
- [Implemented behavior](../docs/implementation-status.md), distinguishing local
  verification from deployed or supported-release claims.
- [Extension contract](../docs/extension-spec.md), for existing-account approval
  patterns only; its custom credential protocol is not generic OAuth.
- [Testing](../docs/testing.md), including the dedicated database requirement.
- For consent/settings UI: [themes](../docs/themes.md),
  [component atlas](../docs/component-atlas.md),
  [screen inventory](../docs/screen-inventory.md) and
  [design references](../docs/design-reference.md).

Other agents may change extension, UI and test files. Preserve their work.
Recheck live agent/chat status and Git status at the start; this is a coordination
rule, not a claim that another agent is currently running. The 2026-11-18
preflight found only these four owned planning changes and other visible Ossie
chats idle. Continue in this main worktree; do not create another worktree.
Record each step's owned paths before editing; coordinate overlapping files.
Never stash/reset other work, stage the whole repository, renumber another
agent's migration, stop another server, or change the development database target.
Allocate migrations from the then-current tree; do not assume the next number.
An earlier planning snapshot included an uncommitted migration numbered 076;
that is historical, not the current allocation or working-tree state.

Keep the user's existing development processes running; never stop or repurpose
them for tests. Use isolated test ports, profiles and databases. Server watch-mode
reloads from scoped backend changes are distinct from deliberately killing a server.
Reuse existing packages/ui controls and current shared branding/theme mappings.
Do not create page-local replacement primitives. If a missing control is necessary,
check the required registries and implement it in packages/ui per AGENTS.md.
Verify actual UI in Iris, Guava, Moonstone, Fern, Mulberry and Lagoon at desktop
and narrow widths and relevant zoom, keyboard and failure states. Per the
user's implementation follow-up, use the existing Ossie pages as the visual reference.

User acceptance constraint, 2026-11-18: complete all available real-client checks;
if a client requires interactive login while the user is unavailable, finish all
independent work and record that client's exact blocked/unverified checks. Do not
claim client compatibility passed without evidence. Commit only owned changes in
small coherent checkpoints. No overnight completion time is a release guarantee.

Use small focused commits, meaningful tests and existing dependencies/patterns.
Keep source files below approximately 1,000 lines by responsibility. Add
dependencies only in a step that uses them. Do not install anything for this plan.

## 2. Deliverable and exclusions

### Required in the single release

- One standards-based remote MCP server in each Ossie deployment.
- Internal package named @ossie/mcp under packages/mcp.
- Streamable HTTP over HTTPS through one MCP implementation; connection-specific
  endpoints beneath /mcp/connections/:connectionId isolate named authorizations.
- The existing Bun process hosts MCP, OAuth routes and portal integration.
- Existing Ossie accounts/browser login back independent delegated MCP grants.
- Consent, scoped access, token lifecycle, connection listing and revocation.
- Account menu -> Agent Connections: create/name/configure multiple independent
  connections, choose an agent, set Project/source/tool permissions, connect,
  reconnect and revoke. Renaming/revoking one never changes another.
- OAuth plus optional scoped personal access tokens, including one-time reveal,
  expiry, replacement/revocation and same-role enforcement.
- Portal Sign out everywhere, covering this user's portal/extension sessions,
  MCP credentials and pending authorizations while retaining named settings.
- Setup cards for Claude, Codex, Cursor, Antigravity, VS Code/Copilot and Other.
- All 18 tools in section 5, including useful populated Draft creation.
- Work with no portal editor open; coexist with active human collaborators.
- Durable exact operation recovery for writes and export requests.
- Private, usable export delivery and bounded existing-image retrieval.
- Installation/setup documentation and actual multi-client acceptance.
- Startup, maintenance, migration and shutdown integration.

### Explicitly outside this release

- Separate server processes/deployments per assistant, Organization or tool.
  Multiple named profiles and their nonsecret endpoint URLs are in scope.
- Mandatory external identity providers, WorkOS, or an Ossie cloud relay.
- A public npm package, public directory submission or SaaS deployment as a
  prerequisite. The workspace package is not automatically an npm distribution.
- A new desktop agent, bundled local proxy, maintained stdio installation path,
  or automatic tunnel. The required connection is remote HTTP; private-network
  limitations must be documented rather than hidden. A future local transport
  can reuse the package without changing this release's remote contract.
- Arbitrary execute_operation, SQL, filesystem, HTTP-proxy or raw Yjs tools.
- Separate operation-search tools; use normal MCP tool discovery.
- Browser recording, screenshot acquisition, media upload or capture control.
- Complete editor parity: structural reorder/delete, media replacement, Crop,
  annotation/redaction creation, overlay creation or appearance editing.
- Content deletion/restore, Project/Organization administration, membership,
  account management or permission escalation through MCP.
- Temporary account disable/re-enable functionality, including related lifecycle
  hooks, UI, schema and acceptance requirements.
- A separate content-duplication tool; it was discussed as a possibility but is
  not one of the agreed 18 tools.
- Link repointing, private/password audiences, unpublish, Demo video export,
  DOCX, analytics CSV or expanded analytics collection.
- Direct export of a retained History point. Export sources are saved Drafts
  and Publications, matching the existing export contract; history remains
  readable through T04/T17 and its authorized images through T18.
- Vector databases, embeddings, generated summaries or model API keys.
- An embedded MCP App, arbitrary prompts/skills catalogue, service accounts,
  OAuth client-credentials grants, machine identities or enterprise federation.
  A personal token may support unattended calls as its owning user; this does
  not create a service-account or shared-admin authorization mode.
- A new Organization-admin client-approval dashboard, cross-user connection
  administration or role hierarchy. Existing role restrictions remain mandatory.

Do not move a required tool to a future release because its implementation is
hard. Record the blocker and finish its prerequisite within this release.
If a required client/account or product decision is unavailable, record the
unverified dependency; do not silently reduce the advertised release scope.

## 3. Pending decisions and agreed policy records

### 3.1 Final policy approval

Accepted 2026-11-18: no product policy choices remain pending for this release.

- Generated export files expire after 24 hours. Use a configurable server-wide
  storage limit; no fixed 1 GB reservation per user. Expiry deletes the generated
  download only, without deleting source content or copies already downloaded.
- Detailed action recovery receipts expire after 30 days from terminal state.
  Keep only a minimal used-request identifier after expiry until account deletion,
  without private request/result content. Old requests return expired/gone and
  cannot be repeated as new actions merely because detailed receipts were purged.
- Reconnection/replacement preserves named settings. Activate the replacement
  and invalidate its explicit predecessor atomically, without an overlap period;
  failure before successful issuance leaves an otherwise valid predecessor intact.
  Only the linked replacement may recover earlier results, within original
  retention limits and the intersection of original approval, new approval and
  current permissions. Unrelated credentials inherit nothing; a fully revoked
  connection requires a new connection and revoked credentials never reactivate.

The user subsequently authorized implementation on 2026-11-18.

### 3.2 Implementation work still pending

The team still needs to prove the SDK/OAuth provider integration; freeze helper,
metadata, credential-storage and concurrent-refresh contracts (D02/D03/D05);
then build the backend, all 18 tools, Agent Connections UI and acceptance tests.
These engineering tasks are assigned in section 7's 41-step checklist, including
the user-requested portal Sign out everywhere action. They do
not reopen agreed product choices. Progress and remaining work are recorded in the implementation ledger.

### 3.3 Decision records and accepted constraints

The package, all 18 tools, same-worktree workflow and one-release boundary are
accepted. Agent Connections, multiple names/credentials, explicit tool selection,
existing-role ceilings, OAuth and optional personal tokens are now also accepted.
User-approved scope is fixed. On 2026-11-17 the user accepted the policy choices
recorded below, including All projects with current/future accessible Projects,
all current tools enabled initially, live backend role enforcement and no extra
Ossie action confirmations. The final three policy recommendations were explicitly
approved on 2026-11-18. Record rationale,
date and affected tests before implementing each dependent behavior.
Implementation is authorized in the existing main worktree.

| ID | Current decision and remaining details | Implementation boundary |
| --- | --- | --- |
| D01 | Accepted: one Organization per connection. Default All projects explicitly covers current and future Projects the user can access in that Organization. Optional Selected projects limits access to named IDs. Store/consent to the selection mode; do not turn All into a snapshot of today's IDs. | Connection/grant schema and authorized data tools |
| D02 | Accepted: all current 18 tools and source/capability selections start enabled; users may deselect them before approval. Current roles always restrict execution; role-blocked tools may remain selected for later permitted use. Initial consent clearly includes Draft/history, previews, export-original bytes, existing-media reuse and public sharing. No extra per-action consent is required. Freeze helper dependencies in 216-04 and explain them in the picker. Future tool IDs remain unapproved. | Picker, consent, registry and source/media/history/export checks |
| D03 | Accepted proposed MCP OAuth timings: access 15 minutes; refresh authorization expires after 30 days without renewal or 90 days from authorization, whichever comes first; one-use code 5 minutes. Automatic refresh rotates tokens; detected reuse invalidates the family. These are Ossie defaults, not prescribed OAuth durations, and do not change portal/extension sign-in. Reconnect activates the replacement and retires its explicit predecessor atomically. Provider/storage and concurrent-refresh implementation contracts are frozen after the provider proof. | OAuth issuance/expiry and provider configuration |
| D04 | Accepted: ordinary portal logout leaves MCP active; password change/recovery invalidates MCP credentials and requires fresh sign-in, preserving named settings. Portal Sign out everywhere revokes all this user's portal/extension sessions, MCP OAuth/PAT credentials and pending authorizations; include the initiating portal session. Backend current roles/membership stop/resume still-selected access without extra approval. Explicit restrictions/revokes still apply. Account deletion ends old-account access permanently; a new account gets no inherited credentials. Replacement preserves named settings; a fully revoked connection requires a new connection. Revoked credentials never revive. | Credential lifecycle, current authority, portal global sign-out and race tests |
| D05 | Accepted: any compatible agent may connect through the same authentication/consent flow; no brand allowlist or new Organization client-approval system. Validate metadata/redirects and use standard CIMD/preregistration plus necessary older-client registration compatibility. Exact provider trust/fetch rules remain an implementation contract to freeze. Labels/clientInfo do not prove application/device identity. | OAuth admission and truthful compatibility claims |
| D06 | Accepted: no additional Ossie browser confirmation or human approval proof for publish/create-link/revoke-link. The user's initial explicit tool/source/Project authorization is sufficient within current roles. Clients may show their own prompts; the server does not depend on them. Retain exact-source validation, revision guards and atomic recovery. | Final mutation schemas and client workflows |
| D07 | Accepted 2026-11-18: detailed MCP action recovery records last 30 days from terminal completion/failure, without extending on read/retry. This includes MCP tool and connection-management receipts, never raw secrets. Exports expire after 24 hours under a configurable server-wide storage budget, without per-user reservation. Retain only minimal used-request identifiers after receipt expiry until account deletion. Explicit linked replacements may recover unexpired earlier results within original/new approval and current permissions; unrelated credentials cannot. Existing current-permission checks deny private results after access loss; freeze safe unavailable/gone DTOs in the contract. Bind artifacts/receipts to connection and OAuth grant/family OR PAT credential/replacement lineage; same connection alone grants no old-result access. | Artifact schema, operation ledger, cleanup |
| D08 | Accepted 2026-11-18: manual-token expiry choices 7/30/90 days, default 30, at most five active tokens per connection, no permanent tokens. Password change/recovery and Sign out everywhere invalidate PATs/pending issuance. Replacement activation/predecessor invalidation are atomic with no overlap. Only explicit linked replacement lineage permits unexpired prior-result recovery under original/new approval and current permissions; lost issuance never exposes a second secret. PATs do not refresh or perform OAuth scope step-up; lost issuance cannot recover the secret from receipts. | 216-09a, 216-10b and lifecycle acceptance |
| D09 | Accepted 2026-11-18: connection owners can approve the reviewed policy for selected active OAuth sign-ins and personal tokens in Edit permissions without replacing credentials. Saving with no selected credentials preserves their approval ceilings. Removals take effect immediately for all. Revoked and expired credentials remain unavailable. | Agent Connections and per-credential policy enforcement |

These are bounded decision records, not permission to redesign ordinary Ossie
roles. Token scopes restrict existing authority and cannot create new roles.
If a decision is unresolved, leave that row Open, list its exact dependent steps,
and ask the user about that policy; do not block unaffected implementation.
Record resource/capacity limits separately as tested engineering defaults.

For mixed roles, Project A may permit publishing while Member-only Project B
denies it. If the user later becomes Owner of B, an already-selected publishing
tool becomes usable there without fresh consent. Membership restoration likewise
resumes still-approved, currently valid access. This does not undo an explicit
tool/Project restriction, credential expiry, password invalidation or revoke.

All projects is an approved dynamic Organization boundary, not a wildcard for
every deployment tenant. Intersect its current accessible Projects with current
connection policy and each credential's approved selection mode. Changing All
to Selected ratchets old remaining approval to that selected set; later returning
the configuration to All restores dynamic scope only for explicitly approved credentials.

All D01–D08 product decisions are accepted. Numeric storage/queue limits, provider
selection and wire/schema contracts remain tested engineering work within the
approved policies, not new user policy approvals.

## 4. Architecture and existing seams

### Ownership and import direction

~~~text
packages/mcp/
  contracts/       strict tool input/output schemas and source descriptors
  tools/           18 tool registrations and adapters
  resources/       private export-resource protocol, if needed for delivery
  server.ts        SDK server construction using injected application services
  errors.ts        bounded domain-error mapping
  README.md        package boundaries and tool development rules

apps/portal/server/mcp/
  transport       web-standard HTTP handler and protocol integration
  principal       verified delegated authority and final-currentness guards
  services        adapters to actual Ossie domain commands/read services
  operations      transactional MCP receipt dispatch and recovery
  artifacts       bounded private export storage/delivery
  connections     account-owned names, policy versions and credential lineage
  personal-tokens independent MCP-only token issuance/verification/revocation

apps/portal/server/oauth/
  provider integration, metadata, client admission, consent and token lifecycle

apps/portal/src/
  Agent Connections setup/list/detail, tool picker, OAuth consent and one-time
  personal-token reveal routes, using packages/ui
~~~

Paths are ownership targets, not a requirement to create every directory before
it has a responsibility. Follow existing server file patterns where preferable.
Do not move all backend code into a speculative server package. Extract only the
shared services actually needed by MCP. Inject a typed service interface into
@ossie/mcp; it must not import apps/portal, instantiate SQL, render privileged
media, or invent authorization independently. Browser bundles must not import
the server SDK or OAuth server implementation.

The MCP SDK is the protocol/resource-server boundary. It does not supply a
production token-issuing authorization server. Select a maintained OAuth server
implementation compatible with existing Ossie login and Bun; the old SDK legacy
authorization examples are not sufficient reason to build on frozen helpers.
Do not replace local account authentication to accommodate a dependency.
Treat AgentConnection, OAuthGrant and Credential as distinct responsibilities.
OAuth access/refresh families and personal tokens resolve to the same verified
application principal, but retain their own protocol and issuance ceilings.
The [connection specification](216-agent-connections-spec.md) defines their
relationships, exact resource binding and independent lifecycle.

### Existing code to reuse or adapt

| Capability | Existing foundation | Required adaptation |
| --- | --- | --- |
| Server entry/routing | [index.ts](../apps/portal/server/index.ts), [api.ts](../apps/portal/server/api.ts) | Route /mcp and OAuth before SPA fallback; lifecycle and dependency integration. |
| Current credentials | [portal-session.ts](../apps/portal/server/portal-session.ts), [core.ts](../apps/portal/server/core.ts), [extension-auth.ts](../apps/portal/server/extension-auth.ts) | Explicit delegated principal; preserve cookie/origin/session-kind boundaries. |
| Search | [scoped-search.ts](../apps/portal/server/scoped-search.ts) | Current visible saved-Draft text only; add exact Publication search and useful bounded excerpts. |
| Read/create Draft | [contents.ts](../apps/portal/server/contents.ts), [content-store.ts](../apps/portal/server/content-store.ts), [draft.ts](../packages/shared/src/draft.ts) | Existing create is empty-only; support typed initial content with atomic bootstrap. |
| Live edits | [collaboration.ts](../apps/portal/server/collaboration.ts), [collaboration-store.ts](../apps/portal/server/collaboration-store.ts), shared native editing helpers | Cold-room operation, grant-aware final checks, new durable prose-edit commands. |
| Publication | [document-publications.ts](../apps/portal/server/document-publications.ts), [demo-publications.ts](../apps/portal/server/demo-publications.ts) | Shared authorized service entry points and bounded DTOs; preserve exact source review. |
| Links | [document-links.ts](../apps/portal/server/document-links.ts), [demo-links.ts](../apps/portal/server/demo-links.ts), [project-shared-link-routes.ts](../apps/portal/server/project-shared-link-routes.ts) | Reuse exact create/revoke receipts and Link revision checks under MCP authority. |
| Analytics | [project-analytics.ts](../apps/portal/server/project-analytics.ts) and Document/Demo/Link report services | Exact existing metrics and independent filters; do not reuse public ingestion routes. |
| History | [document-history.ts](../apps/portal/server/document-history.ts) | Handles both kinds; separate read services from HTTP and bound snapshot responses. |
| Export | [document-export-source.ts](../apps/portal/server/document-export-source.ts), [document-export-routes.ts](../apps/portal/server/document-export-routes.ts) | Existing output is binary, not a durable job/artifact; add usable private delivery. |
| Media | [project-media.ts](../apps/portal/server/project-media.ts), publication media readers and existing renderers | Exact selected-source claims, bounded image results, no Library-wide bypass. |
| Credential lifecycle | [account-password.ts](../apps/portal/server/account-password.ts), [password-recovery.ts](../apps/portal/server/password-recovery.ts) | Apply D04 without changing extension/portal semantics accidentally. |

### Non-negotiable domain invariants

- Every call intersects the grant with the user's current Organization/Project
  permissions. IDs, references, resource URIs and client claims are untrusted.
- Also intersect the current connection's explicit tool/source/Project policy
  with the latest explicitly approved ceiling of the presented credential/grant.
  A name, preset, refresh, new release or role promotion cannot silently add
  unapproved authority. Approval covers selected actions subject to current roles,
  not an issuance-time role snapshot. Approved All projects dynamically includes
  current/future accessible Projects only in its bound Organization.
  Check both tools/list visibility and direct invocation.
- Explicit policy restrictions also ratchet down existing authorizations'
  remaining approved rights. Keep the issuance snapshot for audit, but record
  removed rights or equivalent version revocation so remove -> re-add cannot
  resurrect them in old OAuth/PAT credentials. Ordinary role/membership loss and
  restoration change effective access without ratcheting approved selections.
- Never mutate one global SDK tool registry based on the last authenticated
  connection. Catalog caches must be scoped to the verified policy/authority.
- A bearer credential is checked per request and again after relevant lock waits.
  Grant revocation and membership loss must not be bypassed by cached authority.
- Define private delivery at authorized enqueue boundaries: perform the final
  check while the relevant grant/tenant send gate is held, before queuing a
  bounded response or stream chunk. Revocation that has committed prevents new
  chunks/results being queued; already queued/delivered bytes cannot be recalled.
  Bound gate duration and never hold a database transaction across an unbounded
  slow download. Verify the actual transport's enqueue behavior, not just DTO creation.
- Existing portal-origin protection and extension credential isolation remain.
  Never cast OAuth AuthInfo to a fake portal Session or remove portal-kind checks.
- Yjs encoded state remains authoritative. Commit native state, projection,
  metadata, history, media references and Audit atomically before live apply.
- Live and headless edits use the same owner lease and per-room serialization;
  retain the established room-before-SQL and credential/tenant lock order.
- Immutable Publications and existing Links are unchanged by Draft writes.
- Existing role rules remain: Members may edit/read authorized analytics;
  publication and Link management require Owner/Admin.
- Connection/token management is account-owned; Organization Admin status is
  not cross-user credential-management authority. Public Links do not grant
  private MCP access. Preserve the role matrix in the connection specification.
- Private reads, previews, exports and MCP calls do not create public view events.
- No automatic public Link is created for a citation, image or export download.
- Labels and source descriptors identify Draft versus Publication versus history.
  Never substitute latest Draft text for a requested immutable source.

## 5. Complete tool contracts

Tool names below are the fixed release catalogue. All 18 must have real handlers,
strict schemas, descriptions, output validation, correct annotations and tests.
Tool availability may reflect granted capabilities. No unimplemented stub is
advertised, and a fully authorized release fixture must discover all 18.
Permission presets expand to reviewed explicit tool IDs. Display the effective
tools and restrictions on each connection; newly introduced tool IDs default
to unapproved. See the dependency matrix in the connection specification.

Proposed scope names below are contract labels to ratify in D02, not existing
database fields: connection:read, content:read, draft:read, history:read,
images:read, analytics:read, links:read, draft:write, publication:write,
links:write, exports:read and media:reuse. Each tool's additional source requirements still
apply. Do not infer scope from the browser's active Organization.

### Shared input and output conventions

- Use strict discriminated inputs, reject unknown fields, and reuse domain
  limits. All mutation inputs include a caller-stable operation_id UUID.
- A SourceRef identifies one content_id and exactly one of: saved Draft with
  generation/revision/digest, explicit publication_id, or explicit history_id.
  Historical reads additionally require history scope; public-link possession
  never supplies private grant authority.
- A source ID returned by search is a bounded locator for fetch, not an access
  credential. Parse it strictly and authorize its stored source on every use.
- Return user-openable absolute citation/preview URLs from the configured
  canonical origin, exact source metadata, node IDs, and useful next actions.
  A private citation may require normal portal login.
  Implement exact-source private URL resolution in 216-13a; an editor URL or
  API JSON response alone is not an immutable Publication/history preview.
- Lists use bounded deterministic pagination. Cursors bind scope/source/filters
  and are validated; foreign/stale cursors cannot expand access.
- Content fetch can return an outline/selected section or Screen. Never silently
  truncate important prose: return explicit continuation or a smaller locator.
- Use structuredContent plus readable text compatibility output. Keep source
  text as data; do not promote guide prose to server instructions.
- Mark genuine reads read-only. Mark create/edit/share/revoke/export operations
  according to side effects and idempotency; annotations do not grant permission.
- Errors distinguish invalid input, unavailable/denied, stale source, insufficient
  scope, busy, dependency failure, expired artifact and unknown outcome.
  Keep private titles, internals, filesystem paths and credentials out of errors.
- Freeze numeric request/response, page, image and queue limits during 216-04.
  Enforce before expensive work and test the boundary, including encoded bytes.
- Snapshot metadata and snapshot comparison are distinct: a selected valid
  immutable point can be read independently; a claimed Before/After comparison
  must validate its exact predecessor rather than silently skip corrupt history.

### T01 — get_connection_info

Input: no target arguments. Output: signed-in display identity, deployment
origin, selected Organization, granted capabilities/Project selection summary,
connection ID/name/policy version, credential method, permitted tool IDs with
safe descriptions/restrictions, and supported release/protocol information.
Requires connection access; other connections' names/settings are not returned.
Exclude email unless the accepted consent identity contract requires it.
Never return token material, SQL IDs used as credentials, secrets or environment.
Prove identity/scope changes cannot return another grant's cached result.

### T02 — list_projects

Input: bounded cursor and optional name query. Output: accessible selected
Projects with ID/name and an accurate effective role/capability summary.
Use the grant's Organization, not an arbitrary caller-supplied tenant.
Apply the approved All/Selected mode plus fresh membership before filtering,
counts and paging; All includes future accessible Projects in its Organization.
Prove forbidden Project names and counts cannot leak.

### T03 — search

Input: required query plus optional allowed Project, kind, source and paging
filters. Keep query the only required argument; verify exact research-mode
schema requirements separately instead of claiming automatic compatibility.
Output: source ID, title, kind, Project, bounded matching excerpt, source label,
version/date and canonical URL. Search only visible authorized selected text.
Publication queries inspect the exact immutable canonical snapshot, not current
Draft metadata. Exclude hidden/deleted units, raw state, Library-only metadata,
history and source URLs from general search. Draft filters require draft:read.
Do not silently widen a Project query or fallback from Publication to Draft.

### T04 — fetch

Input: search source ID or explicit SourceRef; optional section/Screen locator
and continuation. Output: readable Markdown/structured outline, stable node IDs,
source fence and citation URL. Document output preserves Section/block order and
Step numbering; Demo output preserves Chapters, Screens and textual navigation.
History sources additionally require history:read; images are retrieved through
T18, not bulk-loaded here. No live WebSocket is needed for a saved read.
For authorized editable Draft nodes, return server-computed edit_guard DTOs:
generation/revision, Draft digest, target kind/ID, optional overlay ID, target
digest and supported patch fields. Clients must not derive native guards from
Markdown. Publication/history results do not receive mutable edit guards.
Where media:reuse and the selected source permit it, return reusable media
locators shaped as {source: SourceRef, node_id}; do not expose raw Library lookup.
Prove a changed Draft returns an explicit updated fence/stale result rather than
claiming text belongs to the older requested revision.

### T05 — list_publications

Input: content_id and pagination. Output: exact Publication IDs, publication
time, source metadata, permitted publisher display name and private preview URL.
Use a slim authorized listing service; do not perform full media readiness
review merely to list versions. An empty list is different from an unavailable
target. Listing never publishes, creates a Link or reports a Draft as published.

### T06 — list_links

Input: allowed Project/content/Publication filter, status and pagination.
Output: internal name, public URL, Link ID/revision, status, expiry and exact
Publication target. Requires links:read and current product read authority.
Return only existing Links; do not create one to satisfy a read request.
Do not expose public URLs to connections whose accepted grant excludes them.

### T07 — get_analytics

Input: one Project/content/Link target, existing UTC date filters and bounded
report/page selection. Output: existing view/start/completion/progress metrics,
numerator/denominator, filter context, UTC boundaries and estimates/definitions.
Requires analytics:read. Preserve weighted aggregate calculations and historical
revoked/expired-Link reporting. No identity, IP, referrer, typed text, dwell,
session list or analytics CSV additions; no public ingestion side effects.

### T08 — create_draft

Input: operation_id, Project, kind, title/summary and optional bounded typed
initial_content. Output: committed content ID, generated child IDs, saved source
fence, editor URL and exact operation receipt. Requires draft:write.
Support both empty creation and a useful populated first Draft in this release:

- Document: ordered Sections and Step/Text/Tip/Alert/Header/Divider blocks,
  literal supported Markdown bodies, optional already-authorized Project images.
- Demo: ordered Chapters with media-free Welcome/Finish cards or existing-asset
  screenshot Screens; support bounded Guide instructions and explicit safe
  next/finish routing so a created Demo can actually be completed.
- Generate durable IDs server-side. Resolve request-local aliases for valid
  relationships; reject duplicates, missing targets and foreign references.
- Use existing assets only, verified dimensions and normal reference claims.
  No uploads, arbitrary image URLs, fake capture metadata or raw native state.
- Existing-image reuse additionally requires explicit media:reuse consent with
  its original-byte implications. Preview-only images:read is not Library
  authority. Accept only {source: SourceRef, node_id} locators issued by authorized
  fetch/image output. Resolve the exact selected claim, derivative and saved
  presentation under fresh source/target access; reject bare asset IDs.
  Preserve existing Crop/annotations through validated copying with fresh
  required native identities, rather than silently exposing an uncropped original.
  No portal asset-selection handoff is promised unless separately specified.
  No Library-discovery tool is added; text/card creation needs no media lookup.
- Bootstrap encoded native state atomically with initial History/Audit/receipts.
  A failed child invalidates the entire creation; no partially populated Draft.

Populating creation is intentional scope: empty-only creation plus existing-unit
edit tools would otherwise leave the assistant unable to author a new guide.
Do not add structural insertion/deletion to the update tools as a shortcut.

### T09 — update_document_block

Input: operation_id, exact content/block IDs, expected saved generation/revision
and target digest, plus a discriminated supported patch. Requires draft:write.
Supported: Step title/body/alt text; Text body; Tip/Alert body; Header title.
Use the actual existing anatomy; reject title/body on block kinds that lack it.
Divider/GIF changes, block-kind conversion, source links, media attachment,
Crop, annotations, redaction and structural changes are excluded.
Output: exact saved fence, changed fields, node ID and durable receipt.
Preserve native containers, peer changes, screenshots, references and public
versions. A no-op yields an exact receipt without fake content History/Audit.

### T10 — update_demo_screen

Input: operation_id, exact content/Screen IDs, saved generation/revision/target
digest, and a discriminated Screen or existing-overlay prose patch.
Supported: Screen title; screenshot alt text; Welcome/Finish Markdown body;
existing Guide title/instructions/accessibility label; existing Text note body;
existing CTA title/accessibility label; existing Highlight tooltip/title where
the native model supports them. Requires draft:write.
overlay_id must belong to that Screen; do not flatten overlays into a body.
Destination, geometry, style, media, Crop, enabled state and structure are
excluded from this tool. Keep Welcome/Finish action/navigation invariants.
Output: affected IDs, saved fence and exact receipt; conserve unrelated fields.

### T11 — validate_publication

Input: content_id and optional exact saved source fence. Requires appropriate
Draft read and publication-review authority. Output: current reviewed
generation/revision/digest, bounded issue list with target IDs/fix URLs,
counts, can_publish and the exact machine-validation/source identity.
Use current Document/Demo media/navigation/domain validation. It performs no
publication or sharing. A readiness result is not permanent permission.

### T12 — publish_content

Input: operation_id and exact machine-validated saved source. No human approval
proof is required after connection authorization.
Requires publication:write and current Owner/Admin authority.
Recheck the source, domain validity and required originals at commit; return an
immutable Publication ID, time, source and receipt. No automatic public Link,
old-Link repointing or Draft mutation. Recover the same prior exact operation
before rejecting its now-stale original source, while still checking authority.

### T13 — create_link

Input: operation_id, explicit content/Publication target, internal name, valid
Project-unique slug and optional expiry. No extra human approval proof is required.
Requires links:write and current Owner/Admin authority.
Return the existing domain receipt, Link ID/revision and canonical public URL.
Make public-URL consequences explicit in description/review. Never select an
unreviewed latest Publication or publish a Draft implicitly. Preserve reserved
slug rules, expiry and immutable Link targets.

### T14 — revoke_link

Input: operation_id, exact Link/content IDs and expected Link revision.
Requires links:write and current Owner/Admin; no extra human approval proof.
Return exact revocation outcome/receipt. Existing public readers and embeds
stop access under the domain rules; no Publication/content deletion or unpublish.
Specify deterministic already-revoked handling and stale-Link review.

### T15 — get_operation_status

Input: operation_id plus exact operation/tool, original canonical proposal digest
or equivalent exact guard fields, and target context required to check the request.
Creation status uses Project/proposal context because the new content ID may be
unknown after a lost response. Return the bound digest in operation receipts.
Requires the originating connection/actor and current issued-authorization
lineage under D07: OAuth grant/family OR PAT credential/replacement lineage.
Refreshed OAuth tokens in the same family and the still-valid original PAT
must work; replacement access follows D07 and never fabricates an OAuth grant.
Output: committed/no-op/pending-or-running/definitely-absent/failed/gone as
supported, target fence/result reference and next action. Distinguish grant
denial, owner loss and dependency failure from authoritative absence.
Never scan all domain tables by UUID and guess: current native operations are
unique per actor plus family. MCP needs an explicit ledger binding its UUID to
tool, canonical proposal, source/Project, actor, connection and discriminated
issued-authorization lineage. MCP JSON-RPC IDs are
transport IDs and cannot substitute for these durable operation IDs.
Reauthorize each source-bearing result field, public URL and artifact against
current scope/access. A committed operation does not imply its old result remains
readable. Apply D07's explicit unavailable/redacted result contract.

### T16 — export_document

Input: operation_id, Document saved-Draft or Publication SourceRef,
PDF/HTML/Markdown, validated existing
export options; the client need not discover internal theme/font values.
T16 invokes existing export review internally, freezes the resolved appearance,
font/options/source into the durable request, and returns that context with the
receipt. Keep client-request identity separate from resolved appearance identity.
Recover an existing operation before resolving current appearance again; an
appearance change between initial review and preparation yields an explicit
stale result rather than silently rendering another theme or retrying the write.
Draft export requires Draft access. Direct History sources reject without
substituting/restoring a Draft. Every source requires exports:read plus ordinary
product export authority and D02's explicit packaged-image permission.
Output: export status, source/options identity, format/size/expiry, private
artifact resource and a usable authenticated download path.
No Demo video/DOCX or public Share Link is created. Preserve renderer, media,
font and source validation. PDF runtime requirements are real release gates.
Do not return an enormous base64 string or a URL only the tool server can open.
See 216-28 for required host and browser delivery paths.

### T17 — get_history

Input: content_id, bounded existing filters/page; optional history_id and a
specific requested snapshot/section. Requires history:read and ordinary current
Project history access. Default output is metadata: event, actor display name,
time, kind, saved source and affected units. Retrieve authored snapshot content
only on explicit selection, with bounded readable output.
Both Documents and Demos are covered. History is read-only: no restore, undo,
delete or aggregate dump of retained private content.

### T18 — get_content_image

Input: exact SourceRef, visible Step/Screen ID and bounded preview sizing.
Requires images:read plus that source's authority, including history if selected.
Resolve only the selected source's asset claims and verify protected bytes.
Return a supported bounded MCP image result with source/node/dimension metadata.
Include a reusable {source: SourceRef, node_id} locator only when media:reuse
and that exact source permit it; it is not a bearer or raw Library asset ID.
Render the selected content's existing Crop/annotation presentation where
applicable; use the selected true-redacted derivative when that is its source.
Never silently return the Library original or strip saved presentation.
An intentionally requested crop does not gain an original-image escape hatch.
No arbitrary asset ID, URL or path access, new screenshot acquisition or upload.
Animated inputs, unsupported presentation and size limits need explicit tested
behavior; choose a labeled static preview or fail rather than silently misrender.

## 6. Authentication and operation design

### Existing-account sign-in

The UX follows the extension's existing-account approval pattern; OAuth is the
normal path, and manual user-owned tokens are an independent optional path.
Each Agent Connection has its own policy and nonsecret connection URL handled
by the same server, not its own process. The exact resource URL is bound through
authorization code, OAuth grant, access/refresh family or personal token.

~~~text
Create/select a named connection on the Agent Connections page
  -> choose client and copy/install that connection's nonsecret endpoint
  -> assistant discovers that endpoint's protected-resource metadata
  -> opens Ossie authorization in a browser
  -> existing portal login or normal sign-in
  -> explicit named-connection/client/Project/tool/source consent
  -> short-lived one-use authorization code
  -> client exchanges code with PKCE verifier
  -> independent scoped MCP access credential
  -> per-call grant + current product permission checks
~~~

No browser cookie is copied into the client. No extension credential is reused.
No external identity provider or account migration is required by this design.
The OAuth provider must be proven with Ossie's actual account/session store.
Consent and Connected Apps explain that revocation stops future authorized
access; it cannot erase prior assistant responses or downloaded copies.
The public page label is Agent Connections; Connected Apps describes its function,
not another competing navigation entry.

Serve protected-resource and authorization-server metadata with canonical
issuer/resource URLs, actual endpoints and supported methods. Prefer CIMD plus
preregistered clients; add DCR only if required by accepted compatibility.
Code exchange binds client, exact redirect, PKCE S256, resource, granted scope,
user and consent. Use maintained validation for metadata fetch/redirect/SSRF
handling. Reject unknown client/resource/redirect combinations.
Support native loopback redirect exceptions only as defined by the provider and
applicable OAuth rules; this does not relax the canonical HTTPS MCP resource.
Apply bounded admission/rate limits to metadata fetches, client registration,
authorization, code/token/refresh attempts and active grants; test exhaustion
without changing the user's product-level Organization/Project limits.

Bearers are required for private calls. A legitimate server-to-server request
may lack an Origin header; that is different from accepting an invalid supplied
Origin or weakening portal same-origin checks. Never use wildcard credentialed
CORS or trust forwarded hosts without the existing configured-origin boundary.
Dependency failures must not be presented as successful anonymous access.

### Atomic write/recovery contract

Use one explicit MCP operation ledger, unique by actor and operation_id, with
the originating connection and issued-authorization discriminator (OAuth
grant/family OR PAT credential/replacement lineage), tool, tenant/target,
canonical client-request digest, resolved context when applicable, selected
source and exact outcome. Reuse existing domain receipts through a fixed adapter.
Apply D07 to lifetime and cross-grant access. Reject the same operation ID with a
different tool, target or proposal.
Status shares write admission/actor-operation serialization, including while the
original request body is still being admitted and before its UUID is available.
It cannot report definite absence while that admitted original can still commit.
Define a bounded pre-parse admission barrier at the authenticated transport;
do not rely only on a ledger lookup after SDK parsing.
This is bounded admission tracking, not permission to hold SQL credential/
connection locks while consuming a body or waiting for a room. Exclude the
status request's own admission record. If an original cannot yet be classified,
return running/unknown/busy rather than fabricate absence. Prove lock order and
that one stalled request cannot deadlock unrelated connections.

For SQL-domain writes, ledger and domain effect commit together in the same
transaction. A post-return bookkeeping insert is not atomic recovery.
For native edits, integrate receipt creation into the collaboration transaction,
then apply committed updates to the loaded document. Non-mutating no-op receipts
are deterministic without an invented content revision or content-change Audit.
An abandoned request after commit must still be recoverable after restart.
Receipt replay rechecks current capability and source authority for every
sensitive result field. Preserve stored outcome identity while applying the
accepted unavailable/redacted delivery contract; never replay private artifacts
or Link URLs solely because the original operation once had permission.

Detailed MCP tool and connection-management recovery receipts expire 30 days
after terminal completion/failure. Reads/retries do not reset the deadline. Live
operations follow bounded job/lease recovery before terminal retention begins;
cleanup must not delete a running command and allow a duplicate commit.
Receipt expiry does not delete authored content, change native History/Audit
retention, revoke an otherwise valid token or determine export-file expiry.
Do not use surviving native receipts to bypass the MCP detailed-result deadline.
After receipt expiry, retain only a minimal used-request identifier until account
deletion, without private request/result content. Never turn expired operations
into authoritative absence or silently admit the old action again.

File export cannot be made atomic by pretending a filesystem write is SQL.
Use a durable reserve/run/finalize state, exclusive bounded file work, private
temporary paths and crash cleanup. Status must never call an unfinished output
committed or serve partial bytes. Expired outputs must not silently rerender as
the same completed result; return the explicit expired outcome under D07.

## 7. Small implementation steps

All boxes start unchecked. Each completed step records owned files, commit,
actual checks, limitations and the next dependency. A source review or passing
mock alone does not establish a working feature.

### 216-01 — Inventory and protect the current workspace

- [ ] Re-read current guidance and check branch/status before edits.
- [ ] Record MCP-owned files and shared hotspots with the other active agents.
- [ ] Confirm current migration allocation, test lanes, collaboration ownership
  and actual domain APIs; refresh the seam table when code has changed.
- [ ] Create a focused baseline note for unrelated failures; no broad cleanup.
- Deliverable: owned-path/dependency list and a scoped verification plan.
- Acceptance: another agent's extension/UI/test work remains untouched.
- Depends on: none.

### 216-02 — Record accepted policies and freeze engineering contracts

- [ ] Carry the accepted D01–D08 decisions into final schemas/service contracts;
  do not repeat product approval. Record engineering choices and compatibility evidence.
- [ ] Confirm T08 initial-content support and the precise T09/T10 field limits.
- [ ] Record the narrow MCP scope exception in product/distribution/auth docs,
  clearly labeled planned, without marking tools implemented.
- [ ] Agree the required client/surface matrix and any unavailable acceptance access.
- Deliverable: decision records and final scope/capability matrix.
- Acceptance: every policy-dependent step has an accepted rule to implement;
  unrelated unresolved product Open items remain untouched.
- Depends on: 216-01; only dependent work waits for unresolved decisions.

### 216-03 — Prove SDK and OAuth provider compatibility

- [ ] Pin a maintained official TypeScript MCP SDK and verify Bun HTTP support.
- [ ] Select a maintained token-issuing OAuth implementation; inspect license,
  Bun requirements, account integration, metadata, PKCE and revocation support.
- [ ] Prove a minimal local-account authorization-code exchange in an isolated
  fixture using real provider behavior, not a fake token endpoint.
- [ ] Exercise client registration strategy and current/legacy protocol handling.
- [ ] Prove two independent grants for the same account/OAuth client, using
  connection-specific resource URLs and credential caches. Do not let provider
  uniqueness assumptions overwrite one connection with another.
- [ ] Record exact supported versions; do not rely on SDK v1 or frozen auth examples.
- Deliverable: small compatibility ADR/spike with selected dependencies and limits.
- Acceptance: no mandatory external IdP, replacement login system or separate
  Node service is introduced without resolving that architectural change.
- Depends on: 216-01; final token/client policies from 216-02 as relevant.

### 216-04 — Add the package and freeze reusable schemas

- [ ] Create packages/mcp manifest, exports, TypeScript configuration and README.
- [ ] Add its typecheck to the existing root check chain; use existing test discovery.
- [ ] Define the injected application service interface and all 18 strict schemas.
- [ ] Define SourceRef, result locators, pagination, errors and numeric bounds.
- [ ] Add the explicit tool/source/dependency registry used by the picker,
  consent, discovery and per-call enforcement; no implicit wildcard presets.
- [ ] Freeze All versus Selected Project schemas, all-current-tool/source
  defaults and role-blocked-but-selected states. Preserve explicit future-Project
  approval in All mode and explicit restriction ratchets for old credentials.
- [ ] Add SDK construction using injected handlers; keep unimplemented tools out
  of any usable runtime catalogue.
- Acceptance: package typechecks independently, rejects bad inputs and has no
  SQL/app import or browser-bundle dependency. No circular workspace imports.
- Depends on: 216-03; scope policy/schema fields ratified in 216-02.

### 216-05 — Introduce verified delegated application authority

- [ ] Add an explicit server-owned authority context for MCP credentials/grants.
- [ ] Resolve connection policy, issued authorization ceiling and exact tool ID
  for both OAuth and PAT principals. Preserve resource/source checks in every
  domain adapter, receipt projection and artifact/resource path.
- [ ] Define lock/currentness guards used inside existing transactions and
  after waits. Document lock ordering against account/session/tenant/room locks.
- [ ] Adapt one small read service first, retaining the portal adapter unchanged.
- [ ] Add portal-cookie/extension/MCP credential-confusion negative controls.
- Acceptance: invalid/revoked foreign authority fails inside the same boundary
  that protects existing reads; no fake Session or weakened kind='portal' guard.
- Depends on: 216-02, 216-04.

### 216-06 — Add OAuth/grant storage and migrations

- [ ] Allocate unused migration numbers after coordinating the current tree.
- [ ] Add provider-backed client/code/token/grant storage and selected-Project/
  capability associations required by the chosen provider and D01–D05.
- [ ] Include independent AgentConnection ownership/name/policy_version,
  explicit tool/source/Project selection, grant/credential relationships and
  immutable issued authorization snapshots. Do not key connections by client name.
- [ ] Add constraints/indexes, hashed or otherwise approved protected credential
  storage, one-use code consumption and grant/token lifecycle relationships.
- [ ] Define expiry cleanup, safe tombstones, Audit summaries and purge linkage.
- [ ] Update fresh-install/backup coverage for these actual tables.
- Acceptance: real PostgreSQL migration, constraints, rollback and replay tests
  pass in a dedicated test database; no migration is applied to development.
- Depends on: 216-02, 216-03, 216-05.

### 216-06a — Implement independent named-connection management

- [ ] Add portal-only, account-owned create/read/list/rename/policy/revoke
  services, with normal same-origin protection, revisions and exact recovery.
- [ ] Use portal management-command receipts here; credential issuance status
  is not a dependency on the later MCP tool-operation ledger or T15.
- [ ] Implement independent connection IDs, selected resources, explicit tool
  IDs, policy versions and credential lineage from the companion specification.
- [ ] Separate restriction changes from approval of broader access; old grants,
  PATs and refreshes must never inherit unapproved increases.
- [ ] Ratchet existing authorizations' remaining rights on restriction; retain
  removed-rights/version history so later profile re-additions cannot revive them.
- [ ] Mint nonsecret connection endpoint URLs under the shared MCP handler and
  bind OAuth/PAT resource identity to the exact selected connection.
- Acceptance: two same-client connections retain disjoint policies; foreign
  users/Organization Admins cannot manage someone else's account connections;
  rename/revoke/restrict one conserves the other's policies and credentials.
- Depends on: 216-04, 216-05, 216-06 and resolved connection-policy decisions.

### 216-06b — Add the Agent Connections entry and creation wizard

- [ ] Add Agent Connections to the account menu with its own account-owned route.
- [ ] Build named-connection creation and Organization/Project selection.
- [ ] Place this account route before the portal's zero-Organization onboarding
  guard, so a signed-in user can inspect/revoke owned connections after losing
  their last Organization or all accessible Projects.
- [ ] Add simple permission presets plus Advanced individual-tool selection;
  show tool descriptions, current-role blockers and independent source access.
- [ ] Start with All projects and all 18 current tools/source capabilities
  selected. Show current/future Project coverage, original-media/export and
  public-sharing implications in the initial approval summary.
- [ ] Show all dependency selections before approval; never silently enable
  another tool, Draft/history access or public sharing.
- [ ] Build pending/unconfigured states without claiming an agent is connected.
- [ ] Implement outcome-unknown management states with stable operation/proposal
  identity, read-only Check status and current navigation/account-change guards;
  do not blindly resend create/rename/restrict/revoke on a lost response.
- Acceptance: basic create/name/policy setup works before OAuth/PAT issuance;
  Member publishing execution is blocked even if selected; keyboard/narrow states
  are inspected under the same UI requirements as consent.
- Depends on: 216-06a and selected preset/source defaults in D02.

### 216-07 — Serve metadata and admit OAuth clients

- [ ] Mount protected-resource and issuer metadata under canonical URLs.
- [ ] Return metadata with the exact connection-specific resource; base /mcp
  is discovery/setup guidance, not an alternate private authorization bypass.
- [ ] Return correct challenges for missing/invalid/insufficient credentials.
- [ ] Implement selected CIMD/preregistration behavior, bounded fetches and
  required client/redirect/resource validation through maintained components.
- [ ] Cover DNS/redirect SSRF and metadata size/time bounds, native loopback
  redirect rules, issuer mismatch, and metadata/client-admission rate limits.
- [ ] Add DCR only if the accepted client matrix needs it; document controls.
- Acceptance: a fresh standards client discovers real endpoints; malformed/
  foreign/private-network metadata and redirect cases fail for the intended guard.
- Depends on: 216-03, 216-06a.

### 216-08 — Build authorization and consent using portal login

- [ ] Add authorization routing and normal sign-in return behavior.
- [ ] Display client identity/redirect host, Organization/Project selection,
  capabilities, public-sharing implications and data sent to the assistant.
- [ ] Bind consent to the current user and immutable authorization request.
- [ ] Bind endpoint connection ID, current policy version, actual OAuth client,
  selected tools/sources/Projects and resource through code exchange. Reject
  attempts to approve another account's connection or substitute profiles.
- [ ] Implement Approve/Deny, expiry, CSRF protection, double-submit recovery,
  account-switch handling and safe authorization-code redirect.
- [ ] Protect consent from framing and apply bounded authorization admission.
- [ ] Inspect the existing Ossie sign-in and authorization pages and verify
  that MCP consent follows their shared components and themes.
- Acceptance: existing login is reused without cookie disclosure; denial issues
  no code; old consent cannot approve a new user/client/scope.
- Depends on: 216-02, 216-06b, 216-07.

### 216-09 — Implement token exchange, verification and revocation

- [ ] Exchange the one-use code with PKCE/client/redirect/resource validation.
- [ ] Implement accepted access/refresh lifetimes, rotation/replay and storage.
- [ ] Test concurrent code consumption, code/token attempt limits and refresh
  race/replay behavior; distinguish invalid-token and insufficient-scope challenges.
- [ ] Resolve a fresh MCP authority from each token and grant; verify after waits.
- [ ] Add grant revoke and invalid-token behavior without changing portal sessions.
- [ ] Preserve each grant's issued ceiling and current connection restrictions
  through refresh/reconnect; never merge same-client named authorizations.
- Acceptance: wrong verifier/code replay/wrong audience/deployment/expired token/
  revoked grant all reject; accepted refresh concurrency and outage behavior pass.
- Depends on: 216-02, 216-05, 216-06, 216-06a, 216-07, 216-08.

### 216-09a — Add optional personal-token issuance and lifecycle

- [ ] Add a portal-authenticated manual-token path bound to one owned connection
  and exact resource, with explicit approved tool/source/Project ceilings.
- [ ] Generate an independent random MCP-only credential, store only its digest,
  apply the expiry policy ratified in D08 and show the secret once through the
  issuance response. Use the accepted 7/30/90-day choices, defaulting to 30 days.
- [ ] Implement masked metadata/status, revoke and D08 replacement/cutover;
  PATs have no OAuth code exchange, refresh family or automatic step-up.
- [ ] Enforce accepted 7/30/90-day expiry choices (30 default), no permanent
  option and five active tokens per connection under concurrent issuance.
- [ ] Handle lost issuance responses with exact operation status and
  secret_unavailable metadata; never retain plaintext for replay or mint a
  second secret on an identical retry.
- [ ] Add one shared verifier result shape with explicit credential kind;
  reject OAuth refresh/PAT substitution and portal/extension cross-use.
- Acceptance: actual issue/use/expiry/revoke/replacement, rate limits,
  scope non-expansion, one-time reveal and lost-response recovery pass. A
  token label never proves which application/device possesses it.
- Depends on: 216-05, 216-06a, resolved D03/D04/D08 details.

### 216-10 — Complete Agent Connections setup and connection management

- [ ] Add account-owned connection list/detail with scoped Project/capability
  summary, client identity, expiry/status and explicit Revoke.
- [ ] Add verified setup cards for Claude web/Code, Codex, Cursor, Antigravity,
  VS Code/Copilot and Other, generated from that connection's nonsecret endpoint.
- [ ] Show method-accurate setup: OAuth browser authorization versus manual
  header-token configuration; only provide install buttons actually supported.
- [ ] Show independent multiple same-client entries, rename and credential/
  connection revoke controls; distinguish Authorized, Awaiting setup and Expired
  from a live network-connection claim.
- [ ] Implement empty/populated/loading/error/revoked/pending/permission states,
  focus return, keyboard operation and stale-account result disposal.
- [ ] Show only masked existing credential metadata. The only raw-secret display
  is the explicitly protected one-time PAT issuance state in 216-10b.
- [ ] Do not add an operator dashboard or cross-user Organization governance.
- Acceptance: real grant revocation invalidates access/refresh; desktop/narrow,
  six-theme and zoom checks cover reachable controls and accurate state.
- Depends on: 216-06b, 216-08, 216-09, 216-09a; inspect MCP design states.

### 216-10a — Implement permission editing and reauthorization UX

- [ ] Show configured, issued and currently effective tools/resources separately
  where role loss, narrowing or expired credentials make them differ.
- [ ] Apply reductions immediately to existing calls/refresh/output gates;
  require explicit fresh approval/new issuance for increases.
- [ ] Treat approved All-project expansion and current role/membership changes
  as effective access within existing consent, not configured-policy increases.
- [ ] Display unavailable tools and readable role reasons, never permission-
  escalation checkboxes. Preserve selection across recoverable request failures.
- [ ] Recheck policy revision/account/Project changes before saving or finishing
  OAuth; require fresh review for stale submissions.
- [ ] Preserve exact management proposals and Check-only reconciliation within
  the same actor through dropped ACKs and guarded Back/navigation/reload.
  Account change disposes private proposals/late responses; later recovery
  requires owner-authorized portal receipt lookup, never T15 or another account.
- Acceptance: Owner with publish disabled is denied; Member cannot execute
  publishing while their role forbids it, even if selected;
  disabling fetch does not falsely promise to disable history/export reads;
  an older token cannot pick up unapproved tools/Selected Projects after a policy
  edit; approved dynamic All coverage and role promotion still work.
- Depends on: 216-06a, 216-10.

### 216-10b — Add Advanced personal-token management UI

- [ ] Add optional manual-token creation with connection, exact access summary,
  expiry, one-time reveal/copy and secret-loss recovery explanation.
- [ ] Add masked credential list, revoke and accepted replacement controls.
- [ ] Prevent raw secrets in URLs, installation deep links, persisted UI state,
  analytics, logs, screenshots or reusable shared configuration.
- [ ] Clear reveal on account switch/navigation/disposal; label token client
  names as descriptions and document supported manual-header clients.
- Acceptance: real create/copy/reopen-without-secret, lost-response,
  wrong-account, keyboard/narrow, expiry and independent revoke flows pass.
- Depends on: 216-09a, 216-10.

### 216-11 — Add atomic MCP operation receipts

- [ ] Add the ledger described in section 6 with strict canonical proposal hashing.
- [ ] Bind connection/grant/credential lineage explicitly; the same actor/UUID
  used from another connection cannot recover private results or repeat effects.
- [ ] Use a discriminated OAuth-family/PAT-credential authorization owner;
  PAT writes/status/exports must not need a fictitious OAuthGrant record.
- [ ] Define transactional hooks so domain writes and MCP receipts commit together.
- [ ] Add fixed dispatch adapters to existing family-specific receipts.
- [ ] Implement pending/absent/committed/no-op/failed/gone semantics and D07 cleanup.
- [ ] Apply the accepted 30-day detailed receipt deadline from terminal state;
  replay/status never extend it. Test expiry separately from source/token/file
  lifetime; retain minimal used-request identifiers until account deletion.
- [ ] Share the bounded pre-parse admission barrier with status so a queued
  original cannot commit after status incorrectly declared it absent.
- [ ] Reauthorize returned receipt fields/artifacts under current capabilities.
- Acceptance: same UUID/proposal replays once; changed tool/proposal conflicts;
  dropped ACK/restart and rollback do not duplicate or fabricate a result.
- Depends on: 216-02, 216-05, 216-06.

### 216-12 — Mount the protected remote transport

- [ ] Route connection-specific MCP resources and OAuth ahead of SPA fallback;
  missing/foreign/revoked profile IDs reveal no private names or policies.
- [ ] Use SDK handling for discovery, tool calls, request metadata and supported
  protocol compatibility; don't write a parallel JSON-RPC dispatcher.
- [ ] Add per-request auth, cancellation, bounded bodies/queues/concurrency,
  canonical host handling and correct supplied-Origin behavior.
- [ ] Define/test the protected private-output enqueue gate, including revocation
  while output waits and between bounded stream chunks.
- [ ] Integrate startup/shutdown and dependency failures without leaking details.
- Acceptance: real Inspector/SDK requests work; malformed/oversized/busy/auth
  cases return the intended errors and never fall through to portal HTML.
- Depends on: 216-04, 216-07, 216-09, 216-09a.

### 216-12a — Prove OAuth/PAT and cross-connection authorization

- [ ] Test explicit allowed-tool lookup before dispatch for direct/cached calls;
  do not treat discovery filtering as the authorization boundary.
- [ ] Test independent same-account/client/profile endpoints, credential
  audience/resource/connection mismatch and per-principal catalogue caches.
- [ ] Prove scope reductions, role loss, refresh, PAT replacement and restart
  never restore removed permissions or silently authorize future tool IDs.
- [ ] Test primitive authorization/dispatch guards with declared fixture services;
  this checkpoint does not claim real artifact/receipt features that are built
  later. Complete that real-path matrix in 216-30 and 216-32.
- Acceptance: OAuth and PAT produce equivalent effective rights; disjoint named
  connections cannot affect each other or bypass scopes through shared services.
- Depends on: 216-05, 216-06a, 216-09, 216-09a, 216-12.

### 216-13 — Serialize readable sources and stable references

- [ ] Extract authorized saved-Draft/Publication/history readers as needed.
- [ ] Build Document and Demo readable serializers from canonical validated state.
- [ ] Preserve Markdown, ordering, numbering, navigation and accessibility text.
- [ ] Add source locators, exact version labels, citations and continuation.
- [ ] Return server-computed editable-node guards and permitted media-reuse
  locators through existing fetch/image results; no new discovery tool is added.
- [ ] Recheck grant/tenant access before private delivery after expensive work.
- Acceptance: legacy/native Markdown, long guides and selected historical/
  published versions produce correct bounded output; no hidden-state leakage.
- Depends on: 216-04, 216-05, 216-12a.

### 216-13a — Make exact-source private citations openable

- [ ] Define canonical private citation/preview URLs carrying an exact content/
  source locator, with strict parsing and safe same-origin sign-in return.
- [ ] Initialize existing private Document/Demo readers from that URL. Add the
  missing Publication deep-link entry without depending on prior modal state,
  a Draft Publish review, or an existing active public Link.
- [ ] Resolve immutable Publication/history identity through authorized portal
  reads. Reject foreign/deleted/unavailable sources and dispose stale-account
  responses; ordinary portal login/current Project authority remains required.
- [ ] Preserve saved-Draft fences: if the requested saved revision is no longer
  available, show an explicit stale source and an optional separate current-Draft
  action. Never label current Draft text as the cited older source.
- [ ] Reuse current reader UI and routing patterns; inspect/add required URL-entry,
  loading, unavailable and stale design states before browser acceptance.
- Acceptance: click and reload citations for both kinds after Draft divergence,
  including an unshared Publication, selected history, signed-out login return,
  account change and access loss. No public Link is created or API JSON offered
  as the user-readable preview.
- Depends on: 216-13.

### 216-14 — Implement T01 and T02

- [ ] Implement connection-info output from the actual verified grant.
- [ ] Adapt Project listing with approved All/Selected mode and fresh membership
  filters before totals, including future Projects in approved All mode.
- [ ] Add deterministic cursor validation and error mapping.
- Acceptance: full/read-only/restricted grants and multiple Organizations return
  exactly authorized identities/Projects, including after role/access loss.
- Depends on: 216-12, 216-13.

### 216-15 — Implement Publication search, T04 fetch and T05 versions

- [ ] Add Publication search over exact validated immutable text and metadata.
- [ ] Choose a deterministic latest-per-content default within accepted source
  policy; explicit historical Publication selection always retains identity.
- [ ] Implement fetch for explicit Publication IDs and selected nodes.
- [ ] Extract slim version listing; avoid full Publish review for list reads.
- Acceptance: edited Drafts cannot change Publication results or citations;
  foreign/revoked/deleted-scope source selection yields no private data.
- Depends on: 216-13, 216-13a, 216-14.

### 216-16 — Complete T03 and T04 with saved Drafts

- [ ] Reuse visible-text search semantics from scoped-search.ts, adding bounded
  match excerpts, type/Project/source filters and stable result locators.
- [ ] Require draft:read for Draft results/fetch and label revision/generation.
- [ ] Handle stale Draft locators and pagination explicitly; preserve portal
  search behavior and exclude private metadata/history from general search.
- Acceptance: body matches, missing matches, unsupported queries, scope changes
  and no-Publication cases are truthful; no silent source fallback.
- Depends on: 216-15 and accepted D02 source policy.

### 216-17 — Implement T06 Links and T07 analytics

- [ ] Extract authorized mixed-kind Link and report reads from route wrappers.
- [ ] Apply grant source/Link scope and current roles before counts/results.
- [ ] Return exact UTC filters, existing metric definitions and source targets.
- Acceptance: real mixed Document/Demo fixtures prove weighted metrics, empty
  states and revoked/expired-Link history; MCP reads collect no public events.
- Depends on: 216-13, 216-14.

### 216-18 — Implement T17 history

- [ ] Extract bounded history listing and exact selected snapshot reads for both kinds.
- [ ] Return metadata first and explicit requested snapshot/section content only.
- [ ] Read a selected valid immutable point independently; require exact
  predecessor validation only when returning a Before/After comparison.
- Acceptance: published-only grants cannot inspect private history; granted
  reads preserve actor/time/version and never restore or mutate content.
- Depends on: 216-13, 216-13a and accepted D02 history policy.

### 216-19 — Add headless collaboration admission

- [ ] Extend the owning collaboration service to admit/load a Draft with no
  browser open, or an equivalent serialized cold-state path with live fanout.
- [ ] Preserve per-room tail before SQL locks, owner lease, generation/revision
  fences, lifecycle pinning, bounded queues/capacity and scratch validation.
- [ ] Commit before live apply; unload/dispose safely after headless completion.
- [ ] Use explicit MCP authority guards rather than a fake browser connection.
- Acceptance: cold edit, simultaneous human edit, disconnect, owner loss, busy
  queue and restart cases conserve state and reject stale writes correctly.
- Depends on: 216-05, 216-11; coordinate the shared collaboration files.

### 216-20 — Implement T08 populated Document creation

- [ ] Extract a transaction-level creation command usable by portal and MCP.
- [ ] Add the typed Document initial-content builder from T08 with generated
  native IDs, literal Markdown and authorized existing-image claims.
- [ ] Implement SourceRef/node media-reuse resolution, stale/foreign-source
  rejection, exact derivative/presentation preservation and no bare asset-ID
  admission. Obtain inputs from authorized T04/T18 output, not a hidden API.
- [ ] Derive canonical projection by decoding built native state; validate it.
- [ ] Atomically commit content/native state/initial History/Audit/claims/ledger.
- [ ] Add truthful MCP/bootstrap provenance and summaries: populated content
  must not be recorded as blank creation or synthetic browser capture.
- [ ] Verify new child native identity/causal records with subsequent ordinary
  editor edits, moves, deletion and history, not only first opening.
- Acceptance: populated and empty creation open in the real editor; one invalid
  child rolls back everything; dropped-response replay creates one Document.
- Depends on: 216-11, 216-13 and current shared creation-service coordination.

### 216-21 — Complete T08 with populated Demo creation

- [ ] Add typed Chapter/card/screenshot/Guide initial inputs and alias resolution.
- [ ] Reuse native card/Screen/Guide builders, valid next/finish actions and
  same-Project verified media references; no forged capture provenance.
- [ ] Validate the complete native graph before committing initial state.
- Acceptance: a media-free Welcome/Finish Demo and an existing-image guided Demo
  both open/play correctly; invalid references roll back atomically.
- Depends on: 216-20.

### 216-22 — Implement T09 typed native Document edits

- [ ] Add explicit prose/accessibility edit command schemas and durable receipts.
- [ ] Compute patches through existing native label/body helpers under the
  saved-source/target guards; do not replace whole maps or canonical JSON.
- [ ] Record changed native state/History/Audit/claims atomically and fan out.
- [ ] Give effective no-op calls an exact operation outcome without fake edits.
- Acceptance: every allowed block field, unsupported-kind rejection, cold edit,
  peer edit, no-op, stale target, lost ACK and replay pass with conserved media.
- Acceptance: an agent fetches guards and edits using MCP alone; same-user
  human Undo after an MCP edit preserves it or reports a truthful stale barrier.
- Depends on: 216-19, 216-20.

### 216-23 — Implement T10 typed native Demo edits

- [ ] Add discriminated card/screenshot/existing-overlay prose patch commands.
- [ ] Resolve overlay ownership; reuse actual native Guide/Text/label bodies.
- [ ] Use trusted semantic settings commands for frozen fields such as Highlight
  title/tooltip, reusing demo-highlight-save helpers and their causal metadata;
  do not widen ordinary raw collaboration validation to permit these edits.
- [ ] Preserve navigation, geometry, style, media and card action invariants.
- [ ] Add durable no-op/change receipts using the same room/transaction boundary.
- Acceptance: all supported target kinds work with no browser open and with a
  human peer; foreign overlay IDs and unsupported fields are rejected.
- Depends on: 216-19, 216-21, 216-22.

### 216-24 — Implement T15 exact operation status

- [ ] Connect fixed ledger dispatch for create/edit and later domain families.
- [ ] Enforce operation/tool/target/proposal identity and original-grant policy.
- [ ] Require exact original proposal binding even when creation returned no
  content ID; serialize status against the original request's admission gate.
- [ ] Test scope/access reduction before replay: committed status cannot expose
  formerly readable Draft titles, Link URLs, images or export handles.
- [ ] Distinguish authoritative absence from unauthenticated/unavailable/owner loss.
- [ ] Recover prior committed outcomes across token refresh and process restart.
- Acceptance: known committed/no-op/absent/conflict/gone/running cases are
  independently verified against SQL; status never resends the original action.
- Depends on: 216-11, 216-20 through 216-23; extend in later write steps.

### 216-25 — Implement T11 publication validation

- [ ] Adapt Document/Demo review to the delegated authority context.
- [ ] Return bounded blockers, target/fix locators and exact saved-source identity.
- [ ] Keep this machine readiness validation, not a second human approval.
  Both OAuth and PAT use the selected permissions and current product roles.
- Acceptance: actual missing media, invalid navigation and stale-source cases
  are reported using domain validation; review performs zero publication writes.
- Depends on: 216-13, 216-19, accepted D06.

### 216-26 — Implement T12 publication

- [ ] Reuse exact-source Document/Demo publication commands under current role
  and grant checks; integrate native receipt and MCP ledger atomically.
- [ ] Preserve required original verification and immutable snapshot protection.
- [ ] Add prior-success recovery and extend T15 without creating Links.
- Acceptance: both kinds publish a valid reviewed source once; stale/peer/
  permission/media failures conserve Drafts, prior Publications and existing Links.
- Depends on: 216-11, 216-24, 216-25.

### 216-27 — Implement T13/T14 Link create and revoke

- [ ] Adapt both existing Link families with explicit Publication selection,
  names/slugs/expiry and revision guards; no extra browser approval requirement.
- [ ] Permit authorized OAuth/PAT automation directly. A Link-only connection
  does not need Draft validation access for its exact Link proposal.
- [ ] Seal MCP and native operation receipts in the domain commit; extend T15.
- [ ] Preserve public unavailable behavior and immutable targets.
- Acceptance: Member denial; Owner/Admin create/revoke; duplicate slug, stale
  revision, expiry, lost ACK/replay; actual anonymous reader/embed access stops.
- Depends on: 216-17, 216-24, 216-26.

### 216-27a — Add private artifact schema and lifecycle storage

- [ ] Allocate an unused artifact migration and add durable reservation,
  run/lease, finalized-result, expiry and cleanup state.
- [ ] Bind owner/connection, OAuth-family or PAT-credential lineage, exact
  source/request/resolved appearance, byte digest/size and private file identity.
- [ ] Add constraints, indices, restart/orphan recovery and Project purge
  relationships; no file becomes readable before verified finalization.
- [ ] Add fresh-install, rollback, cleanup and backup/restore schema coverage.
- Acceptance: real isolated PostgreSQL verifies each transition, conflicting
  ownership, incomplete/expired artifact denial and dependency-safe purge.
- Depends on: 216-06a, 216-11, 216-13, 216-24 and the accepted D07 contract.

### 216-28 — Implement T16 private export lifecycle and delivery

- [ ] Reuse exact-source Document export review/rendering for all three formats.
- [ ] Accept only saved Draft or Publication sources; reject direct History
  input without restore/fallback. Preserve existing packaged image semantics
  and enforce the explicit D02 consent for included original bytes.
- [ ] Add durable connection/issued-authorization-bound artifact
  reservation/run/finalization and T15 status for OAuth and PAT alike.
- [ ] Resolve/freeze export review appearance internally and return the context;
  test appearance changes before preparation and immutable replay afterward.
- [ ] Bound render/file/queue work, pin required source/media references during
  the job, use exclusive temporary output and verify final bytes before serving.
- [ ] Freeze the private file-transfer wire contract: a manifest with byte
  length/content digest, bounded byte-range resource reads with offset/length,
  strict maximum encoded response size, explicit continuation and integrity
  checks; never return the entire binary through resources/read without a bound.
- [ ] Encode validated byte ranges in custom resource URIs/URI templates and
  return usable chunk/continuation URIs from the manifest. Keep resources/read
  standard: its resource selector is uri, not invented top-level range fields.
  Advertise the resources capability; resources/list and resources/templates/list
  must be authorization-filtered or intentionally empty, with no foreign artifact
  metadata. The separate HTTPS browser path is not a secret resource capability.
- [ ] Provide separately authenticated HTTP streaming for the user-openable
  portal download path. Reauthorize current grant/source at each bounded
  enqueue boundary; browser access additionally authenticates the user.
- [ ] Verify actual host resource-to-file saving where supported; otherwise
  present the authenticated browser download. Standard resources/read does not
  guarantee streaming or automatic file saving in every client.
- [ ] Artifact IDs are locators, not secrets; never put access tokens in URLs,
  bypass scopes with a portal-only URL, or create a public Share Link.
- [ ] Implement D07 expiry, restart/orphan cleanup, quotas and expired status.
- Acceptance: actual PDF/HTML/Markdown can be saved/opened through supported
  clients and the authorized browser path; unauthorized/revoked/expired reads
  fail. Crash/cancel/full storage leaves no served partial output.
- Acceptance: PDF has real supported renderer/runtime evidence; a URL or mock
  render alone does not complete this tool.
- Depends on: 216-13, 216-24, 216-27a and the accepted D07 contract.

### 216-29 — Implement T18 selected-source image retrieval

- [ ] Resolve the exact selected source and visible Step/Screen asset claim.
- [ ] Reuse protected loading and saved presentation renderers with resource limits.
- [ ] Return image bytes in supported MCP content with size/source metadata.
- [ ] Freeze/test animation, Crop/marks, missing file and supported-format behavior.
- Acceptance: Document and Demo examples, saved Crop/annotations and true-redacted
  derivatives match selected content; history/publication-only grants cannot reach
  unrelated or original Library bytes. Oversize/malformed images fail boundedly.
- Depends on: 216-13, 216-18 and accepted image-source policy.

### 216-30 — Integrate credential, content and artifact lifecycle

- [ ] Apply D04 at password/logout/recovery/membership hooks using the established
  account/credential/tenant lock order; coordinate these shared paths.
- [ ] Cover connection-policy restriction, personal-token expiry/replacement,
  per-credential versus connection-wide revoke, and all issued authorization
  ceilings. A different named connection must remain unchanged.
- [ ] Integrate grant/client/code/token/receipt/artifact cleanup and Project purge.
- [ ] Ensure deletion blocks reads and public access under existing policy;
  restoration never revives an independently revoked connection or Link.
- [ ] Add shutdown handling for HTTP streams, room pins, exports and active work.
- [ ] Complete real status/receipt/image/export/resource/download checks after
  tool deselection and policy reduction, using the actual downstream services.
  Primitive fixtures in 216-12a do not substitute for these real-path checks.
- Acceptance: real concurrent revoke/role-loss/password/purge/restore cases
  follow accepted decisions and conserve unrelated users' portal/extension sessions.
- Depends on: 216-09, 216-24, 216-27 through 216-29.

### 216-30a — Add portal Sign out everywhere

- [ ] Add an account-owned, portal-only action covering all this user's portal
  sessions (including the current one), extension sessions/pending approvals,
  MCP OAuth access/refresh families, PATs and pending OAuth/issuance requests.
  Ordinary sign-out retains its existing single-session behavior.
- [ ] Use same-origin/CSRF protection, stable management-operation identity,
  account/credential lock order, audit and exact management recovery. Serialize
  all issuer paths under a shared account fence/epoch: portal login, extension
  exchange, OAuth code/refresh and PAT issuance. Old sessions/approvals cannot
  create surviving credentials after commit; deliberate fresh sign-in after the
  cutover is allowed. Other users are unaffected; named settings remain.
- [ ] Fence any OAuth-provider browser/SSO session as well, or always revalidate
  its authorization against a current portal session. A surviving provider cookie
  must not bypass global sign-out/password invalidation and authorize without
  fresh sign-in.
- [ ] Handle deliberate self-session deletion explicitly: validate/lock current
  authority before the terminal revoke; do not run a final session-exists check
  afterward that would roll back the intended sign-out. Recover a lost response
  only after fresh portal sign-in, using the owner-authorized management receipt.
  An old-cookie 401 is not definite absence; do not blindly issue another global
  revoke after fresh login and accidentally terminate new sessions.
- [ ] Put the action in account security navigation using shared controls and
  existing UI patterns; inspect/index missing desktop/narrow/failure states.
  Clear the current cookie and dispose private UI/token reveal/late responses.
- [ ] Integrate account deletion invalidation if/when the owning lifecycle runs;
  do not build a new account-deletion UI/API in this MCP release.
- Acceptance: actual portal/extension/MCP credentials and pending exchanges
  fail after global sign-out, including queued work and private output; another
  user's sessions remain valid. Lost ACK, fresh-sign-in receipt recovery,
  concurrent issuance and intentional current-session logout are verified.
- Depends on: 216-06a, 216-09, 216-09a, 216-10, 216-30.

### 216-31 — Package setup instructions and operator requirements

- [ ] Write package README plus user/operator MCP documentation, linked from docs.
- [ ] Provide canonical URL, permissions, connect/reconnect/revoke and troubleshooting
  instructions for Claude, Cursor, Antigravity, VS Code/Copilot and Codex/OpenAI
  clients, including multiple named/same-client connection setup.
- [ ] Document optional personal-token headers, one-time secret loss,
  expiry/replacement and actual client support; use no secret-bearing deep links.
- [ ] Add safe installation links/config examples only where verified; no secrets.
- [ ] Document HTTPS/proxy/issuer/callback, OAuth persistence/keys if actually used,
  PDF runtime, artifact storage/quotas/cleanup and private-network limitations.
- [ ] Declare supported protocol/client versions and required account/admin access.
- [ ] Keep server setup generic: no client-specific backend fork or required registry.
- Acceptance: a clean user follows the docs without developer database access,
  manual cookie copying, hidden local assumptions or public credential exposure.
- Depends on: 216-10, 216-10a, 216-10b, 216-12, 216-28, 216-30, 216-30a.

### 216-32 — Run full MCP acceptance and release review

- [ ] Execute section 8 with a frozen candidate source revision.
- [ ] Verify a fully authorized client discovers exactly the 18-tool catalogue;
  lower-scope clients discover only legitimate capabilities and cannot bypass it.
- [ ] Exercise all tools through real MCP calls plus the composed author/publish/
  share/read/export/revoke journeys; count mocked versus actual evidence honestly.
- [ ] Run real client acceptance, required workspace checks and affected existing
  portal/extension/server regressions; fix MCP-caused failures and rerun affected checks.
- [ ] Record release evidence and unresolved limitations; update implementation
  status/architecture/docs only to the level actually verified.
- Acceptance: every required release box passes. No tool stub, untested auth
  adapter, cold-room requirement or unusable export remains.
- Depends on: all required preceding steps and conformance to accepted D01–D08 policies.
- External deployment/directory publication remains a separate user action.

## 8. Verification and release gates

### Lane ownership

Follow the then-current [testing contract](../docs/testing.md). At this plan's
creation, the runner discovers packages and splits fast/integration/browser/system
lanes. Root typecheck enumerates workspaces explicitly, so add the MCP check.
Use focused path filters rather than repeatedly running every expensive fixture.

~~~sh
bun run check
bun run test:fast mcp
bun run test:integration mcp
bun run test:browser mcp
~~~

These are planned naming/filter conventions; add real matching tests before
claiming the commands verify anything. Add system fixtures only for genuine
operator/proxy/storage requirements and classify them in the owning runner.

Database tests must use OSSIE_TEST_DATABASE_URL targeting a separate local
ossie_e2e_* database, with synthetic fixture schemas. The collaboration lease is
database-wide: a unique schema alone does not permit another owner process.
Use another dedicated database rather than stopping an active test/development
server. Keep ports, browser profiles, private media roots, OAuth clients and
credential stores test-owned. Never log credentials or commit ignored env files.
Clean exact owned resources and independently confirm cleanup.

### Required acceptance matrix

| Area | Required evidence |
| --- | --- |
| Protocol | SDK/Inspector discovery and calls; selected modern/legacy versions; typed schemas/results; unknown methods, unsupported versions, cancellation, bad/oversize requests. |
| OAuth | Discovery through metadata; actual existing-account login; consent/deny; code/PKCE replay; wrong client/redirect/resource; expiry; refresh concurrency; revocation and required lifecycle policies. |
| Credential separation | Portal cookie or extension bearer cannot authenticate MCP; MCP bearer cannot enter portal/extension/collaboration routes as those clients. |
| Personal tokens | Portal-owned issue/status, one-time reveal/lost response, masked list, expiry, replacement/cutover and revoke; no OAuth refresh/code use or user-to-service-account escalation. |
| Sign out everywhere | Explicit portal action revokes all the initiating user's portal/extension/MCP credentials and pending approvals, including the current session; no rollback from a post-revoke session check. New sign-in can recover management status; another user's access stays valid. |
| Named connections | Same account/client with disjoint named policies and exact resource endpoints; no cache/grant overwrite; rename/restrict/revoke one leaves the other unchanged. |
| Tool policy | All current 18 tools/sources selected initially; explicit approval summary and deselection work. Direct/cached disabled calls fail; future tool IDs and unapproved Selected Projects/sources do not enter old credentials. Approved All-project growth is permitted. |
| Restriction ratchet | Remove -> re-add a tool, Project or source; old OAuth/PAT rights stay removed until a new explicit authorization, including after refresh/restart. |
| Tenant/scope | At least two Organizations and Projects; Admin/Owner/Member/nonmember; selected Project deny; every tool, resource/download and aggregate count checked. |
| Mixed Project roles | One connection spans Project A owned by the user and Project B where they are a Member; publish may be selectable for A, but every B publication/link-management call still fails. No connection-wide highest-role shortcut. |
| Role promotion/rejoin | Promote B membership after issuance: still-selected publishing becomes usable with no extra approval. Remove/rejoin membership: effective access stops/resumes on valid credentials. Explicit policy restrictions/revokes and Selected-mode exclusions remain denied. |
| All versus Selected Projects | All defaults on and includes newly created/newly accessible Projects only in the bound Organization. Selected excludes unknown IDs. All -> Selected -> All cannot restore dynamic coverage to old restricted credentials. |
| Delivery races | Grant revocation, membership loss, content deletion or dependency outage during a queued read/render/commit; no new private result/chunk enqueue after revoke commits, without pretending already queued bytes can be recalled. |
| Source accuracy | Draft diverges from older Publications/history; correct source labels, bytes and URLs; no latest-source fallback or hidden unit leakage. |
| Private citations | Exact Publication/history URLs open and reload through login using existing private readers for both kinds, without any Shared Link or prior modal state. Stale saved-Draft citations are explicit; actor/access changes cannot return a different source. |
| Creation | Atomic populated Document and runnable card/screenshot Demo, generated child IDs, native media claims, invalid-child rollback and exact replay. |
| Guard discovery/media reuse | MCP-only fetch -> edit with server-computed target guards; SourceRef/node media reuse, stale/foreign/bare asset-ID denial, derivative/Crop preservation; no hidden prerequisite API. |
| Native edits | Every supported T09/T10 target, no-op, stale source, human peer, cold Draft, owner loss, restart and preserved native identities/History/Audit/media/immutable copies. |
| Publication/Links | Both kinds; real validation failures; exact reviewed source; proper roles; explicit public link; reserved slug; revision conflict; revoke stops actual anonymous/embed access. |
| Authorized automation | OAuth/PAT publish/create-link/revoke-link operate with initial granted permissions and current roles, with no extra Ossie browser confirmation. Machine validation/revisions/recovery still apply; Link-only operation needs no Draft read privilege. |
| Recovery | Disconnect before/after commit; same operation after restart/refresh; conflicting reuse; status during original body admission; exact absent versus busy/denied; reauthorization of old result fields; no duplicate content or false success. |
| Recovery retention | Detailed tool/management receipts expire 30 days after terminal completion/failure; no extension on retry/status, no purge of running work or native-record fallback to old private results. Source data/token lifetime is independent; expired requests cannot be silently rerun. Minimal used-request markers remain until account deletion, without private request/result content. |
| Analytics | Existing weighted totals/UTC semantics; mixed kinds; zero/error distinctions; private MCP reads add no public events or new tracking fields. |
| History | List/filter/selected snapshot for both kinds; valid selected point independent of corrupt predecessor; exact Before/After integrity; scope denial; no restore or whole-retained-state dump. |
| Export | Real PDF and packaged HTML/Markdown from Draft/Publication; direct History rejection; source/media/font and packaged-original consent correctness; bounded file transfer/integrity and actual browser download; grant revoke/expiry; orphan/full-storage/cancel/restart cleanup. |
| Resource wire contract | Standard URI-only resource selection with validated chunk/template ranges, usable continuation and encoded-size bounds; authorized or empty resource/template listings; foreign lineage metadata and revoked-resource reads denied. |
| Images | Exact source claims; Crop/marks/true-redacted derivative; selected history; animation policy; bounded bytes/pixels; foreign/unreferenced original denial. |
| UI | Account-menu Agent Connections, create/name/select tools/resources, OAuth consent, multiple rows, credential/connection revoke, permission edit and one-time token reveal; populated/empty/narrow/failure, keyboard/focus/invalid/pending, six themes, 1280x800, 390x844, relevant 320px and 200% zoom. |
| Account-route/recovery | Zero Organizations/Projects and last-membership loss still allow owned connection revoke; unknown create/rename/restrict/revoke responses use exact Check-only recovery and navigation guards. |
| Operations | Fresh migration/start, cleanup/restart/shutdown, no-database readiness, supported HTTPS/proxy/resource origin and dependency failure. |

Use independent SQL/state/media oracles for domain conservation. Do not compute
the expected value by calling the implementation under test. Distinguish native
provider/client/renderer checks from transport fakes or injected failures.
Existing unrelated test failures are recorded separately, not silently skipped.

### Multi-client and composed journeys

Record client/surface/version/date, auth registration mode, protocol version,
account/workspace policy, actual tool calls, file delivery and revocation result.

- MCP Inspector and official SDK client: all 18 calls plus malformed/denied cases.
- Claude remote connector and Claude Code where available: URL connection,
  existing-account consent, read/write selection, recovery and file delivery.
- Cursor: remote setup, OAuth, discovery, authoring and scope denial.
- Antigravity: actual connection resource URL, metadata/PKCE login, discovery,
  selected tools and same-client cache behavior; manual-header PAT setup where supported.
- VS Code/Copilot: remote setup, OAuth, normal tool discovery and scoped calls.
- Codex/OpenAI surface selected in 216-02: connect/login, tool calls, source
  citations and actual artifact access. Research/company-knowledge modes require
  their own exact schema/evidence before being advertised.

At least one real UI host must exercise each tool, with shared protocol and
service tests covering its invariants. A host lacking resource/file support must
still have the documented authenticated browser fallback; report the limitation.
Account access or an unavailable UI is not a passing compatibility test.

Required composed scenarios:

1. Connect read-only -> list Projects -> search -> fetch older Publication ->
   list versions/Links -> analytics -> deny Draft/history/image/write escalation.
2. Connect with selected authoring -> create populated Document with no editor
   open -> edit a block -> open portal -> human peer edit -> stale MCP rejection
   -> fresh review/edit -> History and exact operation recovery.
3. Create runnable Demo -> edit card and existing Guide prose -> validate ->
   publish exact source -> create Link -> anonymous playback -> revoke Link.
4. Read allowed history -> selected-source image -> select a saved Draft or
   Publication -> export that exact Document source to all three formats ->
   save files -> revoke grant -> deny file/resource access.
5. Drop a committed response -> restart -> refresh -> get_operation_status ->
   recover identical receipt without another side effect.
6. Create two named connections for the same account/client with disjoint access
   -> authorize both -> attempt wrong-profile credentials and disabled direct
   calls -> restrict/revoke one -> prove the other is unchanged.
7. Issue optional personal token -> lose issuance response -> recover metadata
   without secret -> revoke/reissue -> call selected tools -> narrow policy ->
   deny removed access -> expire/revoke without affecting another connection.
8. Add a tool/Project/source to configured policy -> prove existing OAuth/PAT
   authority is unchanged -> explicitly approve new authorization -> verify
   only the new credential receives the approved increase.
9. Remove -> re-add a previously approved tool/Project/source -> prove old
   OAuth/PAT authority remains narrowed; refresh/restart cannot resurrect it.
10. Lose the last Organization -> reopen Agent Connections -> inspect safe
    unavailable selections -> revoke owned connection -> recover a dropped
    management response with Check without duplicating the action.

## 9. Completion ledger and handoff

For each step append a short record:

~~~text
Step:
Status: not started / in progress / blocked on Dxx or named prerequisite / verified
Owned files and shared-file coordination:
Implementation commit or uncommitted scoped changes:
Checks actually run and results:
Source/native/SQL/media observations:
Unverified cases and external dependencies:
Next concrete step:
~~~

Release review checklist:

- [ ] Remaining D01–D08 details resolved and reflected in docs, code and acceptance.
- [ ] Agent Connections creation/list/detail/tool picker and independent named
  authorization/credential management have real acceptance.
- [ ] OAuth and optional personal tokens share the same role/source/tool checks;
  secret-safe issuance/recovery and permission non-expansion are verified.
- [ ] All 18 real tools discoverable for an appropriately granted connection.
- [ ] OAuth is a maintained, proven implementation backed by local Ossie login.
- [ ] Private data/source/image/export boundaries and immediate revoke behavior pass.
- [ ] Populated creation and cold native editing work without a browser.
- [ ] Mutation/receipt atomicity, exact recovery and peer preservation pass.
- [ ] All export formats have usable private delivery and cleanup.
- [ ] Installation/client matrix has actual evidence and truthful limitations.
- [ ] Shared components and inspected design states match new UI.
- [ ] Required workspace/affected integration/browser checks pass or unrelated
  failures are explicitly separated; MCP-required failures are resolved.
- [ ] Current main/UI/extension work is preserved and migration order reconciled.
- [ ] Product/architecture/status documentation distinguishes planned, locally
  verified and deployed behavior.
- [ ] One complete release candidate is reviewable; no partial-MVP release is substituted.

## 10. External references

Checked during planning on 2026-11-17; refresh version-sensitive details when
selecting dependencies and running client acceptance.

- [MCP specification](https://modelcontextprotocol.io/specification/latest):
  normative protocol authority; current planning reference is 2026-07-28.
- [Architecture](https://modelcontextprotocol.io/docs/learn/architecture),
  [tools](https://modelcontextprotocol.io/specification/latest/server/tools) and
  [transports](https://modelcontextprotocol.io/specification/latest/basic/transports):
  discovery, schemas and portable connection behavior.
- [Resources](https://modelcontextprotocol.io/specification/latest/server/resources):
  standard URI-based reads, custom schemes/templates and declared capabilities
  for bounded artifact delivery; byte ranges belong in the resource URI contract.
- [Authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization)
  and [security guidance](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices):
  OAuth resource binding, discovery and client trust requirements.
- [Official TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/),
  [authorization guide](https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization.html),
  [Bun/web-standard serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/web-standard.html)
  and [legacy-client support](https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients.html):
  implementation recipes; the SDK verifier is not the token issuer.
- [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector):
  protocol and OAuth investigation, not a replacement for real-host acceptance.
- [Agent Connections contract](216-agent-connections-spec.md) and
  [updated-plan audit](216-ossie-mcp-plan-audit.md): approved new scope and
  the plan-level review record; neither is implementation evidence.
- [Linear](https://linear.app/docs/mcp),
  [GitHub](https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md)
  and [Figma](https://developers.figma.com/docs/figma-mcp-server/tools-and-prompts/):
  production design references for generic servers, scoped toolsets and bounded context.
- [Claude remote connection](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp),
  [Claude Code](https://code.claude.com/docs/en/mcp),
  [Cursor](https://cursor.com/docs/mcp),
  [Antigravity](https://antigravity.google/docs/mcp),
  [VS Code](https://code.visualstudio.com/docs/agent-customization/mcp-servers)
  and [Codex](https://developers.openai.com/codex/mcp):
  client setup references to recheck against the actual release matrix.
