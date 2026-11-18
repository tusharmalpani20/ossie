# Ossie MCP implementation ledger

The [release plan](216-ossie-mcp-release.md), [Agent Connections specification](216-agent-connections-spec.md) and [plan audit](216-ossie-mcp-plan-audit.md) define the single release. This ledger records implementation and verification on the existing main worktree. The complete catalogue and browser flows are available in the existing Bun server when MCP is configured. See the [setup guide](../docs/agent-connections.md).

Tool-list notifications were exercised against disposable Ossie connections
using real installed clients and personal access tokens. VS Code 1.146.0
refetched on both removal and restoration. Cursor 3.10.20 and Antigravity App
2.32.1 refetched on removal. Codex 0.170.0 kept its list in a running thread by
default and refetched on the next turn with `mcp_tool_list_changed` enabled.
Claude Code 2.1.327 refetched automatically in the two-turn headless probe,
although that run still sent the previous tool declaration to the model stub
on turn two. Claude web and desktop connectors were outside this check.
The live HTTP suite covers subscription and legacy SSE delivery in both
directions, isolation, and stream closure after revocation.

## Workspace and verification boundary

Main started clean at `38294340`. The existing development listeners on ports 4000, 5173 and 5174 stayed in place. The newest existing application migration was `076-demo-screen-crop-removals.sql`. MCP has its own migration runner and migrations 001–009. The normal development watcher cannot apply them. All MCP fixture changes were confined to disposable schemas in the dedicated local test database. TLS, HTTP, provider and Doop viewer probes used dedicated ports. Code and test commits were staged by explicit file list.

## Checkpoint ledger

Paths beginning with `mcp/` in the ownership column are relative to `apps/portal/server/`. Verified backend entries refer to isolated SDK, SQL or native checks. They are not claims about the final portal or supported external clients.

