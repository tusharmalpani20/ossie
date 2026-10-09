# Current migration inventory in release fixtures — slice186

Slice185 finds two stale opt-in release fixtures: current source has73 migrations
ending073, but startup failed-upgrade and database-outage checks demand72. Refresh
fixture assertions rather than changing production migration behavior.

Inspect production startup/migration transaction, prior123 rollback/117 outage
evidence and self-hosting required proofs. Derive expected ledger names/counts
from the current sorted SQL inventory. Preserve the deliberate072 index collision
after baseline070: every pending migration must roll back, no listener may start,
saved Document/Demo/table/index/media state must remain exact, and explicit repair
must yield readiness with the exact full current ledger and unchanged saved data.
Retain the necessary collision-file guard; never replace failure/rollback oracles
with merely successful startup. Outage fixture receipt counts must reflect its
actual inventory, while owner-loss/restart/persistence checks stay unchanged.

No product UI, Doop change, dependency, database migration or new operator rule.
Use only approved local isolated owned schemas/processes, strict URL guards and
bounded startup/pipe settlement; preserve main72 and user work. One delegated
owner controls source/runtime. Freeze source for root review and Portal typing,
then run the separately selected actual failed-upgrade case. Do not start an
outage cluster, repeat denied installed-extension/PDF/push actions or broaden
platform coverage in this checkpoint. Root independently verifies exact schema,
lease/listener/process/media-root retirement after the authoritative terminal.
Run required `bun run check` for code changes and record actual evidence/failures
and the still-unrun current outage proof. Make small local commits.
