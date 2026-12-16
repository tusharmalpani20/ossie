# Ossie product specification

Status: design target for the new Ossie repository. The current application is a scaffold; this document does not claim features are shipped. The [2026-10-01 accepted decisions](accepted-decisions-2026-10-01.md) supersede older Open labels; do not infer a new privacy, security, or deletion rule from an older proposal. No AI authoring, generated copy, voice, analysis, or agent features belong in this scope.

## Product promise and boundaries

Ossie records browser workflows and turns their captured steps into a readable **Document** or a guided, clickable **Demo**. A single self-hostable deployment serves multiple Organizations. Each Project owns its content, media, membership, and sharing links. Saved capture assets enter the Project media library. Storage is local at first. Later storage backends must preserve the same Project ownership and access rules.

The first experience starts empty. No migration from the older Ossie database. Registration, sign-in, organization creation, invitations, and project creation happen in the UI. Organization Admins may copy invitation links or send recipient-bound email invitations when Resend is configured. Forgot-password recovery uses single-use, one-hour emailed links. Edit locking and AI remain later work. See [transactional email](email.md) for configuration and security behavior. My profile shows session identity and the current Organization role, and allows an authenticated user to update their own display name (trimmed, 1–120 characters). Authenticated password changes require the current password, a different new password of 8–128 characters and matching confirmation. This browser session remains active; other portal/extension sessions and pending extension approvals are revoked atomically with the password update. Email changes and broader profile editing remain deferred. Live co-editing and presence in Document and Demo editors are accepted initial targets; see [authoring](authoring-spec.md) and the [2026-10-01 decisions](accepted-decisions-2026-10-01.md).

## Vocabulary and relationships

| Entity | Meaning and relationship |
| --- | --- |
| Deployment | One Ossie installation with its own database, media root, and public base origin; hosts many Organizations. Opaque database-backed login sessions need no signing key. |
| User | One local login identity. May belong to multiple Organizations and switch between them. |
| Organization | Tenant boundary for membership, Projects, theme and font selection. Created by its first Admin. |
| Organization Membership | Exactly one active role per User and Organization: Admin or Member. |
| Project | Content and media boundary inside an Organization, with exactly one Owner and any number of Project Admins and Members. |
| Project Membership | User must be an Organization member; role Owner, Project Admin or Member. An Organization Admin has management power without being added to every Project. |
| Media Asset | Project-owned saved screenshot, uploaded PNG/JPEG/WebP/GIF, or derived image; includes MIME type, dimensions, size, origin, uploader, creation time, and usage references. Audio upload waits for an audio feature. |
| Capture Session | Temporary recording against one Project and one destination type; contains ordered candidate events and screenshot assets until saved or discarded. |
| Document | Project-owned ordered reading flow with metadata, blocks, screenshots, annotations, draft, audit events, and Publications. |
| Demo | Project-owned ordered guided flow with chapters, screens, hotspots and CTAs, draft, audit events, and Publications. |
| Draft | Mutable working content. Saving it does not change a Publication already shared. |
| Publication | Immutable snapshot of one Document or Demo at a point in time. New content requires a new Publication. |
| Shared Link | Project-owned public URL with an editable, Project-unique link slug, optional expiry, revocation, one immutable Publication target, and its own analytics. Multiple Links may point to one Publication. The slug is discoverable and is not an access secret. |
| Embed | A presentation of a Shared Link in another website, not a separate publication or analytics identity. |
| Audit Event | Durable record of a meaningful committed Organization, Project, Document, or Demo mutation: actor, timestamp, target, operation, and change summary. Persist it atomically with the mutation. |

Use ULIDs for durable IDs. The installed PostgreSQL `pgx_ulid` type/generator is preferred for database-issued IDs; a client ULID is permitted where an unsaved capture needs identity. Internal IDs and public Link slugs are not access secrets. Login sessions and one-time invitation/extension codes need independent random credentials; do not use ULIDs as session credentials.

## Permission matrix

Legend: A = Organization Admin; O = Project Owner; P = Project Admin; M = Project Member; U = Organization Member without Project membership; V = public viewer using an active Link. A user can be A and O/P/M; apply the strongest applicable permission.

