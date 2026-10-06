# Font notices in portal and extension distributions

Status: implemented and locally verified; no deployment claim.

Local implementation commit: `363f7ea`. Final independent source review found no further concrete defect after fixing unsupported-import omission. The review did not run builds or mutate fixtures; root performed the acceptance checks below.

The themes contract requires installed font license notices in distributed builds. Both application builds currently bundle the ten shared font families without their notices; Document packaged exports already include them. Add one build-only helper alongside the shared UI package that discovers the actual Fontsource imports in shared CSS and copies each installed package's LICENSE unchanged. Both Vite configurations use the same build hook. Emit a small notice index identifying font package and corresponding license file. Missing notices fail the build rather than produce an incomplete distribution.

No schema, server/API, media, permissions, retained history, themes, font selection or UI behavior changes. Reuse installed packages and build tools, with no new dependency. No Doop adaptation or browser-visible change is needed. Test exact package coverage, unchanged installed license bytes, distinct safe output paths and build-hook assets; then inspect both real build outputs and run required `bun run check`. Keep generic code below1000 lines. Independent review, small local commits and precise evidence distinguish build acceptance from deployment or a general legal review. No database, migration, fixture, public write, denied cleanup or push executes; pending capture/crop decisions remain unchanged.

Acceptance: the shared build hook reads actual Fontsource imports and emits `font-licenses/NOTICE.txt` plus ten unchanged package notices in each app's distribution. Missing/empty licenses and unsupported Fontsource import syntax fail clearly. Focused tests pass2/25 (`/tmp/ossie-font-notices-final-090.log`); the initial empty collector failed the coverage test before implementation. Final `bun run check` exits0 (`/tmp/ossie-font-notices-confirmed-workspace-090.log`), with existing bundle-size advisories. Independent byte comparisons confirm all twenty emitted license copies and both ten-family indexes; SHA256 evidence is retained at `/tmp/ossie-font-notices-artifact-proof-090.json`. This verifies the built distribution files, not deployment, HTTP notice routes or a complete distribution legal audit.

## Bounded public notice delivery follow-up

The Bun entry serves assets and brand files but currently sends portal HTML for
font-notice paths. Add a dedicated Request helper and `/font-licenses/*` route
for the generated notice index and bounded Fontsource notice filename grammar.
Serve unchanged regular-file bytes as plain text with `nosniff`; reject encoded
paths, traversal, nested paths, symlinks and missing files with a generic 404 that
does not fall through to portal HTML. Support GET/HEAD without changing font
selection, license terms, tenant routes or build emission. Use synthetic private
temporary files for focused helper tests, then source typecheck and the root's
combined workspace check. No SQL, listener, deployment, credentials or push is
needed; helper acceptance alone is not live HTTP or supported-release proof.

Source verification: a 404-only helper stub fails both focused tests; the final
helper passes 2 tests/38 assertions for exact bytes, GET/HEAD headers and bounded
rejection cases. Portal source typecheck exits 0. The dedicated entry route is
wired; root combined workspace verification and any live HTTP acceptance are
separate. No listener or database work ran for this follow-up.

Root acceptance: the combined focused suite passes23/189 across port preflight
and notice delivery (`/tmp/ossie-port-font-delivery-focused-090.log`). Final
`bun run check` exits0 on handle66473
(`/tmp/ossie-port-font-delivery-workspace-090.log`), with existing bundle-size
advisories. Root reviewed the helper, tests and dedicated route. This verifies
direct Request responses and compiled wiring, not a live HTTP listener or release.
