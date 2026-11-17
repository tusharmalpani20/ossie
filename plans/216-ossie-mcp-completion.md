# Ossie MCP implementation ledger

The [release plan](216-ossie-mcp-release.md), [Agent Connections specification](216-agent-connections-spec.md) and [plan audit](216-ossie-mcp-plan-audit.md) define the single release. This ledger records implementation and verification on the existing main worktree. The backend candidate is composed and can be exercised in isolation. Normal portal startup does not expose it.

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
| 216-06 | Verified isolated schema migration and persistence across issuer recreation. Production migration, backup and startup integration remain open. | `mcp/migrations/`, `89e097d1`, `0442417c` |
| 216-06a | Verified owner-only independent profiles, All/Selected policy, management receipts and revocation after Organization access loss. | `mcp/connections.ts` and management routes, `b6bd109b`, `553302eb` |
| 216-06b | Blocked on authenticated Doop frames. Agent Connections account entry and creation wizard remain open. | Portal UI |
| 216-07 | Verified exact metadata, bounded dynamic registration and client metadata URL registration using a synthetic HTTPS metadata document. Its pinned fetch checks public address, TLS hostname and redirect refusal. Live external metadata and operator preregistration acceptance remain open. | `mcp/oauth-metadata.ts`, provider and metadata client, `ab7495ff`, `b3c93321`, `3eec1aac` |
| 216-08 | Backend verified with actual portal session projection, one-use consent and project/credential security fences. Existing-account sign-in return and consent UI are blocked on authenticated Doop frames. | OAuth browser routes and consent service, `fdde639f`, `58fbc409`, `3eec1aac` |
| 216-09 | Verified opaque credentials, S256, exact-resource exchange and refresh and rotated-family revocation. Replay on one connection preserves the other. Connections added after startup can authorize. | MCP OAuth provider and SQL adapter, `fdde639f`, `d85882a3`, `0b5848a0` |
| 216-09a | Verified one-time PAT reveal, concurrent cap of five, masked metadata, immediate predecessor cutover and invalidation of pending issuance on credential changes. | MCP PAT service and receipt routes, `ff5f4f9b`, `34549b9c` |
| 216-10 | Blocked on authenticated Doop frames. Connection list, details, setup and revoke UI remain open. | Portal UI |
| 216-10a | Blocked on authenticated Doop frames. Permission editing and reauthorization UI remain open. | Portal UI |
| 216-10b | Blocked on authenticated Doop frames. Personal token management and one-time reveal UI remain open. | Portal UI |
| 216-11 | Verified exact proposal/connection/credential lineage, 30-day terminal receipts, used-ID markers, lost-reply recovery and shared transaction rollback. | MCP operation ledger, `e0278a61`, cleanup `599daa5c` |
| 216-12 | Verified physical isolated HTTP and TLS proxy wiring, canonical Host, body/deadline/admission bounds and private output checks on all 18 bindings. Normal startup mounting remains open. | `mcp/transport.ts`, `mcp/http-routes.ts`, `mcp/application.ts`, `2670b0ef`, `53e18b44`, `ac4b911f`, `f930c019` |
| 216-12a | Verified real OAuth/PAT directory calls and wrong-connection rejection. A declared large transport fixture verifies further chunks stop after revocation. Full composed lifecycle matrix remains open. | Transport and provider integration fixtures, `2670b0ef`, `53e18b44` |
| 216-13 | Verified visible exact Draft/Publication/History snapshots, stale Draft detection, node-level continuation and authorized native edit guards and media reference locators. Native Draft edits preserve immutable Publication text. | Source/projection/page services, `70b547e9`, `e4c1deb3` |
| 216-13a | Blocked on authenticated Doop frames. Portal URL entry and exact private reader integration remain open. The backend factory requires a real citation resolver. | Portal exact private Document/Demo readers |
| 216-14 | Verified T01 and T02 through SDK. Selected excludes another same-Organization Project. Native membership and tenant filters apply. | `mcp/directory-tools.ts`, `392ee79c`, `553302eb` |
| 216-15 | T03, T04 and T05 discovery and native Published source reads verified. Latest Published search, exact-source fetch data and slim immutable metadata are implemented. End-to-end citation results await 216-13a. | `mcp/source-search.ts`, `mcp/source-tools.ts`, native scoped-search fields, `516dbe3f`, `f930c019` |
| 216-16 | Verified explicit gated Draft search and reads, no silent fallback, visible text and scoped continuation. End-to-end citation results await 216-13a. | Source search, source/page services, `70b547e9`, `e4c1deb3`, `516dbe3f`, `f930c019` |
| 216-17 | Verified T06 and T07 with mixed native Document/Demo Link, analytics, public ingestion, exact UTC scope and retained revoked-Link reports. | `mcp/distribution-tools.ts` and native aggregate seams, `114db366`, `a35e65e9` |
| 216-18 | Verified T17 native History listing, selected exact snapshots and validated immediate predecessor in bounded comparisons. Exact portal History URL acceptance awaits 216-13a. | `mcp/history-read.ts` and native History readers/projections, `43e5d923` |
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
| 216-28 | Verified T16 real PDF and packaged HTML/Markdown, standard URI-range reads, real authenticated download, private bytes and revocation before the next HTTP chunk. Mounted startup cleanup/restart and external host file acceptance remain open. | Export store, runner, resource/download routes and renderer, `3b3ee703`, `eaf54ec3`, `599daa5c`, `6dfb7988` |
| 216-29 | Verified T18 exact Draft/Publication/History images from native crop and annotation rendering, including rendered derivative bytes distinct from the original. Static delivery rejects animated sources. | `mcp/content-image.ts` and fixture, `8e6c9b4d` |
| 216-30 | Verified password change/reset, grant family and pending approval invalidation, global portal/extension/MCP sign-out, ordinary logout behavior and post-login recovery in isolated fixtures. Normal server scheduling and full composed lifecycle acceptance remain open. | Account password/reset and global security routes plus MCP lifecycle, `dd2544f0`, `0b5848a0`, `34549b9c`, `58fbc409`, `e7d81ca2` |
| 216-30a | Blocked on authenticated Doop frames. Account Security action and exact recovery UI remain open. | Portal UI |
| 216-31 | In progress. Internal package and operator constraints documented. Verified user setup, permissions/reconnect flows and real-client-specific instructions need the mounted UI and acceptance. | `packages/mcp/README.md` |
| 216-32 | In progress. Official SDK discovered exactly 18 live tools and performed authorized calls over a dedicated TLS proxy. Portal visual acceptance, normal activation, external client matrix and the remaining composed acceptance scenarios are open. | `mcp/mcp-http-live.test.ts` and test lane registration, `f930c019` |

