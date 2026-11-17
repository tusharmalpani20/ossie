# Complete updated MCP plan audit

Date: 2026-11-17.
Scope: source/documentation audit of the planned single MCP release.
Status: review completed; identified plan defects corrected.
This is not implementation, runtime, client-compatibility or production acceptance.

## 1. Documents and review boundary

- [Main implementation plan](216-ossie-mcp-release.md).
- [Agent Connections contract](216-agent-connections-spec.md).
- [Plan index](README.md).

The approved update adds the account-menu Agent Connections page, multiple
named connections, explicit tool selection, existing-role ceilings, OAuth and
optional user-owned personal access tokens. All 18 tools remain in one release.
Development remains in the existing main worktree.

The audit reviewed both complete planning documents, tool and permission
matrices, every implementation checkpoint/dependency, the remaining decision
records, and the implementation-versus-acceptance language. Independent reviews
covered protocol/authentication, backend/domain integration, and user-flow/
dependency completeness; coordinating review reconciled their findings.

Relevant existing code/documentation was checked at the owning boundaries:

- [Product roles](../docs/product-spec.md) and
  [Project enforcement](../apps/portal/server/projects.ts).
- [Session/transaction helpers](../apps/portal/server/core.ts),
  [portal sessions](../apps/portal/server/portal-session.ts),
  [extension credentials](../apps/portal/server/extension-auth.ts) and
  [password lifecycle](../apps/portal/server/account-password.ts).
- [Portal routing](../apps/portal/src/App.tsx) and
  [account navigation guards](../apps/portal/src/AccountProfile.tsx).
- [Creation](../apps/portal/server/content-store.ts),
  [native bootstrap](../packages/shared/src/draft.ts),
  [collaboration](../apps/portal/server/collaboration.ts) and
  [collaboration persistence](../apps/portal/server/collaboration-store.ts).
- [Publication](../apps/portal/server/document-publications.ts),
  [Document preview state](../apps/portal/src/useDocumentPublicationFlow.tsx),
  [Demo preview state](../apps/portal/src/useDemoPublicationFlow.tsx),
  [content URL routing](../apps/portal/src/ContentLibrary.tsx),
  [Links](../apps/portal/server/document-links.ts),
  [history](../apps/portal/server/document-history.ts),
  [export preparation](../apps/portal/server/document-export-source.ts) and
  [export source types](../packages/shared/src/document-export.ts).
- [Authoring](../docs/authoring-spec.md),
  [distribution](../docs/distribution-spec.md),
  [architecture](../docs/architecture.md) and [testing](../docs/testing.md).

