# Product direction

Ossie is a simple tool for capturing a workflow and turning it into a step-by-step **Document** or an interactive guided **Demo**. Scribe and Storylane are product references, not feature checklists.

## Organization and project structure

- One deployment supports multiple Organizations.
- A User can sign up, sign in, create an Organization, and join another through a manually shared invitation link. No WorkOS or email delivery is required.
- An Organization has an **Organization Admin** and **Organization Members**. Admins manage the whole Organization, invite Members, and may transfer Project ownership.
- Organization Members can create Projects and manage Projects they own.
- Each Project has a **Project Owner** and **Project Members**. The Owner manages membership, shared links, and publication. Members can edit Documents and Demos.
- A Project contains its media library, shared links, Documents, and Demos.
- Every persisted Document or Demo edit, including autosaves, is recorded in audit history.

## First build boundary

- Start with an empty new database. Do not migrate old Ossie content.
- Keep first publication behavior simple. The exact draft-to-published flow and shared-link access rules will be settled before implementing sharing.
- Editing locks, profiles, and password reset are later work.
