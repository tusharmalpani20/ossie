# Failed upgrade rollback — slice123

Status: bounded verification complete; the complete application goal remains active.

Purpose: verify the self-hosting contract that a failed migration cannot leave
partially applied schema changes or serve a mixed-schema application. Existing
migrate() applies all pending files and ledger entries in one advisory-locked
PostgreSQL transaction; index.ts awaits it before media maintenance, collaboration
or Bun.serve. Existing startup acceptance covers success and invalid media, but
not a failure after an earlier pending migration has executed.

Use an owned disposable local schema with exact current migrations001–070,
synthetic account/Organization/Project and saved Document/Demo. No application
schema upgrade, runtime dependency, UI change, external deployment or backup
workflow is introduced. Preserve unrelated work. Snapshot all owned table rows
and table/index topology before fault injection, including native Draft/History
and Audit rows. Add an owned conflict index with the migration072 index name,
so071 and072's CREATE TABLE execute before the final index fails. Actual
production entry must exit nonzero without listening or touching its private
media directory. Verify all pending schema/ledger writes rollback and synthetic
application rows remain identical. Remove only the owned fault; rerun the actual
entry and verify current72 ledger/readiness and retained saved content. Stop the
exact child, verify listener/lease retirement and remove only the owned schema,
private temporary env/media fixtures. Never print credentials or private child
network diagnostics.

Run relevant typecheck, isolated PostgreSQL acceptance and bun run check. Record
actual outcomes and any fixes. This is controlled migration-failure evidence,
not unsupported-schema downgrade, backup/rollback of already committed upgrades,
disk-full, network-blackhole, all-supported-platform or complete release proof.
No matching Doop/UI inspection is required for this server-only verification.

## Actual evidence and limits

Actual production-entry acceptance passes1 test/118 assertions. Current001–070
owned schema has synthetic account/Organization/Project and both saved native
Drafts/History/Audit. A deliberate final072 index-name collision fails after
preceding071/072 table DDL; exact owned tables/indexes/all-row snapshots and
001–070 ledger remain identical. Schema-qualified absence confirms both new
operation tables are absent. The child exits nonzero without a listening log;
current index.ts awaits migrate before Bun.serve. Media pathname existence,
directory identity/permissions/mtime and entries remain unchanged.

Remove only the owned control index/table; actual entry then migrates to72,
returns ready200, conserves every preexisting owned table row and serves the same
authenticated Document/Demo Drafts. Stop the exact child; listener is unavailable
and collaboration lease is retired. No private env file is created; the explicit
child environment and isolated cwd prevent fallback to the application URL.
Independent review found and corrected two test-observation gaps: unqualified
to_regclass could observe public fallback tables, and missing/empty media paths
were initially equivalent. Neither is reported as a production migration defect.

Final `/tmp/ossie-upgrade-123-final.log` records the pass and exact owned schema
`ossie_upgrade_123_db08647544b14ee3b9adcf203316f1a4`, with media/temp root
`/tmp/ossie-upgrade-rollback-123-WARrDR`. Both are removed. Independent read-only
observer `/tmp/ossie-upgrade-123-main-final.log` confirms main72/latest072,
zero123 schemas and zero collaboration leases. Required `bun run check` passes
(`/tmp/ossie-upgrade-123-check.log`, existing Vite chunk-size warning). After the
last test-only media assertion refinement, affected portal typecheck also passes
(`/tmp/ossie-upgrade-123-typecheck-final.log`). No runtime/migration/UI change,
remote push or deployment occurs. Existing immutable original media are not
seeded here, so this does not add media-byte conservation evidence. Committed
upgrade downgrade/backup rollback, disk-full/readonly mounts/network filesystem
stalls and complete supported release remain unverified. Full goal stays active.
