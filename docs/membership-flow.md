# Membership, invitations, and ownership

Status: design target for the new Ossie product. This expands [product-spec.md](product-spec.md); it does not claim implementation. The accepted invitation and role choices are recorded in [accepted-decisions-2026-10-01.md](accepted-decisions-2026-10-01.md). Copied invitations require no email sender or external identity provider. Optional Resend delivery adds recipient-bound invitations; see [transactional email](email.md).

## Boundaries and vocabulary

- One deployment hosts multiple Organizations. A User can belong to several Organizations; membership in one grants no visibility into another.
- An Organization has Admin and Member roles. A Project belongs to one Organization and has exactly one Owner plus any number of Project Admins and Project Members.
- The Project Owner, Project Admins and Project Members must also be an active member of its Organization. Organization Admins inherit management access to all Projects without being added to each Project's direct member list.
- A copied invitation link is an **Organization** invitation. It does not automatically enroll the invitee in a Project. A Project Owner or Project Admin can add an existing Organization Member from the Project's Members page.
- Shared Links to published Documents and Demos have their own audience rules. Neither Organization nor Project membership is a substitute for checking a Shared Link's access policy.

## Permission checks

| Action | Allowed actor | Required result |
| --- | --- | --- |
| Create/copy/revoke Organization invitation | Organization Admin | Invitation belongs only to the active Organization and deployment. |
| Change an Organization member's Admin/Member role | Organization Admin | Never leave the Organization with zero Admins. |
| Remove an Organization member | Organization Admin | End their direct Project memberships and Organization access; handle owned Projects first. |
| Add/remove direct Project Member | Project Owner, Project Admin or Organization Admin | Candidate must be an active member of the same Organization. |
| Assign, demote or remove a Project Admin | Project Owner or Organization Admin | Confirm the current direct role before changing it. |
| Transfer Project ownership | Project Owner or Organization Admin | New Owner must be an active member of the same Organization; Project always has one Owner. |
| See Organization members and invitation administration | Organization Admin | An ordinary Organization Member sees only the navigation needed for their own accessible Projects. |

All checks happen on the server for reads, mutations, media, exports, and analytics. Hiding a control is presentation, not authorization. After a role or membership change, open screens refresh their effective access and stop showing private data they can no longer read. An Organization switch clears the selected Project and applies that Organization's theme.

## Copied invitation flow

1. Admin opens Organization Members, with Members and Invitations tabs above the collection. A shared Invite member action opens the creation modal from either tab. The form names the recipient role (Member or Admin), explains that Ossie will **not** send email, and states that the single-use link expires in seven days.
2. Validate before creating: role required, Admin still authorized, and active Organization present. The expiry is seven days after creation. Keep entered values on a server or network error. Pending creation disables duplicate submission.
3. On success, the same modal shows the newly created URL once with Copy link and a non-color copied confirmation. Also show role, creator, creation time, status, seven-day expiry, and where the link leads. Warn the Admin to share it privately. Closing the modal hides the URL permanently. Pending or unconfirmed operations prevent dismissal until their outcome is checked.
4. The list distinguishes ready, used or exhausted, expired, revoked, and unavailable status. A revoke confirmation names the invitation and explains that unopened copies will stop working. While revocation is pending, keep the row and action context visible. On failure or timeout, show the result as **unconfirmed** until a fresh server read proves ready or revoked; offer Retry and refresh. Never announce success from the click alone.
5. Opening the URL checks deployment and token state before displaying private Organization details. Unknown, wrong-deployment, expired, exhausted, or revoked links use a generic unavailable page that does not reveal Organization name or roster.
6. A visitor signs up or signs in and returns to the invitation. Show the Organization, invited role, deployment, and explicit Accept/Decline. An already signed-in User does not silently join. The accept mutation must recheck token validity and current membership, including races with revoke or another accept.
7. On acceptance, create a new Organization membership if the User is not already a member, switch to that Organization, and show its empty or accessible Projects. If they already belong, show **Already a member** and do not change their role; an Admin uses member management for that. Do not automatically grant Project membership. Decline returns to the User's current Organization or Projects without joining.

**Accepted:** the invitation credential is single-use, expires after seven days, and its role cannot change after issuance. Revoke and create a new link for a different invited role. An invitation never changes an existing membership. An Admin can change that member's role through normal role management. There is no product cap on outstanding invitations and no product-specific invitation rate-limit feature now.

## Organization Members page

