# Live private media directory readiness — slice120

Status: in progress; full application goal remains active.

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
