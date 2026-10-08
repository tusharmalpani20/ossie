# Full App creation and recovery

Status: implementation and acceptance in progress.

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
