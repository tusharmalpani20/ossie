# Agent Connections — release contract for plan216

Status: implemented locally. See the [completion ledger](216-ossie-mcp-completion.md) for acceptance evidence.
Updated: 2026-11-18.
Parent: [complete MCP release plan](216-ossie-mcp-release.md).

The user explicitly approved this page, multiple named connections, tool
selection, existing-role restrictions, OAuth and optional personal tokens in the
same complete release. This document defines their implementation boundaries.
It does not add a nineteenth MCP tool or another public release.
The 2026-11-17 policy follow-up accepts All projects (including future accessible
Projects) by default, all current tools/source capabilities selected initially,
live role/membership enforcement and no extra Ossie action-confirmation screens.

## 1. User experience

Add **Agent Connections** to the existing account menu. This is an account-owned
page, available to signed-in users; it is not an Organization-admin-only screen.
Implement an account-scoped route following current router conventions. Keep
the navigation name consistent across setup, OAuth consent and documentation.
Place it outside the zero-Organization onboarding guard: users who lost their
last Organization or all Projects still need to inspect/revoke owned connections.
Unavailable stored selections are shown safely, without restoring lost access.

The page contains:

1. A named-connection list with search/pagination if needed by existing collection
   patterns, true empty, loading, failure and revoked/expired states.
2. **Create connection**: name, descriptive agent choice, selected Organization/
   Projects, tool permissions and content/source permissions.
3. A connection detail with effective access summary and setup instructions.
4. OAuth authorization/reconnect and independent revoke controls.
5. **Advanced -> Personal access tokens**: optional manual issuance and masked
   metadata/revoke/replacement controls.

Account security also provides **Sign out everywhere** for this Ossie instance:
end this user's portal sessions (including the current one), extension sessions,
MCP OAuth/PAT credentials and pending authorizations. Ordinary sign-out remains
single-session. The global action retains named MCP settings for fresh sign-in;
it does not sign the user out of their Claude/Codex/provider account itself.

Agent choices: Claude web, Claude Code, Codex, Cursor, Antigravity,
VS Code/Copilot and Other/custom. Cards describe setup; they do not fork the
backend or prove which application is making a request.

Each connection detail shows:

- Name and durable connection ID; client label with appropriate trust wording.
- Selected Organization and All projects or Selected projects mode; All explicitly
  includes current/future Projects the user can access in that Organization.
- Method: OAuth authorization or personal-token configuration.
- Configured tool IDs, source limits, effective allowed tools and reasons for
  unavailable actions after role/credential changes.
- Authorization/expiry/revocation state, independently for its credentials.
- Nonsecret connection endpoint, setup instructions, rename and Revoke.
- A last-used timestamp only if implemented/documented as minimal connection
  metadata; no prompt/content retention or new analytics identity.

Use labels such as Awaiting setup, Authorized, Expired and Revoked accurately.
Creating a row, copying a URL or issuing a token is not proof of an active
network connection. Do not display an invented live Connected state.

Tool citations/Publication preview URLs also need working portal entry routes,
not only URL strings. Parent 216-13a initializes existing private readers from
the exact source after login/reload, including Publications with no public Link.
Stale Draft citations must say so rather than display newer text as that source.
These URLs carry no MCP credential and retain normal portal authorization.

Use packages/ui controls, current themes and account routing conventions. The
user selected the existing Ossie pages as the visual reference for desktop,
narrow, populated, empty and failure-state verification.

## 2. Multiple named connections and endpoint isolation

A user may create separate configurations such as:

| Connection | Intended use | Example access |
| --- | --- | --- |
| Claude research | Reading selected guides | Project A, published text only |
| Cursor authoring | Maintaining documentation | Project A, Draft reads and approved edits |
| Codex reporting | Inspecting existing reports | Project B, selected analytics |
| Claude on another computer | Independent installation | Its own selected Projects/tools and credentials |

Names are editable descriptions. They are not unique identities, role names,
OAuth client IDs or proof of an application/device. Duplicate descriptive names
may exist; show enough safe context to distinguish rows.

Use these separate responsibilities:

- **AgentConnection**: owner, name, descriptive agent label, selected tenant/
  Projects, explicit tool/source policy, metadata revision, policy version,
  state and exact resource endpoint.
- **OAuthGrant**: actual OAuth client_id/validated metadata, approved connection,
  immutable consented ceiling, monotonic remaining approval and authorization lineage.