| Step | Status and evidence | Owned code and commits |
| --- | --- | --- |
| 216-01 | Verified workspace inventory, listener isolation and migration boundary. | Preflight and initial ledger `701b2a22` |
| 216-02 | Verified catalogue, policy and exact connection authorization contracts. External client acceptance is tracked in 216-32. | `packages/mcp/src/policy.ts`, `52e9fb82` |
| 216-03 | Verified Bun with the official MCP v2 SDK over Streamable HTTP and an existing Ossie login with Better Auth 1.7.25. A prior `oidc-provider` probe warned Bun was unsupported. Jmondi did not preserve RFC 8707 resource indicators in code and refresh flows. | Provider/SDK regression fixtures, `dd708ff1`, `fdde639f` |
| 216-04 | Verified strict tool inputs, exact SourceRefs and SDK per-request discovery and dispatch. Unexpected domain errors return safe messages. | `packages/mcp/src/`, `cebcd633`, `66a78ea1` |
| 216-05 | Verified existing Project authority, role changes, exact resource and bearer separation. | `mcp/authority.ts` and existing Project lock seam, `89e097d1` |
| 216-06 | Verified schema migration, normal startup and authorization after restoring a PostgreSQL data-only archive of the MCP tables. Full deployment restore qualification remains separate. | `mcp/migrations/`, `89e097d1`, `0442417c`, `b2b5a941` |
| 216-06a | Verified owner-only independent profiles, All/Selected policy, management receipts and revocation after Organization access loss. | `mcp/connections.ts` and management routes, `b6bd109b`, `553302eb` |
| 216-06b | Verified account-menu entry, named connection wizard, default All Projects, selected Project and tool policy, invalid input, and exact recovery after lost create response. | Agent Connections and navigation, `6d099cbe`, `64d72d5c` |
| 216-07 | Verified exact metadata, bounded dynamic registration and client metadata URL registration using a synthetic HTTPS metadata document. Its pinned fetch checks public address, TLS hostname and redirect refusal. Actual Codex CLI automatic CIMD and explicit dynamic registration passed. Other client metadata and operator preregistration acceptance remain open. | `mcp/oauth-metadata.ts`, provider and metadata client, `ab7495ff`, `b3c93321`, `3eec1aac` |
| 216-08 | Verified existing-account browser sign-in, return to owner-bound consent, one-use answer, denial, wrong-account refusal and status-only recovery. The approval uses the authorized Organization’s current theme. | OAuth browser routes and consent UI, `fdde639f`, `58fbc409`, `3eec1aac`, `8d6ae29c`, `64d72d5c` |
| 216-09 | Verified opaque credentials, S256, exact-resource exchange and refresh and rotated-family revocation. Replay on one connection preserves the other. Connections added after startup can authorize. | MCP OAuth provider and SQL adapter, `fdde639f`, `d85882a3`, `0b5848a0` |
| 216-09a | Verified one-time PAT reveal, concurrent cap of five, masked metadata, immediate predecessor cutover and invalidation of pending issuance on credential changes. | MCP PAT service and receipt routes, `ff5f4f9b`, `34549b9c` |
| 216-10 | Verified connection list/detail, setup URL, per-grant management, error/retry and owned connection revoke after last Organization membership removal. | Agent Connections, `7014e69a`, `35621733`, `6d099cbe` |
| 216-10a | Edit permissions saves additions and removals for all active OAuth sign-ins and personal tokens on the connection. Current role and membership checks still apply. If a previously selected Project becomes accessible while the form is open, the owner reviews the refreshed selection before saving. | Credential view and Agent Connections, `35621733`, `6d099cbe`, `dbd72dc3`, `bc646813`. Coverage in `connection-management.test.ts`, `provider-compatibility.test.ts`, and `agent-connections-mounted.test.ts`. |
| 216-10b | Verified token issuance, one-time reveal, authorized MCP request and revoke. Replacement and lost-secret recovery have focused real-PG tests. | Agent Connections and personal token routes, `6d099cbe`, `7014e69a` |
| 216-11 | Verified exact proposal/connection/credential lineage, 30-day terminal receipts, used-ID markers, lost-reply recovery and shared transaction rollback. | MCP operation ledger, `e0278a61`, cleanup `599daa5c` |
| 216-12 | Verified physical isolated HTTP and TLS proxy wiring, canonical Host, body/deadline/admission bounds and private output checks on all 18 bindings. The normal Bun entry mounts the complete catalogue, readiness and maintenance together. | `mcp/transport.ts`, `mcp/http-routes.ts`, `mcp/application.ts`, `2670b0ef`, `53e18b44`, `ac4b911f`, `f930c019`, `b2b5a941` |
| 216-12a | Verified real OAuth/PAT directory calls and wrong-connection rejection. A declared large transport fixture verifies further chunks stop after revocation. Full composed lifecycle matrix remains open. | Transport and provider integration fixtures, `2670b0ef`, `53e18b44` |
| 216-13 | Verified visible exact Draft/Publication/History snapshots, stale Draft detection, node-level continuation and authorized native edit guards and media reference locators. Native Draft edits preserve immutable Publication text. | Source/projection/page services, `70b547e9`, `e4c1deb3` |
| 216-13a | Verified exact saved Draft, Publication and History citations across login and reload, stale Draft recovery, wrong-account separation and membership removal. Uses existing Document/Demo readers. | Private citation service and readers, `c2ed9410`, `487d8403`, `64d72d5c` |
| 216-14 | Verified T01 and T02 through SDK. Selected excludes another same-Organization Project. Native membership and tenant filters apply. | `mcp/directory-tools.ts`, `392ee79c`, `553302eb` |
| 216-15 | T03, T04 and T05 discovery and native Published source reads verified. Latest Published search, exact-source fetch data and slim immutable metadata are implemented. Verified end-to-end results and private reader entry in the mounted browser and Codex tests. | `mcp/source-search.ts`, `mcp/source-tools.ts`, native scoped-search fields, `516dbe3f`, `f930c019` |
| 216-16 | Verified explicit gated Draft search and reads, no silent fallback, visible text and scoped continuation. Verified end-to-end results and private reader entry in the mounted browser and Codex tests. | Source search, source/page services, `70b547e9`, `e4c1deb3`, `516dbe3f`, `f930c019` |
| 216-17 | Verified T06 and T07 with mixed native Document/Demo Link, analytics, public ingestion, exact UTC scope and retained revoked-Link reports. | `mcp/distribution-tools.ts` and native aggregate seams, `114db366`, `a35e65e9` |
| 216-18 | Verified T17 native History listing, selected exact snapshots and validated immediate predecessor in bounded comparisons. Verified exact portal History URL in the mounted browser. | `mcp/history-read.ts` and native History readers/projections, `43e5d923` |
| 216-19 | Verified shared collaboration owner lease, headless bounded serialized turns, independent rooms and cancellation. Native Document fixture also verifies live peer fanout and Undo. | Collaboration service, `8af235b4`, `2c2a2da4` |
| 216-20 | Verified T08 populated/blank Document creation, generated IDs, native History/Audit/media and atomic replay. | Document creation service and SDK binding, `1170a91a`, `cd0b8b5a` |
| 216-21 | Verified T08 playable Demo creation and atomic replay. Annotated Document screenshot reuse in a Demo screen is rejected because the destination cannot preserve its marks. Compatible images retain their Crop and exact derivative. | Demo creation service and SDK binding, `5627f83b`, `cd0b8b5a` |
| 216-22 | Verified T09 native typed cold/live Document editing with peer and exact operation recovery. | `mcp/document-edit.ts`, edit bindings and native collaboration persistence, `2c2a2da4`, `01a44d36` |
| 216-23 | Verified T10 native typed Demo screen/overlay editing with exact operation recovery. | `mcp/demo-edit.ts`, edit bindings and native Demo services, `05dd5859`, `01a44d36` |
| 216-24 | Verified T15 pre-body running state, exact recovery and cross-connection denial. The complete factory registers receipt guards for all mutation families. | `mcp/operation-status.ts` and binding guard registry, `cd0b8b5a`, `01a44d36`, `f930c019` |
| 216-25 | Verified T11 native availability checks without publishing, including stale Draft, missing media and invalid Demo navigation. | `mcp/publication-review.ts` and native review, `844ba087` |
| 216-26 | Verified T12 exact Document and Demo publishing and native/MCP atomic recovery. | `mcp/publication-write.ts` and native publication transactions, `46ddcef5` |
| 216-27 | Verified T13/T14 native Link create and revision-bound revoke for both kinds, exact canonical Publication and real anonymous access withdrawal. | `mcp/link-write.ts` and native Link transactions, `1281e7f4` |
| 216-27a | Verified artifact reservation, lease, atomic metadata/receipt state, retention, cleanup and private storage budget. | MCP migration 009 and private artifact store, `92c17566`, `599daa5c` |
| 216-28 | Verified T16 real PDF and packaged HTML/Markdown, standard URI-range reads, real authenticated download, private bytes and revocation before the next HTTP chunk. Mounted lifecycle and direct Codex resource byte delivery verified. Other external host file delivery remains unverified. | Export store, runner, resource/download routes and renderer, `3b3ee703`, `eaf54ec3`, `599daa5c`, `6dfb7988` |
| 216-29 | Verified T18 exact Draft/Publication/History images from native crop and annotation rendering, including rendered derivative bytes distinct from the original. Static delivery rejects animated sources. | `mcp/content-image.ts` and fixture, `8e6c9b4d` |
| 216-30 | Verified password change/reset, grant family and pending approval invalidation, global portal/extension/MCP sign-out, ordinary logout behavior and post-login recovery in isolated fixtures. Scheduled maintenance and clean restart are wired into normal startup. Remaining external client lifecycle acceptance is tracked below. | Account password/reset and global security routes plus MCP lifecycle, `dd2544f0`, `0b5848a0`, `34549b9c`, `58fbc409`, `e7d81ca2` |
| 216-30a | Verified Account Security action with a lost response, fresh sign-in and exact read-only recovery preserving the new session. | Profile security and recovery UI, `17e81c06`, `64d72d5c` |
| 216-31 | User and operator guide, built-in setup cards and official multiple-client references are available. Use the client matrix below to qualify tested configurations. | `docs/agent-connections.md`, `packages/mcp/README.md`, `6d099cbe` |
| 216-32 | Verified normal HTTPS startup, all 18 live bindings, mounted browser scenarios and actual Codex CLI/app-server acceptance. External client checks are listed separately below. | `mcp/mcp-http-live.test.ts` and test lane registration, `f930c019` |

