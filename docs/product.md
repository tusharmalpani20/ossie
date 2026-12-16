# Product direction

Ossie is a simple tool for capturing a workflow and turning it into a step-by-step **Document** or an interactive guided **Demo**. Scribe and Storylane are product references, not feature checklists.

## Organization and project structure

- One deployment supports multiple Organizations.
- A User can sign up, sign in, create an Organization, and join another through a copied invitation link or a recipient-bound email invitation. Resend delivery is optional; no WorkOS is required.
- An Organization has an **Organization Admin** and **Organization Members**. Admins manage the whole Organization, invite Members, and may transfer Project ownership.
- Organization Members can create Projects and manage Projects they own.
- Each Project has one **Project Owner** and can have several **Project Admins** and **Project Members**. Members create and edit Documents and Demos. Project Admins also manage content, publication, sharing and ordinary members in that Project. The Owner can assign Admins, transfer ownership and delete the Project.
- A Project contains its media library, shared links, Documents, and Demos.
- Meaningful committed Document or Demo edits, including grouped autosaves, are recorded as durable Audit Events. Both editors target live co-editing and presence; actor-scoped Undo remains in browser memory.

## First build boundary

- Start with an empty new database. Do not migrate old Ossie content.
- Publish creates an immutable Publication. A separate public Link, with an editable Project-unique readable slug, points to one Publication. Active Links use the Organization's current publication theme. Expiry and revocation stop access; Draft saves never update a Publication or Link target.
- Editing locks, AI features, and video export are later work. Optional Resend delivery supports Organization invitations and forgot-password recovery. My profile shows account identity and current Organization membership; signed-in users can update their own display name and change their password after verifying the current password. Email changes and broader account management remain deferred. Live collaboration and minimal per-Link analytics are initial targets.

## MCP agent connections

[Plan216](../plans/216-ossie-mcp-release.md) defines scoped external agent access
to existing Ossie content and actions through a self-hosted MCP endpoint.
The user's live Organization and Project permissions remain the ceiling.
See [Agent Connections](agent-connections.md) for setup. The integration covers
external access to existing features. The implementation ledger tracks local
verification and external client acceptance.