## Remaining prerequisites

The Doop viewer opened to sign-in on a dedicated local listener for canvas `nfLcJbOMIl`, Agent Connections desktop frame `lm52t505Sz`. The required authenticated design session was unavailable. The matching desktop, narrow, empty and failure frames must be inspected before implementing the portal screens. There is no new UI acceptance for any of the six themes, 320px, 200% zoom or keyboard interaction. The temporary viewer was stopped without touching existing development listeners.

With design access, implement Agent Connections, existing-account consent and login return, permission and token management, Sign out everywhere, and the exact-source portal reader entry. Verify these in a dedicated browser profile, then connect the real citation callback, enable normal startup and maintenance, and verify migration, backup and lifecycle. The TLS test deliberately exercises discovery and authorized directory calls without supplying fabricated source URLs.

Complete the remaining acceptance and setup docs against live Claude / Claude Code, Codex, Cursor, Antigravity and VS Code / Copilot. Those product clients were not authenticated or exercised. The SDK and synthetic client-metadata fixtures do not establish product compatibility.

## Verification results

Code candidate `6dfb7988` passed the following checks.

| Lane | Result |
| --- | --- |
| `bun run check` | Typecheck, 3,069 fast tests and all three production builds passed. |
| Isolated integration | 141 tests and 2,771 assertions across 33 MCP and affected native server files. Includes password/reset, extension auth, collaboration, native publications, links, analytics and scoped search. |
| Browser lane for exports | 12 tests and 283 assertions. Real sandboxed Chromium PDF and authenticated private delivery. This lane does not replace Agent Connections browser or design acceptance. |
| TLS system lane | 1 test and 12 assertions. Real Bun HTTPS proxy and private HTTP upstream, canonical metadata and all 18 discoverable tool IDs. |
