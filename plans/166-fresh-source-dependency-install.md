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

## Verified checkpoint

Fresh copier profile `7ab0f220` passes14/79 after meaningful missing-profile RED.
The provisioned default stays unchanged; fresh source requires neither dependency
directories nor portal prebuilds and does not inspect omitted unsafe aliases.
Process helper `22a9d53c` passes three actual Linux regressions: exited parent with
a descendant holding stdout, normal dual-stream completion and output overflow.
Deadlines cover exit and pipe EOF; owned groups retire and collection settlement
is bounded. Timeout/output-limit failures do not retain partial child streams;
that diagnostic limitation is explicit rather than a new product claim.

Actual opt-in acceptance60150 passes1/21463 on Linux x64/Bun1.4.0 in43.41s.
Most assertions are source/entry conservation checks, not separate user journeys.
An initially empty private cache acquires206 locked packages in4.96s, with frozen
lockfile, ignored lifecycle scripts and copyfile backend. Eight documented/global
configuration paths are absent; no inherited credential/proxy/app variables reach
the children.21,107 installed entries are inspected, and aliases resolve inside
the fresh copy. This is the stated non-adversarial current-host precondition, not
a general guarantee that arbitrary operator configurations are disabled.

Actual Sharp0.35.5/libvips8.18.7 encodes/decodes an independently specified7×5 RGB
image with exact pixels. Copied-root bun run check passes all four typechecks and
both builds.72 generated output byte receipts include manifest assets/fonts,
entry files, brand/icons and byte-exact installed font and copied Unicode notices.
1,051 copied source-file digests stay unchanged during execution, including
manifests/lock; original dependency directory identities stay unchanged. This
does not recursively hash every original installed dependency file.

Evidence: /tmp/ossie-fresh166-evidence-PGers6/proof.json and install/sharp/check
stdout/stderr logs; /tmp/ossie-fresh166-live-final.log. Cleanup confirms owned
riiDfe root removed after subprocess retirement. No database, browser, application
entry or native extension grant was used. The first dispatch failed because Bun
treated a separate --config value as a dependency; equals-form valued flags fix
that fixture syntax. Its command logs/cleanup remain separately retained under
/tmp/ossie-fresh166-evidence-1Y8pdk. It is not a failed locked dependency graph.

Final original-workspace required check61496 passes
(/tmp/ossie-fresh166-final-check.log), with the existing Vite chunk-size advisory
only. Root independently recomputed all1,051 original source digests after the
final check: zero changes from the successful snapshot. The exact owned root and
all three recorded subprocess PIDs are absent. Subsequent changes record this
evidence in documentation only.
No clean OS provisioning, startup/TLS, PDF sandbox, installed extension, supported
platform matrix or whole-application release completion is claimed. Crop remains
the unfinished feature integration; the full goal continues with local commits.
