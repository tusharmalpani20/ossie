# Invitation list presentation

The user requested useful invitation rows without exposed internal IDs. Show
invited role, creator name, labelled creation/expiry timestamps and human-readable
status. Do not imply the creator is the recipient; copied links have no assigned
invitee. Use Ready to use/Accepted for the existing ready/used server states.
Keep IDs for keys, operations and exact lookup; remove them from visible list
rows and revoke-confirmation copy. Revoke accessible names use creator/date
context instead. Creator-name/email search remains supported, as does internal
ID lookup for existing recovery routes.

Reduce duplicate result/range text; pagination retains exact ranges/pages.
Revocation consequences remain in the action dialog instead of the list footer.
On narrow screens, stack rows with labelled date details and a full-width action.

Verification: `bun run check`, `git diff --check`, and desktop/narrow browser
review of the existing invitation collection. No invitation was created,
accepted or revoked during this presentation check. Unrelated test edits remain
outside the commit.