## Portal verification

The user selected the existing Ossie pages as the design reference. Agent
Connections reuses the workspace account menu, theme and font mappings,
shared Dialog, Button, Field, Select, Checkbox and RadioGroup controls. No
new shared primitive was needed. The mounted Agent Connections browser
checks cover the six saved themes at 1280, 390 and 320 pixels, actual Chrome
200% zoom, keyboard focus return, empty, loading, retry, invalid input and
permission loss. The OAuth consent and exact citation readers were also
exercised in all six saved themes. The visually inspected outputs came
from the real built App with a private PostgreSQL fixture.

The pre-change Workspace Shell suite reported a narrow-width overflow in
its existing responsive account/Organization menu case. Its other three
cases passed, including its independent six-theme menu check. That shell
failure was observed before these changes, outside the new MCP route.

## Client acceptance

| Surface | Evidence and remaining qualification |
| --- | --- |
| Official SDK and mounted protocol transport | All 18 bindings are discoverable. Real native integration cases cover reads, writes, operation replay, role/scope denials and private bytes. Actual startup uses a TLS proxy and retains credentials after restoring MCP table data. |
| Codex CLI and app-server 0.169.0 | Disposable local profiles connected using automatic CIMD and explicit DCR, existing Ossie sign-in and S256 OAuth. Called all 18 tools, including exact edit receipt recovery and real anonymous Link revocation. Verified exact citation HTTP, authenticated export download and MCP byte-range resource delivery. No user Codex configuration was edited. |
| Claude web and Claude Code | Setup references verified against Anthropic documentation. Cloud browser acceptance and an installed isolated Claude Code CLI were unavailable. |
| Cursor | Official configuration and setup documented. An authenticated disposable editor session was not exercised. |
| Antigravity | Official remote configuration documented. An authenticated disposable client session was not exercised. |
| VS Code / Copilot | Official HTTP setup documented. Copilot authentication and tool/file delivery were not exercised in an isolated editor profile. |
| Deployment | Runtime and local migration/restart exercised. MCP table data-only restore passed. A whole-fixture schema restore hit the existing ULID operator ambiguity. Public deployment and full deployment restore remain unverified. |

