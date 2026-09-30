# Ossie product specification

Status: design target for the new Ossie repository. The current application is a scaffold; this document does not claim features are shipped. Decisions marked **Open** require a product decision before implementation. No AI authoring, generated copy, voice, analysis, or agent features belong in this scope.

## Product promise and boundaries

Ossie records browser workflows and turns their captured steps into a readable **Document** or a guided, clickable **Demo**. A single self-hostable deployment serves multiple Organizations. Each Project owns its content, media, membership, and sharing links. Saved capture assets enter the Project media library. Storage is local at first. Later storage backends must preserve the same Project ownership and access rules.

The first experience starts empty. No migration from the older Ossie database. Registration, sign-in, organization creation, invitations, and project creation happen in the UI. Invitations are copied links sent manually by an admin or owner; Ossie does not send email. Profiles, password reset, edit locking, live co-editing, and AI are later work.

## Vocabulary and relationships

| Entity | Meaning and relationship |
| --- | --- |
| Deployment | One Ossie installation with its own database, media root, origin, and signing configuration; hosts many Organizations. |
| User | One local login identity. May belong to multiple Organizations and switch between them. |
| Organization | Tenant boundary for membership, Projects, theme and font selection. Created by its first Admin. |
| Organization Membership | Exactly one active role per User and Organization: Admin or Member. |
| Project | Content and media boundary inside an Organization, with exactly one Owner and zero or more Members. |
| Project Membership | User must be an Organization member; role Owner or Member. An Organization Admin has management power without being added to every Project. |
| Media Asset | Project-owned saved screenshot, uploaded image, GIF, audio, or export source; includes mime, dimensions/duration, size, origin, uploader, created time, and reference count. |
| Capture Session | Temporary recording against one Project and one destination type; contains ordered candidate events and screenshot assets until saved or discarded. |
| Document | Project-owned ordered reading flow with metadata, blocks, screenshots, annotations, draft, audit events, and Publications. |
| Demo | Project-owned ordered guided flow with chapters, screens, hotspots and CTAs, draft, audit events, and Publications. |
| Draft | Mutable working content. Saving it does not change a Publication already shared. |
| Publication | Immutable snapshot of one Document or Demo at a point in time. New content requires a new Publication. |
| Shared Link | Project-owned URL token pointing to one Publication, with its own audience controls and analytics identity. Multiple links may point to one Publication. |
| Embed | A presentation of a Shared Link in another website, not a separate publication or analytics identity. |
| Audit Event | Immutable record of a persisted Document or Demo change: actor, timestamp, target, operation, and change summary. |

Use ULIDs for durable IDs. The installed PostgreSQL `pgx_ulid` type/generator is preferred for database-issued IDs; a client ULID is permitted where an unsaved capture needs identity. Internal IDs are not public access secrets. Shared-link tokens are separate unguessable values.

## Permission matrix

Legend: A = Organization Admin; O = Project Owner; M = Project Member; U = Organization Member without Project membership; V = public viewer with an authorized link; ? = permission still open for decision. A user can be A and O/M; apply the strongest applicable permission.

| Action | A | O | M | U | V |
| --- | :---: | :---: | :---: | :---: | :---: |
| Create Organization | ✓ | ✓ | ✓ | ✓ | — |
| Change Organization settings, theme, fonts | ✓ | — | — | — | — |
| Invite, remove, or change Organization members | ✓ | — | — | — | — |
| Create Project in Organization | ✓ | ✓ | ✓ | ✓ | — |
| View a Project | ✓ | ✓ | ✓ | — | — |
| Rename, archive, or delete Project | ✓ | ✓ | — | — | — |
| Transfer Project ownership | ✓ | ✓ | — | — | — |
| Add or remove Project Members | ✓ | ✓ | — | — | — |
| Create/edit Documents and Demos | ✓ | ✓ | ✓ | — | — |
| Upload media or save captured media | ✓ | ✓ | ✓ | — | — |
| Request deletion of a Document/Demo Draft | ✓ | ✓ | — | — | — |
| Delete unreferenced Project media | ✓ | ✓ | — | — | — |
| Publish, unpublish, or manage Shared Links | ✓ | ✓ | — | — | — |
| View Project analytics and audit history | ✓ | ✓ | ? | — | — |
| View authorized published content | ✓ | ✓ | ✓ | — | ✓ |

Organization Admins can change Project ownership even if not listed on the Project. A Project Owner must remain an Organization member. Removing a user from an Organization also ends their Project memberships and sessions for that tenant. An Organization must retain at least one Admin; a Project must retain one Owner. Reject attempts that break either invariant. Membership and authorization checks are server-side for every route and media request, including exports and analytic details.

**Accepted:** Project Members may edit and upload, but may not delete a Document/Demo or remove Project media. Organization Admins and Project Owners may delete them, subject to protected references and the 30-day soft-delete policy. Whether Members may read Project analytics remains open.

