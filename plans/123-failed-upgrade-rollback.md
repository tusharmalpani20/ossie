# Failed upgrade rollback — slice123

Status: verification underway; the complete application goal remains active.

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