## Verification results

| Lane | Result |
| --- | --- |
| `bun run check` | Typecheck, 3,071 fast tests and all three production builds passed. |
| Isolated integration | 141 tests and 2,798 assertions across 33 server files, including native password and extension sessions, collaboration, publications, Links, analytics and search. |
| Mounted browser and exports | 15 tests and 543 assertions across five files. Includes six themes, native 200% zoom, keyboard focus, real OAuth and sign-out recovery, exact readers, private delivery and sandboxed Chromium PDF. Browser coverage for account and readers is in `89a5856a`. |
| TLS startup and restore | 1 system test and 20 assertions. Real TLS with the normal portal entry, all 18 discoverable IDs and surviving token authorization after restoration of the disposable MCP table data. See `b59e5027`. |
| Installed Codex | All 18 successful tool calls through the real CLI app-server for both registration paths, with native SQL and browser checks against disposable data. |

The original development listeners continued responding on ports 4000,
5173 and 5174. All test mutations were confined to dedicated fixture schemas.

## Project creation through MCP

`create_project` is available when a named connection has **All projects**,
the **Create project** tool, and **Project creation** data access. Existing
connection policies and the default preset exclude this permission. The tool
uses the connection’s Organization and native Project creation, ownership,
and audit rules. It commits its MCP receipt in the same transaction.

The live system check enabled the tool for an already authenticated connection,
observed the tool-list update on both protocol versions, created a Project,
recovered the same receipt on retry, and removed the permission again. The
combined native Project and MCP integration suite passed 60 tests. The
updated Agent Connections and consent browser suites passed on desktop and
narrow layouts. `bun run check` passed with 3,072 fast tests.