- **Credential**: an access/refresh family or a personal token, its immutable
  issued ceiling, expiry, digest/protected provider record and revocation lineage.
  Personal-token lineage exists without an OAuthGrant. Recovery/artifacts use
  an explicit OAuth-grant/family OR PAT-credential/replacement discriminator.

A connection is one independently revocable access boundary. Multiple
credentials may belong to it under explicit reconnect/replacement rules. Use
separate connections for independently managed agents/devices; never secretly
share credentials between rows. Each connection covers one Organization with
an explicit Project-selection mode: All accessible current/future Projects
(default), or Selected Project IDs. Store that approved mode in each ceiling;
do not snapshot All into today's IDs. Current membership is always checked.

All connections use one backend implementation and one deployment. The preferred
setup URL is a nonsecret resource endpoint shaped as:

~~~text
https://<instance>/mcp/connections/<connectionId>
~~~

The connection ID is a locator, not an access secret. Unknown/foreign IDs must
not reveal owner names, policies, tokens or private content. Do not embed
credentials, signed bearer capabilities or token query parameters in this URL.

Serve protected-resource metadata for the exact endpoint; for example,
/.well-known/oauth-protected-resource/mcp/connections/<connectionId>. Advertise
the canonical resource and selected issuer; the issuer implementation is shared.
Treat /mcp as base discovery/setup guidance, not an alternate private API that
ignores profile binding. Configuration examples use the exact connection URL.

Bind authorization request/code -> grant -> access/refresh family to the exact
connection, approved policy and resource. PATs also bind to that resource.
Reject another connection's credential even for the same user/Project/client.
Tool arguments, headers, MCP clientInfo or UI labels cannot switch profiles.
Metadata and OAuth resources must use the configured canonical origin, not an
untrusted Host/forwarded URL.

Prove the OAuth provider can keep multiple grants for the same account/client
instead of overwriting a unique user+client record. Prove real client credential
caches distinguish the setup URLs. If a host cannot keep two entries, document
its limit and supported separate-profile/device setup. Do not claim that a pair
of UI rows alone solves credential-cache collisions.

## 3. Existing roles remain the ceiling

The existing [product permission matrix](../docs/product-spec.md) and
[Project access checks](../apps/portal/server/projects.ts) remain authoritative.

| Existing role/context | MCP ceiling |
| --- | --- |
| Organization Admin | Existing access across that Organization's Projects; connection selection can narrow it. |
| Project Owner | Existing owned-Project reads, edits, publication, sharing and management actions that have an in-scope tool. |
| Project Member | Authorized content reads/edits/uploads and analytics/history; no publish, Link management, whole-content deletion or whole-Draft restore. |
| Organization Member without Project access | No access to that Project; ordinary Project creation remains available in the portal. |
| Public Link viewer | Public reader access only; no private MCP/account connection authority. |

A person may own one Project and be a Member of another. Never store a
connection's display role as permanent authority. Every call recomputes current
rights and scope for its actual target.
For a connection spanning an owned Project A and a Member-only Project B,
publishing may be enabled for A while remaining forbidden for B. Show effective
access by Project; do not infer one highest role for the entire connection.
All current tools start selected, including tools currently blocked by roles.
Show selected versus currently usable separately, with per-target role reasons.
A selected publication tool stays unusable for a Member until their current role
allows it; it does not grant a new product role.

Connection management is account-owned. Organization Admin status does not add
permission to see or manage another user's personal connections/tokens.
Administrators retain existing membership/Project controls; no new enterprise
client-approval dashboard or shared-Admin credential is introduced here.

Enforce:

~~~text
effective action =
  current product/Project authority
  intersect current connection policy
  intersect issued credential and OAuth-consent ceiling
  intersect remaining approved rights after explicit policy restrictions
  intersect exact external tool and source requirements
~~~

Examples:

- Admin + read-only Claude connection -> publication/edit calls fail.
- Member + selected publish_content -> selection remains visible with a role
  blocker; direct calls fail until the current target role permits publishing.
- Owner + publish_content disabled -> that MCP connection cannot publish,
  even though the same user can still do so through the portal.
- Loss of membership or scope while a call waits -> fresh checks prevent a
  newly unauthorized commit/private-output enqueue.

