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