Version-sensitive protocol details were checked against the
[MCP tools specification](https://modelcontextprotocol.io/specification/latest/server/tools),
[authorization specification](https://modelcontextprotocol.io/specification/latest/basic/authorization),
[resource specification](https://modelcontextprotocol.io/specification/latest/server/resources),
[official TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/) and
[Antigravity's official connection documentation](https://antigravity.google/docs/mcp).
Normative protocol rules take precedence over competitor-specific configuration.

## 2. Approved-scope traceability

| User requirement | Updated plan coverage |
| --- | --- |
| Agent Connections page in account menu | Companion sections 1/7; 216-06b, 216-10, 216-10a and 216-10b. |
| Multiple independent named connections | Companion section 2; AgentConnection/grant/credential model; 216-03, 216-06a and 216-12a. |
| Agent-specific setup including Antigravity | Companion sections 1/7; 216-10, 216-31 and multi-client acceptance. |
| Tool selection and visible access | Companion section 4 with all 18 tools; 216-04, 216-06b, 216-10a and request-level checks. |
| Existing role restrictions | Main invariants; companion section 3; per-target mixed Owner/Member cases. |
| OAuth as primary sign-in | 216-03 through 216-09; exact connection resource, consent and currentness checks. |
| Optional personal tokens | 216-09a and 216-10b; one-time secret, fixed authorization, expiry/replacement and no OAuth refresh. Optional for users, included in release implementation. |
| Complete 18-tool release | Main section 5, 41 implementation checkpoints, domain gates and final release checklist. |
| Preserve other agents' work | Main working rules, focused owned-path edits and isolated test/database/port requirements. |

Account/token management remains portal functionality, not additional MCP tools.
There is one backend implementation with multiple nonsecret profile resource
URLs, not a server process per configuration.

## 3. Findings corrected during the audit

The findings below concern missing or contradictory instructions in a plan.
They are not claims that the unimplemented MCP server has runtime vulnerabilities.

| ID | Priority | Finding | Correction and evidence location | Status |
| --- | --- | --- | --- | --- |
| A01 | P2 | Recovery and artifacts required an OAuth grant even for standalone personal-token credentials. | T15, operation ledger and 216-27a/28 now use a connection-bound issued-authorization discriminator: OAuth grant/family OR PAT credential/replacement lineage. Initial PAT recovery is defined; replacement visibility remains D07. | Closed |
| A02 | P2 | Early authorization checkpoint 216-12a demanded actual artifact/receipt checks while gating their prerequisite serializers. | 216-12a is explicitly primitive verifier/dispatch fixture acceptance. Real status/image/export/resource/receipt restrictions are required downstream in 216-30/32. | Closed |
| A03 | P2 | Current policy intersected with immutable issued ceilings could restore a removed tool when later re-added to the profile. | Main invariants, 216-06a, companion section 5 and acceptance require monotonic remaining approval/revocation tracking. Remove -> re-add tests cover both old OAuth and PAT credentials. | Closed |
| A04 | P2 | T09/T10 required native target digests that no MCP read promised to return. | T04 and 216-13 expose server-computed editable-node guard DTOs. 216-22 requires an MCP-only fetch -> edit journey; immutable sources receive no mutable guards. | Closed |
| A05 | P2 | T16 expected appearance/font review inputs that clients could not discover through the 18 tools. | T16 and 216-28 perform existing export review internally, freeze resolved context separately from client request identity, and test stale appearance plus exact replay. | Closed |
| A06 | P2 | Existing-media reuse required a verified reference without defining how agents obtain or resolve it. | T04/T18 return permitted SourceRef/node locators; T08 and 216-20 define the resolver, reject bare asset IDs and preserve selected derivative/Crop/marks. No hidden handoff API or nineteenth tool is assumed. | Closed |
| A07 | P2 | Account-owned connection management could be hidden by current zero-Organization onboarding routing. | 216-06b and companion section 1 require the account route outside that guard, with last-membership-loss/zero-Project acceptance. | Closed |
| A08 | P2 | Connection-management backend recovery lacked an outcome-unknown UI/Check/navigation contract. | 216-06b/10a and companion section 5 require exact management proposals, read-only Check, absent/committed/conflict reconciliation and same-actor navigation guards. Management receipts remain separate from T15. | Closed |
| A09 | P2 | The export step named a prerequisite artifact migration without assigning it to a checkpoint. | New 216-27a owns reservation/lease/finalization/expiry schema, constraints, purge, fresh-install and backup coverage; 216-28 explicitly depends on it. | Closed |
| A10 | P3 | Main plan preserved pending management proposals through account changes while the companion required their disposal. | 216-10a now preserves private proposals only within the same actor; account change disposes private UI/late results, with owner-authorized receipt recovery. | Closed |
| A11 | P2 | T03/T04/T05 promised user-openable exact-source citations, but current Publication previews live in component state and no step implemented their URL entry. A current editor or API JSON URL would not meet the promise. | New 216-13a owns URL-initialized existing private readers, login/reload, unshared Publications, immutable history and explicit stale Draft handling; 216-15/18 depend on it. Both kinds require browser acceptance without creating a public Link. | Closed |
| A12 | P2 | Global selected tools/Projects plus mixed current roles did not define whether a later Project role promotion enabled an old credential's action. The no-unapproved-expansion wording could be implemented in two different ways. | The second audit exposed the choice explicitly. The subsequent user decision selects live current roles within approved tools/Project mode: promotion/rejoin resumes still-selected rights on valid credentials without approval. Main/companion and tests now agree; explicit restrictions remain separate. | Closed; promotion choice accepted |

Additional clarifications recorded without silently deciding Open policy:

- D03/D04 now explicitly own OAuth reconnect/family cutover and revoked-row
  reauthorization semantics; they are not inferred from PAT replacement.
- A connection spanning Owner and Member Projects has per-target enforcement,
  not one elevated connection-wide role.
- Private enqueue/revocation boundaries distinguish future output from bytes
  already queued/delivered; no claim to retract content is made.
- Image previews, original-containing exports and original-media reuse are
  distinct permission paths with explicit consent and equivalent-read tests.
- PAT labels/clientInfo do not establish verified agent/device identity.
- The second audit clarified how conditional D06 browser proofs would work.
  The subsequent user decision rejects extra Ossie action confirmations, so the
  active plan removes those proof requirements and retains machine validation,
  role/source/revision checks and exact recovery for OAuth/PAT automation.
- Export chunks use custom resource URIs/templates with standard URI selection,
  rather than invented top-level range fields. Resource/template listings are
  authorized or intentionally empty; private browser delivery remains separate.

## 4. Areas checked and retained

### Scope, packaging and dependencies

- All 18 distinct tool contracts remain present; no required feature was
  deferred to a separate public release.
- Package import direction keeps database/authority code in the owning server.
- Named connection URLs are served by the same MCP handler and must match
  canonical protected-resource/audience checks.
- New prerequisites are assigned to concrete small checkpoints.
- Exact-source private portal citation entry has its own bounded checkpoint;
  existing modal previews are reused instead of assumed to be durable routes.
- The early fixture-versus-later actual-domain gate is now explicit.
- OAuth issuer/provider and Bun compatibility remain a required preliminary
  proof, not an assumed SDK feature.

### Authorization and connection lifecycle

- OAuth and PAT remain independent credential kinds sharing effective access
  enforcement, with portal/extension/collaboration separation.
- Connection policy, issued ceilings and remaining approved rights are distinct.
- Discovery filtering does not replace direct-call/source/resource enforcement.
- Permission increase cannot broaden old credentials; explicit restriction
  cannot be undone by refresh, preset change or remove -> re-add.
- Revoke one credential, one OAuth family, and a whole connection are distinct
  operations. Other named connections remain unchanged.
- No raw PAT recovery through management receipts or MCP T15 is promised.
- Account-owned management remains reachable after Organization access loss.

### Application and data behavior

- Creation supports populated Documents and runnable Demos, truthful provenance,
  native IDs and atomic initial History/Audit/media/receipt state.
- Cold Draft admission, shared room serialization, live fanout, ownership
  currentness and commit-before-apply remain required.
- New prose/Highlight semantic commands cannot widen raw Yjs authority.
- Tool inputs can be obtained through the promised MCP surface; exact native
  guards and media locators no longer depend on undisclosed application APIs.
- Publication review/source invariants and existing Link roles remain.
- Receipts/artifacts reauthorize current private result fields and credential
  lineage instead of replaying previously authorized data blindly.
- Export supports existing Draft/Publication sources and all three formats,
  bounded private delivery, actual saved-file evidence and assigned storage.
- Selected history and Before/After comparison integrity remain distinct.
- No new public analytics events, visitor tracking or public download Links.

### User interface and validation

- Setup cards include required clients and disclose actual configuration limits.
- One-time token display and ordinary management outcome-unknown states have
  separate complete acceptance requirements.
- Per-Project role reasons, source boundaries and helper dependencies are visible.
- Existing shared components, design references, themes, narrow layouts and
  zoom/focus requirements remain part of acceptance.
- Test ownership uses a dedicated database and isolated process/media/browser
  resources, rather than disrupting other agents or development.

## 5. Remaining implementation gates, not unresolved audit defects

All D01–D08 product policy decisions are now accepted, including the final three
recommendations approved on 2026-11-18. The earlier Open-policy notes below are
historical and superseded by section 11. No product approval remains pending.
Provider compatibility, exact engineering contracts and actual acceptance remain
implementation work; the user explicitly instructed us not to start yet.

Also required before claiming release readiness:

- A proven maintained OAuth provider with actual Bun/local-account integration.
- Exact numeric limits and schema contracts frozen in their owning steps.
- Actual new MCP UI references and visual acceptance; no MCP frames were
  inspected merely by writing or auditing this plan.
- Implemented migration/service/tool/client tests and actual supported-client
  access. No local HTTPS or external client compatibility was exercised here.
- Supported PDF renderer/file delivery and crash/cleanup behavior.

Unresolved choices block their dependent implementation behavior. They do not
prevent independent scaffolding, investigation or other approved work.

## 6. Validation record and result

Documentation validation covers:

- Exactly 18 unique T01–T18 tool contracts, with companion permission coverage.
- 41 unique implementation checkpoint IDs, including added substeps.
- Acyclic explicit dependencies and required task/acceptance/dependency fields.
- Local Markdown target existence, balanced code fences and whitespace.
- Accepted new-scope wording versus still-Open decision records.
- Scoped diff review for plan/index/spec/audit files only.

Completed documentation checks reported: 3 planning/audit documents, 18 tools,
41 checkpoints, acyclic dependency references, 71 existing local link targets,
8 decision records and 12 corrected finding dispositions; zero validation errors.
The subsequent policy discussion resolves A12's promotion choice explicitly.
Scoped whitespace validation also passed. These counts describe documentation,
not executed application tests.

Independent reviewer rechecks cleared the substantive protocol/auth/domain and
user-flow findings after correction. The small account-change wording conflict
was then reconciled consistently in both documents.

## 7. Requested second audit — 2026-11-17

The second pass independently revisited source-level domain fit, protocol/auth,
UI journeys and dependencies. It found A11 and A12 above; both are addressed in
the plan. A11 assigns implementation that was missing. A12 makes an unresolved
security/consent choice explicit rather than pretending it was approved.
The two conditional-approval/resource-wire clarifications are recorded above;
they remain within existing required features and do not add another MCP tool.

Reviewers confirmed current Publication previews are opened from local React
state; existing history/editor URL routing does not provide exact Publication
selection. An active Link preview also cannot stand in for an unshared
Publication. This is why 216-13a is real assigned work rather than a documentation
URL-generation task. SDK/provider and actual browser/client acceptance remain
implementation evidence still to obtain.

That audit retained one release, all 18 tools, existing worktree and role
restrictions, with 40 checkpoints before the subsequent global sign-out addition.
Required source-reading, authorization,
recovery, preview and delivery checks are assigned; no code was implemented in
this audit. Decisions still Open in section 5 require resolution before their
dependent behavior is built.

## 8. Subsequent user policy decisions — 2026-11-17

- D01: one Organization; All projects by default, including current/future
  accessible Projects (confirmed by the user's direct answer); optional Selected
  mode. Credential ceilings preserve the chosen mode instead of snapshotting All.
- D02: all current 18 tools/source capabilities selected initially; users may
  deselect. Role-blocked tools remain selected but inactive. Initial approval
  explains Draft/history, original-containing export/reuse and public sharing.
- D03: proposed timings accepted subject to proper standards. OAuth rotation,
  PKCE/resource binding and fresh checks remain required; exact durations are
  product configuration for MCP credentials, not changes to portal/extension login.
- D04: portal logout keeps MCP; password change/recovery invalidates MCP and
  requires fresh sign-in while named settings remain. Current roles/membership
  stop/resume still-selected access; no approval for ordinary role gain/rejoin.
- D05/D06: any compatible client; no additional Ossie browser confirmation for
  authorized publish/Link actions. Client prompts are not an enforcement dependency.
- D07/D08: the user requested simpler explanations, not acceptance of file/receipt
  retention, the earlier 1 GB allowance or token duration/replacement limits.
  Those details remain Open; optional personal-token support remains release scope.

The explicit restriction ratchet still applies. In particular, All -> Selected
ratchets old remaining approval to Selected; later returning configuration to All
does not restore those old credentials. This is different from ordinary role or
membership changes under an unchanged approved selection.

**Result:** no further actionable P1/P2 plan defect identified after correction.
The plan is complete as a planning deliverable, with the named policy and
feasibility gates above. It is not a statement that implementation is ready to
ship, that Open choices are approved, or that runtime tests pass.

No application code, dependencies, database, secrets or unrelated working-tree
changes were modified. Application test suites were not run for this
documentation-only update and plan audit.

## 9. User lifecycle/token follow-up — 2026-11-18

- Manual-token duration/limits are accepted: 7/30/90 days, 30 default, five active
  per connection, no permanent tokens. Atomic counting includes an issued token
  whose one-time reveal response was lost and excludes expired/revoked tokens.
- Password changes/recovery revoke MCP credentials. Otherwise connections remain
  valid under existing expiry, permission and explicit-revocation rules; routine
  automatic OAuth refresh is not an account-wide logout.
- The user explicitly requested portal Sign out everywhere. New 216-30a assigns
  backend/UI/acceptance for all of the initiating user's portal/extension/MCP
  credentials and pending authorization, including the current portal session.
  Configurations remain; other users are unaffected. This is planned, not shipped.
- The new step covers issuer cutover races, deliberate terminal self-revocation
  and recovery after fresh sign-in. Old-cookie 401 cannot establish absence and
  must not trigger another global revoke after new sessions were established.
- Deletion ends the old account's access permanently. A newly created account
  has no inherited credentials or authority. No new account-deletion UI/API is
  added by this plan. The user's subsequent instruction excludes temporary
  disable/re-enable functionality entirely from MCP requirements.
- At this follow-up, recovery-record retention, export retention and predecessor-
  result/cutover were still Open. The subsequent explicit 30-day approval below
  supersedes the recovery-duration portion of this historical note.

This follow-up updates the plan to 41 checkpoints and preserves all 18 tools in
one release. Documentation validation is not runtime acceptance.

## 10. Explicit recovery-retention decision — 2026-11-18

The user approved keeping action recovery records for 30 days and requested
that all agreed choices be reconciled before implementation. Main D07, the
atomic recovery contract, 216-11, companion management/recovery requirements
and acceptance now specify 30 days from terminal completion/failure. Status
reads/retries never extend it; cleanup cannot purge live work, change native
content/history retention or bypass the deadline through native receipt replay.

This accepts the detailed receipt lifetime, not indefinite minimal-marker
retention. After-expiry duplicate protection remains an explicit D07 decision;
no cleanup implementation may make an old operation appear safely absent and
admit a duplicate action. File expiry/storage budget and replacement recovery
remain release decisions. The user explicitly removed temporary account disable/
re-enable functionality from MCP scope: no related hooks, schema, UI or tests
are required. All previous approved
scope/defaults, token durations, revocation rules and global sign-out stay intact.

This is a documentation reconciliation, not another full source/runtime audit
or authorization to start implementation. The release still has 18 tools and
41 implementation checkpoints in the existing worktree.

## 11. Final three recommendations approved — 2026-11-18

The user approved all three remaining recommendations and explicitly prohibited
starting implementation. Main plan, companion and index now record:

- Export files expire after 24 hours; use configurable server-wide storage limits
  with no reserved per-user allocation. Source content/downloaded copies remain.
- Detailed receipts expire after 30 days; only minimal used-request identifiers
  remain until account deletion, without private request/result content. Expiry
  must not allow duplicate execution or native-receipt recovery of expired details.
- Linked replacement preserves named settings, activates atomically while retiring
  its predecessor, has no overlap and can recover only unexpired still-authorized
  results within original/new approval and current permissions. Independent
  credentials inherit nothing; fully revoked connections require a new connection.

All product policy choices are accepted. Earlier Open-policy entries are review
history, not current blockers. The 18-tool/41-checkpoint single release is unchanged.
Only documentation is updated; no implementation, dependency installation, provider
spike or runtime acceptance is performed. Await the user's instruction to start.