Backend current authority is the accepted rule. With A Owner/B Member and
publishing selected, B denies today; promotion to Owner enables that selected
action without fresh consent. Membership loss hides/stops that Project; rejoin
resumes still-selected access on still-valid credentials without approval.
Ordinary role/membership changes do not ratchet consent. Explicit tool/Project/
source restrictions and revocations remain separate and never auto-restore.
All mode also admits future accessible Projects in the same Organization;
Selected mode never admits an unselected ID.

## 4. Tool picker, source permissions and dependencies

Default to All projects and all current 18 tools/source capabilities enabled.
Users can deselect tools/sources or switch to Selected projects before approving.
Show **Advanced -> Choose tools** and optional understandable capability presets.
Presets are convenience templates expanded to exact approved tool IDs and
source selections. They are not roles or permanent wildcard permissions.
Choosing a preset must show the resulting selection before approval.

Preset shapes; Read guides is an optional narrower choice, not the default:

- Full access within current roles: all current tools and source capabilities,
  with future Projects included only when All projects is selected.
- Read guides: connection/project context, search, fetch and Publication listing.
- Draft authoring: permitted reading, saved-Draft access, creation/edit tools and
  operation recovery; no automatic publish/share permission.
- Custom: explicit tools, selected Projects and independent source access.
- Analytics, history, image previews, export, existing-media reuse, publishing
  and sharing start selected and remain independently deselectable. Explain
  source/role dependencies, packaged originals and public-sharing consequences
  in the initial consent; no extra action-by-action browser approval is required.

Every tool row shows name, short purpose, read/change/share effect, required
source/capability access and any current-role restriction. Unavailable actions
are explanatory, not a way to grant oneself a new role.

Use one registry for the 18 tool IDs, schemas, source needs, read-only hints,
picker grouping, descriptions, consent summary and request authorization.
Keep tool IDs stable. Adding a tool to a future release or changing a preset
never automatically adds it to an existing issued fixed selection.

Independent data/capability dimensions:

- Published content versus saved Drafts versus explicitly selected history.
- Image previews versus permission to reuse existing original media.
- Analytics and sharing-URL visibility.
- Export output, including any original image bytes packaged by that format.
- Authoring, publishing and public Link management.

Tool and source selections remain separate even though both default enabled.
A search/fetch request for a Draft requires Draft access; history/images need
their own source permission. Current Project scope always applies.

### Tool-to-permission and workflow matrix

| Tool | Required access and important boundary |
| --- | --- |
| T01 get_connection_info | Own verified connection context; safe effective access summary only. |
| T02 list_projects | Selected Project context and current membership; counts/names filtered first. |
| T03 search | content:read for Publications; draft:read for saved Drafts; no history/Library search. |
| T04 fetch | Explicit selected-source read authority; history:read for history; no implicit images. |
| T05 list_publications | Authorized content/Publication listing; no Draft text. |
| T06 list_links | links:read plus current product read authority; URLs are not generic guide text. |
| T07 get_analytics | analytics:read plus selected Project/current report authority. |
| T08 create_draft | draft:write; initial existing-image reuse additionally requires media:reuse. |
| T09 update_document_block | draft:write and exact current target/source guards; supported fields only. |
| T10 update_demo_screen | draft:write and exact Screen/overlay guards; supported fields only. |
| T11 validate_publication | Authorized saved-Draft/review read; can_publish reflects current role. Validation does not itself grant publishing. |
| T12 publish_content | publication:write, exact review and current Owner/Admin; public Link is separate. |
| T13 create_link | links:write and current Owner/Admin; explicit Publication/public URL consequences. |
| T14 revoke_link | links:write and current Owner/Admin; exact Link/revision. |
| T15 get_operation_status | Own operation/connection lineage and current result-field authority; no secret recovery. |
| T16 export_document | exports:read plus Draft/Publication authority and accepted packaged-media consent. |
| T17 get_history | history:read plus current history authority; selected snapshot, no restore. |
| T18 get_content_image | images:read plus exact source claim; history scope when selected; rendered preview, not Library original access. |

Show and approve workflow dependencies:

- Durable write/export workflows need T15 to recover unknown outcomes.
- Publishing needs T11 review and the appropriate saved-Draft source access.
- Editing ordinarily needs T04/Draft source access to obtain current guards.
- Resource reads/downloads are part of T16's separately authorized delivery
  contract; they are not an ungoverned backdoor outside the tool picker.
  Chunk ranges use custom URIs/templates with standard resources/read URI
  selection. Resource/template listings are authorized or intentionally empty;
  no other lineage's artifact metadata is discoverable.

