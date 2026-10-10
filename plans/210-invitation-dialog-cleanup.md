# Invitation dialog cleanup

The user flagged the post-creation invitation dialog as needing substantial
cleanup. Keep the current Organization membership flow and seven-day, single-use,
creation-only URL contract.

The success title now identifies a ready link. One concise description explains
private sharing and copying before close. Remove the duplicate success paragraph,
creator audit details and internal invitation ID from the URL-sharing view;
those remain available in the Invitations collection. Keep role, expiry and
status in a compact lavender summary. Give Copy invitation link a full-width
primary action, retain copy success/manual-copy failure feedback, and provide
View invitation and Done actions. Remove Hide URL: closing already discards
the URL. Recovered results still show their identity and explicit recovery
instructions; pending and unknown-operation guards are unchanged.

## Verification

Focused invitation contract checks: seven passed, zero failed, 168 assertions.
Inspected the Doop creation and copied-link references UhUz1SlleQ and
93Ky7cOk_X for role/expiry visibility, action hierarchy and narrow fit.
The tests use independently owned schemas and retire them after the run.
`bun run check` and `git diff --check` pass. Desktop/narrow browser review covers
the entry dialog. The created-link branch is source-reviewed; no new invitation
credential was issued through the user's browser for this layout check.

Unrelated capture-destination-choice test edits remain untouched.
