# Project Settings flow

Status: product-design contract for the new Ossie application. Screens are proposals, not evidence that the behavior is shipped. The accepted role and ownership boundaries come from [product-spec.md](product-spec.md) and [membership-flow.md](membership-flow.md).

## Entry, scope, and authority

Project Settings is always scoped to one Project in one Organization. The header and breadcrumb identify both before editing. A Project Owner or Organization Admin can change the Project name and description and initiate ownership transfer. A Project Member can view the Project's current identity and Owner but has no mutation controls. An Organization Member without access to the Project, or a user whose membership is revoked while viewing, sees a generic restricted state. That state must not reveal the Project name, Owner, content counts, media, or Shared Links.

The server rechecks Organization and Project authority on every read and mutation. A stale open screen does not grant access. A rejected mutation leaves persisted values unchanged and does not show a success toast.

## Identity form

| Element | Initial and changed state | Validation and recovery |
| --- | --- | --- |
| Project name | Required text field, prefilled with the persisted name. Preserve typed but unsaved text while editing. | Trim surrounding whitespace before validation. Blank after trimming or over 120 characters is invalid; name must be unique in the Organization ignoring case. Show an inline error tied to the field, a concise form summary, and focus the first invalid field on submit. Do not quietly revert the typed value. The server enforces the same constraints. |
| Project slug | Readable route segment unique within the Organization; display the saved value separately from name. | Renaming the Project does not change its slug. A slug edit is an explicit separate action with conflict review and a warning about URL effects; do not silently rewrite existing public URLs. |
| Description | Optional multiline field, prefilled with persisted text; empty is allowed. | Preserve line breaks while editing. Show a field error if a future server rule rejects the value. Do not claim a fixed length limit until agreed. |
| Save changes | Enabled only when the form differs from the persisted values and the actor has authority. Label stays explicit. | On submit, show a pending state and prevent duplicate saves. On confirmed success, update the heading, breadcrumb, Project switcher, and any visible Project list entry; show a short confirmation. On definite rejection, retain edits and show the reason. On timeout or lost response, mark the outcome unconfirmed and refresh the authoritative Project before another save or a success claim. |
| Cancel/reset | Revert unsaved form changes to the last confirmed values. | Leaving with unsaved changes shows a discard confirmation; staying retains edits. A concurrent settings change rejects the stale save, displays the newer saved value, and retains the user's proposal for review. |

Project rename changes the displayed identity of the same Project. It must not create a new Project, change its slug or existing public URLs, move its assets, change its Organization, transfer ownership, or alter immutable Publication titles. Slug changes require their own flow; they are not an implicit consequence of rename. Settings saves compare a submitted row revision with the current row revision in one atomic database update. On conflict, show both the newer saved value and the user's proposal. This row revision is not a Publication or authoring revision.

## Ownership

Show the current Owner's name and role separately from the identity form. The **Transfer ownership** action opens a separate chooser and confirmation. Search only active members of this Organization who are eligible to own the Project; reject the current Owner, duplicate selection, removed member, and cross-Organization candidates. The confirmation names the Project, current Owner, new Owner, and the management access that changes. Recheck membership and actor authority on submit. While pending, disable repeat submission. On confirmed success, update the Owner card and Project Members list together. On definite failure, retain the chosen candidate and explain the rejection. On an uncertain response, refresh before claiming transfer or retrying. The Project always retains exactly one Owner.

An Organization Admin may transfer ownership without direct Project membership. The previous Owner remains a direct Project Member. Existing Drafts, Media Assets, Publications, and Shared Links remain Project-owned and are not republished by an ownership change.

## Delete and restore

Project Owners and Organization Admins are the only roles permitted to start this flow. The settings view may show a distinct danger area. Project deletion requires a confirmation that enumerates affected Documents, Demos, Media Assets, active Shared Links, and Project Members using fresh server counts, names the Project, explains immediate link/access invalidation and 30-day recovery, and offers Cancel. If counts cannot load, confirmation is unavailable until refreshed. A typed-name confirmation guards deletion. Project Archive is deferred and must not appear as an initial action.

**Accepted for deletion:** deleting a Project immediately blocks editor/viewer access and all its Shared Links and embeds. It soft-deletes Project-owned Documents, Demos, media, analytics, and audit data for 30 days, then purges them, respecting protected references. Restoration within that window reactivates previously active, unexpired Links and embeds to restored content; independently revoked or expired Links remain unavailable. Deleting one Document or Demo while its Project stays active blocks only Links and embeds to that content during its 30-day recovery window; restoring it resumes previously active, unexpired Links. The confirmation must say this.

## Screen and interaction states

- Owner/Admin: populated details, unchanged and dirty form, saving, saved, inline validation, definite save error, uncertain save result, concurrent edit conflict, and ownership transfer chooser/confirmation/pending/success/error.
- Member: read-only identity and Owner with a clear role explanation; no Save, transfer, or delete action.
- Access removed: generic restricted state with safe Organization/Project recovery and no private Project data.
- Loading: preserve only already authorized context; use skeletons for unresolved fields and Owner, never fabricated values.
- Request failure: avoid showing stale fields as current; explain what is unavailable and offer Retry/Project overview.
- Delete/restore: fresh dependency review, named confirmation, pending, definite rejection, unknown result requiring status reconciliation, deleted state, and restore with previously active/unexpired Link reactivation. A static Doop frame is not implementation proof.

At desktop width, identity and ownership can sit beside each other if labels, error text, and actions remain readable. At 390px, stack them in reading order; the save action must stay reachable without covering field errors. Use shared input, textarea, button, alert, dialog, and validation components from [component-atlas.md](component-atlas.md). Honor keyboard focus order, visible focus, status announcements, and reduced-motion preference. Browser verification is required for actual save behavior; Doop frames show composition only.
