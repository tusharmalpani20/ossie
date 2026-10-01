# Accepted product decisions — 2026-09-30

> Historical decision record. The [2026-10-01 decisions](accepted-decisions-2026-10-01.md) supersede conflicting choices here, including public-link slugs, publication appearance, extension instance connection, and live collaboration.

This page records the user's decisions for the new Ossie application. It is a
product target, not a claim of shipped behavior. Where older design documents
still say **Open**, this page settles the choices listed below. Unrelated open
questions remain open.

## Membership

- Organization Admins create copyable invitation links and send them manually;
  Ossie does not send email. Each link is single-use, expires after seven days,
  and fixes the invited Organization role at creation. To offer another role
  before acceptance, revoke it and create a new link. After acceptance, an
  Admin can change the member's role through normal member management.
- Do not add a product-specific invitation rate-limit feature now.
- After Project ownership transfer, the former Owner remains a Project Member.

## Sharing and analytics

- Start with public Shared Links only, with optional expiry and immediate
  revocation. Saving a Draft never changes an already shared Publication.
  Repointing/republishing existing links is deferred.
- Initially collect per-link views, step progress, and completion. Keep those
  analytics until the owning Project is purged. Do not collect typed text,
  IP-based identity, or a persistent visitor profile for analytics.
- Apply the Organization's current theme and font to the app and public viewing
  surfaces. Do not add theme snapshots to Publications for this slice.

## Deletion and recovery

- An Organization Admin or Project Owner may delete a Project. Immediately
  block access to its Shared Links and embeds. Soft-delete the Project and
  owned Documents, Demos, Media Assets, analytics, and audit data; purge them
  after 30 days. Restoration resumes previously active, unexpired Links and
  embeds; independently revoked or expired Links stay unavailable.
- An Organization Admin or Project Owner may delete a Document/Demo and
  unreferenced Project media. Project Members may edit and upload but may not
  delete those items. Apply the same 30-day soft-delete window to Document/Demo
  deletion. Links and embeds to a deleted Document or Demo are blocked until
  it is restored; previously active, unexpired Links then resume. Protect media
  referenced by retained drafts or Publications until their owning retention
  rules permit physical removal.
- Keep the seven-day invitation expiry and 30-day soft-delete duration in one
  deployment-wide policy configuration, enforced by the server.
- No self-host operator UI or built-in backup workflow now. Those are deferred.

## Extension capture

- Select an Ossie instance, Organization, Project, and Document/Demo destination
  before recording. Save each accepted click/capture action to **that instance
  immediately**. A step is shown as saved only after the instance confirms it;
  Finish finalizes the capture and opens its Draft rather than starting one
  bulk upload.
- Keep only unconfirmed actions locally for recovery. An uncertain result must
  be checked, then retried with the same stable operation identity so it cannot
  create a duplicate. Pending actions survive popup closure and browser restart
  and remain bound to the original instance and Project. Do not transfer them
  on instance switch. Discard requires an explicit warning and must not erase
  already confirmed server content accidentally.

## Scope

These decisions do not add AI, profile/password reset, edit locking, operator
features, or a new analytics identity system. Implementation must still verify
authorization, tenant isolation, immutable Publications, and secure media
access. Existing wireframes express the target flow; they are not runtime proof.