| Action | A | O | P | M | U | V |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| Create Organization | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| Change Organization settings, theme, fonts | ✓ | — | — | — | — | — |
| Invite, remove, or change Organization members | ✓ | — | — | — | — | — |
| Create Project in Organization | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| View a Project | ✓ | ✓ | ✓ | ✓ | — | — |
| Rename Project or edit description | ✓ | ✓ | ✓ | — | — | — |
| Change Project slug, delete or restore Project | ✓ | ✓ | — | — | — | — |
| Assign, demote or remove Project Admins | ✓ | ✓ | — | — | — | — |
| Transfer Project ownership | ✓ | ✓ | — | — | — | — |
| Add or remove Project Members | ✓ | ✓ | ✓ | — | — | — |
| Create/edit Documents and Demos | ✓ | ✓ | ✓ | ✓ | — | — |
| Upload media or save captured media | ✓ | ✓ | ✓ | ✓ | — | — |
| Request deletion of a Document/Demo Draft | ✓ | ✓ | ✓ | — | — | — |
| Delete unreferenced Project media | ✓ | ✓ | ✓ | — | — | — |
| Publish or manage Shared Links | ✓ | ✓ | ✓ | — | — | — |
| View Project analytics and content audit history | ✓ | ✓ | ✓ | ✓ | — | — |
| Restore whole Document/Demo Draft | ✓ | ✓ | ✓ | — | — | — |
| View authorized published content | ✓ | ✓ | ✓ | ✓ | — | ✓ |

Organization Admins can change Project ownership even if not listed on the Project. A Project Owner must remain an Organization member. Removing a user from an Organization also ends their Project memberships and sessions for that tenant. An Organization must retain at least one Admin; a Project must retain one Owner. Reject attempts that break either invariant. Membership and authorization checks are server-side for every route and media request, including exports and analytic details.

**Accepted:** Project Members may edit, upload, and view their Project's analytics and content audit history, but may not delete a Document/Demo, remove Project media, manage Links, or restore a whole Draft. Organization Admins, Project Owners and Project Admins may perform those actions subject to protected references and the 30-day soft-delete policy. There is no separate Unpublish action; revoking a Link stops its public access without erasing the Publication.

## Entry and Organization flows

1. Sign up asks for name, email, and password. Require a password of 8–128 characters; validate email syntax, duplicate email, and mismatched confirmation inline. Show pending submit, server error, and success. On success, create a session and route to create Organization or an invitation acceptance already in progress.
2. Sign in asks for email and password; errors must not disclose whether an account exists. Preserve intended destination after sign-in. Show retry for network failure.
3. Create Organization asks for display name and a readable, deployment-unique URL slug with a suggested value the creator can edit. Creator becomes Admin. Start with no Projects and a clear Create Project action.
4. Admin creates a copied invitation link or enters an optional recipient email to queue an emailed invitation for Organization Member or Admin. Emailed invitations require the signed-in account email to match the recipient; copied links retain their existing acceptance rules. Show role, expiry, copy feedback, used/revoked state, and revoke confirmation. Invitee can sign up or sign in and then accept. Reject expired, revoked, wrong deployment, or already-used invitations with a clear recovery path. An existing member sees **Already a member**; accepting an invitation cannot change their role.
5. Organization switcher shows organizations the User belongs to and Create Organization. Switching clears Project context and uses the selected Organization's theme.
6. Admin member management lists identity, role, status, joined date, Projects owned, and permitted actions. Role changes and removal require clear consequence copy and audit. When the last-Admin rule blocks an action, show identity and the blocker instead of an unusable form, consequence panel or disabled submit action; unresolved-operation status checking remains available. Member dialogs show identity once, use short action labels, and summarize access changes without repeating the selected role. Keep last-Admin and owned-Project blockers, direct membership/ownership consequences, retained content/account access, and self-access warnings. Invitation copy states single use, seven-day expiry, private sharing and separately assigned direct Project memberships.

**Accepted:** invitation links are single-use, expire after seven days, and fix the chosen role at creation. Revoke and replace a link to invite at another role; an Admin may change a role after acceptance. See [accepted decisions](accepted-decisions-2026-09-30.md).

