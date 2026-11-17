# Ossie MCP implementation ledger

Release contract: [Plan 216](216-ossie-mcp-release.md) and
[Agent Connections](216-agent-connections-spec.md).

## 216-01 — Workspace preflight

Verified on 2026-11-18. The existing `main` worktree started clean at
`38294340`. Previous MCP review agents had finished. The most recent
migration is `076-demo-screen-crop-removals.sql`. The developer backend and
frontends were listening on ports 4000, 5173 and 5174. The probes used their
own loopback ports. The repository's test target guard validated the local e2e
database before creating a disposable fixture schema and account.

## 216-02 — Accepted policies and engineering contract

In progress. The 18 tool IDs, capability labels, Project selection modes,
current Project role boundary and restriction intersection are recorded in
`packages/mcp/src/policy.ts`. Domain/source authorization still belongs in
the server. The required client matrix remains in Plan 216. Any client that
requires unavailable interactive sign-in will be reported separately.

## 216-03 — SDK and OAuth provider proof

In progress. Bun 1.4.0 ran a real Streamable HTTP discovery and tool call using
the official MCP server and client SDKs at 2.4.0. Its Web Request API uses
`createMcpHandler(...).fetch(request)`. A stateless legacy transport instance
cannot be reused across requests.

A disposable fixture used the existing portal signup and
`readPortalSession` against a dedicated test schema. Via the real
`oidc-provider` 9.15.0 login and consent interaction APIs it exchanged
authorization codes with S256 PKCE for opaque credentials. Two simultaneous
grants for one account and client produced distinct grant IDs and exact
resource audiences, and both tokens remained resolvable. The fixture used a
separate temporary HTTP listener, in-memory provider state and a synthetic
approval handler. The provider warns that Bun is an unsupported runtime, so
it is not selected as the production issuer by this probe. Single-server
mounting, persistent token lineage, the production consent UI, client
registration and refresh races remain unverified.

The Bun-compatible Jmondi 5.0.0 candidate implements authorization codes,
PKCE and revocation, but its packaged authorization-code and refresh flows
do not carry RFC 8707 resource indicators. Better Auth OAuth Provider 1.7.25 passed a reproduced Web Request fixture
with existing portal login, native dynamic client registration, S256, opaque
access tokens, two exact resource bindings and refresh rotation. Its default
refresh replay invalidation is scoped by provider client and user, which
incorrectly revoked the second connection in the initial probe. The checked-in
fixture passes after projecting each Ossie account and resource into a distinct
internal provider subject and portal session identifier. This mapping leaves
the Ossie owner and public OAuth client unchanged. The fixture verifies that
wrong-resource refresh fails and refresh replay on one connection leaves the
other usable. It uses isolated in-memory provider state and actual Ossie SQL
account/session reads. A persistent adapter, same-listener route mounting and
atomic concurrent refresh/cutover remain production work.

## 216-04 — Internal package and tool contracts

Commits `52e9fb82` and `cebcd633` add the catalogue, connection policy,
strict inputs for all 18 tool IDs, exact source and recovery inputs, and
the SDK dispatch adapter. The SDK integration test makes real HTTP calls,
checks per-request discovery and refuses the stale direct call before domain
dispatch. Output schemas and native service DTO validation remain to be
implemented with the respective tools.

## 216-05 and 216-06 — Delegated authority and MCP schema

Commit `89e097d1` shares the existing Project lock and fresh membership
checks with the dedicated MCP principal. OAuth/PAT access is separated
from portal sessions and bound to the exact connection resource. Integration
checks cover wrong connection/origin, transport credential confusion, promotion,
and revocation. The MCP migration runner is deliberately separate from default
application migrations because the running Bun watcher migrates on restart.
A read-only query verified the development database did not apply the MCP
schema. Production startup activation, provider persistence and backup/restore
must be integrated and verified on isolated targets before MCP ships.

## 216-06a — Named connection management

Commit `b6bd109b` adds owner-only list/detail and commands for create, rename,
policy edits and revocation. It stores exact management receipts, defaults to
the agreed Project/tool policy and prunes expired receipts to used identifiers.
Real SQL tests verify duplicate prevention, same-origin enforcement, foreign
owner denial, and revocation after Organization access loss. The portal handler
is not mounted on the development server.

## 216-09a — Personal tokens

Commit `ff5f4f9b` adds backend issuance, masked metadata, exact recovery,
independent revocation and atomic replacement. Integration checks verify
one-time secret reveal, the concurrent five-token cap and immediate rejection
of the predecessor. The portal handler is not mounted yet. OAuth production
routing, cross-credential recovery and password/global revocation integration
still need their owning checkpoints.

## Verification so far

- `bun run check` passed at the connection-management checkpoint with 3,069 fast
  tests and all production builds. The four focused MCP integration fixtures
  passed with 70 assertions after the PAT checkpoint.
- Better Auth's compatibility fixture and pinned development dependencies are
  in `dd708ff1`. Production OAuth routing and persistence remain pending.
- No MCP endpoint or Agent Connections UI is running. Downstream domain tool
  implementations, exports, images, Doop/browser acceptance and real-client
  acceptance remain pending. This ledger does not claim release readiness.