The picker must either display and explicitly approve required helper selection,
or reject/explain an unusable workflow. Never silently select another tool.
Freeze exact mandatory versus recommended helpers in 216-04; do not treat an
internal domain read needed to validate an allowed write as a separate external
fetch call. Internal services still enforce target/source/output requirements.

### Equivalent read and media paths

Disabling a tool disables that operation, not every possible way to see similar
data. The UI must state the following interactions:

- get_history can return selected saved content even if fetch is disabled.
- Publication/Draft export can return guide text without a fetch call.
- Packaged HTML/Markdown currently contain referenced original image bytes;
  images:read controls preview access and is not, by itself, an exclusion of
  images from an independently authorized export.
- Creating a new Draft from an existing asset can make that asset visible in
  the new content. media:reuse must explicitly authorize this source access and
  original-pixel implications; images:read alone is not enough.
- The supported reusable media input is {source: SourceRef, node_id}, obtained
  from an authorized fetch/image result. Its resolver checks the exact selected
  claim/derivative/presentation, same target Project and current media:reuse.
  Bare asset IDs and a not-yet-implemented portal selection handoff reject.
  Preserve saved Crop/marks and true-redacted derivatives during copying; do
  not manufacture an uncropped/original-pixel read from a preview-only reference.
- Operation receipts may contain titles, URLs or artifact locators. They must
  reauthorize each private result, even after the original write committed.

Never solve these interactions by hiding tool names while leaving a callable
route or result projection unguarded. Test guessed/cached tool IDs, direct
resources/read, download URLs, replay/status and domain adapters independently.

## 5. Policy changes and independent revocation

Separate configured policy from each issued authorization's maximum ceiling.
Store policy_version and a configuration revision. Renaming is metadata only;
it must not mint credentials, broaden scope or replace another row.

- Reducing tools/Projects/source capabilities immediately narrows all existing
  credentials, refreshes, queued operations and private-output gates.
- Saving a broader configuration alone preserves existing credential limits.
  The owner can select active OAuth sign-ins or PATs in **Edit permissions** and
  explicitly approve the complete reviewed policy for those credentials in the
  same save. Approval preserves the credential identity, secret and expiry.
  Approved dynamic All coverage and current role/membership gains are already
  within consent, not configuration increases. All -> Selected restricts old
  remaining approval to the named set; changing back to All cannot undo it.
- Code exchange checks the selected profile/request version; stale consent is
  rejected or explicitly re-reviewed rather than approving a changed profile.
- A refresh can only retain or narrow the latest explicit authorization ceiling.
- Policy restriction must ratchet down the remaining approval of every affected
  authorization lineage. Keep the issuance snapshot immutable for audit while
  storing removed rights, a remaining-rights subset or equivalent invalidation.
  When a tool/Project/source is removed then re-added to configured policy,
  old OAuth/PAT credentials stay restricted until the owner explicitly approves
  the broader policy for them or issues new credentials.
- A role promotion enables still-selected actions under the approved ceiling.
  It cannot undo an explicit restriction or approve future tool IDs.
- Adding a new credential to a connection does not reopen a revoked credential.

Define and label separate actions:

1. Revoke a personal token: invalidate that credential, leaving other valid
   credentials on the connection unchanged under the accepted policy.
2. Revoke an OAuth authorization: invalidate its access/refresh family.
3. Revoke the named connection: invalidate every associated credential/family
   and stop its protected artifacts/recovery output according to D07.

Do not implement a pause/re-enable action that resurrects revoked credentials.
Reauthorization/replacement is an explicit action. Creating another connection
copies settings only; it never copies credentials or consent history.

Use account-owned portal services with same-origin/CSRF protection, strict
proposals, optimistic revisions and safe exact recovery. These management
receipts are separate from the MCP tool-operation ledger and never expose secrets
through T15. Define lock order with account-password/session/user and connection/
credential locks; never hold those locks while waiting for a room tail.
Ordinary create/rename/policy/revoke UI keeps a stable management operation ID
and exact proposal. On an unknown response, use read-only Check status and
explicit absent/committed/conflict reconciliation; no blind resend. Preserve
values, guard Back/navigation/reload using existing editor/account patterns and
retire private pending state on account change. Do not use T15 for these actions.