The [membership flow](membership-flow.md) details copied invitation states, Organization/Project membership transitions, guards, recovery, and the accepted former-Owner-to-Member transition.

## Project flows

The Organization overview leads with a full-width searchable Project list, Document/Demo counts, actively shared guide counts, last content updates, compact Organization totals, and a clear Create Project icon; counts are scoped to that Organization and do not leak other tenants. Project list supports populated, empty, loading, error, search, pagination, and permission states. Project creation asks for name and optional description; creator becomes Owner. Project overview/home shows compact Document/Demo, published-guide and active-Link totals, a full-width dated views/completions strip followed by the latest published guides with Preview and Share actions, and expiring-Link reminders only when applicable. Capture-with-extension, New Document, New Demo and Refresh use labelled icon actions. Members page supports add existing Organization member, transfer ownership, remove member, and unavailable-user state. The add-member picker shows eligible Organization Members who do not already have direct Project membership; Organization Admins already have inherited access and are not redundant add-member choices. Ownership transfer is a separate flow that may select an eligible Organization member. A project scoped navigation path must make the active Project obvious. Search, pagination, and virtualized result rendering follow [collection navigation](collection-navigation.md).

**Accepted for deletion:** a deleted Project immediately blocks access and its Shared Links, remains restorable for 30 days, then is purged with owned data. Restoring it resumes previously active, unexpired Links and embeds; independently revoked or expired Links stay unavailable. Project Archive is deferred. There is no product cap on Projects a member may create or own. Project names are required, at most 120 characters, and unique within the Organization ignoring case. See [accepted decisions](accepted-decisions-2026-10-01.md).

## Cross-cutting states and behaviors

- Every collection has loading skeleton, true empty, filtered empty, populated, fetch error/retry, and permission denied variants. Empty illustrations are SVG assets selected by theme, distinct from the octopus brand mark.
- Page headings omit repetitive explanatory subtext; retain authored descriptions and guidance about permissions, recovery, analytics scope, and consequences.
- Collection wireframes omit decorative eyebrow text; page purpose uses a heading, location uses breadcrumbs/switchers, and state uses a badge or alert. Main collections visibly show search and pagination. Virtualized search results are an implementation requirement, not something a static frame alone proves.
- Every form has pristine, editing, required/format/constraint error, saving, success, server error, and disabled-by-permission states. Preserve entered values on server failure.
- Consequential actions use in-app confirmation with the subject's name, impact, cancel, pending, error, and completion. Never use browser `confirm()`.
- Every meaningful committed mutation has a durable audit record in the same PostgreSQL transaction, including grouped authoring saves. Grouping rapid keystrokes into one persisted operation is allowed if the displayed audit history remains truthful and retained Draft states remain restorable until purge.
- Device layouts: desktop reference at 1280×800; narrow portal and readers at 390×844; extension popup at 380×600 and 320×568. At 200% zoom, content reflows, actions remain reachable, and no essential controls require horizontal scrolling.
- Keyboard focus, visible focus ring, labels, help/error relationships, accessible name for every icon action, reduced-motion support, and non-color-only status cues are required across themes.

## Settled initial scope

Public-only Links may expire and be revoked immediately; no password protection or private audience is offered. Publish creates an immutable snapshot; repointing an existing Link is deferred. Project deletion blocks access and Links immediately, retains restorable data for 30 days, and then purges Project-owned data. Deleting one Document or Demo blocks its Links while that content is deleted. Restoring a Project, Document, or Demo reactivates previously active, unexpired Links and embeds to restored content; revoked or expired Links stay unavailable. Analytics collects per-Link views, progress, and completion without typed text, IP-based visitor identity, referrer, persistent visitor profile, session list, toggle, or CSV export. Invitation Links are single-use, valid for seven days, role-fixed, and revocable. External consent or deployment policy remains a release review, not authority to collect more. See [the accepted decisions](accepted-decisions-2026-10-01.md) and the [one-to-one checklist](decision-traceability.md).

See `authoring-spec.md`, `distribution-spec.md`, `component-atlas.md`, `themes.md`, and `screen-inventory.md` for detailed behavior and design references.
