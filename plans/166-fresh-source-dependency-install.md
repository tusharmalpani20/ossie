# Fresh source dependency installation and build

Purpose: close the clean dependency install/build gap explicitly excluded by158.
Use the current Linux/Bun1.4.0 runtime and the repository's existing lockfile;
do not add dependencies, update versions or infer a supported platform matrix.
Product, authoring/media, distribution, architecture and self-hosting release
requirements govern this independent work. No application screen changes are
planned, so no new Doop state or UI primitive is needed.

## Source payload

Add an explicit fresh profile to the strict test-owned158 copier, with its
provisioned default unchanged. Omit all dependency directories, portal dist and
its mandatory index/manifest; retain the allowlisted runtime/build/public/license
source. Refuse source symlinks, private configuration and nonempty destinations
as before. Test that fresh copying requires neither dependencies nor prebuilds
and cannot accidentally include them. This helper remains test tooling, not a
new installer or release artifact.

## Actual installation boundary

Create private owned source/cache/config/temp roots. Prove cache, dependencies
and generated outputs are absent, and record manifest/lock/source digests. Invoke
the installed absolute Bun binary in the copied source with a minimal child
environment; inherit no credentials, application config, registry tokens or proxy.
Do not repurpose HOME/CODEX_HOME. Require documented global Bun/npm config paths
to be absent using metadata-only checks, including actual home/XDG locations,
before network dispatch. Refuse if this current-host precondition is not true;
an explicit public registry does not by itself suppress matching credentials.

The installed CLI supports explicit config/cache, public registry, frozen lockfile,
ignore-scripts and copyfile backend. Bun documents global/project config merging
and separate matching registry credentials in [.npmrc support](https://bun.com/docs/pm/npmrc)
and [bunfig configuration](https://bun.com/docs/runtime/bunfig). These justify the
absence guard, not a claim that an empty config disables globals. Use only supported
flags; no blanket script trust, skipped integrity verification or original cache.
Acquire only the existing locked public package graph. Any sandbox network
escalation must name that scoped acquisition and leave original/global installs
untouched. Retain actual failures; do not bypass automatic approval rejection.

## Verification

Run actual frozen install, a native Sharp PNG encode/decode with independently
known dimensions/pixels, and copied-root bun run check. Verify workspace/native
module resolution stays inside the copy, freshly generated Portal manifest/assets/
fonts/brand/notices and Extension manifest/background/popup/sidepanel resources.
Compare emitted font licenses with installed packages and Unicode notices with
copied source. Pin original and copied manifest/lock bytes and original dependency
identity. Install/build subprocesses need finite deadlines, tracked teardown and
exact owned-root cleanup; keep evidence outside removed fixtures. The sole runtime
owner runs actual install/build and final original-workspace bun run check.

Root reviews source, failures and proof before small local commits. This verifies
fresh install/build on this host only: no PostgreSQL startup, TLS, browser UI,
PDF sandbox, installed extension, clean OS provisioning or complete release claim.
Existing Crop policy and other whole-goal gates remain separate.