Accepted recovery retention is 30 days from terminal completion/failure for
detailed MCP tool and connection-management receipts. Read/retry does not extend
the deadline; no raw secret is stored. Receipt expiry is independent of content,
native History/Audit, current credentials and generated export-file lifetimes.
After those 30 days, retain only minimal used-request identifiers until account
deletion, without private request/result content. Expired results cannot be recovered through another native
receipt path or treated as permission to rerun the action; running work must not
be purged out from under its commit/recovery boundary.

An operation/artifact record identifies its connection and issued-authorization
kind/lineage. OAuth refresh and valid original PAT recovery both work; replacing
a token does not manufacture an OAuth grant. An explicitly linked replacement
activates atomically with predecessor invalidation, without overlap, and preserves
named settings. It may recover prior results only within original retention and
original/new approval plus current permissions; independent credentials cannot. Recheck
current T15/T16/source permissions at result, resource and download delivery.

## 6. OAuth and optional personal tokens

### OAuth: normal user connection

Create/select connection -> select agent/setup URL -> client opens browser ->
existing Ossie login -> review exact tools/resources -> authorize -> independent
bound OAuth credentials. The selected Organization does not follow later portal
Organization-switcher changes.

The accepted MCP OAuth defaults are 15-minute access tokens, a 30-day renewal
inactivity limit, a 90-day absolute authorization limit and 5-minute one-use codes.
Automatic refresh rotates renewal tokens. These are application choices using
standard OAuth mechanisms; portal and extension session lifetimes are unaffected.
Provider/concurrent-refresh/reconnect details are frozen after the provider proof.

Actual OAuth client identity, canonical resource, connection ID, consented
policy and code/PKCE binding are verified at issuance and use. Client labels,
public-client metadata and clientInfo have limitations and are not device
attestation. Do not market a PAT or ordinary label as Claude-only security.

D06 accepts no extra Ossie browser confirmation for publication or Link actions.
Initial explicit connection permissions plus fresh backend roles authorize them
for OAuth and PAT. Client-side prompts are up to the host, not a server dependency.
Machine source/readiness/revision checks and exact recovery remain mandatory;
Link-only operations need no Draft read permission. PATs need no OAuthGrant.

Portal logout leaves MCP authorization active. Password change/recovery invalidates
MCP credentials and pending issuance, leaving named configuration available for
fresh sign-in. Do not turn ordinary role/membership changes into credential revoke.
Explicit Sign out everywhere also invalidates this user's portal/extension/MCP
credentials and pending approvals. Dispose private UI and clear the current cookie;
if the response is lost, authenticate again before checking the exact management
receipt. A permission/authentication failure is not proof that sign-out did not
commit; do not blindly resend it and revoke newly established sessions.
Deleting an account permanently ends that old account's access; a subsequently
created account starts with its own credentials and authority.

### Personal access token: optional manual setup

This is user-owned delegated access to the same backend. It is not a service
account, shared Admin token, OAuth authorization-code grant or API to all of Ossie.
Implement the path in the same release; users choose it only when appropriate.

Creation requires an authenticated portal user, same-origin/CSRF protections,
an owned connection, an exact approved access summary and the accepted D08 policy:
7/30/90-day choices, default 30 days, no permanent option and at most five active
tokens per connection. Enforce the active count atomically; expired/revoked tokens
do not count, while an issued token whose reveal response was lost still does.
Generate an independent high-entropy MCP-only secret, store only its digest,
and reveal it once in the immediate protected issuance response. Retain masked
metadata, owner/connection, resource, issued tool/source/Project ceiling, expiry,
revocation and replacement lineage. Never persist the raw secret for recovery.

PATs:

- Use Authorization headers in clients supporting manual headers.
- Are rejected at other connection URLs and portal/extension/collaboration APIs.
- Have no OAuth refresh token, code exchange or automatic scope step-up.
- Cannot outlive accepted credential/account/connection policy.
- Cannot gain new tools/Projects/sources from a later configuration edit.
- May be revoked independently or through full connection revocation.

Never place PATs in URLs, query strings, installation deep links, browser history,
logs, telemetry, committed configs, screenshots or persistent browser storage.
Provide placeholder/environment-header setup examples. Clearing the one-time
display on account switch/navigation must also clear pending copy/download state.
Last-used metadata must not record the request's private content.

