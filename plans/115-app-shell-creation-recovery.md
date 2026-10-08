# Full App creation and recovery

Status: bounded production App creation/recovery acceptance verified locally.

## Purpose and boundary

Plan011 verified the earlier portal creation/recovery flow. Plan107 added Project
overview creation using read-only fixtures; plan113 verified its real queries.
Verify the current production App, ProjectScreen, overview, library and live editor
together. Create a private blank Document or Demo with actual role checks and
atomic initial Draft/History/Audit/receipt persistence. Creation must fulfill the
dialog's promise to open the editor. Opening an existing Recent item retains its
current saved-inspection behavior.

Governing documents: product.md, product-spec.md permission/Project flows,
authoring-spec.md library and shared authoring rules, distribution-spec.md private
Draft versus immutable Publication, and architecture.md typed initial Drafts and
authenticated collaboration. UI follows shared controls/themes and matching
Project overview, blank library/editor and recovery references in design-reference.md.
No new permissions, schema, dependencies or sharing behavior are introduced.

## Implementation and acceptance

Use the existing disposable-schema HTTP fixture, production built App/assets and
one real collaboration service. Guard the private connection's exact loopback
ossie_rebuild destination. Use synthetic users/Organizations/Projects, a named
agent-browser session, and only owned temporary files. Inspect matching actual
Doop frames and native desktop/narrow renders.

Exercise overview creation and the corresponding live editor, then the Demo
library entry. Browser-only transport failure must withhold the initial request
before commitment, leave one frozen operation, permit exact GET absence and an
explicit retry of the same UUID/proposal. A cold absent UUID carries no stored
title/summary and permits an explicit fresh creation after Check. Remove actual
Project membership during unknown recovery; exact Check must clear private
context, restore safe focus and prevent further creation. Verify initial durable
records independently, rather than trusting rendered headings or copied SQL.

If native evidence reproduces the source-observed saved-inspection landing,
correct only creation routing and clear obsolete history/preview selection flags.
Keep existing Recent navigation behavior. Root reviews the test and screenshots,
runs focused acceptance and bun run check, and makes small local commits.

Close browser/service/providers/pools and remove only owned schema/media fixtures
on every path. Preserve unrelated working changes and main application rows.
This does not establish installed extension capture, all themes/devices, lock-wait
authority races, Crop rendering or release deployment. Full goal remains active.

## Verified result — 8 October 2026

Native pre-fix evidence confirmed Overview creation/confirmed-absent retry landed
in saved inspection despite the editor promise. `99ecdac` opens new/recovered
creation in its live editor and clears stale History, Preview and deleted-library
flags. Existing Recent selection still opens saved inspection. Cold UUID-only
absence exposed a misleading Retry label for a new proposal; `fd819a5` reserves
Retry for an in-page retained proposal and offers Create after cold absence.

Root independently ran the full built production Root/App, HTTP, PostgreSQL and
collaboration journey:3 tests/107 assertions pass. Both live editors receive
heading focus and reach All changes saved. Independently declared native Draft,
initial History bytes, matching Audit and actor receipt are exact. Document retry
sends the same UUID/proposal only after actual GET absence. Cold Demo recovery
stores only a scoped UUID and requires explicit creation with a different UUID.
Actual member creation commits before its browser acknowledgement is lost;
actual membership removal then denies receipt status, clears private shell/dialog
and recovery storage, focuses Back to Projects, and retains exact committed
records without another POST.

Desktop1280×800/narrow390×844 screenshots have no horizontal overflow. Root
inspected the actual overview Doop pair JRXt0SoRJx/bfSrwa3Wdf and blank editor
references bm8FgbAFrB/6yfE-vtokJ, then settled actual editor/inspection renders.
Existing combined App/editor composition and its additional scrolling remain;
this routing fix does not claim pixel-identical shell or full visual acceptance.

An earlier pointer action immediately after viewport restoration emitted a trusted
click outside the intended recovery button, with no status request. It did not
establish a product defect. Evidence is retained; final recovery uses native
snapshot-based focus/Enter and asserts the trusted event's exact button label.
Normal creation and Recent entry use pointer interaction. Immediate post-resize
pointer recovery is not accepted by these final tests.

Logs: `/tmp/ossie-app-shell-root-native-115.log`,
`/tmp/ossie-app-shell-final-workspace-115.log` and
`/tmp/ossie-app-shell-root-cleanup-115.log`. Root screenshots use prefix
`/tmp/ossie-app-shell-b37d1478-`; red saved-inspection evidence uses
`/tmp/ossie-app-shell-6ae55297-document-created-`. Agent report is
`/tmp/ossie-app-shell-115-report.md`; its105-assertion results precede root's
heading-focus assertions. Required bun run check passes with existing Vite chunk
warnings. Browser/service/schema/media fixtures are gone; independent observer
confirms no owned schemas, main ledger72/latest072 and collaboration lease0.
All commits remain local; the full ordered goal and Crop integration continue.
