# Sandboxed PDF preparation under private temporary capacity

Status: capability probe attempted; inner non-root namespace failed before the
renderer launched. The exact owned temporary mount is cleaned. PDF temporary-full
behavior remains unverified; no capacity proof is claimed.

## Boundary

Read product/product-spec, authoring, immutable distribution, architecture's PDF
renderer, self-hosting temporary cleanup and release proof, and plans076/153/154.
The remaining distinct failure is Chromium's private temporary profile/artifacts,
not the media root. PDF output is a bounded in-memory CDP stream, not a persistent
file in media storage. No temporary-profile failure may authorize source mutation,
image deletion, relaxed tenant checks, automatic download or a sandbox fallback.
There is no new operator UI, retention rule, readiness capacity threshold,
configuration/dependency, migration or platform support claim.

Production `document-pdf-browser.ts` launches with `chromiumSandbox:true` and a
fixed minimal browser environment. Keep those settings unchanged. Installed
Playwright1.63 creates owned artifacts and profile directories using `os.tmpdir()`
in its renderer process before launching Chromium (coreBundle39760/39768). Supply
TMPDIR only to a fresh renderer child before module import. Never change the
parent/global environment, `/tmp`, `/dev/shm`, application media root or OS config.
The browser's existing minimal environment remains unchanged; its explicit
`--user-data-dir` must point inside the exact bounded mount.

## Capability first

The verified153 driver maps the invoking user to namespace UID0. Running Chromium
there cannot satisfy the documented non-root sandbox boundary. Do not use that
unchanged driver, root Chromium, `--no-sandbox`, sudo, subuid changes or installs.

The candidate161 driver creates one fresh owned0700 outer directory and private
user/mount namespaces; it mounts only that owned temporary subdirectory as a
bounded8MiB tmpfs with private propagation/nosuid/nodev/noexec. A second child user
namespace maps outer current UID/GID0 to inner nonzero1000. Exec drops capabilities
for the nonzero renderer account. This single-current-ID mapping needs no new
subuid range. Require exact namespace identities, mapped owner/permissions,
mountinfo/statfs, nonzero UID/GID and CapEff0 before running anything native.
Nested sandbox compatibility remains unverified; Linux mapping semantics alone
are not a Chromium success claim.

The opt-in capability driver is `/tmp/ossie-pdf-capacity161-probe.sh`. It launches
only the production `buildDocumentPdf` against a small literal Text Document,
with no database/HTTP credentials or media dependency. An owned executable wrapper
outside the noexec mount records sanitized launch arguments, UID and PID, then
execs actual `/usr/bin/chromium`. Require no sandbox-disabling flags, private
profile path, actual `%PDF-` output and positive byte count. Assert profile/PID
cleanup before accepting the probe. Keep renderer/launch evidence outside the
bounded mount. The parent must observe explicit successful exact unmount before
removing the outer directory. A failed baseline is a capability/fixture limitation;
stop and report it without bypassing the sandbox or silently changing capacity.

## Later bounded acceptance, only after probe and root release

Use one sole runtime owner after160 has closed. Keep the actual working baseline
and original input/media bytes pinned in the same namespace. Fill only an exclusive
owned filler in the exact mount with bounded page writes until native ENOSPC and
zero available blocks are recorded. Prepare the same PDF through the production
builder and inspect the actual error/cleanup. Do not pass merely because Chromium
fails: baseline and recovery must work under the same non-root sandbox conditions,
and failure must be correlated with actual exhausted temporary storage.

Record whether failure occurred creating Playwright artifacts/profile or after
Chromium started. A pre-launch failure proves temporary preparation refusal, not
native printing failure. Check the existing sanitized error classification without
inventing a special capacity message. No PDF or download is accepted. Await all
owned process/profile cleanup; pending cleanup is not a successful release of
admission. Remove only the owned filler, prove restored capacity, then prepare a
valid PDF from the identical source. Pin source/asset buffers and final cleanup;
check any added integration through real HTTP/SQL rather than claimed replies.

Native renderer proof alone does not prove Portal status UI or SQL/session
admission; existing076 tests cover those separately. Add a narrowly scoped actual
HTTP acceptance only if needed for a distinct failure exposed by this probe.
This preparation does not add a broad browser harness. After eventual
code/test changes, run focused PDF regressions and coordinated `bun run check`;
keep actual capability and proof limitations explicit.

## Capability result — 2026-10-09

Reviewed driver SHA256
`a5d59c870e61676ed5ade5bb45a96644722958c39f294354ca6aca735e6c1649`
passed static shell parsing. Its sole probe attempt exited1 at the inner namespace
boundary: `unshare: write failed /proc/self/setgroups: Operation not permitted`.
The non-root renderer and production PDF baseline never launched. No filler,
ENOSPC, PDF failure/recovery, SQL, browser UI or source change is proved by this run.
The test did not disable the sandbox or retry another privilege path.

The outer driver recorded successful exact unmount and parent cleanup. Independent
read-only inventory confirms no owned probe outer directories or matching mount
targets. Evidence directory `/tmp/ossie-pdf-capacity161-evidence-zjc6H4` is empty
because launch never began; terminal evidence is
`/tmp/ossie-pdf-capacity161-probe.log`. This is a local fixture capability limit,
not an application PDF regression or a release acceptance pass. Remaining
independent application verification continues.