- Populated rows show name, email, Admin/Member role, active status, joined date, and number of Projects owned. Keep the active Organization visible. Search uses a filtered-empty state distinct from an Organization with no other members.
- The creator appears as an Admin. Every row exposes named Manage role and Remove actions. Opening either action for the last Admin shows the protection warning in the dialog and disables the change; the roster does not repeat the warning. Fresh member details and server-side checks preserve the requirement to retain at least one Admin.
- Change-role confirmation names the person, current and new roles, and the resulting administrative access. Recheck last-Admin and current actor authority on submit. On success, update the row and access indicators; on failure, preserve the dialog selection and show an inline or persistent error. Promotion grants Organization-wide administrative access across its Projects. Demotion ends that inherited access, while direct Project memberships and Project ownership remain as assigned. If the actor's Admin authority changed while the dialog was open, reject the attempted mutation, disable further submission, and refresh into a read-only Member view.
- Removing an Organization member lists Projects they own. If any exist, require ownership transfer for each before removal; do not guess a replacement or silently orphan a Project. A removal confirmation then names the person and states that Organization and direct Project access end. Existing authored Documents, Demos, Media Assets, Publications, and Shared Links remain Project-owned. A definite server rejection keeps the member listed and the dialog open with its reason. After a timeout or lost response, show the removal as unconfirmed and refresh the server's membership state before retrying or claiming that access ended.
- An ordinary Member sees a read-only or restricted state without invitation or role actions. A User removed while viewing the page sees a generic access state with no private roster, counts, or Organization settings.

## Project Members page

- The direct list shows one Owner, Project Admins and Members, plus an explanation that Organization Admins have inherited access. Search and an empty/filtered state do not imply the Project lacks an Owner.
- Add-member picker searches active Organization Members without direct membership. An Admin with inherited access is not offered as a redundant Project Member choice. New users default to Project Member. Owners and Organization Admins can choose Project Admin when adding someone or change an existing role in the roster. Ownership transfer stays separate.
- A Project Owner, Organization Admin or Project Admin can remove a direct Member. Project Admins cannot remove other Admins or the Owner. Confirmation names the person and Project, explains that Project Draft and Media access ends, and says Project content and existing published links remain. Failure leaves membership unchanged and the dialog open for retry.
- A Project Owner cannot be removed through the Member removal action. Transfer ownership first. Transfer selects an active Organization member and confirms that the recipient becomes the one Owner. Existing content and links are not republished. The current screen proposal leaves the previous Owner as a direct Member.
- Removing someone from the Organization also removes their direct Project memberships. If they own a Project, ownership must be transferred first. Apply and verify the Organization removal atomically enough that no Project is left ownerless.

**Accepted:** the previous Project Owner remains a direct Project Member after transfer.

## State and feedback matrix

| Surface | Required visible states and recovery |
| --- | --- |
| Members collections | Loading skeleton that does not claim zero members; populated; true empty where meaningful; search with zero matches and clear-filter action; request error with Retry; generic permission denied. |
| Invitation form | Pristine, focused, required/format error, role selected/open, pending, success with copy, copy failure/manual select, server conflict, network retry, and disabled-by-permission. |
| Invitation link | Ready, copied, used, expired, revoked, revoke pending, unconfirmed failure with Retry/refresh, and privacy-safe unavailable for visitor. |
| Acceptance | Signed-out return path, signed-in pending decision, accepting, accepted, declined, already member, expired/revoked during acceptance, and wrong-deployment/unavailable. |
| Role/ownership/member mutation | Entry, named consequence confirmation, pending, server/network error without closing, success reflected in list, and stale-authority failure if another Admin changes access first. |

For narrow screens, members become stacked cards, forms become one column, and confirmation dialogs become sheets with scrollable content and reachable actions. Labels and errors follow [component-atlas.md](component-atlas.md). Focus moves to the first invalid field or the opened dialog; Escape/Cancel returns focus to its trigger. Loading and reduced-motion states cannot remove essential labels or actions.

## Data relationships and audit

- Organization Membership references User and Organization. Direct Project Membership references User and Project; its Organization is derived and checked against the parent Project.
- Invitation references its deployment and Organization, creator, intended role, token digest, creation/revocation/expiry/use state, and accepting User when applicable. The raw token is shown only in the copied URL and must not appear in audit text or logs.
- Ownership transfer changes the Project Owner and direct memberships as one consistent operation. A last-Admin demotion, last-Owner removal, cross-Organization candidate, stale invitation, or unauthorized mutation fails without a partial role change.
- Persist a durable audit record for each meaningful committed role, invitation, and ownership mutation in the same PostgreSQL transaction. Keep it until the owning Organization/Project is purged. A general Organization activity screen is deferred; Document/Demo content audit has its own history viewer.

## Evidence before implementation is called complete

Use [screen-inventory.md](screen-inventory.md) and [design-reference.md](design-reference.md) for reviewed Doop frames. Browser verification must cover two Organizations on one deployment, sign-up and sign-in return to an invitation, copied-link acceptance, an Admin role change, last-Admin guard, Project Member add/remove, Owner transfer, stale permission, narrow reflow, keyboard dialog/combobox operation, and cross-tenant read/mutation rejection.
