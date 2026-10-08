# Live private media directory readiness — slice120

Status: bounded runtime implementation and local acceptance verified2026-10-08; full application goal remains active.

Purpose: stop ready200 after the startup-verified private media directory becomes
missing, a file/symlink, public, or inaccessible to the running process. This is a
runtime service requirement from the self-hosting contract; it adds no operator
UI, storage quota, privacy/retention decision or per-Organization configuration.
Startup's actual write/sync/remove probe remains separate.

Implement a read-only directory probe using current shared MediaStorage root.
Open the exact root without following symlinks, require a private directory,
check read/write/search access under the server account and recheck inode identity.
Do not mkdir, chmod, read private originals, write probe files or alter SQL rows.
Coalesce concurrent filesystem checks and retain an expired pending check until
its actual settlement, since native filesystem calls cannot be forcibly cancelled.
Integrate after current SQL/collaboration checks under their existing shared
three-second deadline; return only generic503 media_storage_unavailable.
Liveness remains independent. Restoration may recover when current checks pass.

Tests: owned0700 filesystem root, missing/file/symlink/public/read-only refusal,
restored success, exact file-byte/contents conservation; readiness status priority
and shared timeout. Require bun run check. No UI or matching Doop frame applies.
Actual full disk/capacity, network-mounted filesystem stalls, actual readonly
mounts, broader resource admission and supported release remain separate; access
checks cannot guarantee any particular upload size or a later successful write.
Native installed capture remains blocked by recorded Chrome permission controls,
not retried or bypassed; continue independent release work. Use focused local
commits and retain unrelated work.

## Verified checkpoints

Local `7880d9e` adds the read-only single-flight media probe and actual entry
integration; `4517e5a` adds focused filesystem/response and actual startup
regressions. Root response red against the prior implementation reproduced
ready200 despite a failed media probe (and the wrong status for a stalled probe),
`/tmp/ossie-media-readiness-120-red.log`. Helper tests were written concurrently
with implementation; no missing-helper red is claimed.

Root settled focused acceptance passes35 tests/234 assertions across real owned
filesystem, response/deadline and subprocess startup configuration tests:
`/tmp/ossie-media-readiness-120-focused-settled.log`. Required final
`bun run check` exits0, `/tmp/ossie-media-readiness-120-check-final.log`, with the
existing Vite chunk-size warning. First non-escalated startup regression could
not listen in the sandbox; the elevated repeat overlapped Vite replacing
`dist/assets` and failed with ENOENT. The final repeat after the build is terminal0
and passes; neither harness condition is described as a product failure.

Actual production entry in a fresh owned PostgreSQL database migrates all72,
performs startup write/sync/remove, reports ready200, observes real directory
mode0500 as media_storage_unavailable503 while health remains200, and recovers
ready200 after0700 restoration. Owned directory remains empty/permissions
unchanged by readiness. Actual entry1 test/29 assertions passes:
`/tmp/ossie-media-readiness-120-entry.log`. The exact owned database
`ossie_startup_089_e6265eb66b6344da945f14d85c470181` is dropped only after zero
users/projects/media/cleanup/backends; child/listener/media cleanup passes.
Independent read-only observer confirms the database is absent, main remains
72/latest072 and collaboration lease0:
`/tmp/ossie-media-readiness-120-main-final.log`. No private test env file was
created and no application data/media was altered.

Filesystem cases cover retained bytes/entries/inode/mode/mtime conservation,
missing root without probe recreation, regular-file/symlink replacement,
public0755 permissions, missing write0500 permissions and restored0700.
Independent review finds no new handle/deadline/priority/ownership defect.
The probe itself never recreates a root, but existing periodic maintenance
independently calls ensureMediaRoot and can recreate one. This slice does not
prove retained-file availability after an operator directory/mount replacement.
Portal-index filesystem inspection remains outside the existing3s dependency
deadline. Full disk, actual readonly mounts, stalled network filesystems, complete
asset checks and supported release acceptance remain required. No operator UI,
Doop surface, dependency, migration, remote push or deployment is added.