Lost response after issuance: retry/status returns the same credential metadata
and secret_unavailable, never another secret. The user can revoke that credential
and create a replacement with a new management operation ID. If the one-time
response is still held in the current authorized view, copied state must be
retired on account/request change. Replacement has no overlap/grace period; failed
issuance before commit leaves an otherwise valid predecessor intact.

## 7. Setup and verification scope

Generate instructions from the selected instance and connection resource:

- Claude web/Code: correct remote connector/CLI route and browser authorization.
- Codex: current remote config/CLI and OAuth login instructions.
- Cursor: verified installation deep link or manual config and authorization.
- Antigravity: Streamable HTTP serverUrl and its actual OAuth metadata flow;
  do not require PATs just because Antigravity is selected.
- VS Code/Copilot: current HTTP server configuration and sign-in flow.
- Other: generic endpoint and OAuth or manual bearer instructions as supported.

Some hosts lack manual headers, preserve only one credential per resource, or
cannot save binary resources directly. Test and disclose each limit. An install
button adds configuration; it does not prove OAuth consent or a successful call.
Client refresh/restart may be necessary to update a cached tool catalogue, but
server enforcement must reflect policy reductions immediately.

Required tests, in addition to the parent plan:

1. Create two same-account/same-client connections with disjoint Project/tool/
   source policies; no grant overwrite, cache crossover or result mixing.
2. Rename/restrict/revoke one while the other keeps its exact original behavior.
3. Wrong connection URL/resource/audience and foreign account management reject.
4. Member cannot publish; Owner with publish disabled cannot invoke it directly.
   Include mixed Owner/Member Project roles in one connection and enforce each
   target independently.
5. OAuth and PAT produce equivalent effective access for equivalent selections.
6. Refresh/replacement/restart cannot widen old issued permissions.
   Include remove -> re-add of a tool/Project/source for both old OAuth and PAT
   credentials, proving the restriction ratchet survives.
7. Policy reduction during body admission, room/SQL wait, render or output queue
   prevents later unauthorized commit/result/chunk enqueue.
8. Deselected tools reject guessed/cached calls and alternate resource/download/
   receipt access; new release tool IDs default unapproved.
9. PAT issue/lost response/one-time reveal/expiry/revoke/replacement have actual
   HTTP/SQL and keyboard/account-switch browser evidence.
10. Export-original and new-Draft media reuse cannot escape selected image policy.
11. Browser portal/extension behavior remains unchanged by delegated credentials.
12. All new page states have shared-component, theme, narrow and zoom acceptance.
13. Loss of the last Organization/Project leaves account connection management
    reachable; stored selections expose no data while access is absent.
14. Lost ordinary management responses around create/restrict/revoke commits
    reconcile via Check, preserve identity and survive guarded navigation.
15. Mixed-role promotion and membership rejoin resume still-selected access on
    valid OAuth/PAT credentials without extra approval; explicit restrictions
    and revoked credentials remain ineffective.
16. Exact-source private citations survive login/reload for both content kinds,
    without an active public Link; stale Draft fences and lost access are explicit.
17. Authorized OAuth/PAT publish and Link actions need no extra Ossie browser
    confirmation; exact-source/revision/recovery checks remain, including
    Link-only connections with no Draft permission.
18. All projects includes future accessible Projects only in its Organization;
    Selected mode excludes new IDs. All -> Selected -> All cannot broaden old
    credentials whose remaining approval was restricted to Selected.
19. Accepted manual-token expiry choices and the five-active-token cap hold
    under concurrent issuance and lost reveal responses.
20. Sign out everywhere ends the initiating user's portal/extension/MCP access,
    including the current session and pending exchanges. Concurrent old issuance
    cannot survive the cutover; another user's sessions remain valid. Fresh login
    can recover an unknown management outcome without repeating global sign-out.
21. Detailed recovery receipts expire after 30 days from terminal state, including
    connection management; reads/retries do not extend retention. Running work,
    authored content and valid token state survive receipt cleanup. No expired
    result/native fallback or accidental action replay bypasses the deadline;
    minimal used-request markers remain until account deletion, without private results.

Track evidence and remaining decisions in the parent plan and its audit report.
These are planned requirements, not claims that any client or UI already passed.

Final policy approval, 2026-11-18: exports expire after 24 hours under a configurable
server-wide storage budget, without a reserved per-user allocation. Source content
and downloaded copies are unaffected. A fully revoked connection requires a new
connection; replacement never revives revoked credentials. All product decisions
are accepted; implementation awaits the user's explicit instruction to start.