## Entry and Organization flows

1. Sign up asks for name, email, and password. Validate email syntax, password policy, duplicate email, and mismatched confirmation inline. Show pending submit, server error, and success. On success, create a session and route to create Organization or an invitation acceptance already in progress.
2. Sign in asks for email and password; errors must not disclose whether an account exists. Preserve intended destination after sign-in. Show retry for network failure.
3. Create Organization asks for display name and optional URL slug if slugs are adopted. Creator becomes Admin. Start with no Projects and a clear Create Project action.
4. Admin creates a copied invitation link for Organization Member or Admin. Show role, expiry, copy feedback, used/revoked state, and revoke confirmation. Invitee can sign up or sign in and then accept. Reject expired, revoked, wrong deployment, or already-used invitations with a clear recovery path.
5. Organization switcher shows organizations the User belongs to and Create Organization. Switching clears Project context and uses the selected Organization's theme.
6. Admin member management lists identity, role, status, joined date, Projects owned, and permitted actions. Role changes and removal require clear consequence copy and audit.

**Accepted:** invitation links are single-use, expire after seven days, and fix the chosen role at creation. Revoke and replace a link to invite at another role; an Admin may change a role after acceptance. See [accepted decisions](accepted-decisions-2026-09-30.md).

The [membership flow](membership-flow.md) details copied invitation states, Organization/Project membership transitions, guards, recovery, and the accepted former-Owner-to-Member transition.

## Project flows

The Organization overview shows its Projects, recent Documents/Demos, member count, and a clear Create Project action; counts are scoped to that Organization and do not leak other tenants. Project list supports populated, empty, loading, error, search, pagination, and permission states. Project creation asks for name and optional description; creator becomes Owner. Project overview/home shows Documents, Demos, media, shared links, recent activity, and a single clear create/capture action. Members page supports add existing Organization member, transfer ownership, remove member, and unavailable-user state. The add-member picker shows eligible Organization Members who do not already have direct Project membership; Organization Admins already have inherited access and are not redundant add-member choices. Ownership transfer is a separate flow that may select an eligible Organization member. A project scoped navigation path must make the active Project obvious. Search, pagination, and virtualized result rendering follow [collection navigation](collection-navigation.md).

**Accepted for deletion:** a deleted Project immediately blocks access and its Shared Links, remains restorable for 30 days, then is purged with owned data. Restoration requires new sharing links. Archive behavior and whether one User can own unlimited Projects remain open. See [accepted decisions](accepted-decisions-2026-09-30.md).

## Cross-cutting states and behaviors

- Every collection has loading skeleton, true empty, filtered empty, populated, fetch error/retry, and permission denied variants. Empty illustrations are SVG assets selected by theme, distinct from the octopus brand mark.
- Collection wireframes omit decorative eyebrow text; page purpose uses a heading, location uses breadcrumbs/switchers, and state uses a badge or alert. Main collections visibly show search and pagination. Virtualized search results are an implementation requirement, not something a static frame alone proves.
- Every form has pristine, editing, required/format/constraint error, saving, success, server error, and disabled-by-permission states. Preserve entered values on server failure.
- Consequential actions use in-app confirmation with the subject's name, impact, cancel, pending, error, and completion. Never use browser `confirm()`.
- Every persistent Document/Demo edit creates an audit event, including autosave. Grouping rapid keystrokes into one persisted operation is allowed if the displayed audit history remains truthful and the saved draft can be reconstructed under the retention policy.
- Device layouts: desktop reference at 1280×800; narrow portal and readers at 390×844; extension popup at 380×600 and 320×568. At 200% zoom, content reflows, actions remain reachable, and no essential controls require horizontal scrolling.
- Keyboard focus, visible focus ring, labels, help/error relationships, accessible name for every icon action, reduced-motion support, and non-color-only status cues are required across themes.

## Decisions to settle before build-out

| Decision | Current design proposal | Why it remains open |
| --- | --- | --- |
| Public link audience | Public links only; optional expiry and immediate revocation. | **Settled** for initial scope. |
| Publication lifecycle | Explicit Publish creates immutable snapshot. Repointing an existing link to new content is deferred. | **Settled** for initial scope. |
| Password protection | Defer unless needed for first launch. | Requires secret handling, rate limiting, and recovery UX. |
| Deletion/retention | Immediate access/link invalidation; 30-day soft delete, then Project-owned data purge; restore needs new links. | **Settled** for initial scope; implementation must protect references. |
| Detailed analytics privacy | Per-link views, step progress, completion; no typed text, IP identity, or persistent visitor profile. | **Settled** for initial collection; consent and other policy details remain open. |
| Invitation lifetime | Single-use, seven days, fixed role, revocable. | **Settled** for initial scope. |

See `authoring-spec.md`, `distribution-spec.md`, `component-atlas.md`, `themes.md`, and `screen-inventory.md` for detailed behavior and design references.
