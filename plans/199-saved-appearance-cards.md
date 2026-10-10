# Saved appearance cards

Replace the thin current-choice summary with two compact read-only cards:
Internal appearance and Published appearance. Each uses the actual saved
preset and font pair, a Current label, existing theme color chips, and saved
metadata. Reuse the existing SavedChoice presentation and appearance-card
anatomy for both Admin and Member views; do not duplicate Member summaries.

Cards consume shared theme/font attributes and semantic tokens. Unsaved preview
choices must not alter the saved cards. No controller, API, authorization,
database or save behavior changes. Two columns on desktop, one on narrow.

Doop narrow appearance frame J8A-WhvGSC inspected: named preset cards, color
chips and clear current-versus-preview distinction. Existing desktop/failure
references and appearance-flow govern state handling. User-approved summary
cards replace the previous current text without changing those controls.

Verification: bun run check and git diff --check passed. Actual desktop (1265px)
and narrow (390px) browser inspection confirmed two columns/stacked cards,
readable labels, font names and swatches, and no horizontal narrow overflow.
Staging Midnight Signal left both saved cards on Ossie Pop; Cancel preview
restored the existing selection without any save. No appearance mutations were
performed. The shared read-only cards remain available to the Member branch;
a separate Member account was not exercised in this presentation check.

The user's manual port-4000 server was preserved. Verification used a temporary
port-4001 instance with the existing isolated E2E database; the instance, browser
tab and viewport override were cleaned up. The manual server needs a restart
to refresh its built asset inventory. Unrelated capture test edits are excluded.