## Customer Onboarding walkthrough

An isolated normal Bun instance ran the full journey on a real Project
created by MCP. The same previously issued token received a list-change
notification after permission approval and discovered the new tool. All 19
tools were invoked successfully through the authenticated MCP endpoint.
The journey covered an edited Document, a three-screen Demo with a
reused screenshot, Draft and Publication search, exact reads and History,
private HTML/Markdown/PDF bytes, and recovery without duplicate writes.
An unrelated Project credential could not fetch the Publication. Revoking a
separate test Link blocked anonymous access and left both walkthrough Links
active.

Chromium opened the signed-in Project and exact Publication citations, read
both Document steps, and finished the Demo. The Project, content, and Link
analytics reported two starts and two completions from those browser visits.
The first harness run used an incorrect public Demo API path and its selectors
missed the sign-in screen and numbered Document headings. The corrected
rerun passed. The walkthrough proxy does not forward collaboration WebSockets,
so the public readers and exact snapshots were verified there. Native live
room editing and concurrent collaboration passed in the isolated integration
suite. Antigravity and the Codex client refresh retest remain separate.

## Implementation audit — 2026-11-18

- Management requests now time out and offer exact status recovery. Switching
  Project selection cancels pending directory pages, and collection pagination
  retains or restores keyboard focus.
- Editing tools or permissions preserves temporarily unavailable Projects.
  Connection owners can explicitly remove selections still unavailable at save
  time. Existing credential restrictions remain in effect.
- Older OAuth sign-ins are reachable from the connection detail. Private
  browser exports check the current OAuth grant on every chunk, including
  idle expiration. Maintenance removes expired consent requests and code
  approvals in bounded batches.
- `bun run check` passed with 3,071 fast tests. The isolated MCP run passed 31
  integration tests, four browser tests, and the TLS startup and MCP data
  restore test. The mounted application was inspected on desktop and narrow
  layouts with all six themes exercised by the browser suite.

The external authenticated client checks in the acceptance table and a full
deployment restore remain open. The TLS check restored the MCP table data in
an isolated fixture.

## Portal approval for existing credentials — 2026-11-18

Edit permissions lets connection owners apply the reviewed policy to explicitly
selected active sign-ins and personal tokens. Migration 010 keeps the original
issuance snapshot and records the latest portal approval. Removals narrow every
credential at save. Grant lifetime, current roles and exact recovery still apply.

The same OAuth access token and personal token gained the approved tools in the
isolated provider test. Unselected, revoked and foreign credentials, refresh,
removal and exact replay were checked. The mounted browser exercised the approval
picker with keyboard input and the same personal token. Desktop and 320px
renders were inspected. The full check, 31 MCP integration tests, four browser
tests, and the TLS startup and MCP data restore test passed.

The follow-up audit kept pending OAuth consent valid through approval-only
saves and limited approval to credentials bound to the current server URL.
The portal now offers recovery for stale credential selections, including a
way to save without granting access if the list cannot refresh. It reloads
the latest settings after a stale policy conflict. Integration and mounted
browser regressions cover these paths.

### Apply saved permissions to all active credentials

The updated D09 makes **Save permissions** apply the reviewed policy to all
active OAuth sign-ins and personal tokens on that connection. The portal
has no per-credential picker in this dialog. Existing credentials keep
their sign-in, secret, and expiry. The update applies on save, including for
connections with credentials created under the earlier selective policy.

### Screenshot uploads and Demo overlays

The follow-up expands the catalogue to 20 tools. `upload_screenshot` uses
the native Project Media Library, its validation, deduplication, audit, and
storage cleanup. The operation ledger provides exact upload recovery and a
receipt reference for attaching the image to a new Draft in the same Project.
An existing connection owner can enable the tool and **Screenshot uploads**
without replacing the credential. Draft authoring supports native Highlights
and Markdown Text notes both at creation and on existing screenshot Screens.

