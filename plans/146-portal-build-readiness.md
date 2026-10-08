# Built portal dependency readiness

Purpose: make `/api/ready` refuse an incomplete live portal installation even
when its index survives. No product UI, tenant/schema/migration, credentials,
authority, media mutation or new dependency. Governing product, distribution,
architecture and self-hosting release requirements were read. No Doop frame is
applicable to this internal generic readiness response; no operator UI is added.

Enable installed Vite's standard build manifest. A read-only artifact probe
reads bounded regular index/manifest files, validates the index entry/import
references and safe local `assets/` paths before access, binds actual index module
and stylesheet URLs to that entry, then checks every declared JS/CSS/chunk/font
file is regular, nonempty and readable. Copied public files are outside the Vite
manifest; no arbitrary import execution, foreign fetch or integrity/hash claim.
Fail with existing generic `portal_build_unavailable`503; do not disclose paths
or parser/native failures. A restored coherent build can recover without restart.

Construct one artifact probe in the production entry. Keep one pending task until
actual filesystem settlement, including an expired call; late success never turns
an expired request ready and repeated checks cannot accumulate native handles.
All dependency checks share the existing3s deadline, ordered SQL→collaboration→
media→portal. Expose production probe through the existing internal readiness
response boundary; retain existing dependency failure precedence and health.

Meaningful RED: copy actual built output to an owned temp root, remove an actual
index-referenced JS/CSS file and expect readiness503 while the current index-only
check falsely returns200. Never mutate real dist. Verify loss/empty/directory,
restoration, imports/fonts and index/manifest disagreement with real filesystem
checks; bounded invalid/path cases and single-flight expiry get focused tests.
Existing readiness fixtures must become coherent synthetic built artifacts,
not a bare HTML fallback. Actual emitted output must pass. Run relevant tests,
required check, exact owned cleanup and small local commits. Broader operating
system disk-full/stalls, copied-public availability, atomic deployment, supported
platform/TLS/install recipe and all remaining application acceptance stay open.

## Implementation and evidence

Local `19e58e5` enables Vite's `.vite/manifest.json` and the bounded, sequential
read-only artifact probe. `d8453e1` creates its owner once in production and adds
it after media under the same3s deadline. `.vite`/`assets` must be real directories
whose observed device/inode identities remain unchanged; final files use
nonblocking/no-follow opens. Pathname checks remain non-atomic: this establishes
live availability, not immutable deployment integrity or complete race containment.

The actual built-output RED returned200 after its copied HTML-declared entry
script was removed. A source-review parent-symlink gap was separately reproduced
(200 instead of503) before adding directory checks. Focused final22818 passes
14/111 for existing readiness priorities, deadline/late success, malformed/bounded
metadata, actual index disagreement, shared expired owner, parent symlinks, and
synthetic static/deferred import files/styles. Tests are saved in `f4ef530`.

Actual emitted-artifact acceptance passes10/148: real HTML-derived script/CSS
missing/empty/directory/inaccessible files, private manifest loss and actual font
loss return only generic503, then the same probe recovers200 after exact-byte
restoration. Ten owned temp copies are exactly removed; real dist bytes remain
unchanged. Actual Vite output has one bundled script and no imported chunks, so
an initial nonexistent-import test assumption was replaced by real manifest loss;
graph coverage remains explicitly synthetic. Tests are saved in `7419915`;
logs `/tmp/ossie-portal-build-146-{red,parent-red,focused-final,final2}.log`.

Final required check59582 passes with existing chunk warnings; log
`/tmp/ossie-portal-build-146-final-check.log`. Copied public files, corrupt but
nonempty assets, full disk/network-filesystem stalls, atomic installation and
supported deployment remain unverified. No DB/browser/tenant mutation or operator
UI was added, and this does not establish a complete self-hosted release.
