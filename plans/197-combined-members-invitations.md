# Combined Organization membership page

User approved Members/Invitations tabs above the collection, one Invite member
modal, and removal of the permanent creation/result and first-teammate panels.

Both existing URL tab values now render one actor/Organization-keyed owner.
Search and pagination parameters remain URL-backed; old invitation links still
open Invitations. The sidebar has one Members entry, active for either tab.
Shared Tabs and Dialog reuse existing UI controls and semantic themes.

Creation and its result live in the same modal, using the existing operation
UUID, GET-only uncertain-outcome checks, fresh authorization and revocation.
Pending/unknown states block dismissal and guarded navigation. Saved unconfirmed
creation opens the modal on mount. Closing or changing tabs clears the raw URL;
recovered Ready identity remains until revocation, while non-Ready recovered
results clear on close so another invitation can be created. Credentials remain
memory-only. Ordinary members still cannot administer the roster/invitations.

Inspected Doop first-member desktop/narrow SZesrvRxGi/-6pACy6i7U and failure
Z4U10IpjjF, which already show the two-tab hierarchy. Pending/rejected creation
xS2yNjSN4L/XYBoFIf8OH and g1Dkwi-MJz/1gE3vRS30U retain role and failure fields.
The user-approved modal replaces those older full-page creation compositions;
original frames remain preserved. Existing first-member onboarding is removed
only in the embedded combined collection, retaining the actual Admin row.

Read-only independent review identified replacement-after-recovery and nested
modal focus cases. Managing a created invitation closes creation before opening
collection revocation. Confirmed non-Ready revocation clears retained identity;
a fresh collection read does the same only for an explicitly matching non-Ready
row, never absence from filtered/paged results. Final independent review found
no remaining regression in these paths.

`bun run check` and `git diff --check` passed. The isolated E2E server was rebuilt
and restarted with current assets. Actual browser inspection at 1550px and
390px verified the populated one-Admin roster, empty invitation collection,
tab/URL switching, single navigation entry, modal opening from both tabs,
default Member role, Escape and Close dismissal, and focus return to Invite
member. The narrow modal fits without horizontal document overflow. Existing
last-Admin guard remains visible; duplicate onboarding/create/share panels are
absent. Temporary verification tabs and viewport override were cleaned up.

No invitations were issued or revoked in the user's Organization. Success,
uncertain-operation recovery and revocation retain the existing API/controller
paths and were reviewed, but were not exercised through real mutations in this
UI verification. No database or server behavior changed. The unrelated shared
capture test edits remain outside this commit.
