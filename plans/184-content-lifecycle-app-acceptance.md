# Actual App Content Delete/Restore acceptance — slice184

Close the remaining mounted App integration gap for populated Documents and
Demos. Slice087 already has real HTTP/SQL/collaboration coverage; its modeled UI
checks do not establish actual App confirmation, Deleted collection and reopening.

Use two independently selected native cases and existing production controls.
Seed synthetic populated Content, one immutable Publication and one active Link
through authorized APIs before baseline pins. Native More → Delete, exact title
confirmation, confirmed Done, Deleted collection → Restore, confirmed Done and
Active editor reopening must make exactly two lifecycle writes. Inspect both
dialogs at1280/390 with settled focus and visible44px actions.

No database migration, dependency, permission or product change is planned.
Owner/Admin management remains required; anonymous Link JSON and protected media
must transition200 → generic404 → identical200. No public collector is opened.
Verify lifecycle1→2→3 (migration057 default1), Project+1 per action, two sealed
actor/UUID receipts and linked Audits. Existing synced peer must close4004 on
Delete; a fresh peer after Restore must sync the original generation/canonical
state. Draft/History/native containers, originals/thumbnails, Publication/Link/
claims and their earlier operation rows remain exact.

References: Document Delete `yOw2r680tH`/`eTkR_NDDMV`, Demo Delete
`X7_sW2uggX`/`MKqZToRSnX`, Restore `LH38SBWG33`/`r_ijbwAXl8`, Deleted collection
`kcO6ndGz8a`/`tdZbDvxMzN`. Root inspected the matching confirmations at both
widths; named source, dependency counts,30-day retention, exact title and shared
purple branding govern comparison. Reuse shared controls; no restyling anticipated.

Freeze fixture/source for review and Portal type check before native execution.
Use bounded existing browser runner, named fresh profiles and guarded local
synthetic schemas. Owner reports authoritative exits and exact cleanup receipt;
root independently verifies schema/lease/storage/profile/process cleanup and
personally inspects PNGs. Run `bun run check` after both cases pass. Record
failures and qualifications without converting this checkpoint into whole-app
completion. Preserve unrelated user edits. Commits remain local under the
recorded remote-push denial; installed-extension and PDF capacity boundaries
remain unchanged.

## Actual App acceptance — 2026-10-10

New `apps/portal/server/content-lifecycle-mounted.test.ts` exercises the built
App with real HTTP/PostgreSQL/collaboration. No production source change is
needed. Selected Document51071 passes1/249 and selected Demo82564 passes1/250:
`/tmp/ossie-content-lifecycle184-document-editor-native.log` and
`/tmp/ossie-content-lifecycle184-demo-native.log`. Each makes exactly two native
lifecycle POSTs through More/title/Delete/Done and Deleted/Restore/Done, then
Active/Edit. Exact receipts, proposal/receipt SHA, linked Audits, lifecycle1→2→3
and Project+1 per action pass. Ordinary generation/revision, full Draft/History,
native identity, media claims/assets/original/thumbnail bytes and earlier immutable
Publication/Link/operation rows remain exact; no analytics collection occurs.

An existing peer remains connected before Delete; its first close is4004 with
the deletion reason. Automatic reconnect may then receive1002 because deleted
Content cannot upgrade. Fresh post-Restore peer syncs the original generation
and canonical/native state. Anonymous Link JSON and original/thumbnail reads
transition200→generic404→identical200; Demo additionally checks media metadata.
Document's unsupported bare media-metadata route is excluded from successful
pause/resume claims. API capture/Publication/Link setup is qualified separately
from native lifecycle actions; no installed extension, expiry, purge or race
acceptance is implied.

Root reviews actual Doop confirmations and deleted-library references, then
personally inspects final desktop/narrow Delete and Restore captures and reopened
editors. Named source, counts, retention warnings, exact title focus and44px
actions fit. Runtime retains dependency chips in Restore rather than the static
retained-source card. The narrow Document Restore label wraps within its action;
the deleted collection and reopened narrow Demo stage require ordinary vertical
scrolling. No whole-page narrow visibility or full design-matrix claim follows.
Evidence roots:
`/tmp/ossie-content-lifecycle184-evidence-NETi3R` (Document) and
`/tmp/ossie-content-lifecycle184-evidence-uTgK7e` (Demo).

Initial selected failures were fixture mistakes, recorded without product fixes:
authorization/exchange used different test origins (setup410 before browser);
the scalar close code overwrote first4004 with later reconnect1002; and native
Edit uses local state rather than updating the bootstrap `contentEdit` URL hint.
The fixture now uses the actual listener origin, production local-awareness
provider, complete first-close history and observable editor state. Pre-run
review also corrected unsupported Document media metadata and unsettled geometry.
Final Portal96243 passes; independent reporting review finds no remaining issue.

Root independently verifies exact cleanup after every run. Passing receipts
`/tmp/ossie-content-lifecycle184-document-green-observer.json` and
`/tmp/ossie-content-lifecycle184-demo-green-observer.json` exit0: main72/latest072,
leases0, fixture-family schemas0, exact storage/profile absent and15 observed
process identities independently absent per case. Required workspace67179 exits0
with all four type checks and both builds, existing chunk-size advisory only:
`/tmp/ossie-content-lifecycle184-workspace.log`. Broader current release acceptance
and recorded installed-extension/PDF/remote-push boundaries remain; the goal
continues. This checkpoint is local.