Live verification used the existing Codex OAuth sign-in on the local Ossie
instance at port 5173. It uploaded two real Ossie screenshots, built and
privately published **Find your guides and analytics in Ossie** in **Aussie**,
and verified image bytes, exact retry, stale edits, and publication contents.
The private publication played through both hotspots to **Demo complete**.
The first Guide bubble can cover part of a nearby Text note in desktop playback,
where a separate notes list also exposes the note. Uploads are limited to
700 KiB decoded, 24 megapixels, and any smaller deployment limit.

### Complete authoring follow-up

The catalogue now contains 24 tools. Discovery, layout inspection, scoped
Library references, structural edits, screenshot editing, and guarded Document
redaction were exercised against isolated PostgreSQL. On the live Aussie
Project, the existing Codex OAuth connection privately published a five-screen
branched Demo and a three-step Document. Browser playback reached both Demo
endings. Codex retrieved the Document HTML archive and verified its checksum
and black pixels inside the synthetic test-secret region. Live test permissions
were scoped to Aussie and the original connection policy was restored afterward.

| Checkpoint | Evidence | Local commits |
| --- | --- | --- |
| Discover and inspect | Exact-source browse, matching node IDs, layout geometry, and Project tool availability | `421f0839` |
| Create and edit structure | Native Drafts, cross-chapter moves, independent duplicates, links between Demo screens, and reviewed removals | `c1560901` |
| Upload and edit screenshots | Binary transfer, scoped Library attachment, crop impact, marks, and reviewed Document redaction | `c1560901`, `68815d91` |
| Review and publish | Rendered previews, actionable validation fixes, native private reader, and exact exports | `421f0839` |
| Verify end to end | `bun run check` with 3,074 fast tests, 35 MCP integration tests, focused browse and preview assertions, 2 mounted browser tests across six themes, 2 HTTPS system tests, and both live Codex publications | `c1560901`, `68815d91`, `421f0839` |

The MCP Demo bitmap is a layout preview with native bubble placement geometry.
The linked private reader is the reference for exact CSS, text flow, and
interactive playback. True redaction uses the Document Step workflow.

### Authoring follow-up audit

| Checkpoint | Fresh verification and fixes |
| --- | --- |
| Discover and inspect | Codex created the first Project in an empty Organization, then discovered all 24 tools. Search returned the exact edited Step. History layout now resolves added and removed annotations and their citations focus the owning native Step. `864930aa` |
| Create and edit structure | A fresh Codex run on an isolated mounted instance created and edited a branched Demo and a three-step Document. Stale native Undo now refuses to overwrite a later MCP screenshot edit, including an edit that later restores the same values. `377bc788` |
| Upload and edit screenshots | Exact source attachment preserves crop and Document marks. Tests checked first-frame pixels, readable Moonstone overlays, saved Guide pointers, redaction, and credential-scoped binary progress. Expired UUID-only recovery keeps returning `gone`. `8dbba916`, `6a51fab0`, `4ad14c12`, `0f12e844`, `452965d5` |
| Review and publish | The fresh Codex test published both kinds, opened their synthetic public Links anonymously, revoked both, and confirmed anonymous reads were denied. It downloaded a checksum-verified private Document export. The existing Aussie Demo reached both endings in the live reader and its Document screenshot zoom rendered. |
| Verify end to end | Codex exercised all 24 tools on the mounted instance with a disposable token. Its existing live OAuth connection passed read-only tests on the original publications. Checks passed for 3,074 fast tests, 37 MCP integration tests, 44 mixed native history tests, three mounted browser scenarios, and two system scenarios covering HTTPS restart and list-change notifications. The browser scenarios covered six themes, OAuth, permissions, and private citations. |

Claude Code 2.1.327 originally hid five tools because it rejected a top-level
union in their advertised input schemas. It exposed all 24 after the
compatibility fix, while the SDK still enforces the exact argument contracts.
Claude refetched after a permission change, but its next model request in
that conversation still carried the removed tool. This was a local real-client
probe with a loopback model stand-in. `d79d1301`

Fresh desktop acceptance is still open. VS Code's isolated agent host reported
`policy-context-unavailable` before it sent an MCP request. Cursor's isolated
profile required sign-in. Antigravity was signed out for this pass. Their
earlier refresh observations at the top of this ledger remain historical.
